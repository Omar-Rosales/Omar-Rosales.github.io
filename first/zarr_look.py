"""How the open copy of Daymet is stored, how fast it comes, and whether its numbers are those of NASA's own tool"""
import io, json, time, urllib.request
import numpy as np
from numcodecs import get_codec
P = "https://planetarycomputer.microsoft.com/api/sas/v1/token/daymet-daily-na"
ROOT = "https://daymeteuwest.blob.core.windows.net/daymet-zarr/daily/na.zarr/"
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "omar-rosales.github.io heat tool"}), timeout=120).read()
key = json.loads(get(P))["token"]
meta = json.loads(get(ROOT + ".zmetadata?" + key))["metadata"]
for k in ("tmax", "tmin", "vp", "time", "x", "y", "lat", "lon"):
    a = meta[k + "/.zarray"]; print(k, {q: a[q] for q in ("shape", "chunks", "dtype", "fill_value", "compressor", "filters")}, {q: v for q, v in meta[k + "/.zattrs"].items() if q in ("units", "calendar", "_FillValue", "scale_factor")})
print(meta[".zattrs"]); print({k: v for k, v in meta.items() if "lambert" in k})
def chunk(name, *at):
    a = meta[name + "/.zarray"]; raw = get(f"{ROOT}{name}/{a.get('dimension_separator', '.').join(map(str, at))}?{key}")
    v = get_codec(a["compressor"]).decode(raw) if a["compressor"] else raw
    for f in reversed(a["filters"] or []): v = get_codec(f).decode(v)
    return np.frombuffer(v, a["dtype"]).reshape(a["chunks"]), len(raw)
x, y = (np.concatenate([chunk(k, i)[0] for i in range(-(-meta[k + "/.zarray"]["shape"][0] // meta[k + "/.zarray"]["chunks"][0]))])[:meta[k + "/.zarray"]["shape"][0]] for k in ("x", "y"))
print("x", x[:3], x[-2:], "y", y[:3], y[-2:], "time chunks", meta["time/.zarray"])
T, H, W = meta["tmax/.zarray"]["chunks"]
import pyproj
to = pyproj.Transformer.from_crs("EPSG:4326", pyproj.CRS.from_proj4("+proj=lcc +lat_1=25 +lat_2=60 +lat_0=42.5 +lon_0=-100 +x_0=0 +y_0=0 +ellps=WGS84 +units=m"), always_xy=True)
points = {"Houston Hobby": (29.6458, -95.2772), "Phoenix": (33.4278, -112.0037), "Denver": (39.8466, -104.6562), "Boston": (42.3606, -71.0097), "Des Moines": (41.5339, -93.6530), "Seattle": (47.4447, -122.3144)}
kept = {}
for name, (lat, lon) in points.items():
    px, py = to.transform(lon, lat); c, r = int(np.rint((px - x[0]) / 1000)), int(np.rint((y[0] - py) / 1000))
    for year in (1980, 1995, 2012, 2019, 2020):
        for var in ("tmax", "tmin"):
            k = (var, (year - 1980) * 365 // T, r // H, c // W); t = time.time()
            if k not in kept: kept.clear(); kept[k], n = chunk(*k); spent = time.time() - t
            mine = kept[k][(year - 1980) * 365 % T:, r % H, c % W][:365]
            text = get(f"https://daymet.ornl.gov/single-pixel/api/data?lat={lat}&lon={lon}&vars={var}&years={year}").decode()
            theirs = np.array([float(l.split(",")[2]) for l in text.splitlines() if l[:4] == str(year)])
            n_ = min(len(mine), len(theirs)); d = mine[:n_] - theirs[:n_]
            print(name, year, var, "days", len(mine), len(theirs), "largest difference", np.round(np.nanmax(abs(d)), 3), "same days", int((abs(d) < .011).sum()), f"| chunk {n / 1e6:.1f} MB in {spent:.1f} s" if var == "tmax" else "")
            time.sleep(.4)
