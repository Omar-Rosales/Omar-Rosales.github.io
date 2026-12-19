"""First step for the heat tool: daily heat index and daily low for every county in the lower 48 states.

Temperatures come from NOAA's nClimGrid-Daily, which is made to be comparable over the years. Moisture comes from
gridMET, as the mean specific humidity of the day. Both have squares of about 4 to 5 km. The heat index is worked out
for every square where people live and then averaged over each county, so that places with more people count for more.
Census tracts and their centers of population say where people live.

    python build.py 1979 2026
"""
import io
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
WORK = Path(os.environ.get("HEAT_WORK", HERE.parent.parent / "work"))
TEMP = Path(os.environ.get("RUNNER_TEMP", "/tmp"))
NOAA = "https://noaa-nclimgrid-daily-pds.s3.amazonaws.com/access/grids/{0}/ncdd-{0}{1:02d}-grd-{2}.nc"
GRIDMET = "https://www.northwestknowledge.net/metdata/data/{}.nc"
# The height of the land from NOAA's ETOPO 2022, in steps of one minute
HEIGHTS = ("https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_60s.nc?z%5B(24.0):1:(50.0)%5D%5B(234.5):1:(294.0)%5D",
           "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.nc?z%5B(24.0):4:(50.0)%5D%5B(-125.5):4:(-66.0)%5D",
           "https://www.ngdc.noaa.gov/thredds/fileServer/global/ETOPO2022/60s/60s_surface_elev_netcdf/ETOPO_2022_v1_60s_N90W180_surface.nc")
CENSUS = "https://www2.census.gov/geo/docs/"
NOT_LOWER_48 = {"02", "15", "60", "66", "69", "72", "78"}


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


def nearest_cell(lat, lon, has_data, lats, lons, reach=35):
    """The closest grid cell with data, or -1 where there is none within `reach` km.

    Places on the water's edge can be a few cells away from one.
    """
    row, col = np.rint((lat - lats[0]) / (lats[1] - lats[0])).astype(int), np.rint((lon - lons[0]) / (lons[1] - lons[0])).astype(int)
    on_grid = (row >= 0) & (row < len(lats)) & (col >= 0) & (col < len(lons))
    good = np.zeros(len(row), bool)
    good[on_grid] = has_data[row[on_grid], col[on_grid]]
    rows, cols = np.nonzero(has_data)
    for i in np.flatnonzero(~good):
        d = (lats[rows] - lat[i])**2 + ((lons[cols] - lon[i]) * np.cos(np.radians(lat[i])))**2
        j = d.argmin()
        row[i], col[i] = (rows[j], cols[j]) if d[j]**0.5 * 111 < reach else (-1, -1)
    return row, col


def land_height(lats, lons):
    """Mean height in meters of the squares around these latitudes and longitudes, with the sea as zero"""
    for address in HEIGHTS:
        try:
            f, path = open_grid(get(address, 2), "height.nc")
            break
        except RuntimeError as problem:
            print(problem, flush=True)
    else:
        raise RuntimeError("No source for the height of the land")
    y, x = (next(f[k][:].data.astype(float) for k in names if k in f.variables) for names in (("latitude", "lat"), ("longitude", "lon")))
    z = next(v for v in f.variables.values() if v.ndim == 2)
    a, b = np.flatnonzero((y > 23.9) & (y < 50.1)), np.flatnonzero((x > (234 if x.max() > 200 else -126)) & (x < (294.5 if x.max() > 200 else -65.5)))
    z, y, x = np.ma.filled(z[a[0]:a[-1] + 1, b[0]:b[-1] + 1].astype(float), 0).clip(0), y[a], (x[b] + 180) % 360 - 180
    f.close(); path.unlink()
    print("land heights from", address.split("/")[2], z.shape, "highest", z.max(), flush=True)
    total, n = np.zeros((len(lats), len(lons))), 5
    near = lambda at, grid: np.rint((at - grid[0]) / (grid[1] - grid[0])).astype(int).clip(0, len(grid) - 1)
    for i in range(n):
        for j in range(n):
            total += z[np.ix_(near(lats + ((i + .5) / n - .5) / 24, y), near(lons + ((j + .5) / n - .5) / 24, x))]
    return total / n**2


def both_grids():
    """Where NOAA and gridMET have data, and the air pressure at the height of each gridMET square"""
    f, path = open_grid(get(NOAA.format(2024, 7, "scaled")), "noaa.nc")
    noaa = np.isfinite(np.ma.filled(f["tmax"][0], np.nan)), f["lat"][:].data.astype(float), f["lon"][:].data.astype(float)
    f.close(); path.unlink()
    f, path = open_grid(get(GRIDMET.format("sph_2024")), "moist.nc")
    moist = ~np.ma.getmaskarray(f["specific_humidity"][0]), f["lat"][:].data.astype(float), f["lon"][:].data.astype(float)
    f.close(); path.unlink()
    return noaa, moist, 1013 * ((293 - 0.0065 * land_height(*moist[1:])) / 293)**5.26


