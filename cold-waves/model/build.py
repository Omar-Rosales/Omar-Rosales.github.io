"""First step for the cold wave finder: the low and the high of every winter day for every county in the lower 48 states.

The temperatures come from NOAA's nClimGrid-Daily, which is made to be comparable over the years. Its squares are 1/24
of a degree wide, about 4 by 5 km. A county is the average of the squares where its people live, so that places with
more people count for more. The squares are the ones of the heat wave finder (heat-waves/model/places).

A winter runs from November 1 to March 31 and has the number of the year in which it ends: 2026 is the winter of 2025-26.

    python build.py 1952 2027               every winter since 1951-52, the last one as far as it has come
    python build.py 1980 2026 airports      also keeps the squares at the airports, for check.py
"""
import os
import sys
import time
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

import netCDF4
import numpy as np
import pandas as pd
from scipy import sparse

from cold import length, name

HERE = Path(__file__).parent
PLACES = HERE.parent.parent / "heat-waves" / "model" / "places"         # which squares stand for each county
WORK = Path(os.environ.get("COLD_WORK", HERE.parent.parent / "work" / "cold"))   # the days of each winter, which are too large to keep online
TEMP = Path(os.environ.get("RUNNER_TEMP", "/tmp"))
NOAA = "https://noaa-nclimgrid-daily-pds.s3.amazonaws.com/access/grids/{0}/ncdd-{0}{1:02d}-grd-{2}.nc"
COPY = os.environ.get("COLD_SOURCE")     # a folder with the same files, for a trial without the network


def get(url, tries=5, missing=False):
    """Downloads a file. With missing=True, a file that does not exist gives None instead of an error."""
    if COPY:
        path = Path(COPY) / url.rsplit("/", 1)[1]
        if path.exists() or not missing:
            return path.read_bytes()
        return None
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "omar-rosales.github.io cold wave finder"}), timeout=120) as r:
                return r.read()
        except Exception as problem:
            if missing and getattr(problem, "code", 0) in (403, 404):
                return None
            if n == tries - 1:
                raise RuntimeError(f"{url}: {problem}")
            time.sleep(5 * 2**n)


def month(year, month, rows, cols, names, days=None):
    """The days of one month at the squares, in °F: {name: days x squares}. Nothing if NOAA does not have the month yet.

    The final version of a month comes out some weeks after the first one. A month that is still running ends with
    empty days, which are left out.
    """
    data = get(NOAA.format(year, month, "scaled"), missing=True) or get(NOAA.format(year, month, "prelim"), missing=True)
    if data is None:
        return None
    path = TEMP / f"cold_{os.getpid()}.nc"
    path.write_bytes(data)
    out = {}
    try:
        with netCDF4.Dataset(path) as f:
            when = netCDF4.num2date(f["time"][:], f["time"].units)
            if [(d.year, d.month, d.day) for d in when] != [(year, month, i + 1) for i in range(len(when))]:
                raise ValueError(f"The days of {year}-{month} are not in order")
            for key in names:
                a = np.stack([np.ma.filled(f[key][d], np.nan)[rows, cols] for d in range(len(when) if days is None else days)])
                full = np.isfinite(a).all(1)
                if not full.all():
                    if full[full.argmin():].any():
                        raise ValueError(f"{key} of {year}-{month} has gaps")
                    a = a[:full.argmin()]
                out[key] = a * 1.8 + 32
    finally:
        path.unlink()
    return out


def load_places(airports=False):
    """The squares to read, the table that turns them into counties, and the squares at the airports if they are wanted"""
    squares = pd.read_csv(PLACES / "squares.csv.gz")
    cells = pd.read_csv(PLACES / "cells.csv.gz", dtype={"fips": str})
    fips = pd.read_csv(PLACES / "counties.csv", dtype={"fips": str}).fips
    where = pd.Series(np.arange(len(squares)), pd.MultiIndex.from_frame(squares[["row", "col"]]))
    column = where.reindex(pd.MultiIndex.from_frame(cells[["row", "col"]])).values
    share = sparse.csr_matrix((cells.share.values, (pd.Index(fips).get_indexer(cells.fips), column)), (len(fips), len(squares)))
    points = pd.read_csv(WORK / "airports.csv") if airports else pd.DataFrame({"row": [], "col": []}, dtype=int)
    return squares, share, points


