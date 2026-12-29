"""Compares the cold wave finder with the thermometers at 183 airports. It only has to run when the method changes.

Airports record the temperature every hour, and the Iowa Environmental Mesonet keeps the lowest and the highest
reading of every calendar day. NOAA's grid is made from other readings as well, mostly from volunteers who read
their thermometer in the morning, so the airports are a test from outside.

    python build.py 1952 2026 airports     keeps the squares of the grid at the airports
    python check.py fetch                  asks the archive for the daily records, a state at a time
    python check.py                        compares the two and writes checks.json
"""
import io
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

from build import PLACES, WORK, get
from cold import first_day, length

ARCHIVE = "https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?sts={}-11-01&ets={}-04-01&network={}_ASOS{}&var=max_temp_f&var=min_temp_f&format=csv"
SPAN = 38      # winters in one request


def fetch(first, last):
    """Lowest and highest temperature of every winter day at the airports, asked for politely"""
    airports, out = pd.read_csv(PLACES / "airports.csv"), []
    for state, g in airports.groupby("state"):
        names = "".join(f"&stations={s}" for s in g.station)
        for a in range(first, last + 1, SPAN):
            b = min(a + SPAN - 1, last)
            table = pd.read_csv(io.BytesIO(get(ARCHIVE.format(a - 1, b, state, names))), na_values=["None", "M"])
            out.append(table[table.day.str[5:7].isin(["11", "12", "01", "02", "03"])][["station", "day", "max_temp_f", "min_temp_f"]])
            print(state, a, b, len(out[-1]), flush=True)
            time.sleep(6)
    table = pd.concat(out).drop_duplicates(["station", "day"]).sort_values(["station", "day"])
    WORK.mkdir(parents=True, exist_ok=True)
    table.to_csv(WORK / "airport-days.csv.gz", index=False, compression=dict(method="gzip", mtime=0))
    return table


def gather():
    """The grid at the airports for every winter that build.py kept them for: {winter: (low, high, low as NOAA files it)} in °F, days x airports"""
    out = {}
    for path in sorted((WORK / "winters").glob("*.npz")):
        z = np.load(path)
        if "point_low" in z:
            out[int(path.stem)] = z["point_low"] / 10, z["point_high"] / 10, z["point_filed_low"] / 10
    return out


def long_table(points, stations):
    """One row for each airport and day: the low and the high of the grid, with the day that they stand for"""
    parts = []
    for winter, (low, high, filed) in points.items():
        days = pd.date_range(str(first_day(winter)), periods=len(low))
        parts.append(pd.DataFrame({"station": np.tile(stations, len(days)), "day": np.repeat(days, len(stations)), "winter": winter,
                                   "grid_low": low.ravel(), "grid_high": high.ravel(), "filed_low": filed.ravel()}))
    return pd.concat(parts, ignore_index=True)


if __name__ == "__main__":
    if sys.argv[1:2] == ["fetch"]:
        first, last = (int(v) for v in sys.argv[2:4]) if len(sys.argv) > 3 else (1952, 2026)
        print(len(fetch(first, last)), "airport days")
    else:
        from compare import compare
        stations = pd.read_csv(WORK / "airports.csv").station.values
        found = compare(long_table(gather(), stations), pd.read_csv(WORK / "airport-days.csv.gz", parse_dates=["day"]))
        (Path(__file__).parent / "checks.json").write_text(json.dumps(found, indent=1) + "\n")
        print(json.dumps(found, indent=1))
