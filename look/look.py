import json, subprocess, time, zipfile, requests, rasterio, numpy as np
from rasterio.windows import from_bounds
CITIES = {"Houston": (-95.37, 29.76), "Denver": (-104.99, 39.74), "Aurora": (-104.83, 39.73), "Manhattan": (-73.98, 40.75), "Las Vegas Strip": (-115.17, 36.115), "Nucla, dark": (-108.55, 38.27), "Big Bend, dark": (-103.2, 29.25), "Fort Worth": (-97.33, 32.75), "suburb Katy": (-95.82, 29.79)}
def get(url, to):
    t = time.time(); subprocess.run(["curl", "-sSL", "--retry", "5", "-o", to, url], check=True); print(to, f"{time.time() - t:.0f} s", flush=True)
for rec in ("20558766", "7750174"):
    r = requests.get(f"https://zenodo.org/api/records/{rec}", timeout=60).json(); m = r["metadata"]
    print(rec, m["title"], m.get("license"), m.get("version")); [print("  ", f["key"], round(f["size"] / 1e6, 1), "MB") for f in r["files"]]
for name in ("bloomtopcode_fix", "topcode_fix"):
    get(f"https://zenodo.org/api/records/20558766/files/{name}.zip/content", name + ".zip")
    z = zipfile.ZipFile(name + ".zip"); names = z.namelist(); print(len(names), names[:6], names[-3:])
    tifs = sorted(n for n in names if n.lower().endswith((".tif", ".tiff")))
    for n in [tifs[0], *[t for t in tifs if any(str(y) in t for y in (2000, 2012, 2013, 2014, 2020, 2025))]]:
        z.extract(n, "x")
        with rasterio.open("x/" + n) as d:
            print(n, d.width, d.height, d.res, d.dtypes, d.nodata, d.crs, d.bounds, d.tags(), flush=True)
            for c, (x, y) in CITIES.items(): print("   ", c, [round(float(v[0]), 2) for v in d.sample([(x, y), (x + .02, y)])], end=";")
            w = d.read(1, window=from_bounds(-125, 24, -66, 50, d.transform)); print("\n    U.S. window", w.shape, "min", np.nanmin(w), "max", np.nanmax(w), "mean", np.nanmean(w), "share zero", (w == 0).mean())
    for n in names:
        if n.lower().endswith((".txt", ".md", ".pdf")): print(n, z.read(n)[:1500])
