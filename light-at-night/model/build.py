"""How bright the nights are where people live, for every census tract, county and ZIP code and every year since 1992.

python build.py <folder with blocks-*.npz> <folder for the results>

Two records go in, both with yearly pictures of the whole Earth:
long  1992 to 2025, 1 km. Older and newer satellites brought to one scale by Chiovelli and others (Zenodo 20558766).
watt  2012 to 2024, 500 m. What the newer satellites measured, in nanowatts per square centimeter and steradian (VIIRS
      Nighttime Lights V2.1 of the Earth Observation Group, as shared in Zenodo 7750174, where the values are times ten).

The value of a place is the average over the people who live in it: every census block counts with its people and has the
light of the pixel that its center lies in.
"""
import subprocess
import sys
import time
import zipfile
from pathlib import Path

import numpy as np
import rasterio
import requests
from rasterio.windows import Window

REGIONS = [(-125.5, 24, -66, 50), (-180, 50.5, -129, 72), (-161, 18.5, -154, 23), (171, 50.5, 180, 54)]
web = requests.Session()
web.headers.update({"User-Agent": "omar-rosales.github.io light at night", "Accept": "application/json"})


def files(record):
    for k in range(20):
        a = web.get(f"https://zenodo.org/api/records/{record}", timeout=60)
        if a.ok and "json" in a.headers.get("content-type", ""):
            return a.json()["id"], {f["key"]: f["size"] for f in a.json()["files"]}       # a newer version has a number of its own
        print("Zenodo is busy", a.status_code, flush=True)
        time.sleep(30)
    raise SystemExit("Zenodo does not answer")


def get(record, name, size, to):
    for k in range(8):
        subprocess.run(["curl", "-sSL", "-C", "-", "--retry", "5", "--retry-delay", "20", "-A", "omar-rosales.github.io light at night", "-o", str(to), f"https://zenodo.org/records/{record}/files/{name}?download=1"])
        if to.exists() and to.stat().st_size == size:
            return to
        print("again:", name, to.stat().st_size if to.exists() else 0, "of", size, flush=True)
        if to.exists() and to.stat().st_size > size:
            to.unlink()
        time.sleep(30)
    raise SystemExit(f"{name} did not come")


class Places:
    """The blocks of one census and what they add up to"""
    def __init__(self, file):
        z = np.load(file)
        self.lat, self.lon, self.people = z["lat"].astype(float), z["lon"].astype(float), z["people"].astype(float)
        self.groups = {"tract": (z["tract"], z["tracts"])}
        county, counties = np.unique(np.array([t[:5] for t in z["tracts"]]), return_inverse=True)
        self.groups["county"] = (counties[z["tract"]], county)
        if "zip" in z.files:
            self.groups["zip"] = (z["zip"], z["zips"])
        self.where = {}

    def sample(self, d):
        """The value of a picture at every block"""
        key, out = (d.width, d.height, d.transform[2], d.transform[5]), np.full(len(self.lat), np.nan, np.float32)
        if key not in self.where:
            col, row = np.floor((self.lon - d.transform[2]) / d.transform[0]).astype(int), np.floor((self.lat - d.transform[5]) / d.transform[4]).astype(int)
            parts = []
            for a, b, c, e in REGIONS:
                i = np.flatnonzero((self.lon >= a) & (self.lon < c) & (self.lat >= b) & (self.lat < e))
                if len(i):
                    c0, r0 = max(0, col[i].min() - 1), max(0, row[i].min() - 1)
                    w = Window(c0, r0, min(d.width, col[i].max() + 2) - c0, min(d.height, row[i].max() + 2) - r0)
                    parts.append((i, w, row[i] - r0, np.minimum(col[i] - c0, w.width - 1)))
            self.where[key] = parts
            print("blocks outside the windows:", len(self.lat) - sum(len(p[0]) for p in parts))
        for i, w, r, c in self.where[key]:
            v = d.read(1, window=w).astype(np.float32)
            if d.nodata is not None:
                v[v == np.float32(d.nodata)] = np.nan
            out[i] = v[r, c]
        return out

    def mean(self, v, level):
        group, names = self.groups[level]
        use = ~np.isnan(v) & (group >= 0)
        n = np.bincount(group[use], self.people[use], len(names))
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.bincount(group[use], self.people[use] * v[use], len(names)) / n


def main(blocks, folder):
    folder, began = Path(folder), time.time()
    folder.mkdir(parents=True, exist_ok=True)
    places = {c: Places(Path(blocks) / f"blocks-{c}.npz") for c in (2000, 2010, 2020)}
    print({c: {k: len(v[1]) for k, v in p.groups.items()} for c, p in places.items()}, flush=True)
    (record, sizes), name = files("20558766"), "bloomtopcode_fix.zip"
    big = get(record, name, sizes[name], Path(name))
    with zipfile.ZipFile(big) as z:
        z.extractall("long")
    long = {int("".join(ch for ch in p.name if ch.isdigit())[:4]): p for p in sorted(Path("long").rglob("*.tif"))}
    print("long record", list(long)[0], "to", list(long)[-1], len(long), f"{time.time() - began:.0f} s", flush=True)
    record, sizes = files("7750174")
    print("measured record is version", record)
    watt = {}
    for y in range(2012, 2025):
        name = next(n for n in sizes if n.startswith(f"nightlights.average_viirs.v21_m_500m_s_{y}0101_"))
        watt[y] = get(record, name, sizes[name], Path(f"watt-{y}.tif"))
    print("measured record", list(watt), f"{time.time() - began:.0f} s", flush=True)
    out = {(c, k): {} for c, p in places.items() for k in p.groups}
    for kind, record in (("long", long), ("watt", watt)):
        for y, file in record.items():
            with rasterio.open(file) as d:
                if y in (2012, 2024):
                    print(kind, y, d.width, d.height, d.res, d.dtypes, d.nodata, d.bounds, d.profile.get("compress"))
                for c, p in places.items():
                    v = p.sample(d) / (10 if kind == "watt" else 1)
                    for k in p.groups:
                        out[c, k][kind, y] = p.mean(v, k).astype(np.float32)
                    if c == 2020:
                        good = ~np.isnan(v)
                        order = np.argsort(v[good])
                        share = np.cumsum(p.people[good][order]) / p.people[good].sum()
                        print(kind, y, "people in the dark", f"{p.people[good & (v == 0)].sum() / p.people.sum():.3%}", "without a value", f"{p.people[~good].sum():,.0f}", "quarters", [round(float(v[good][order][np.searchsorted(share, q)]), 2) for q in (.1, .25, .5, .75, .9, .99)], f"mean {np.average(v[good], weights=p.people[good]):.2f}", f"{time.time() - began:.0f} s", flush=True)
    for (c, k), v in out.items():
        years = {kind: [y for q, y in v if q == kind] for kind in ("long", "watt")}
        np.savez_compressed(folder / f"light-{k}-{c}.npz", ids=places[c].groups[k][1], people=np.bincount(places[c].groups[k][0][places[c].groups[k][0] >= 0], places[c].people[places[c].groups[k][0] >= 0], len(places[c].groups[k][1])).astype(np.int32),
                            **{f"{kind}_years": np.array(ys, np.int16) for kind, ys in years.items()}, **{kind: np.stack([v[kind, y] for y in ys], 1) for kind, ys in years.items()})
    print("done", f"{time.time() - began:.0f} s")


if __name__ == "__main__":
    main(*sys.argv[1:3])
