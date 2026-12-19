"""Makes the small outlines of the census tracts that the map on the page draws, and the list of county names.

    python shapes.py            needs Node, for mapshaper

Every census has its own tracts: 2000 for the first release, 2010 for the next ten, 2020 for the newest ones. Connecticut
gave its tracts the codes of its new planning regions in 2022, so it has one more file.
"""
import concurrent.futures as cf
import gzip
import json
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import pyogrio.raw

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "model"))
import acs

GEO = "https://www2.census.gov/geo/tiger/"
OUT = Path(__file__).resolve().parent.parent / "data"
FIPS = ("01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 "
        "44 45 46 47 48 49 50 51 53 54 55 56 72").split()
KINDS = {"05": "Census Area", "06": "County", "08": "city", "25": "city"}                  # for the few counties that are gone
FILES = {"2000": "PREVGENZ/tr/tr00shp/tr{}_d00_shp.zip", "2010": "GENZ2019/shp/cb_2019_{}_tract_500k.zip",
         "2020": "GENZ2020/shp/cb_2020_{}_tract_500k.zip", "2022": "GENZ2022/shp/cb_2022_{}_tract_500k.zip"}


def unpack(url, folder):
    raw = acs.need(GEO + url)
    path = Path(folder) / "file.zip"
    path.write_bytes(raw)
    with zipfile.ZipFile(path) as z:
        z.extractall(folder)
    return next(Path(folder).rglob("*.shp"))


def tracts(job):
    """One state: the outlines, simplified to about 30 meters, as TopoJSON with the code of each tract"""
    census, state = job
    with tempfile.TemporaryDirectory() as folder:
        shp = unpack(FILES[census].format(state), folder)
        code = 'id = STATE + COUNTY + (TRACT || "").trim().padEnd(6, "0")' if census == "2000" else "id = GEOID"
        out = Path(folder) / "out.json"
        subprocess.run(["npx", "-y", "mapshaper@0.8.23", str(shp), "-each", code, "-dissolve2", "id", "-simplify", "weighted", "interval=30", "keep-shapes",
                        "-rename-layers", "tracts", "-o", str(out), "format=topojson", "id-field=id", f"quantization={2_000_000 if state == '02' else 200_000}"],
                       check=True, capture_output=True, text=True)
        t = json.loads(out.read_text())
    shapes = [{"i": g["id"][2:], "t": g["type"] == "MultiPolygon", "a": g["arcs"]} for g in t["objects"]["tracts"]["geometries"] if g.get("arcs")]
    small = {"k": t["transform"], "arcs": [[v for p in a for v in p] for a in t["arcs"]], "shapes": shapes}
    raw = gzip.compress(json.dumps(small, separators=(",", ":")).encode(), 9, mtime=0)
    path = OUT / f"shapes/{census}/{state}.gz"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)
    return census, state, len(shapes), len(raw)


def names():
    """Every county that any release has, with the state that it is in"""
    found = {}
    for url, label in (("GENZ2024/shp/cb_2024_us_county_500k.zip", "NAMELSAD"), ("GENZ2020/shp/cb_2020_us_county_500k.zip", "NAMELSAD"),
                       ("GENZ2013/cb_2013_us_county_500k.zip", None), ("GENZ2010/gz_2010_us_050_00_500k.zip", None), ("PREVGENZ/co/co00shp/co99_d00_shp.zip", None)):
        with tempfile.TemporaryDirectory() as folder:
            meta, _, _, columns = pyogrio.raw.read(unpack(url, folder), read_geometry=False)
        f = dict(zip((x.upper() for x in meta["fields"]), columns))
        ids = f["GEOID"] if "GEOID" in f else [x.split("US")[1] for x in f["GEO_ID"]] if "GEO_ID" in f else [a + b for a, b in zip(f["STATE"], f["COUNTY"])]
        for k, i in enumerate(ids):
            if i not in found and f["NAME"][k]:
                found[i] = f[label][k] if label else f"{f['NAME'][k]} {KINDS[f['LSAD'][k]]}"
    OUT.mkdir(exist_ok=True)
    (OUT / "names.json").write_text(json.dumps(dict(sorted(found.items())), ensure_ascii=False, separators=(",", ":")) + "\n")
    print(len(found), "counties")


if __name__ == "__main__":
    names()
    jobs = [(c, s) for c in ("2000", "2010", "2020") for s in FIPS] + [("2022", "09")]
    subprocess.run(["npx", "-y", "mapshaper@0.8.23", "-v"], check=True)
    with cf.ThreadPoolExecutor(4) as pool:
        total = {}
        for census, state, n, size in pool.map(tracts, jobs):
            a = total.setdefault(census, [0, 0, 0])
            a[0] += n; a[1] += size; a[2] = max(a[2], size)
    for c, (n, size, most) in total.items():
        print(c, f"{n:,} tracts, {size / 1e6:.1f} MB, the largest file {most / 1e3:.0f} KB")
