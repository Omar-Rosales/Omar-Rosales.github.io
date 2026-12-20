"""Some small tracts by hand: the squares around their blocks, asked one by one from NASA's tool for single squares, against the daily files"""
import io, sys, time, zipfile
from pathlib import Path
import numpy as np, pandas as pd, pyproj
sys.path.insert(0, "heat-waves/tracts/model")
import days
from daymet import LEFT, PROJECTION, TOP, fetch, may_first
f = Path(sys.argv[1]); z = dict(np.load(f / "heat-tracts-squares.npz")); n = np.bincount(z["pair_tract"]); rng = np.random.default_rng(11); pick = rng.choice(np.flatnonzero(n <= 3), 12, replace=False)
back = pyproj.Transformer.from_crs(PROJECTION, "EPSG:4326", always_xy=True); worst, years = 0, [int(y) for y in sys.argv[2:]] or [1987, 2016]
for q, year in enumerate(years):
    tracts, v = days.read(f / f"heat-tracts-daily-{year}.zip")
    for t in np.array_split(pick, len(years))[q]:
        total = 0
        for k in np.flatnonzero(z["pair_tract"] == t):
            s = z["pair_square"][k]; lon, lat = back.transform(LEFT + z["col"][s] * 1000., TOP - z["row"][s] * 1000.)
            text = fetch(f"https://daymet.ornl.gov/single-pixel/api/data?lat={lat:.5f}&lon={lon:.5f}&vars=tmax,tmin&years={year}").decode(); rows = np.array([l.split(",")[2:4] for l in text.splitlines() if l[:4] == str(year)], float); time.sleep(1)
            total = total + rows[may_first(year):may_first(year) + 153] * z["pair_share"][k]
        high, low = (total * 1.8 + 32).T; d = abs(high - v["high"][:, t] / 10).max(), abs(low - v["low"][:, t] / 10).max(); worst = max(worst, *d)
        print(year, tracts[t], n[t], "squares; largest difference in °F: high %.3f, low %.3f" % d, flush=True)
print("largest of all: %.3f °F" % worst)
