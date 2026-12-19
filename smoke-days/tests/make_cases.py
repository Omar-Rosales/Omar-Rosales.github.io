"""Writes cases.json: lists with codes of every kind, and what the Python version adds to them. The page has to give the same."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
import smoke_days as s  # noqa: E402

rng, out = np.random.default_rng(7), []
areas = {c: s._areas(c, ROOT) for c in (2000, 2010, 2020)}
zips = [f"{n:05d}" for n in np.cumsum(json.loads(s._get("places/data/zips.gz", ROOT))["zip"])]
counties = list(s._pack("smoke-days/data/counties.gz", ROOT)[0]) + ["09110", "46113", "02261"]
for kind, codes, census in (("tract", areas[2020], 2020), ("tract", areas[2010], 2010), ("tract", areas[2000], 2000), ("zip", zips, None), ("county", counties, None)):
    for window in ((0, 0), (0, 2), (1, 365)):
        some = [str(c) for c in rng.choice(np.array(codes), 24)]
        if kind != "county":                     # a few states only, so that the test stays quick
            some = [c for c in codes if c.startswith(("06", "08", "09", "48") if kind == "tract" else ("80", "06", "77"))]
            some = [str(c) for c in rng.choice(some, 24)]
        days = [str(d.date()) for d in pd.Timestamp("2010-06-01") + pd.to_timedelta(rng.integers(0, 6040, 24), "D")]
        d = s.add_smoke(pd.DataFrame({"code": some, "date": days}), "code", "date", window, kind=kind, census=census, source=ROOT)
        rows = [[None if pd.isna(v) else int(v) if not isinstance(v, str) else v for v in r] for r in d[s.COLUMNS].itertuples(index=False)]
        out.append({"way": str(census or kind), "window": window, "codes": some, "dates": days, "rows": rows})
(HERE / "cases.json").write_text(json.dumps(out, separators=(",", ":")))
print(len(out), "lists,", sum(r[-1] == "" for c in out for r in c["rows"]), "of", sum(len(c["rows"]) for c in out), "rows with smoke")
