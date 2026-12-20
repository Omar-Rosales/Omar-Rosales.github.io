"""Second step for the heat by census tract: the daily heat index, high, low and humidity of every tract, for the summers of some years.

Temperatures come from Daymet's 1 km squares (daymet.py). The moisture comes from gridMET, as in the county version, with the
same corrections from airport records, and is drawn smoothly between its squares of about 4 km. The heat index is worked
out for every 1 km square where people live, and then averaged over the people of each tract.

    python days.py folder 1980 1981       needs folder/heat-tracts-squares.npz, writes folder/heat-tracts-daily-1980.zip and so on

These are also the files that people can download: a table with one row for each tract and day, its data dictionary and a read-me.
"""
import io
import sys
import time
import zipfile
from pathlib import Path

import netCDF4
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
import pyproj
from scipy import sparse

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "model"), str(HERE.parents[2] / "places")]
import build as county  # noqa: E402  the county version
from daymet import LEFT, PROJECTION, SUMMER, TOP, may_first, source  # noqa: E402
from heat import heat_index  # noqa: E402
from share import dictionary, write_zip  # noqa: E402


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


def one_year(year, folder):
    began, daymet = time.time(), source(year)
    z = dict(np.load(folder / "heat-tracts-squares.npz"))
    row, col = z["row"].astype(int), z["col"].astype(int)
    high, low = daymet.squares("tmax", year, row, col), daymet.squares("tmin", year, row, col)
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
    path = folder / f"heat-tracts-daily-{year}.zip"
    write(path, year, z["tracts"], out)
    print(f"{year}: {len(row):,} squares, {len(z['tracts']):,} tracts, average heat index {out['heat'].mean():.2f}, read in {read - began:.0f} s, done in {time.time() - began:.0f} s, {path.stat().st_size / 1e6:.0f} MB", flush=True)


SOURCES = ["Temperature: Daymet Version 4 R1, https://doi.org/10.3334/ORNLDAAC/2129", "Humidity: gridMET, https://doi.org/10.1002/joc.3413, corrected with airport records from 2010 on", "People and places: 2020 census, U.S. Census Bureau"]
ALSO = ["Thornton MM, Shrestha R, Wei Y, Thornton PE, Kao SC, Wilson BE. Daymet: Daily Surface Weather Data on a 1-km Grid for North America, Version 4 R1. ORNL DAAC; 2022. https://doi.org/10.3334/ORNLDAAC/2129",
        "Abatzoglou JT. Development of gridded surface meteorological data for ecological applications and modelling. Int J Climatol. 2013;33(1):121-131. https://doi.org/10.1002/joc.3413"]
COLUMNS = [("tract", "The Census code of the tract. The first two digits are the state, and the first five the county.", "text with 11 digits", "tracts of the 2020 census"),
           ("date", "The day.", "date", "May 1 to September 30"),
           ("heat_index_f", "The highest heat index of the day: what the air felt like in the shade at its warmest.", "°F", ""),
           ("high_f", "The highest temperature of the day.", "°F", ""),
           ("low_f", "The lowest temperature of the day, which nearly always comes in the early morning.", "°F", ""),
           ("humidity_pct", "The relative humidity at the warmest time of the day, from the average moisture of the day.", "percent", "0 to 100")]


def write(path, year, tracts, out):
    """A zip file with the table of one summer: all days of the first tract, then those of the next one"""
    n = len(tracts)
    code = pa.DictionaryArray.from_arrays(pa.array(np.repeat(np.arange(n, dtype="i4"), SUMMER)), pa.array([str(t) for t in tracts]))
    day = np.tile(np.arange(np.datetime64(f"{year}-05-01"), np.datetime64(f"{year}-10-01")), n)
    tenth = lambda v: pa.array((np.rint(v * 10) / 10).T.ravel())
    table = pa.table({"tract": code, "date": pa.array(day), "heat_index_f": tenth(out["heat"]), "high_f": tenth(out["high"]), "low_f": tenth(out["low"]), "humidity_pct": pa.array(np.rint(out["humidity"]).astype("i2").T.ravel())})
    file, name = io.BytesIO(), f"heat-tracts-daily-{year}.parquet"
    pq.write_table(table, file, compression="zstd", compression_level=12, row_group_size=8000 * SUMMER)
    row = table.slice(n // 2 * SUMMER + 64, 1).to_pylist()[0]
    write_zip(path, {name: ("the data", file.getvalue())}, dictionary(COLUMNS, row), title=f"Daily heat by census tract, {year}", about=[f"The heat index, high, low and humidity of {n:,} census tracts in the lower 48 states and D.C., for every day from May 1 to September 30, {year}."],
              know=["Every value is an average over the people of the tract. It was worked out for squares of 1 km first.", "The temperatures are drawn between weather stations, by distance and height. They do not show how streets, trees or roofs change the heat of a block.",
                    "The tracts are those of 2020, also for earlier years. Connecticut has its eight old counties."],
              sources=SOURCES, path="heat-waves/tracts/", codes=["tract"], also=ALSO,
              how=[f'Python: pd.read_parquet("{name}"), which needs the package pyarrow', f'R: arrow::read_parquet("{name}")', "A spreadsheet cannot open it, because it has 12.7 million rows. The website adds heat to a shorter list, or saves one county."])


def read(path):
    """The other way around: the tracts and {name: days x tracts} in tenths of a degree, or whole percent"""
    with zipfile.ZipFile(path) as z:
        t = pq.read_table(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(".parquet")))))
    tracts = t["tract"].cast(pa.string()).to_numpy()[::SUMMER]
    grid = lambda name, k: np.rint(t[name].to_numpy().reshape(-1, SUMMER).T * k).astype("i2")
    return tracts, {"heat": grid("heat_index_f", 10), "high": grid("high_f", 10), "low": grid("low_f", 10), "humidity": grid("humidity_pct", 1)}


if __name__ == "__main__":
    folder, years = Path(sys.argv[1]), [int(y) for y in sys.argv[2:]]
    for y in years:
        one_year(y, folder)
