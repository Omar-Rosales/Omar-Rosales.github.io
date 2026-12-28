"""Fine particles in the air where people live, for every census tract, county and ZIP code, in every year and month since 1998.

    python build.py <folder with blocks-*.npz> <folder for the results> [first year] [last year] [months]

One record goes in: SatPM2.5 V6.GL.03 of the Atmospheric Composition Analysis Group at Washington University in St. Louis
(Shen and others, 2024). It has one picture of North America for every year and every month, in squares of 0.01 degrees, which is
about 1 km. The files are in the Registry of Open Data on AWS, under the license CC BY 4.0.

The value of a place is the average over the people who live in it: every census block counts with its people and has the
concentration of the square that its center lies in.

The run also reads the yearly averages of EPA's monitors and takes the square under each of them, for check.py.
"""
import io
import subprocess
import sys
import time
import zipfile
from pathlib import Path

import h5py
import numpy as np
import pandas as pd

BASE = "https://s3.us-east-1.amazonaws.com/satpmdata/V6GL03/"
EPA = "https://aqs.epa.gov/aqsweb/airdata/annual_conc_by_monitor_{}.zip"
SUMMARY = "RegionSummaries/UnitedStatesPM25-V6GL03-Annual-REGIONAL-1998-2024-wThresFrac.csv"
FIRST, LAST = 1998, 2024
NEAR = 5                      # a block on a square without a value takes the squares around it, up to this many squares away
LEAST = .5                    # a place gets a value when at least this share of its people has one
AGENT = "omar-rosales.github.io air pollution finder"


def fetch(url, to, least=1000):
    """Downloads a file, and tries again when the server is busy"""
    to = Path(to)
    if not str(url).startswith("http"):            # a copy on this computer, for trials
        to.write_bytes(Path(url).read_bytes())
        return to
    for k in range(6):
        subprocess.run(["curl", "-sSL", "--fail", "--retry", "5", "--retry-delay", "10", "-A", AGENT, "-o", str(to), url])
        if to.exists() and to.stat().st_size >= least:
            return to
        print("again:", url.rsplit("/", 1)[-1], flush=True)
        time.sleep(20 * (k + 1))
    raise SystemExit(f"{url} did not come")


def name_of(year, month=0):
    span = f"{year}{month:02d}-{year}{month:02d}" if month else f"{year}01-{year}12"
    return f"CNNPM25/{'Monthly' if month else 'Annual'}/NA/V6GL03.CNNPM25.NA.{span}.nc"


def picture(file):
    """The squares of a file, with rows from south to north and columns from west to east, and where the first square is"""
    with h5py.File(file, "r") as h:
        lat, lon, v = h["lat"][:].astype(float), h["lon"][:].astype(float), h["PM25"][:]
        units = h["PM25"].attrs.get("units", b"")
    units = units.decode() if isinstance(units, bytes) else str(units)
    assert v.shape == (len(lat), len(lon)), (v.shape, len(lat), len(lon))
    assert "ug/m" in units.replace("^", "").replace(" ", ""), units
    if lat[0] > lat[-1]:
        lat, v = lat[::-1], v[::-1]
    step_lat, step_lon = (lat[-1] - lat[0]) / (len(lat) - 1), (lon[-1] - lon[0]) / (len(lon) - 1)
    assert np.abs(np.diff(lat) - step_lat).max() < 1e-3 and np.abs(np.diff(lon) - step_lon).max() < 1e-3 and step_lon > 0
    v = np.ascontiguousarray(v, np.float32)
    v[~((v > 0) & (v < 1e30))] = np.nan        # the sea and the land outside of the record are zero in these files, and air is never without particles
    return v, (round(float(lat[0]), 6), round(float(lon[0]), 6), round(float(step_lat), 8), round(float(step_lon), 8))


def square(lat, lon, geo, shape):
    """Row and column of the square that each point lies in, and whether the picture reaches that far"""
    lat0, lon0, dlat, dlon = geo
    r, c = np.floor((np.asarray(lat, float) - (lat0 - dlat / 2)) / dlat).astype(np.int64), np.floor((np.asarray(lon, float) - (lon0 - dlon / 2)) / dlon).astype(np.int64)
    return r, c, (r >= 0) & (r < shape[0]) & (c >= 0) & (c < shape[1])


