"""First step for the heat tool: daily heat index and daily low for every county in the lower 48 states.

gridMET has the daily high, the daily low and the lowest humidity of each day on a 4 km grid since 1979. The heat
index is worked out for every grid cell and then averaged over each county, so that places where more people live
count for more. Census tracts and their centers of population say where people live.

    python build.py 1979 2026
"""
import io
import os
import sys
import time
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import netCDF4
import numpy as np
import pandas as pd
from scipy import sparse

from heat import heat_index

HERE = Path(__file__).parent
WORK = Path(os.environ.get("HEAT_WORK", HERE.parent.parent / "work"))
TEMP = Path(os.environ.get("RUNNER_TEMP", "/tmp"))
GRID = "https://www.northwestknowledge.net/metdata/data/{}_{}.nc"
CENSUS = "https://www2.census.gov/geo/docs/"
NOT_LOWER_48 = {"02", "15", "60", "66", "69", "72", "78"}


def get(url, tries=5):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "omar-rosales.github.io heat tool"}), timeout=120) as r:
                return r.read()
        except Exception as problem:
            if n == tries - 1:
                raise RuntimeError(f"{url}: {problem}")
            time.sleep(5 * 2**n)


def grid_file(variable, year):
    path = TEMP / f"{variable}_{year}.nc"
    path.write_bytes(get(GRID.format(variable, year)))
    return path


def nearest_cell(lat, lon, has_data, lats, lons):
    """The closest grid cell with data, or -1 where there is none within 35 km.

    Places on the water's edge can be a few cells away from one. The grid ends at Key Largo, so Key West is too far.
    """
    row, col = np.rint((lats[0] - lat) * 24).astype(int), np.rint((lon - lons[0]) * 24).astype(int)
    on_grid = (row >= 0) & (row < len(lats)) & (col >= 0) & (col < len(lons))
    good = np.zeros(len(row), bool)
    good[on_grid] = has_data[row[on_grid], col[on_grid]]
    rows, cols = np.nonzero(has_data)
    for i in np.flatnonzero(~good):
        d = (lats[rows] - lat[i])**2 + ((lons[cols] - lon[i]) * np.cos(np.radians(lat[i])))**2
        j = d.argmin()
        row[i], col[i] = (rows[j], cols[j]) if d[j]**0.5 * 111 < 35 else (-1, -1)
    return row, col


def make_counties():
    """counties.csv and the grid cells that stand for each county, with the share of its people near each cell"""
    tracts = pd.read_csv(io.BytesIO(get(CENSUS + "reference/cenpop2020/tract/CenPop2020_Mean_TR.txt")), encoding="utf-8-sig",
                         dtype={"STATEFP": str, "COUNTYFP": str, "TRACTCE": str})
    tracts = tracts[~tracts.STATEFP.isin(NOT_LOWER_48)].reset_index(drop=True)
    tracts["fips"] = tracts.STATEFP + tracts.COUNTYFP
    names = pd.read_csv(io.BytesIO(get(CENSUS + "reference/codes2020/national_county2020.txt")), sep="|", dtype=str)
    names["fips"] = names.STATEFP + names.COUNTYFP
    path = grid_file("tmmx", 2025)
    with netCDF4.Dataset(path) as f:
        lats, lons = f["lat"][:].data, f["lon"][:].data
        has_data = ~np.ma.getmaskarray(f["air_temperature"][0])
    path.unlink()
    tracts["row"], tracts["col"] = nearest_cell(tracts.LATITUDE.values, tracts.LONGITUDE.values, has_data, lats, lons)
    far = tracts[(tracts.row < 0) & (tracts.POPULATION > 0)]
    print("Too far from the grid:", far.groupby("fips").POPULATION.sum().to_dict(), "people, of", tracts[tracts.fips.isin(far.fips)].groupby("fips").POPULATION.sum().to_dict())
    everyone = tracts.groupby("fips").POPULATION.sum()
    tracts = tracts[tracts.row >= 0]
    people = tracts.groupby("fips").POPULATION.sum()
    cells = tracts.groupby(["fips", "row", "col"], as_index=False).POPULATION.sum()
    cells = cells[cells.POPULATION > 0]
    cells["share"] = cells.POPULATION / cells.fips.map(people)
    counties = pd.DataFrame({"fips": people.index, "people": everyone.loc[people.index].values}).merge(names[["fips", "STATE", "COUNTYNAME"]], "left", "fips")
    counties.columns = ["fips", "people", "state", "name"]
    if counties.isna().any(axis=None) or set(cells.fips) != set(counties.fips):
        raise ValueError("A county has no name, no people or no grid cell")
    WORK.mkdir(parents=True, exist_ok=True)
    counties.to_csv(WORK / "counties.csv", index=False)
    cells[["fips", "row", "col", "share"]].to_csv(WORK / "cells.csv.gz", index=False)
    print(len(tracts), "tracts,", len(counties), "counties,", len(cells), "pairs of county and cell")

    parts = pd.read_csv(io.BytesIO(get(CENSUS + "maps-data/data/rel2020/zcta520/tab20_zcta520_tract20_natl.txt")), sep="|", encoding="utf-8-sig",
                        dtype={"GEOID_ZCTA5_20": str, "GEOID_TRACT_20": str}).dropna(subset=["GEOID_ZCTA5_20"])
    parts["fips"] = parts.GEOID_TRACT_20.str[:5]
    parts["people"] = parts.GEOID_TRACT_20.map(tracts.assign(id=tracts.fips + tracts.TRACTCE).set_index("id").POPULATION).fillna(0) * parts.AREALAND_PART / parts.AREALAND_TRACT_20.clip(1)
    zips = parts[parts.fips.isin(counties.fips)].groupby(["GEOID_ZCTA5_20", "fips"], as_index=False)[["people", "AREALAND_PART"]].sum()
    whole = zips.groupby("GEOID_ZCTA5_20").people.transform("sum")
    zips["share"] = (zips.people / whole).where(whole > 0)
    zips = zips.sort_values(["GEOID_ZCTA5_20", "people", "AREALAND_PART"]).drop_duplicates("GEOID_ZCTA5_20", keep="last")
    zips.rename(columns={"GEOID_ZCTA5_20": "zip"})[["zip", "fips", "share"]].round({"share": 3}).to_csv(WORK / "zips.csv.gz", index=False)
    print(len(zips), "ZIP code areas")


