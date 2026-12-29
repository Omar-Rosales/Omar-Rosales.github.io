"""Lists of places and dates with the numbers that cold_exposure.py gives them, for the test that compares the page with it.

    python make_cases.py            writes cases.json
    python make_cases.py --check    says whether cases.json is still what the data gives
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "model"))
from cold_exposure import ColdData, add_cold  # noqa: E402

DATA = HERE.parent / "data"
COLUMNS = ["county_fips", "county_name", "days", "winter_days", "temp_mean", "low_mean", "low_min", "cold_days", "cold_nights", "cold_waves", "cold_wave_days", "longest_cold_wave", "nights_32", "days_32", "nights_0", "cold_note"]


def make():
    data, rng = ColdData(DATA), np.random.default_rng(1952)
    fips, zips = data.counties.index.values, sorted(data.zips())
    first, until = pd.Timestamp(data.first - 1, 11, 1), data.until
    span = (until - first).days

    def day(lo=0, hi=span):
        return first + pd.Timedelta(days=int(rng.integers(lo, hi + 1)))

    cases = []

    def add(name, rows, end=True, before=0, zip_codes=False, level=5, shortest=2):
        table = pd.DataFrame(rows, columns=["place", "start", "end"] if end else ["place", "start"])
        out = add_cold(table, "place", "start", "end" if end else None, before=before, zip_codes=zip_codes, level=level, shortest=shortest, source=data)
        cells = [["" if pd.isna(v) else (str(v) if isinstance(v, str) else float(v)) for v in r] for r in out[COLUMNS].itertuples(index=False)]
        cases.append(dict(name=name, zip=zip_codes, end=end, before=before, level=level, shortest=shortest, rows=[list(r) for r in rows], out=cells))

    text = lambda d: str(d.date())
    for level in (5, 10):
        for shortest in (2, 3):
            rows = []
            for _ in range(14):
                a = day(); b = min(until, a + pd.Timedelta(days=int(rng.integers(0, 400))))
                rows.append((str(rng.choice(fips)), text(a), text(b)))
            add(f"counties and periods, {level}% and {shortest} days", rows, level=level, shortest=shortest)
    add("ZIP codes and periods", [(str(rng.choice(zips)), text(a := day()), text(min(until, a + pd.Timedelta(days=int(rng.integers(0, 200)))))) for _ in range(14)], zip_codes=True)
    add("ZIP codes, one day and the 6 days before", [(str(rng.choice(zips)), text(day(6))) for _ in range(14)], end=False, before=6, zip_codes=True)
    add("counties, one day", [(str(rng.choice(fips)), text(day())) for _ in range(14)], end=False)
    add("counties, one day and the 29 days before", [(str(rng.choice(fips)), text(day(29))) for _ in range(14)], end=False, before=29, level=10)
    add("census tracts and block groups", [(str(rng.choice(fips)) + "".join(rng.choice(list("0123456789"), int(rng.choice([6, 7])))), text(a := day()), text(min(until, a + pd.Timedelta(days=int(rng.integers(0, 120)))))) for _ in range(14)])
    add("old codes", [("12025", "1977-01-18", "1977-01-21"), ("46113", "1996-01-30", "1996-02-04"), ("09110", "2018-01-01", "2018-01-08"), ("09190", "2018-01-01", "2018-01-08"), ("51515", "1985-01-19", "1985-01-22"), ("9001", "2018-01-01", "2018-01-08")])
    last = until
    add("the edges", [("17031", "1951-11-01", "1951-11-01"), ("17031", "1951-10-31", "1951-11-01"), ("17031", text(last), text(last)), ("17031", text(last), text(last + pd.Timedelta(days=1))), ("17031", "2025-04-01", "2025-10-31"), ("17031", "2025-03-31", "2025-11-01"),
                      ("17031", "2024-02-28", "2024-03-01"), ("17031", "2019-02-02", "2019-01-25"), ("99999", "2019-01-25", "2019-02-02"), ("02020", "2019-01-25", "2019-02-02"), ("17031", "2010-01-01", "2016-01-01"), ("17031", "not a date", "2019-02-02"), ("17031", "2018-11-01", "2019-03-31")])
    add("famous cold waves", [("17031", "2019-01-29", "2019-02-01"), ("48113", "2021-02-10", "2021-02-20"), ("48201", "2021-02-13", "2021-02-18"), ("36029", "2022-12-23", "2022-12-27"), ("08031", "2022-12-21", "2022-12-24"), ("27053", "1996-01-30", "1996-02-04"), ("47157", "1985-01-19", "1985-01-22"), ("12086", "1977-01-18", "1977-01-21")])
    for level, shortest in ((5, 3), (10, 2)):
        add(f"whole winters, {level}% and {shortest} days", [(str(rng.choice(fips)), f"{w - 1}-11-01", f"{w}-03-31") for w in rng.integers(data.first, data.last, 14)], level=level, shortest=shortest)
    return cases


if __name__ == "__main__":
    made = json.dumps(make(), separators=(",", ":"))
    path = HERE / "cases.json"
    if "--check" in sys.argv:
        sys.exit(0 if path.read_text() == made else "cases.json is not what the data gives. Run make_cases.py again.")
    path.write_text(made)
    print(len(json.loads(made)), "lists,", sum(len(c["rows"]) for c in json.loads(made)), "rows")
