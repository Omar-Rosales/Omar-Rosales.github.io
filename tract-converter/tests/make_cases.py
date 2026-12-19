"""Writes cases.json: tables with counts and rates, and what the Python version makes of them. The page has to give the same."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
import tract_converter as t  # noqa: E402

rng, out = np.random.default_rng(8), []
for frm, to in ((2010, 2020), (2020, 2010), (2000, 2020), (2020, 2000), (2000, 2010), (2010, 2000)):
    codes = [c for c in t._areas(frm, ROOT) if c.startswith(("08031", "09001", "44", "48201"))]
    some = sorted({str(c) for c in rng.choice(np.array(codes), 60)}) + ["08031999999"]
    d = pd.DataFrame([(c, y, int(rng.integers(0, 40)), round(float(rng.uniform(2, 60)), 1)) for c in some for y in (2015, 2016)], columns=["tract", "year", "cases", "poverty"])
    d.loc[rng.random(len(d)) < .06, "poverty"] = np.nan
    d.loc[rng.random(len(d)) < .04, "cases"] = np.nan
    cell = lambda v: None if v is None or pd.isna(v) else v if isinstance(v, str) else round(float(v), 9)
    moved, listed = t.move_numbers(d, "tract", to, "cases", "poverty", "year", frm, source=ROOT), t.add_tract(d[["tract"]], "tract", to, frm, source=ROOT)
    out.append({"from": frm, "to": to, "table": [[cell(v) for v in r] for r in d.itertuples(index=False)], "moved": [[cell(v) for v in r] for r in moved.itertuples(index=False)], "list": [[cell(v) for v in r[1:]] for r in listed.itertuples(index=False)]})
    print(frm, to, len(d), "rows became", len(moved))
(HERE / "cases.json").write_text(json.dumps(out, separators=(",", ":")))
