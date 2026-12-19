"""The middle of the people of every census tract (2000, 2010, 2020) and ZIP code area, from the census blocks.
python origins.py <folder with blocks-*.npz> <centers.csv> <folder for the results> -> origins.csv, places.csv"""
import sys
from pathlib import Path
import numpy as np, pandas as pd

blocks, centers, out = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
parts = []
for c in (2000, 2010, 2020):
    z = np.load(blocks / f"blocks-{c}.npz", allow_pickle=True)
    for kind, at, names in [(f"tract-{c}", z["tract"], z["tracts"])] + ([("zip", z["zip"], z["zips"])] if c == 2020 else []):
        ok, w = at >= 0, z["people"].astype(float)
        total = np.bincount(at[ok], w[ok], len(names))
        mid = lambda v: np.bincount(at[ok], w[ok] * v[ok].astype(float), len(names)) / total
        parts.append(pd.DataFrame({"kind": kind, "id": names, "people": total.astype(int), "lat": mid(z["lat"]).round(5), "lon": mid(z["lon"]).round(5)}))
d = pd.concat(parts, ignore_index=True)
d = d[d.people > 0]
d.to_csv(out / "origins.csv", index=False)
print(d.groupby("kind").agg(places=("id", "size"), people=("people", "sum")).to_string())
p = pd.read_csv(centers, dtype=str).drop_duplicates(["lat", "lon"])[["lat", "lon", "name", "city", "state"]]
p["name"] = p.name.str.replace(",", "")
p.to_csv(out / "places.csv", index=False)
print(len(p), "places of cancer centers")
