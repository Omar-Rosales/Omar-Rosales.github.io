"""Writes cases.json: what link_exposures.py gives for a made-up list. The test in JavaScript has to give the same.

The heat comes from the small part of the real files that the heat tool keeps for its own tests, two counties of Vermont.

    python exposures/tests/make_cases.py
"""
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
for folder in ("exposures", "heat-waves/tracts", "smoke-days", "air-pollution", "light-at-night", "drive-times", "deprivation-index/model"):
    sys.path.insert(0, str(ROOT / folder))
import link_exposures as x  # noqa: E402

LISTS = {"2020": ["50013020100", "50013020200", "50009950100", "50009950200", "50009950500", "50013999999"],
         "block": ["500130201001", "500130202002", "500099501001", "500099502003"],
         "2010": ["50013020100", "50013020200", "50009950100", "50009950200", "50009950300"], "zip": ["05458", "05486", "05905", "05846", "05463", "00001"]}
with tempfile.TemporaryDirectory() as folder:
    links = {"heat-waves/tracts/data": ROOT / "heat-waves/tracts/tests/data", **{n: ROOT / n for n in ("places", "deprivation-index", "smoke-days", "air-pollution", "light-at-night", "drive-times")}}
    for name, target in links.items():
        (Path(folder) / name).parent.mkdir(parents=True, exist_ok=True)
        (Path(folder) / name).symlink_to(target)
    rng, cases = np.random.default_rng(5), []
    for way, codes in LISTS.items():
        for days, annual, record in ((365, "before", "long"), (30, "same", "long"), (90, "before", "light")):
            n = 40
            date = pd.Timestamp(2010, 6, 1) + pd.to_timedelta(rng.integers(0, 365 * 9.5, n), "D")
            rows = pd.DataFrame({"code": rng.choice(codes, n), "date": date.strftime("%Y-%m-%d")})
            rows.loc[2, "date"] = "nothing"
            got = x.add_exposures(rows, "code", "date", days=days, annual=annual, light_record=record, census=None if way == "zip" else 2020 if way == "block" else int(way), source=folder)
            added = [c for c in got.columns if c not in rows.columns]
            cells = got[added].astype(object).where(got[added].notna(), None).values.tolist()
            cases.append(dict(way=way, days=days, annual=annual, record=record, codes=rows["code"].tolist(), dates=rows["date"].tolist(), columns=added, rows=cells))
(HERE / "cases.json").write_text(json.dumps(cases, default=lambda v: v.item() if hasattr(v, "item") else str(v)))
print(len(cases), "lists,", sum(len(c["rows"]) for c in cases), "rows")
