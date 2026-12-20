"""Second step for the heat by census tract: the daily heat index, high, low and humidity of every tract, for the summers of some years.

Temperatures come from Daymet's 1 km squares (daymet.py). The moisture comes from gridMET, as in the county version, with the
same corrections from airport records, and is drawn smoothly between its squares of about 4 km. The heat index is worked
out for every 1 km square where people live, and then averaged over the people of each tract.

    python days.py folder 1980 1981       needs folder/squares.npz, writes folder/heat-tracts-daily-1980.parquet and so on

Every row of these files is one tract on one day, the days of May 1 first. Other programs can read them as they are.
"""
import sys
import time
from pathlib import Path

import netCDF4
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
import pyproj
from scipy import sparse

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "model")]
import build as county  # noqa: E402  the county version
from daymet import LEFT, PROJECTION, SUMMER, TOP, OpenCopy, may_first  # noqa: E402
from heat import heat_index  # noqa: E402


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
    best = cells[np.arange(len(cells)), weights.argmax(1)]               # a square without weight is not read
    return np.where(weights > 0, cells, best[:, None]), weights / total[:, None]


def tracts_of(high, low, moist, weights, z, size=200_000):
    """The daily heat index, high, low (in °F) and humidity (at the high, in percent) of every tract, days x tracts, from the squares"""
    n, days = len(z["row"]), len(high)
    out = {k: np.zeros((len(z["tracts"]), days)) for k in ("heat", "high", "low", "humidity")}
    share = sparse.csc_matrix((z["pair_share"], (z["pair_tract"], z["pair_square"])), (len(z["tracts"]), n))
    for a in range(0, n, size):
        s = slice(a, min(a + size, n))
        t, w = high[:, s].T / 100 * 1.8 + 32, low[:, s].T / 100 * 1.8 + 32            # squares x days
        air = weights[s] @ moist.T
        humidity = np.clip(100 * air / county.saturation(t), 0, 100)
        part = share[:, s]
        rows = np.unique(part.indices)
        part = part.tocsr()[rows]
        for k, v in (("heat", heat_index(t, humidity)), ("high", t), ("low", w), ("humidity", humidity)):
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
    path = folder / f"heat-tracts-daily-{year}.parquet"
    write(path, year, z["tracts"], out)
    print(f"{year}: {len(row):,} squares, {len(z['tracts']):,} tracts, average heat index {out['heat'].mean():.2f}, read in {read - began:.0f} s, done in {time.time() - began:.0f} s, {path.stat().st_size / 1e6:.0f} MB", flush=True)


def write(path, year, tracts, out):
    """One row for each day and tract, in one group of rows for each month"""
    n = len(tracts)
    day = np.repeat(np.arange(np.datetime64(f"{year}-05-01"), np.datetime64(f"{year}-10-01")), n)
    code = pa.DictionaryArray.from_arrays(pa.array(np.tile(np.arange(n, dtype="i4"), SUMMER)), pa.array([str(t) for t in tracts]))
    tenth = lambda v: pa.array((np.rint(v * 10) / 10).ravel())
    table = pa.table({"tract": code, "date": pa.array(day.astype("datetime64[D]")), "heat_index_f": tenth(out["heat"]), "high_f": tenth(out["high"]), "low_f": tenth(out["low"]),
                      "humidity_pct": pa.array(np.rint(out["humidity"]).astype("i2").ravel())})
    with pq.ParquetWriter(path, table.schema, compression="zstd", compression_level=12) as f:
        months, ends = (31, 30, 31, 31, 30), 0
        for m in months:
            f.write_table(table.slice(ends * n, m * n), row_group_size=m * n)
            ends += m


def read(path):
    """The other way around: the tracts and {name: days x tracts} in tenths of a degree, or whole percent"""
    t = pq.read_table(path)
    tracts = t["tract"].combine_chunks()
    tracts = tracts.chunk(0) if isinstance(tracts, pa.ChunkedArray) else tracts
    tracts = np.array(tracts.dictionary.to_pylist()) if pa.types.is_dictionary(tracts.type) else np.array(tracts.slice(0, t.num_rows // SUMMER).to_pylist())
    grid = lambda name, k: np.rint(t[name].to_numpy().reshape(SUMMER, -1) * k).astype("i2")
    return tracts, {"heat": grid("heat_index_f", 10), "high": grid("high_f", 10), "low": grid("low_f", 10), "humidity": grid("humidity_pct", 1)}


if __name__ == "__main__":
    folder, years = Path(sys.argv[1]), [int(y) for y in sys.argv[2:]]
    for y in years:
        one_year(y, folder, OpenCopy())
