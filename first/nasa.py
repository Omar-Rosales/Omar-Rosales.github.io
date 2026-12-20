"""Are NASA's files, read piece by piece, the same as NASA's own tool for single squares? Every day of six summers, high and low, at eight places"""
import sys, time
import h5py, numpy as np, pyproj
sys.path.insert(0, "heat-waves/tracts/model")
from daymet import LEFT, PROJECTION, SUMMER, TOP, Nasa, Remote, fetch, may_first
n = Nasa(); to = pyproj.Transformer.from_crs("EPSG:4326", PROJECTION, always_xy=True)
P = {"Houston Hobby": (29.6458, -95.2772), "Phoenix": (33.4278, -112.0037), "Denver": (39.8466, -104.6562), "Boston": (42.3606, -71.0097), "Seattle": (47.4447, -122.3144), "Miami": (25.7906, -80.3164), "Golden": (39.7555, -105.2211), "Minneapolis": (44.8831, -93.2289)}
x, y = to.transform([p[1] for p in P.values()], [p[0] for p in P.values()]); col, row = np.rint((np.array(x) - LEFT) / 1000).astype(int), np.rint((TOP - np.array(y)) / 1000).astype(int)
for year in range(2020, 2026):
    for var in ("tmax", "tmin"):
        t = time.time(); file = n.base.format(var, year); size = n.size(file)
        with h5py.File(Remote(lambda a, b: n.bytes(file, a, b), size), "r") as f: shape = f[var].chunks
        v = n.squares(var, year, row, col); took = time.time() - t; worst = []
        for k, p in enumerate(P.values()):
            text = fetch(f"https://daymet.ornl.gov/single-pixel/api/data?lat={p[0]}&lon={p[1]}&vars={var}&years={year}").decode(); w = np.array([float(l.split(",")[2]) for l in text.splitlines() if l[:4] == str(year)])[may_first(year):][:SUMMER]; worst.append(np.abs(v[:, k] / 100 - w).max()); time.sleep(.4)
        print(year, var, f"{size / 1e9:.1f} GB, pieces of {shape}, read in {took:.0f} s, largest difference {max(worst):.3f} °C, average {v.mean() / 100:.2f}", flush=True)
