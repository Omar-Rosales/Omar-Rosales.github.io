"""Drive times from where people live to cancer care, with OSRM on the main roads that roads.sh prepared.
python drive/times.py <folder with blocks-*.npz> <folder for the results>
Origins: the middle of the people of every census tract (2000, 2010, 2020) and ZIP code area. Needs OSRM on port 5000."""
import json, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, pandas as pd, requests
from scipy.spatial import cKDTree

blocks, out = Path(sys.argv[1]), Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
THREADS, t0 = 4, time.time()
web = requests.Session(); web.mount("http://", requests.adapters.HTTPAdapter(pool_maxsize=THREADS * 2))
say = lambda *a: print(*a, f"({time.time() - t0:.0f} s)", flush=True)


def origins():
    parts = []
    for c in (2000, 2010, 2020):
        z = np.load(blocks / f"blocks-{c}.npz", allow_pickle=True)
        for kind, at, names in [(f"tract-{c}", z["tract"], z["tracts"])] + ([("zip", z["zip"], z["zips"])] if c == 2020 else []):
            ok, w = at >= 0, z["people"].astype(float)
            total = np.bincount(at[ok], w[ok], len(names))
            mid = lambda v: np.bincount(at[ok], w[ok] * v[ok].astype(float), len(names)) / total
            parts.append(pd.DataFrame({"kind": kind, "id": names, "people": total.astype(int), "lat": mid(z["lat"]), "lon": mid(z["lon"])}))
    d = pd.concat(parts, ignore_index=True)
    return d[d.people > 0].reset_index(drop=True)


def table(a, b):
    """Minutes and miles from every place of a to every place of b (latitude, longitude), and how far the places are from a road"""
    n, m = len(a), len(b)
    where = ";".join(f"{lon:.5f},{lat:.5f}" for lat, lon in np.vstack([a, b]))
    url = f"http://127.0.0.1:5000/table/v1/driving/{where}"
    for k in range(5):
        try:
            r = web.get(url, params={"annotations": "duration,distance", "sources": ";".join(map(str, range(n))), "destinations": ";".join(map(str, range(n, n + m)))}, timeout=1800)
            r.raise_for_status(); r = r.json()
            f = lambda k, by: np.array([[np.nan if v is None else v for v in row] for row in r[k]], np.float32) / by
            return f("durations", 60), f("distances", 1609.344), np.array([s["distance"] for s in r["sources"]]), np.array([s["distance"] for s in r["destinations"]])
        except Exception as error:
            say("again", type(error).__name__, str(error)[:120]); time.sleep(5 * (k + 1))
    raise RuntimeError("OSRM does not answer")


o = origins(); say(f"{len(o):,} origins", o.groupby("kind").agg(n=("id", "size"), people=("people", "sum")).to_dict("index"))
here = o[["lat", "lon"]].to_numpy()
# Neighbors next to each other, so that each request stays in one region
order = np.lexsort((np.floor(here[:, 1] * 2), np.floor(here[:, 0])))

# 1. Every NCI center
c = pd.read_csv("drive/centers-found.csv", dtype=str); c["lat"], c["lon"] = c.lat.astype(float), c.lon.astype(float)
place = c.drop_duplicates(["lat", "lon"])[["name", "city", "state", "lat", "lon"]].reset_index(drop=True)
assert place.lat.notna().all(), place[place.lat.isna()]
there = place[["lat", "lon"]].to_numpy()
minutes, miles, snap = np.full((len(o), len(place)), np.nan, np.float32), np.full((len(o), len(place)), np.nan, np.float32), np.full(len(o), np.nan)
def one(rows):
    d, m, s, e = table(here[rows], there); minutes[rows], miles[rows], snap[rows] = d, m, s; return e
size = 1000
with ThreadPoolExecutor(THREADS) as pool:
    for k, e in enumerate(pool.map(one, [order[i:i + size] for i in range(0, len(o), size)])):
        if k % 20 == 0: say("NCI", k * size)
say("centers from a road, m", np.round(e).astype(int).tolist()); say("origins from a road, m", np.nanpercentile(snap, [50, 90, 99, 100]).round())
place.to_csv(out / "places-nci.csv", index=False); o.assign(road_m=snap.round(1)).to_csv(out / "origins.csv.gz", index=False)
np.savez_compressed(out / "nci.npz", minutes=np.where(np.isnan(minutes), 65535, np.rint(minutes * 10)).clip(0, 65535).astype(np.uint16), miles=np.where(np.isnan(miles), 65535, np.rint(miles * 10)).clip(0, 65535).astype(np.uint16))
say("NCI saved")

# 2. Hospitals with radiation therapy: the nearest by road in every year, out of the ten nearest by air of each year
file = Path("drive/hospitals.csv.gz")
if file.exists():
    h = pd.read_csv(file, dtype={"number": str}); years = sorted(h.year.unique())
    spot = h.drop_duplicates(["lat", "lon"])[["lat", "lon"]].reset_index(drop=True); spot["at"] = range(len(spot))
    h = h.merge(spot, on=["lat", "lon"]); spots = spot[["lat", "lon"]].to_numpy(); say(f"{len(spot):,} places of hospitals, {years[0]} to {years[-1]}")
    globe = lambda p: np.column_stack([np.cos(np.radians(p[:, 0])) * np.cos(np.radians(p[:, 1])), np.cos(np.radians(p[:, 0])) * np.sin(np.radians(p[:, 1])), np.sin(np.radians(p[:, 0]))])
    xyz, live = globe(here), {y: np.sort(h["at"][h.year == y].unique()) for y in years}
    near = {y: live[y][cKDTree(globe(spots[live[y]])).query(xyz, k=10)[1]] for y in years}
    best = {k: np.full((len(o), len(years)), 65535, np.uint16) for k in ("minutes", "miles", "at")}
    def group(rows):
        use = np.unique(np.concatenate([near[y][rows].ravel() for y in years])); d, m, _, _ = table(here[rows], spots[use])
        for j, y in enumerate(years):
            on = np.flatnonzero(np.isin(use, live[y])); v = np.where(np.isnan(d[:, on]), np.inf, d[:, on]); k = v.argmin(1); ok = np.isfinite(v.min(1)); r = rows[ok]
            best["minutes"][r, j] = np.rint(v.min(1)[ok] * 10).clip(0, 65534); best["miles"][r, j] = np.rint(m[np.arange(len(rows)), on[k]][ok] * 10).clip(0, 65534); best["at"][r, j] = use[on[k]][ok]
        return len(use)
    size, many = 300, []
    with ThreadPoolExecutor(THREADS) as pool:
        for k, n in enumerate(pool.map(group, [order[i:i + size] for i in range(0, len(o), size)])):
            many.append(n)
            if k % 40 == 0: say("hospitals", k * size, "candidates so far up to", max(many))
    np.savez_compressed(out / "hospitals.npz", years=np.array(years), **best); spot.to_csv(out / "places-hospitals.csv", index=False); say("hospitals saved")
