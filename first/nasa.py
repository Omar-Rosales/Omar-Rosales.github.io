"""Does the token work, and are NASA's files the same as its tool for single squares?"""
import sys, time
import numpy as np
sys.path.insert(0, "heat-waves/tracts/model")
from daymet import Nasa, fetch, may_first
import pyproj; from daymet import LEFT, PROJECTION, TOP
try:
    n = Nasa(); to = pyproj.Transformer.from_crs("EPSG:4326", PROJECTION, always_xy=True)
    P = [(29.6458, -95.2772), (33.4278, -112.0037), (39.8466, -104.6562), (42.3606, -71.0097)]; x, y = to.transform([p[1] for p in P], [p[0] for p in P]); col, row = np.rint((np.array(x) - LEFT) / 1000).astype(int), np.rint((TOP - np.array(y)) / 1000).astype(int)
    for year in (2020, 2025):
        t = time.time(); v = n.squares("tmax", year, row, col, n=20); print(year, "read in", round(time.time() - t, 1), "s")
        for k, p in enumerate(P):
            text = fetch(f"https://daymet.ornl.gov/single-pixel/api/data?lat={p[0]}&lon={p[1]}&vars=tmax&years={year}").decode(); w = np.array([float(l.split(",")[2]) for l in text.splitlines() if l[:4] == str(year)])[may_first(year):][:20]; print(p, "largest difference", np.abs(v[:, k] / 100 - w).max().round(3)); time.sleep(.5)
except Exception as e: print(type(e).__name__, str(e)[:400])