def places():
    """Grid cells, and the table that turns them into counties"""
    cells = pd.read_csv(WORK / "cells.csv.gz", dtype={"fips": str})
    fips = pd.read_csv(WORK / "counties.csv", dtype={"fips": str}).fips
    unique, where = np.unique(cells[["row", "col"]].values, axis=0, return_inverse=True)
    share = sparse.csr_matrix((cells.share.values, (pd.Index(fips).get_indexer(cells.fips), where.ravel())), (len(fips), len(unique)))
    return unique[:, 0], unique[:, 1], share


def read(path, year, rows, cols):
    """Days x cells, in the file's own units"""
    with netCDF4.Dataset(path) as f:
        name = next(k for k in f.variables if f[k].ndim == 3)
        v = f[name]
        v.set_auto_maskandscale(False)
        scale, offset, days = v.scale_factor, v.add_offset, v.shape[0]
        first = netCDF4.num2date(f["day"][0], f["day"].units)
        if (first.year, first.month, first.day) != (year, 1, 1) or (np.diff(f["day"][:]) != 1).any():
            raise ValueError(f"{path.name} does not hold the days of {year} in a row")
        out = np.empty((days, len(rows)), "f4")
        for a in range(0, days, 60):
            block = v[a:a + 60][:, rows, cols]
            if (block == 32767).any():
                raise ValueError(f"{path.name} has days without data")
            out[a:a + 60] = block * scale + offset
    path.unlink()
    return out


def one_year(year, extra=None):
    """County heat index at the hottest time of the day, and daily low, both in tenths of °F"""
    began = time.time()
    rows, cols, share = places()
    more = [] if extra is None else [extra.row.values, extra.col.values]
    r, c = (np.concatenate([rows, more[0]]), np.concatenate([cols, more[1]])) if more else (rows, cols)
    with ThreadPoolExecutor(3) as pool:
        files = list(pool.map(grid_file, ("tmmx", "tmmn", "rmin"), [year] * 3))
    high, low, humidity = (read(f, year, r, c) for f in files)  # one after the other, since this library cannot do two at once
    days = min(map(len, (high, low, humidity)))
    high, low = (high[:days] - 273.15) * 1.8 + 32, (low[:days] - 273.15) * 1.8 + 32
    index = heat_index(high, humidity[:days])
    n = len(rows)
    tenths = lambda a: np.rint(a * 10).astype("i2")
    out = dict(heat=tenths((share @ index[:, :n].T).T), low=tenths((share @ low[:, :n].T).T), high=tenths((share @ high[:, :n].T).T))
    if more:
        out |= dict(point_heat=tenths(index[:, n:]), point_high=tenths(high[:, n:]), point_low=tenths(low[:, n:]), point_humidity=tenths(humidity[:days, n:]))
    (WORK / "days").mkdir(parents=True, exist_ok=True)
    np.savez_compressed(WORK / "days" / f"{year}.npz", **out)
    return f"{year}: {days} days, {time.time() - began:.0f} s"


if __name__ == "__main__":
    first, last = map(int, sys.argv[1:3])
    if not (WORK / "cells.csv.gz").exists():
        make_counties()
    stations = WORK / "airports.csv"
    extra = pd.read_csv(stations) if stations.exists() else None
    with ProcessPoolExecutor(4) as pool:
        for line in pool.map(one_year, range(first, last + 1), [extra] * (last - first + 1)):
            print(line, flush=True)
