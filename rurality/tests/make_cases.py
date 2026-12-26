"""Writes cases.json: random counties, tracts and ZIP codes with years, and what the Python module adds to them.

    python rurality/tests/make_cases.py

The test of the page then asks the JavaScript version for the same rows, from the same files.
"""
import gzip
import json
import random
import sys
from pathlib import Path

import pandas as pd

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
from rurality import add_rurality  # noqa: E402

DATA = HERE.parent / "data"
random.seed(20261226)
ids = lambda name: json.load(gzip.open(DATA / name))["ids"]
cases = []
for kind, census, pool, n in (("county", None, ids("counties.gz") + ["99999", "0800"], 700), ("zip", None, ids("zips.gz") + ["00000"], 500),
                              ("tract", 2000, [c for s in ("08", "48", "02") for c in ids(f"tracts/2000/{s}.gz")], 300),
                              ("tract", 2010, [c for s in ("08", "36", "46", "09") for c in ids(f"tracts/2010/{s}.gz")] + ["08031999999"], 400),
                              ("tract", 2020, [c for s in ("08", "06", "09", "72") for c in ids(f"tracts/2020/{s}.gz")], 400)):
    for choice in ("year", "newest"):
        codes = random.sample(pool, min(n, len(pool)))
        years = [random.choice([1968, 1975, 1984, 1990, 1999, 2000, 2005, 2010, 2016, 2019, 2020, 2024, 2031]) for _ in codes]
        table = pd.DataFrame({"code": codes, "year": years})
        made = add_rurality(table, "code", "year", kind=kind, census=census or 2020, choice=choice, source=DATA)
        names = [c for c in made.columns if c not in ("code", "year")]
        rows = [["" if pd.isna(v) else (f"{v:.1f}" if isinstance(v, float) else str(v)) for v in r] for r in made[names].itertuples(index=False)]
        cases.append({"way": "county" if kind == "county" else "zip" if kind == "zip" else str(census), "choice": choice, "codes": codes, "years": years, "names": names, "rows": rows})
(HERE / "cases.json").write_text(json.dumps(cases, separators=(",", ":")) + "\n")
print(sum(len(c["codes"]) for c in cases), "rows", [(c["way"], c["choice"], sum(1 for r in c["rows"] if r[-1] == "code not found")) for c in cases])