def around(v, r, c, most=NEAR):
    """For squares without a value: the average of the squares around them that have one, from the closest ring that has any"""
    out, left = np.full(len(r), np.nan, np.float32), np.arange(len(r))
    for k in range(1, most + 1):
        if not len(left):
            break
        span = np.arange(-k, k + 1)
        rows = np.clip(r[left][:, None, None] + span[None, :, None], 0, v.shape[0] - 1)
        cols = np.clip(c[left][:, None, None] + span[None, None, :], 0, v.shape[1] - 1)
        w = v[rows, cols].reshape(len(left), -1).astype(float)
        n = (~np.isnan(w)).sum(1)
        with np.errstate(invalid="ignore", divide="ignore"):
            m = np.nansum(w, 1) / n
        out[left[n > 0]] = m[n > 0]
        left = left[n == 0]
    return out


def at(v, geo, lat, lon, kept=None):
    """The value under every point. Points on a square without a value take the squares around them"""
    r, c, inside = kept if kept is not None else square(lat, lon, geo, v.shape)
    out = np.full(len(r), np.nan, np.float32)
    out[inside] = v[r[inside], c[inside]]
    gap = np.flatnonzero(inside & np.isnan(out))
    if len(gap):
        out[gap] = around(v, r[gap], c[gap])
    return out, len(gap)


class Places:
    """The blocks of one census and what they add up to"""
    def __init__(self, file):
        z = np.load(file)
        self.lat, self.lon, self.people = z["lat"].astype(float), z["lon"].astype(float), z["people"].astype(float)
        self.groups = {"tract": (z["tract"], z["tracts"])}
        county, counties = np.unique(np.array([t[:5] for t in z["tracts"]]), return_inverse=True)
        self.groups["county"] = (counties[z["tract"]], county)
        state, states = np.unique(np.array([t[:2] for t in z["tracts"]]), return_inverse=True)
        self.groups["state"] = (states[z["tract"]], state)
        if "zip" in z.files:
            self.groups["zip"] = (z["zip"], z["zips"])
        self.kept, self.total = {}, {k: np.bincount(g[g >= 0], self.people[g >= 0], len(names)) for k, (g, names) in self.groups.items()}

    def sample(self, v, geo):
        key = (geo, v.shape)
        if key not in self.kept:
            self.kept[key] = square(self.lat, self.lon, geo, v.shape)
            print(f"   blocks outside the picture: {(~self.kept[key][2]).sum():,} with {self.people[~self.kept[key][2]].sum():,.0f} people", flush=True)
        return at(v, geo, None, None, self.kept[key])

    def mean(self, v, level):
        group, names = self.groups[level]
        use = ~np.isnan(v) & (group >= 0)
        n = np.bincount(group[use], self.people[use], len(names))
        with np.errstate(invalid="ignore", divide="ignore"):
            m = np.bincount(group[use], self.people[use] * v[use], len(names)) / n
            m[n / self.total[level] < LEAST] = np.nan
        return m.astype(np.float32)


def monitors(year, folder):
    """The yearly average of every regulatory monitor of fine particles: one row for each site"""
    raw = fetch(EPA.format(year), Path(folder) / f"monitors-{year}.zip")
    with zipfile.ZipFile(raw) as z:
        d = pd.read_csv(io.BytesIO(z.read(z.namelist()[0])), dtype={"State Code": str, "County Code": str, "Site Num": str}, low_memory=False)
    d = d[(d["Parameter Code"] == 88101) & d["Sample Duration"].isin(["24 HOUR", "24-HR BLK AVG"]) & d["Pollutant Standard"].fillna("").str.contains("Annual")]
    if year in (FIRST + 1, 2012, LAST):
        print("   monitors", year, d["Pollutant Standard"].value_counts().to_dict(), d["Event Type"].value_counts().to_dict(), d["Completeness Indicator"].value_counts().to_dict(), flush=True)
    # The same numbers are listed once for each standard and each way to treat days with events. One row for each instrument is kept:
    # the newest standard, with all days in it
    newest = d["Pollutant Standard"].str.extract(r"(\d{4})")[0].astype(float)
    events = d["Event Type"].map({"Events Included": 0, "No Events": 1}).fillna(9)
    d = d.assign(newest=newest, events=events)[events < 9].sort_values(["newest", "events"], ascending=[False, True])
    d = d.drop_duplicates(["State Code", "County Code", "Site Num", "POC"])
    d = d[(d["Completeness Indicator"] == "Y") & (d["Observation Percent"] >= 75)]
    d["site"] = d["State Code"] + d["County Code"] + d["Site Num"]
    g = d.groupby("site")
    return pd.DataFrame({"site": g.size().index, "year": year, "lat": g["Latitude"].mean().to_numpy(), "lon": g["Longitude"].mean().to_numpy(), "monitor": g["Arithmetic Mean"].mean().to_numpy(),
                         "instruments": g.size().to_numpy(), "days": g["Valid Day Count"].max().to_numpy()})


