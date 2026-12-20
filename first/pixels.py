"""Daymet at the airports from NASA's tool for single squares: one question for each airport, with a pause in between"""
import sys, time
from pathlib import Path
import numpy as np, pandas as pd
sys.path.insert(0, "heat-waves/tracts/model")
from daymet import fetch
airports = pd.read_csv("heat-waves/model/places/airports.csv"); out, info = [], []
for a in airports.itertuples():
    text = fetch(f"https://daymet.ornl.gov/single-pixel/api/data?lat={a.lat}&lon={a.lon}&vars=tmax,tmin,vp&start=1980-01-01&end=2025-12-31").decode()
    lines = text.splitlines(); k = next(i for i, l in enumerate(lines) if l.startswith("year,"))
    v = np.array([l.split(",") for l in lines[k + 1:] if l], float); info.append((a.station, next(l for l in lines if "Elevation" in l), len(v)))
    out.append(np.rint(v[:, 2:] * [100, 100, 1]).astype("i2")); time.sleep(1)
print(info[:3], {i[2] for i in info}, len(info)); print(lines[:k + 2])
np.savez_compressed("first/out/daymet_airports.npz", values=np.stack(out), days=v[:, :2].astype("i2"), stations=airports.station.values.astype("U5"))
pd.DataFrame(info, columns=["station", "elevation", "days"]).to_csv("first/out/daymet_airports.csv", index=False)
