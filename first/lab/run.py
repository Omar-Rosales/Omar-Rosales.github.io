"""Remakes past forecasts with one method of the lab.

    python run.py HUB RAW METHOD OUT [PART OF]

HUB is a copy of CDC's FluSight folder, RAW the data-raw folder of the Flusion repository. With PART and OF,
only every OF-th past week is made, starting at PART, so that many machines can share the work.
"""
import sys
import time
import warnings
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "flu-forecast/model")]
warnings.filterwarnings("ignore")

import forecast as fc      # noqa: E402
import models              # noqa: E402
import older               # noqa: E402

FIRST = pd.Timestamp("2023-10-14")
MONTHS = (10, 11, 12, 1, 2, 3, 4, 5)


def main(hub, raw, method, out, part=0, of=1):
    places = fc.read_places(hub)
    codes = list(places.index)
    history = fc.History(fc.read_versions(hub, codes), places.population, fc.read_versions(hub, codes, fc.VISITS))
    examples, records = fc.Examples(history), older.read_records(raw, places)
    versions = [v for v in history.versions if v + fc.WEEK >= FIRST and (v + fc.WEEK).month in MONTHS]
    tables = {}
    for version in versions[part::of]:
        began = time.time()
        tables[version + fc.WEEK] = models.METHODS[method](examples, records, version).round(1)
        print(f"{version + fc.WEEK:%Y-%m-%d} {method} {time.time() - began:.0f} s", flush=True)
    pd.concat(tables, names=["reference_date"]).reset_index().to_csv(out, index=False, float_format="%.7g")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], *map(int, sys.argv[5:7]))
