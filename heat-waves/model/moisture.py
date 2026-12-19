"""Finds the months in which gridMET's moisture drifts away from the airports, and by how much. It only has to run once.

From about 2010 on, gridMET is too dry or too humid over whole regions for months at a time. The largest errors were in
the Midwest in 2012 and 2014. Two or three airports can be wrong as well, but not all airports of a region in the same month.
So every airport is compared with gridMET month by month. Its own usual difference and its own slow drift, which come
from its instruments, are taken out. What neighboring airports then have in common is the error of the grid.

    python places.py places/airports.csv      takes the squares at the airports too
    python build.py 1979 2026                 writes gridMET's moisture there for every day
    python moisture.py places/airports.csv    writes places/moisture.csv.gz
    python build.py 2010 2026                 uses it

The second step has to run without a moisture.csv.gz. The dew points come from the Iowa Environmental Mesonet.
"""
import io
import sys
import time

import numpy as np
import pandas as pd

from build import PLACES, WORK, get, saturation

FIRST = 2010           # before this, airports and grid agree to within a few percent
ARCHIVE = "https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?sts={}-05-01&ets={}-09-30&network={}_ASOS{}&var=max_dewpoint_f&var=min_dewpoint_f&format=csv"


def dew_points(airports, years):
    """Highest and lowest dew point of every summer day, asked for politely"""
    out = []
    for state, g in airports.groupby("state"):
        for first in range(years[0], years[-1] + 1, 16):
            names = "".join(f"&stations={s}" for s in g.station)
            table = pd.read_csv(io.BytesIO(get(ARCHIVE.format(first, min(first + 15, years[-1]), state, names))), na_values=["None", "M"])
            out.append(table[table.day.str[5:7].between("05", "09")])
            time.sleep(6)
    return pd.concat(out)[["station", "day", "max_dewpoint_f", "min_dewpoint_f"]]


def differences(dew, airports):
    """How far the airport is above the grid in each summer month, as a logarithm, without what is usual for that airport"""
    top, bottom = dew.max_dewpoint_f, dew.min_dewpoint_f
    dew = dew[(top <= 90) & (bottom >= -20) & (top >= bottom)]
    dew = dew.assign(air=(saturation(dew.max_dewpoint_f) + saturation(dew.min_dewpoint_f)) / 2, date=pd.to_datetime(dew.day), column=dew.station.map({s: i for i, s in enumerate(airports.station)}))
    parts = []
    for year, d in dew.groupby(dew.date.dt.year):
        grid = np.load(WORK / "days" / f"{year}.npz")["point_vapor"] / 10
        day = d.date.dt.dayofyear.values - 1
        ok = day < len(grid)
        parts.append(d[ok].assign(grid=grid[day[ok], d.column.values[ok].astype(int)]))
    d = pd.concat(parts)
    month = d.groupby(["station", d.date.dt.to_period("M")]).agg(air=("air", "mean"), grid=("grid", "mean"), days=("air", "size")).reset_index()
    month = month[month.days >= 24]
    month["off"] = np.log(month.air / month.grid)
    month["off"] -= month.groupby(["station", month.date.dt.month]).off.transform("median")
    table = month.pivot(index="date", columns="station", values="off").sort_index()
    drift = table.rolling(55, center=True, min_periods=20).median()       # eleven summers of five months
    return (table - drift).clip(-.5, .5)


def spread(off, lat, lon, at_lat, at_lon, reach=200., pull=.5):
    """What the airports around a place have in common. With few airports near, or when they disagree, it stays close to zero.

    reach is in km. With each airport left out in turn, 150 to 200 km came closest to the airport that was missing.
    """
    a, b, c, d = map(np.radians, (lat, lon, at_lat, at_lon))
    km = 6371 * np.arccos(np.clip(np.sin(c)[:, None] * np.sin(a) + np.cos(c)[:, None] * np.cos(a) * np.cos(d[:, None] - b), -1, 1))
    weight = np.exp(-.5 * (km / reach)**2) * np.isfinite(off)
    return weight @ np.nan_to_num(off) / (weight.sum(1) + pull)


if __name__ == "__main__":
    airports = pd.read_csv(sys.argv[1])
    years = sorted(int(p.stem) for p in (WORK / "days").glob("*.npz"))
    table = differences(dew_points(airports, years), airports)
    table = table[table.index.year >= FIRST]
    out = table.stack().rename("off").reset_index().merge(airports[["station", "lat", "lon"]], on="station")
    out.assign(year=out.date.dt.year, month=out.date.dt.month)[["year", "month", "station", "lat", "lon", "off"]].round(4).to_csv(PLACES / "moisture.csv.gz", index=False, compression=dict(method="gzip", mtime=0))