def make_places(points=None):
    """Writes counties.csv, the squares that stand for each county with the share of its people near each, and zips.csv"""
    tracts = pd.read_csv(io.BytesIO(get(CENSUS + "reference/cenpop2020/tract/CenPop2020_Mean_TR.txt")), encoding="utf-8-sig",
                         dtype={"STATEFP": str, "COUNTYFP": str, "TRACTCE": str})
    tracts = tracts[~tracts.STATEFP.isin(NOT_LOWER_48) & (tracts.POPULATION > 0)].reset_index(drop=True)
    tracts["fips"] = tracts.STATEFP + tracts.COUNTYFP
    names = pd.read_csv(io.BytesIO(get(CENSUS + "reference/codes2020/national_county2020.txt")), sep="|", dtype=str)
    names["fips"] = names.STATEFP + names.COUNTYFP
    noaa, moist, pressure = both_grids()
    tracts["row"], tracts["col"] = nearest_cell(tracts.LATITUDE.values, tracts.LONGITUDE.values, *noaa)
    if (tracts.row < 0).any():
        print("southmost temperatures:", noaa[1][np.nonzero(noaa[0])[0]].min())
        raise ValueError(f"No temperatures near {tracts.loc[tracts.row < 0, ['fips', 'TRACTCE', 'LATITUDE', 'LONGITUDE', 'POPULATION']].to_string()}")
    people = tracts.groupby("fips").POPULATION.sum()
    cells = tracts.groupby(["fips", "row", "col"], as_index=False).POPULATION.sum()
    cells["share"] = cells.POPULATION / cells.fips.map(people)
    counties = pd.DataFrame({"fips": people.index, "people": people.values}).merge(names[["fips", "STATE", "COUNTYNAME"]], "left", "fips")
    counties.columns = ["fips", "people", "state", "name"]
    if counties.isna().any(axis=None):
        raise ValueError("A county has no name")
    WORK.mkdir(parents=True, exist_ok=True)
    counties.to_csv(WORK / "counties.csv", index=False)
    cells[["fips", "row", "col", "share"]].to_csv(WORK / "cells.csv.gz", index=False)
    # One line for each square that is used, with the gridMET square that has its moisture. The lower Florida Keys are
    # beyond that grid, so they get the moisture of Key Largo.
    squares = cells[["row", "col"]].drop_duplicates().sort_values(["row", "col"])
    squares["point"] = -1
    if points is not None:
        r, c = nearest_cell(points.lat.values, points.lon.values, *noaa)
        squares = pd.concat([squares, pd.DataFrame(dict(row=r, col=c, point=np.arange(len(points))))])
    r, c = nearest_cell(noaa[1][squares.row], noaa[2][squares.col], *moist, reach=200)
    squares["moist_row"], squares["moist_col"], squares["pressure"] = r, c, pressure[r, c].round(2)
    squares.to_csv(WORK / "squares.csv.gz", index=False)
    print(len(tracts), "tracts,", len(counties), "counties,", (squares.point < 0).sum(), "squares,", (squares.point >= 0).sum(), "points")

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


def load_places():
    """The squares to read, and the table that turns them into counties"""
    squares = pd.read_csv(WORK / "squares.csv.gz")
    cells = pd.read_csv(WORK / "cells.csv.gz", dtype={"fips": str})
    fips = pd.read_csv(WORK / "counties.csv", dtype={"fips": str}).fips
    own = squares[squares.point < 0]
    where = pd.Series(np.arange(len(own)), pd.MultiIndex.from_frame(own[["row", "col"]]))
    column = where.reindex(pd.MultiIndex.from_frame(cells[["row", "col"]])).values
    return squares, sparse.csr_matrix((cells.share.values, (pd.Index(fips).get_indexer(cells.fips), column)), (len(fips), len(own)))


def temperatures(year, squares):
    """Daily high and low in °F from NOAA, days x squares, as far as NOAA has them"""
    highs, lows = [], []
    for month in range(1, 13):
        # The final version of a month comes out some weeks after the first one
        data = get(NOAA.format(year, month, "scaled"), missing=True) or get(NOAA.format(year, month, "prelim"), missing=True)
        if data is None:
            break
        f, path = open_grid(data, f"noaa_{year}.nc")
        when = netCDF4.num2date(f["time"][:], f["time"].units)
        if [(d.year, d.month, d.day) for d in when] != [(year, month, i + 1) for i in range(len(when))]:
            raise ValueError(f"The days of {year}-{month} are not in order")
        for name, out in (("tmax", highs), ("tmin", lows)):
            a = np.stack([np.ma.filled(f[name][d], np.nan)[squares.row, squares.col] for d in range(len(when))])
            if not np.isfinite(a).all():
                # A month that is not over yet ends with empty days
                full = np.isfinite(a).all(1)
                if full.argmin() == 0 or full[full.argmin():].any():
                    raise ValueError(f"{name} of {year}-{month} has gaps")
                a = a[:full.argmin()]
            out.append(a * 1.8 + 32)
        f.close(); path.unlink()
        if len(highs[-1]) < pd.Period(f"{year}-{month}").days_in_month:
            break
    high, low = np.concatenate(highs), np.concatenate(lows)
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
    return q * squares.pressure.values / (0.622 + 0.378 * q)


def saturation(temperature):
    """Vapor pressure of saturated air in hPa, from °F"""
    c = (temperature - 32) / 1.8
    return 6.112 * np.exp(17.67 * c / (c + 243.5))


def one_year(year):
    """County heat index at the warmest time of the day, daily low and daily high, in tenths of °F"""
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
    out = {k: tenths((share @ v[:, own].T).T) for k, v in (("heat", index), ("low", low), ("high", high))}
    if not own.all():
        out |= {k: tenths(v[:, ~own]) for k, v in (("point_heat", index), ("point_low", low), ("point_high", high), ("point_humidity", humidity), ("point_vapor", vapor))}
    (WORK / "days").mkdir(parents=True, exist_ok=True)
    np.savez_compressed(WORK / "days" / f"{year}.npz", **out)
    return f"{year}: {n} days, {time.time() - began:.0f} s"


if __name__ == "__main__":
    first, last = map(int, sys.argv[1:3])
    if not (WORK / "squares.csv.gz").exists():
        points = WORK / "airports.csv"
        make_places(pd.read_csv(points) if points.exists() else None)
    with ProcessPoolExecutor(4) as pool:
        for line in pool.map(one_year, range(first, last + 1)):
            print(line, flush=True)
