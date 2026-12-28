"""Writes cases.json: lists with codes of every kind, and what the Python version adds to them. The page has to give the same."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
import pesticide_use as s  # noqa: E402

rng, out = np.random.default_rng(23), []
areas = {c: s._areas(c, ROOT) for c in (2000, 2010, 2020)}
z = json.loads(s._get("places/data/zips.gz", ROOT))
zips = [str(v).zfill(5) for v in np.cumsum(z["zip"])]
# counties of today, some that no longer exist, some outside the lower 48 states and one that never existed
counties = [*json.loads(s._get("places/data/counties.gz", ROOT))["ids"], "09110", "46113", "51515", "12025", "72001", "99999"]
# pesticides with every year, with a late start, with gaps, with few counties, and one sum of two
sets = [["Glyphosate"], ["atrazine", "2,4-D"], ["Imidacloprid", "Metolachlor-S", "Aldicarb"], ["Metolachlor & metolachlor-S", "Methyl bromide", "Bacillus thuringiensis", "Fluvalinate-tau"]]
for kind, codes, census in (("tract", areas[2020], 2020), ("tract", areas[2010], 2010), ("tract", areas[2000], 2000), ("zip", zips, None), ("county", counties, None)):
    if kind == "tract":
        codes = [c for c in codes if c.startswith(("02", "06", "08", "09", "12", "19", "46", "51"))]
    for k, before in enumerate((0, 1, 3, 5, 10)):
        some = [str(c) for c in rng.choice(np.array(codes), 22)]
        if kind == "county":
            some[:6] = counties[-6:]
        years = [int(y) for y in rng.integers(1988, 2023, 22)]
        names = sets[(k + len(out)) % len(sets)]
        d = s.add_pesticides(pd.DataFrame({"code": some, "year": years}), "code", "year", names, before, kind=kind, census=census, source=ROOT)
        new = list(d.columns[2:])
        rows = [[None if v is None or pd.isna(v) else v if isinstance(v, str) else round(float(v), 9) for v in r] for r in d[new].itertuples(index=False)]
        out.append({"way": str(census or kind), "before": before, "pesticides": names, "codes": some, "years": years, "columns": new, "rows": rows})
if "--check" in sys.argv:          # the file in the repository has to be what the Python version gives today
    assert json.loads((HERE / "cases.json").read_text()) == json.loads(json.dumps(out)), "cases.json is not what pesticide_use.py gives"
else:
    (HERE / "cases.json").write_text(json.dumps(out, separators=(",", ":")))
print(len(out), "lists,", sum(r[-1] == "" for c in out for r in c["rows"]), "of", sum(len(c["rows"]) for c in out), "rows with numbers")
