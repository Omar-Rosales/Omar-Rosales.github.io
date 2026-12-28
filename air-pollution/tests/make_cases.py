"""Writes cases.json: lists with codes of every kind, and what the Python version adds to them. The page has to give the same."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
import air_pollution as s  # noqa: E402

rng, out = np.random.default_rng(11), []
areas = {c: s._areas(c, ROOT) for c in (2000, 2010, 2020)}
zips, counties = list(s._pack(s.PAGE + "zips.gz", ROOT)[0]), [*s._pack(s.PAGE + "counties.gz", ROOT)[0], "09110", "46113"]
for kind, codes, census in (("tract", areas[2020], 2020), ("tract", areas[2010], 2010), ("tract", areas[2000], 2000), ("zip", zips, None), ("county", counties, None)):
    if kind == "tract":
        codes = [c for c in codes if c.startswith(("02", "06", "08", "15", "48"))]
    for before in (0, 1, 3, 5, 10):
        some = [str(c) for c in rng.choice(np.array(codes), 22)]
        years = [int(y) for y in rng.integers(1996, 2028, 22)]
        d = s.add_pm25(pd.DataFrame({"code": some, "year": years}), "code", "year", before, kind=kind, census=census, source=ROOT)
        names = [c for c in d.columns if c.startswith("pm25")]
        rows = [[None if v is None or pd.isna(v) else v if isinstance(v, str) else round(float(v), 9) for v in r] for r in d[names].itertuples(index=False)]
        out.append({"way": str(census or kind), "before": before, "codes": some, "years": years, "rows": rows})
if "--check" in sys.argv:          # the file in the repository has to be what the Python version gives today
    assert json.loads((HERE / "cases.json").read_text()) == json.loads(json.dumps(out)), "cases.json is not what air_pollution.py gives"
else:
    (HERE / "cases.json").write_text(json.dumps(out, separators=(",", ":")))
print(len(out), "lists,", sum(r[-1] == "" for c in out for r in c["rows"]), "of", sum(len(c["rows"]) for c in out), "rows with particles")
