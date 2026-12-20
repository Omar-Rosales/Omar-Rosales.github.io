"""Second step for the heat by census tract: the daily heat index, low and high of every tract, for the summers of some years.

Temperatures come from Daymet's 1 km squares (daymet.py). The moisture comes from gridMET, as in the county version, with the
same corrections from airport records, and is drawn smoothly between its squares of about 4 km. The heat index is worked
out for every 1 km square where people live, and then averaged over the people of each tract.

    python build.py folder 1980 1981       needs folder/squares.npz, writes folder/days/1980.npz and 1981.npz
"""
import importlib.util
import os
import sys
import time
from pathlib import Path

import netCDF4
import numpy as np
import pandas as pd
import pyproj
from scipy import sparse

HERE = Path(__file__).resolve().parent
COUNTY = HERE.parents[1] / "model"
sys.path[:0] = [str(HERE), str(COUNTY)]
from daymet import LEFT, PROJECTION, SUMMER, TOP, OpenCopy, may_first  # noqa: E402
from heat import heat_index  # noqa: E402


def county_module(name):
    """A file of the county version. It has a build.py as well, so this one is loaded under another name."""
    spec = importlib.util.spec_from_file_location(f"county_{name}", COUNTY / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[f"county_{name}"] = module
    spec.loader.exec_module(module)
    return module


county = county_module("build")


def spread(off, lat, lon, at_lat, at_lon, reach=200., pull=.5):
    """What the airports around a place have in common, as in moisture.py of the county version, for many places"""
    a, b, c, d = map(np.radians, (lat, lon, at_lat, at_lon))
    out = np.empty(len(c))
    for k in range(0, len(c), 20000):
        s = slice(k, k + 20000)
        km = 6371 * np.arccos(np.clip(np.sin(c[s])[:, None] * np.sin(a) + np.cos(c[s])[:, None] * np.cos(a) * np.cos(d[s][:, None] - b), -1, 1))
        weight = np.exp(-.5 * (km / reach)**2) * np.isfinite(off)
        out[s] = weight @ np.nan_to_num(off) / (weight.sum(1) + pull)
    return out


def vapor(year, rows, cols, lat, lon, pressure):
    """Water vapor pressure in hPa at some gridMET squares, May 1 to September 30"""
    f, path = county.open_grid(county.get(county.GRIDMET.format(f"sph_{year}")), f"sph_{year}.nc")
    v = f["specific_humidity"]
    v.set_auto_maskandscale(False)
    first = netCDF4.num2date(f["day"][0], f["day"].units)
    if (first.year, first.month, first.day) != (year, 1, 1) or (np.diff(f["day"][:]) != 1).any():
        raise ValueError(f"sph_{year} does not hold the days of {year} in a row")
    q = np.concatenate([v[a:min(a + 51, may_first(year) + SUMMER)][:, rows, cols] for a in range(may_first(year), may_first(year) + SUMMER, 51)])
    if (q == 32767).any():
        raise ValueError(f"sph_{year} has days without data")
    q = q * v.scale_factor + v.add_offset
    f.close(); path.unlink()
    out = q * pressure / (0.622 + 0.378 * q)
    off = pd.read_csv(county.PLACES / "moisture.csv.gz")
    for month, g in off[off.year == year].groupby("month"):
        days = pd.date_range(f"{year}-05-01", periods=SUMMER).month == month
        out[days] *= np.exp(spread(g.off.values, g.lat.values, g.lon.values, lat, lon))
    return out.astype("f4")


def between(lat, lon, z):
    """Weights that draw gridMET smoothly at these points: the four squares around each one, without those over water.
    Where all four are missing, the closest square with data."""
    has, lats, lons = z["moist_has"], z["moist_lat"], z["moist_lon"]
    r, c = (lat - lats[0]) / (lats[1] - lats[0]), (lon - lons[0]) / (lons[1] - lons[0])
    r0, c0 = np.floor(r).astype(int), np.floor(c).astype(int)
    cells, weights = [], []
    for a in (0, 1):
        for b in (0, 1):
            i, j = r0 + a, c0 + b
            inside = (i >= 0) & (i < len(lats)) & (j >= 0) & (j < len(lons))
            i, j = np.where(inside, i, 0), np.where(inside, j, 0)
            cells.append(i * len(lons) + j)
            weights.append(np.abs(1 - a - (r - r0)) * np.abs(1 - b - (c - c0)) * (inside & has[i, j]))
    cells, weights = np.stack(cells, 1), np.stack(weights, 1)
    total = weights.sum(1)
    for k in np.flatnonzero(total < 1e-6):
        i, j = np.nonzero(has)
        cells[k], weights[k] = 0, 0
        cells[k, 0] = (lambda m: i[m] * len(lons) + j[m])(((lats[i] - lat[k])**2 + ((lons[j] - lon[k]) * np.cos(np.radians(lat[k])))**2).argmin())
        weights[k, 0], total[k] = 1, 1
    return cells, weights / total[:, None]


def tracts_of(high, low, moist, weights, z, size=200_000):
    """The daily heat index, low and high of every tract in °F, days x tracts, from the squares"""
    n, days = len(z["row"]), len(high)
    out = {k: np.zeros((len(z["tracts"]), days)) for k in ("heat", "low", "high")}
    share = sparse.csc_matrix((z["pair_share"], (z["pair_tract"], z["pair_square"])), (len(z["tracts"]), n))
    for a in range(0, n, size):
        s = slice(a, min(a + size, n))
        t, w = high[:, s].T / 100 * 1.8 + 32, low[:, s].T / 100 * 1.8 + 32            # squares x days
        air = weights[s] @ moist.T
        index = heat_index(t, np.clip(100 * air / county.saturation(t), 0, 100))
        part = share[:, s]
        rows = np.unique(part.indices)
        part = part.tocsr()[rows]
        for k, v in (("heat", index), ("low", w), ("high", t)):
            out[k][rows] += part @ v
    return {k: v.T for k, v in out.items()}


def one_year(year, folder, source):
    began = time.time()
    z = dict(np.load(folder / "squares.npz"))
    row, col = z["row"].astype(int), z["col"].astype(int)
    high, low = source.squares("tmax", year, row, col), source.squares("tmin", year, row, col)
    if (high == -32768).any() or (low == -32768).any():
        raise ValueError(f"Daymet has gaps in {year}")
    read = time.time()
    lon, lat = pyproj.Transformer.from_crs(PROJECTION, "EPSG:4326", always_xy=True).transform(LEFT + col * 1000., TOP - row * 1000.)
    cells, weights = between(lat, lon, z)
    used, place = np.unique(cells, return_inverse=True)
    r, c = np.divmod(used, len(z["moist_lon"]))
    moist = vapor(year, r, c, z["moist_lat"][r], z["moist_lon"][c], z["pressure"][r, c])
    weights = sparse.csr_matrix((weights.ravel(), (np.repeat(np.arange(len(row)), 4), place.ravel())), (len(row), len(used)))
    out = tracts_of(high, low, moist, weights, z)
    (folder / "days").mkdir(exist_ok=True)
    np.savez_compressed(folder / "days" / f"{year}.npz", **{k: np.rint(v * 10).astype("i2") for k, v in out.items()})
    size = (folder / "days" / f"{year}.npz").stat().st_size
    print(f"{year}: {len(row):,} squares, {len(z['tracts']):,} tracts, average heat index {out['heat'].mean():.2f}, read in {read - began:.0f} s, done in {time.time() - began:.0f} s, {size / 1e6:.0f} MB", flush=True)


if __name__ == "__main__":
    folder, years = Path(sys.argv[1]), [int(y) for y in sys.argv[2:]]
    for y in years:
        one_year(y, folder, OpenCopy())
