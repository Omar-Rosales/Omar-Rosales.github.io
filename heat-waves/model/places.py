"""First step for the heat tool: which grid squares stand for each county. It only has to run once.

Every census tract is tied to the grid square at its center of population. A county is then the average of its squares,
and each square counts as much as the people near it.

    python places.py
    python places.py airports.csv      also takes the squares at these airports, for the checks
"""
import io
import sys

import numpy as np
import pandas as pd

from build import GRIDMET, NOAA, PLACES, get, open_grid

CENSUS = "https://www2.census.gov/geo/docs/"
NOT_LOWER_48 = {"02", "15", "60", "66", "69", "72", "78"}
# The height of the land from NOAA's ETOPO 2022, in steps of one minute
HEIGHTS = ("https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_60s.nc?z%5B(24.0):1:(50.0)%5D%5B(234.5):1:(294.0)%5D",
           "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.nc?z%5B(24.0):4:(50.0)%5D%5B(-125.5):4:(-66.0)%5D",
           "https://www.ngdc.noaa.gov/thredds/fileServer/global/ETOPO2022/60s/60s_surface_elev_netcdf/ETOPO_2022_v1_60s_N90W180_surface.nc")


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
    # Only the Dry Tortugas, an island park with 11 people, are too far out at sea
    print("Left out:", tracts.loc[tracts.row < 0, ["fips", "TRACTCE", "POPULATION"]].values.tolist())
    tracts = tracts[tracts.row >= 0]
    people = tracts.groupby("fips").POPULATION.sum()
    cells = tracts.groupby(["fips", "row", "col"], as_index=False).POPULATION.sum()
    cells["share"] = cells.POPULATION / cells.fips.map(people)
    counties = pd.DataFrame({"fips": people.index, "people": people.values}).merge(names[["fips", "STATE", "COUNTYNAME"]], "left", "fips")
    counties.columns = ["fips", "people", "state", "name"]
    if counties.isna().any(axis=None):
        raise ValueError("A county has no name")
    PLACES.mkdir(parents=True, exist_ok=True)
    counties.to_csv(PLACES / "counties.csv", index=False)
    cells[["fips", "row", "col", "share"]].to_csv(PLACES / "cells.csv.gz", index=False)
    # One line for each square that is used, with the gridMET square that has its moisture. The lower Florida Keys are
    # beyond that grid, so they get the moisture of Key Largo.
    squares = cells[["row", "col"]].drop_duplicates().sort_values(["row", "col"])
    squares["point"] = -1
    if points is not None:
        r, c = nearest_cell(points.lat.values, points.lon.values, *noaa)
        squares = pd.concat([squares, pd.DataFrame(dict(row=r, col=c, point=np.arange(len(points))))])
    r, c = nearest_cell(noaa[1][squares.row], noaa[2][squares.col], *moist, reach=200)
    squares["moist_row"], squares["moist_col"], squares["pressure"] = r, c, pressure[r, c].round(2)
    squares.to_csv(PLACES / "squares.csv.gz", index=False)
    print(len(tracts), "tracts,", len(counties), "counties,", (squares.point < 0).sum(), "squares,", (squares.point >= 0).sum(), "points")

    parts = pd.read_csv(io.BytesIO(get(CENSUS + "maps-data/data/rel2020/zcta520/tab20_zcta520_tract20_natl.txt")), sep="|", encoding="utf-8-sig",
                        dtype={"GEOID_ZCTA5_20": str, "GEOID_TRACT_20": str}).dropna(subset=["GEOID_ZCTA5_20"])
    parts["fips"] = parts.GEOID_TRACT_20.str[:5]
    parts["people"] = parts.GEOID_TRACT_20.map(tracts.assign(id=tracts.fips + tracts.TRACTCE).set_index("id").POPULATION).fillna(0) * parts.AREALAND_PART / parts.AREALAND_TRACT_20.clip(1)
    zips = parts[parts.fips.isin(counties.fips)].groupby(["GEOID_ZCTA5_20", "fips"], as_index=False)[["people", "AREALAND_PART"]].sum()
    whole = zips.groupby("GEOID_ZCTA5_20").people.transform("sum")
    zips["share"] = (zips.people / whole).where(whole > 0)
    zips = zips.sort_values(["GEOID_ZCTA5_20", "people", "AREALAND_PART"]).drop_duplicates("GEOID_ZCTA5_20", keep="last")
    zips.rename(columns={"GEOID_ZCTA5_20": "zip"})[["zip", "fips", "share"]].round({"share": 3}).to_csv(PLACES / "zips.csv.gz", index=False)
    print(len(zips), "ZIP code areas")


if __name__ == "__main__":
    make_places(pd.read_csv(sys.argv[1]) if len(sys.argv) > 1 else None)
