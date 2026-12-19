import os, time, requests, rasterio, numpy as np
from rasterio.windows import from_bounds
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS="", GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="5")
CITIES = {"Houston": (-95.37, 29.76), "Denver": (-104.99, 39.74), "Aurora": (-104.83, 39.73), "Manhattan": (-73.98, 40.75), "Las Vegas Strip": (-115.17, 36.115), "Nucla, dark": (-108.55, 38.27), "Big Bend, dark": (-103.2, 29.25), "Fort Worth": (-97.33, 32.75), "suburb Katy": (-95.82, 29.79)}
def record(rec):
    for k in range(12):
        a = requests.get(f"https://zenodo.org/api/records/{rec}", timeout=60, headers={"User-Agent": "omar-rosales.github.io light at night", "Accept": "application/json"})
        if a.ok and "json" in a.headers.get("content-type", ""): return a.json()
        print(rec, a.status_code, a.headers.get("content-type"), a.text[:200].replace("\n", " "), flush=True); time.sleep(40)
for rec in ("20558766", "7750174"):
    r = record(rec); m = r["metadata"]
    print(rec, m["title"], m.get("license"), m.get("version"), m.get("publication_date"), r.get("doi")); print(m.get("description", "")[:3000])
    for f in r["files"]: print("  ", f["key"], round(f["size"] / 1e6, 1), "MB")
files = [f for f in r["files"] if f["key"].lower().endswith((".tif", ".tiff"))]
for f in files[:1] + files[-1:]:
    url = f"/vsicurl/https://zenodo.org/api/records/7750174/files/{f['key']}/content"
    try:
        with rasterio.open(url) as d:
            print(f["key"], d.width, d.height, d.res, d.dtypes, d.nodata, d.crs, d.bounds, d.profile.get("tiled"), d.profile.get("compress"), d.tags())
            for c, (x, y) in CITIES.items(): print("   ", c, [round(float(v[0]), 2) for v in d.sample([(x, y), (x + .02, y)])], end=";")
    except Exception as e: print(f["key"], "did not open:", e)