def find_airports():
    """The square of the grid at each airport: the nearest one with numbers, which can be a few squares away on the coast"""
    airports = pd.read_csv(PLACES / "airports.csv")
    path = TEMP / "cold_grid.nc"
    path.write_bytes(get(NOAA.format(2020, 1, "scaled")))
    with netCDF4.Dataset(path) as f:
        lats, lons, has = np.asarray(f["lat"][:], float), np.asarray(f["lon"][:], float), np.isfinite(np.ma.filled(f["tmin"][0], np.nan))
    path.unlink()
    rows, cols = np.nonzero(has)
    out = []
    for a in airports.itertuples():
        km = 111 * np.hypot(lats[rows] - a.lat, (lons[cols] - a.lon) * np.cos(np.radians(a.lat)))
        j = km.argmin()
        out.append((a.station, int(rows[j]), int(cols[j]), round(float(km[j]), 2)))
    table = pd.DataFrame(out, columns=["station", "row", "col", "km"])
    table = table[table.km < 35]
    WORK.mkdir(parents=True, exist_ok=True)
    table.to_csv(WORK / "airports.csv", index=False)
    return table


def one_winter(winter, airports=False):
    """County low and high of every day of a winter, in tenths of °F

    NOAA's day ends in the morning of its date. Its grid joins the readings that observers take in the morning of a date
    with the readings that other stations take at midnight for the day before (Durre and others, 2022). A calendar day
    therefore lies across two of NOAA's days: its first hours are in the file of its own date, and the rest of it is in
    the file of the next date.

    The high of January 5 is nearly always reached in the afternoon, which NOAA files under January 6. So each high is
    moved to the day before. The low of January 5 can be the cold of its morning, which is filed under January 5, or the
    cold of its evening, which is filed under January 6. So the low is the average of the two files. At 183 airports
    this came closest to the lows of the calendar day (check.py). The numbers for March 31 need the file of April 1.
    """
    began = time.time()
    squares, share, points = load_places(airports)
    rows, cols = np.r_[squares.row.values, points.row.values].astype(int), np.r_[squares.col.values, points.col.values].astype(int)
    lows, highs = [], []
    for y, m in [(winter - 1, 11), (winter - 1, 12), (winter, 1), (winter, 2), (winter, 3)]:
        got = month(y, m, rows, cols, ("tmin", "tmax"))
        if got is None:
            break
        lows.append(got["tmin"]); highs.append(got["tmax"])
        if min(len(got["tmin"]), len(got["tmax"])) < pd.Period(f"{y}-{m}").days_in_month:
            break
    else:
        april = month(winter, 4, rows, cols, ("tmin", "tmax"), days=1)
        if april is not None:
            lows.append(april["tmin"]); highs.append(april["tmax"])
    if not lows:
        return f"{name(winter)}: nothing yet"
    filed_low, filed_high = np.concatenate(lows), np.concatenate(highs)
    n = min(len(filed_low) - 1, len(filed_high) - 1, length(winter))      # a day needs the file of the day after it
    if n < 1:
        return f"{name(winter)}: nothing yet"
    low, high = (filed_low[:n] + filed_low[1:n + 1]) / 2, filed_high[1:n + 1]
    own, tenths = len(squares), lambda a: np.rint(a * 10).astype("i2")
    out = {k: tenths((share @ v[:, :own].T).T) for k, v in (("low", low), ("high", high))}
    if airports:
        # For the check, the lows as NOAA files them are kept beside the ones that the tool uses
        out |= {"point_low": tenths(low[:, own:]), "point_high": tenths(high[:, own:]), "point_filed_low": tenths(filed_low[:n, own:])}
    (WORK / "winters").mkdir(parents=True, exist_ok=True)
    np.savez_compressed(WORK / "winters" / f"{winter}.npz", **out)
    return f"{name(winter)}: {n} days, {time.time() - began:.0f} s"


if __name__ == "__main__":
    first, last = map(int, sys.argv[1:3])
    airports = "airports" in sys.argv[3:]
    if airports:
        print(len(find_airports()), "airports have a square", flush=True)
    with ProcessPoolExecutor(int(os.environ.get("COLD_WORKERS", 4))) as pool:
        for line in pool.map(partial(one_winter, airports=airports), range(first, last + 1)):
            print(line, flush=True)
