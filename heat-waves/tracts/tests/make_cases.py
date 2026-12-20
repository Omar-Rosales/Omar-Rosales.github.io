"""Writes cases.json: what heat_by_tract.py gives for a made-up list. The test in JavaScript has to give the same.

The folder data/ holds a small part of the real files: Vermont's summers, and the days of two of its counties.

    python heat-waves/tracts/tests/make_cases.py
"""
import json
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE.parent))
import heat_by_tract as h  # noqa: E402

with tempfile.TemporaryDirectory() as folder:
    for name, target in {"heat-waves/tracts/data": HERE / "data", "places": ROOT / "places", "deprivation-index": ROOT / "deprivation-index"}.items():
        (Path(folder) / name).parent.mkdir(parents=True, exist_ok=True)
        (Path(folder) / name).symlink_to(target)
    ids = h._state("50", folder)[0]
    book, rng = h._book(folder), np.random.default_rng(4)
    ids = ids[ids.str.startswith(("50009", "50013"))]
    n = 120
    start = pd.Timestamp(book["first"], 1, 1) + pd.to_timedelta(rng.integers(0, 365 * (book["last"] - book["first"]), n), "D")
    rows = pd.DataFrame({"tract": rng.choice(ids, n), "start": start.strftime("%Y-%m-%d"), "end": (start + pd.to_timedelta(rng.integers(0, 700, n), "D")).strftime("%m/%d/%Y")})
    rows.loc[3, "tract"], rows.loc[4, "end"], rows.loc[5, "start"], rows.loc[6, "tract"], rows.loc[7, "end"] = "50009999999", "1/1/1970", "nothing", "02020000101", "12/31/2060"
    tidy = lambda t: t[h.COLUMNS].astype(object).where(t[h.COLUMNS].notna(), None).values.tolist()
    out = {f"{rule} {level} {shortest}": tidy(h.add_heat(rows, "tract", "start", "end", rule=rule, level=level, shortest=shortest, source=folder)) for rule in ("fixed", "summer") for level in (5, 10) for shortest in (2, 3)}
    out["before"] = tidy(h.add_heat(rows, "tract", "start", before=6, source=folder))
    day = h.daily_heat(ids[:2], 2011, 2012, rule="summer", source=folder)
    day["date"] = day.date.dt.strftime("%Y-%m-%d")
(HERE / "cases.json").write_text(json.dumps({"rows": rows.values.tolist(), "out": out, "days": day.iloc[::7].values.tolist()}, default=lambda v: v.item()))
print(len(rows), "rows,", (HERE / "cases.json").stat().st_size, "bytes")
