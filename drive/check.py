"""Compares the drive times from all tracts of a state to the centers inside it with those of OSRM"""
import sys, numpy as np, pandas as pd, requests
state, folder = sys.argv[1:3]; fips, ab = {"colorado": ("08", "CO"), "oklahoma": ("40", "OK"), "texas": ("48", "TX")}[state]
o = pd.read_csv(folder + "/origins.csv.gz", dtype={"id": str}); p = pd.read_csv(folder + "/places.csv"); z = np.load(folder + "/nci.npz")
rows = np.flatnonzero((o.kind == "tract-2020") & o.id.str.startswith(fips)); cols = np.flatnonzero(p.state == ab); ours, miles = z["minutes"][np.ix_(rows, cols)] / 10, z["miles"][np.ix_(rows, cols)] / 10
theirs, far = np.full(ours.shape, np.nan), np.full(ours.shape, np.nan)
for k in range(0, len(rows), 250):
    r = rows[k:k + 250]; where = ";".join(f"{a.lon:.5f},{a.lat:.5f}" for a in [*o.iloc[r].itertuples(), *p.iloc[cols].itertuples()]); n = len(r)
    d = requests.get(f"http://127.0.0.1:5000/table/v1/driving/{where}", params={"annotations": "duration,distance", "sources": ";".join(map(str, range(n))), "destinations": ";".join(map(str, range(n, n + len(cols))))}, timeout=600).json()
    theirs[k:k + n], far[k:k + n] = np.array(d["durations"], float) / 60, np.array(d["distances"], float) / 1609.344
w = np.repeat(o.people.to_numpy()[rows][:, None], len(cols), 1).ravel(); a, b, m, f = ours.ravel(), theirs.ravel(), miles.ravel(), far.ravel(); ok = np.isfinite(b) & (a < 6000); a, b, m, f, w = a[ok], b[ok], m[ok], f[ok], w[ok]
print(state, f"{len(rows)} tracts x {len(cols)} centers; correlation of minutes {np.corrcoef(a, b)[0, 1]:.4f}, of miles {np.corrcoef(m, f)[0, 1]:.4f}")
for lo, hi in ((0, 15), (15, 30), (30, 60), (60, 120), (120, 240), (240, 999)):
    q = (b >= lo) & (b < hi)
    if q.sum() > 5: print(f"  OSRM {lo}-{hi} min: {q.sum():5d} trips, ours/OSRM minutes {np.median(a[q] / b[q]):.2f} ({np.quantile(a[q] / b[q], .05):.2f} to {np.quantile(a[q] / b[q], .95):.2f}), difference {np.median(a[q] - b[q]):+.1f} min; miles {np.median(m[q] / f[q]):.3f}; our speed {np.median(m[q] / a[q] * 60):.0f} mph, OSRM {np.median(f[q] / b[q] * 60):.0f} mph")
near = lambda v: v.reshape(-1, len(cols)).argmin(1) if ok.all() else None
if ok.all() and len(cols) > 1: print(f"  same closest center for {o.people.to_numpy()[rows][near(a) == near(b)].sum() / o.people.to_numpy()[rows].sum():.1%} of the people")
