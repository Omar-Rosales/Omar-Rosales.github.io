"""Writes cases.json: lists with codes of every kind, and what the Python version adds to them. The page has to give the same."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
import dialysis_drive_times as s  # noqa: E402

rng, out = np.random.default_rng(11), []
areas = {c: s._areas(c, ROOT) for c in (2000, 2010, 2020)}
zips, counties = list(s._pack(s.PAGE + "zips.gz", ROOT)[0]), [*s._pack(s.PAGE + "counties.gz", ROOT)[0], "09110", "46113", "02020", "15009"]
for kind, codes, census in (("tract", areas[2020], 2020), ("tract", areas[2010], 2010), ("tract", areas[2000], 2000), ("zip", zips, None), ("county", counties, None)):
    if kind == "tract":
        codes = [c for c in codes if c.startswith(("02", "08", "09", "15", "35", "48"))]
    for same in (False, True):
        some = [str(c) for c in rng.choice(np.array(codes), 40)]
        years = [int(y) for y in rng.integers(1984, 2028, 40)]
        d = s.add_dialysis_drive_time(pd.DataFrame({"code": some, "year": years}), "code", "year", same, kind=kind, census=census, source=ROOT)
        names = ["drive_minutes", "drive_miles", "closest_facility", "facility_ccn", "facility_place", "facilities_of", "drive_note"]
        rows = [[None if v is None or pd.isna(v) else v if isinstance(v, str) else round(float(v), 9) for v in r] for r in d[names].itertuples(index=False)]
        out.append({"way": str(census or kind), "rule": "same" if same else "before", "codes": some, "years": years, "rows": rows})
(HERE / "cases.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
print(len(out), "lists,", sum(r[-1] == "" for c in out for r in c["rows"]), "of", sum(len(c["rows"]) for c in out), "rows with a drive time")
