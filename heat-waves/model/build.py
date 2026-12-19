"""Second step for the heat tool: daily heat index and daily low for every county in the lower 48 states.

Temperatures come from NOAA's nClimGrid-Daily, which is made to be comparable over the years. Moisture comes from
gridMET, as the mean specific humidity of the day. Both have squares of 1/24 of a degree, about 4 by 5 km. The heat
index is worked out for every square where people live and then averaged over each county, so that places with more
people count for more. places.py has already found the squares.

    python build.py 1979 2026
"""
import os
import sys
import time
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import netCDF4
import numpy as np
import pandas as pd
from scipy import sparse

from heat import heat_index

HERE = Path(__file__).parent
PLACES = HERE / "places"                                                # which squares stand for each county
WORK = Path(os.environ.get("HEAT_WORK", HERE.parent.parent / "work"))   # the days of each year, which are too large to keep online
TEMP = Path(os.environ.get("RUNNER_TEMP", "/tmp"))
NOAA = "https://noaa-nclimgrid-daily-pds.s3.amazonaws.com/access/grids/{0}/ncdd-{0}{1:02d}-grd-{2}.nc"
GRIDMET = "https://www.northwestknowledge.net/metdata/data/{}.nc"


def get(url, tries=5, missing=False):
    """Downloads a file. With missing=True, a file that does not exist gives None instead of an error."""
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "omar-rosales.github.io heat tool"}), timeout=120) as r:
                return r.read()
        except Exception as problem:
            if missing and getattr(problem, "code", 0) in (403, 404):
                return None
            if n == tries - 1:
                raise RuntimeError(f"{url}: {problem}")
            time.sleep(5 * 2**n)


def open_grid(data, name):
    """A netCDF file that was downloaded, as (file, path). Remove the path when done."""
    path = TEMP / name
    path.write_bytes(data)
    return netCDF4.Dataset(path), path


def load_places():
    """The squares to read, and the table that turns them into counties"""
    squares = pd.read_csv(PLACES / "squares.csv.gz")
    cells = pd.read_csv(PLACES / "cells.csv.gz", dtype={"fips": str})
    fips = pd.read_csv(PLACES / "counties.csv", dtype={"fips": str}).fips
    own = squares[squares.point < 0]
    where = pd.Series(np.arange(len(own)), pd.MultiIndex.from_frame(own[["row", "col"]]))
    column = where.reindex(pd.MultiIndex.from_frame(cells[["row", "col"]])).values
    return squares, sparse.csr_matrix((cells.share.values, (pd.Index(fips).get_indexer(cells.fips), column)), (len(fips), len(own)))


def temperatures(year, squares):
    """Daily high and low in °F from NOAA, days x squares, as far as NOAA has them

    NOAA's day ends in the morning of its date, as it does for the volunteers who read most of the thermometers. So the
    high of July 5 in its files is nearly always the afternoon of July 4, and each high is moved to the day before. The
    low of July 5 is nearly always the morning of July 5, and stays. The last high of a year comes from January.
    """
    highs, lows = [], []
    for y, month in [(year, m) for m in range(1, 13)] + [(year + 1, 1)]:
        # The final version of a month comes out some weeks after the first one
        data = get(NOAA.format(y, month, "scaled"), missing=True) or get(NOAA.format(y, month, "prelim"), missing=True)
        if data is None:
            break
        f, path = open_grid(data, f"noaa_{year}.nc")
        when = netCDF4.num2date(f["time"][:], f["time"].units)
        if [(d.year, d.month, d.day) for d in when] != [(y, month, i + 1) for i in range(len(when))]:
            raise ValueError(f"The days of {y}-{month} are not in order")
        for name, out in (("tmax", highs), ("tmin", lows)):
            a = np.stack([np.ma.filled(f[name][d], np.nan)[squares.row, squares.col] for d in range(1 if y > year else len(when))])
            full = np.isfinite(a).all(1)
            if not full.all():
                # A month that is not over yet ends with empty days
                if full.argmin() == 0 or full[full.argmin():].any():
                    raise ValueError(f"{name} of {y}-{month} has gaps")
                a = a[:full.argmin()]
            out.append(a * 1.8 + 32)
        f.close(); path.unlink()
        if len(highs[-1]) < pd.Period(f"{y}-{month}").days_in_month:
            break
    high, low = np.concatenate(highs)[1:], np.concatenate(lows)
    n = min(len(high), len(low))
    return high[:n], low[:n]