def main(blocks, folder, first=FIRST, last=LAST, months=False):
    folder, began = Path(folder), time.time()
    folder.mkdir(parents=True, exist_ok=True)
    places = {c: Places(Path(blocks) / f"blocks-{c}.npz") for c in (2000, 2010, 2020)}
    print({c: {k: len(v[1]) for k, v in p.groups.items()} for c, p in places.items()}, flush=True)
    fetch(BASE + SUMMARY, folder / "states-by-the-authors.csv")
    years = list(range(int(first), int(last) + 1))
    out = {(c, k): {} for c, p in places.items() for k in p.groups}
    sites, geo0 = [], None
    for y in years:
        for m in ([0] + list(range(1, 13)) if months else [0]):
            file = fetch(BASE + name_of(y, m), folder / "now.nc", 1e6)
            v, geo = picture(file)
            if geo0 is None:
                geo0 = geo
                with h5py.File(file, "r") as h:
                    raw = h["PM25"][:]
                print("the picture:", v.shape, "first square at", geo[:2], "steps", geo[2:], f"squares that are exactly zero {(raw == 0).mean():.2%}, below zero {(raw < 0).mean():.4%}, above zero and below 0.5 {((raw > 0) & (raw < .5)).mean():.4%},",
                      f"from 0.5 to 1 {((raw >= .5) & (raw < 1)).mean():.3%}, not a number {np.isnan(raw).mean():.3%}, smallest above zero {raw[raw > 0].min():.4f}", flush=True)
                del raw
            assert geo == geo0, (geo, geo0)
            for c, p in places.items():
                b, gaps = p.sample(v, geo)
                for k in p.groups:
                    out[c, k][y, m] = p.mean(b, k)
                if m == 0 and (c == 2020 or y == years[0]):
                    good = ~np.isnan(b)
                    r, cc, inside = p.kept[geo, v.shape]
                    empty = inside.copy()
                    empty[inside] = np.isnan(v[r[inside], cc[inside]])
                    print(y, f"census {c}: average over all people {np.average(b[good], weights=p.people[good]):.2f}, blocks on a square without a value {gaps:,} with {p.people[empty].sum():,.0f} people,",
                          f"people without a value after looking around {p.people[~good].sum():,.0f}, highest block {np.nanmax(b):.1f}, lowest {np.nanmin(b):.2f}, {time.time() - began:.0f} s", flush=True)
            if m == 0:
                s = monitors(y, folder)
                s["grid"], _ = at(v, geo, s.lat.to_numpy(), s.lon.to_numpy())
                sites.append(s)
            del v
    if months:                   # is the picture of a year the average of its twelve months?
        v = out[2020, "county"]
        for y in years:
            mean = np.mean([v[y, m] for m in range(1, 13)], 0)
            days = np.array([31, 29 if y % 4 == 0 else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
            by_days = np.sum([v[y, m] * days[m - 1] for m in range(1, 13)], 0) / days.sum()
            print(y, f"year against the average of its months, by county: largest difference {np.nanmax(np.abs(v[y, 0] - mean)):.3f}, with months weighted by their days {np.nanmax(np.abs(v[y, 0] - by_days)):.3f}", flush=True)
    for (c, k), v in out.items():
        g, names = places[c].groups[k]
        more = {"months": np.stack([np.stack([v[y, m] for m in range(1, 13)], 1) for y in years], 1)} if months else {}
        np.savez_compressed(folder / f"pm-{k}-{c}.npz", ids=names, people=places[c].total[k].astype(np.int64), years=np.array(years, np.int16), year=np.stack([v[y, 0] for y in years], 1), **more)
    pd.concat(sites).round({"lat": 6, "lon": 6, "monitor": 4, "grid": 3}).to_csv(folder / "monitors.csv", index=False)
    (folder / "now.nc").unlink()
    for f in folder.glob("monitors-*.zip"):
        f.unlink()
    print("done", f"{time.time() - began:.0f} s")


if __name__ == "__main__":
    a = sys.argv[1:]
    main(a[0], a[1], *(a[2:4] if len(a) > 3 else ()), months=len(a) > 4 and a[4] == "months")