def moisture(year, squares):
    """Water vapor pressure in hPa, days x squares, from gridMET's specific humidity"""
    f, path = open_grid(get(GRIDMET.format(f"sph_{year}")), f"sph_{year}.nc")
    v = f["specific_humidity"]
    v.set_auto_maskandscale(False)
    first = netCDF4.num2date(f["day"][0], f["day"].units)
    if (first.year, first.month, first.day) != (year, 1, 1) or (np.diff(f["day"][:]) != 1).any():
        raise ValueError(f"sph_{year} does not hold the days of {year} in a row")
    out = []
    for a in range(0, v.shape[0], 60):
        block = v[a:a + 60][:, squares.moist_row, squares.moist_col]
        if (block == 32767).any():
            raise ValueError(f"sph_{year} has days without data")
        out.append(block * v.scale_factor + v.add_offset)
    f.close(); path.unlink()
    q = np.concatenate(out)
    return q * squares.pressure.values / (0.622 + 0.378 * q) * correction(year, squares, len(q))


def correction(year, squares, n):
    """Brings gridMET's moisture back to the airports in the months when it drifts away. moisture.py explains how."""
    path = PLACES / "moisture.csv.gz"
    off = pd.read_csv(path) if path.exists() else pd.DataFrame(columns=["year"])
    off = off[off.year == year]
    if off.empty:
        return 1.
    from moisture import spread
    lat, lon = 24.5625 + squares.row.values / 24, -124.6875 + squares.col.values / 24
    months = {m: spread(g.off.values, g.lat.values, g.lon.values, lat, lon) for m, g in off.groupby("month")}
    # The airports were read for the summers. Going away from a summer month, its error fades by three tenths a month.
    out = []
    for month in pd.date_range(f"{year}-01-01", periods=n).month:
        nearest = min(months, key=lambda m: abs(m - month))
        out.append(np.exp(months[nearest] * .7 ** abs(nearest - month)))
    return np.stack(out)


def saturation(temperature):
    """Vapor pressure of saturated air in hPa, from °F"""
    c = (temperature - 32) / 1.8
    return 6.112 * np.exp(17.67 * c / (c + 243.5))


def one_year(year):
    """County heat index at the warmest time of the day and daily low, in tenths of °F"""
    began = time.time()
    squares, share = load_places()
    high, low = temperatures(year, squares)
    vapor = moisture(year, squares)
    n = min(len(high), len(vapor))
    high, low, vapor = high[:n], low[:n], vapor[:n]
    humidity = np.clip(100 * vapor / saturation(high), 0, 100)
    index = heat_index(high, humidity)
    own = squares.point.values < 0
    tenths = lambda a: np.rint(a * 10).astype("i2")
    out = {k: tenths((share @ v[:, own].T).T) for k, v in (("heat", index), ("low", low))}
    if not own.all():
        out |= {k: tenths(v[:, ~own]) for k, v in (("point_heat", index), ("point_low", low), ("point_high", high), ("point_humidity", humidity), ("point_vapor", vapor))}
    (WORK / "days").mkdir(parents=True, exist_ok=True)
    np.savez_compressed(WORK / "days" / f"{year}.npz", **out)
    return f"{year}: {n} days, {time.time() - began:.0f} s"


if __name__ == "__main__":
    first, last = map(int, sys.argv[1:3])
    with ProcessPoolExecutor(4) as pool:
        for line in pool.map(one_year, range(first, last + 1)):
            print(line, flush=True)
