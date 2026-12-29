"""Holds the drives to the closest dialysis facility against those of OSRM, for the census tracts of one state. osrm.sh runs it.

    python osrm.py before <state> <work>    the tracts of the state and its facilities of the last year, for both routing engines
    python osrm.py compare <state> <work>   asks OSRM for every drive from a tract to a facility and compares the closest ones
    python osrm.py sum all <work>           the three states together, written to osrm.json
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from route import LAST, places  # noqa: E402

STATES = {"colorado": ("08", "CO"), "oklahoma": ("40", "OK"), "texas": ("48", "TX")}
BANDS = [(0, 5), (5, 10), (10, 20), (20, 40), (40, 999)]


def before(state, work):
    fips, ab = STATES[state]
    o = pd.read_csv(work / "origins.csv.gz", dtype={"id": str})
    o = o[(o.kind == "tract-2020") & o.id.str.startswith(fips)]
    f = places()
    f = f[(f.state == ab) & (f.from_year <= LAST) & (f.to_year >= LAST)]
    o[["id", "people", "lat", "lon"]].to_csv(work / f"{state}-origins.csv", index=False)
    f.rename(columns={"latitude": "lat", "longitude": "lon"})[["lat", "lon", "ccn"]].to_csv(work / f"{state}-places.csv", index=False)
    (work / f"{state}-sets.txt").write_text(" ".join(map(str, range(len(f)))) + "\n")
    print(f"{state}: {len(o):,} census tracts and {len(f):,} facilities that were open at the end of {LAST}")


def compare(state, work):
    import requests
    o, p = pd.read_csv(work / f"{state}-origins.csv", dtype={"id": str}), pd.read_csv(work / f"{state}-places.csv")
    raw = np.fromfile(work / f"{state}-near.bin", np.uint8)
    n = len(o)
    ours, miles, at = raw[:4 * n].view(np.float32) / 60, raw[4 * n:8 * n].view(np.float32) / 1609.344, raw[8 * n:].view(np.int32)
    theirs, far = np.full((n, len(p)), np.inf), np.full((n, len(p)), np.inf)
    for a in range(0, n, 100):
        for b in range(0, len(p), 150):
            rows, cols = o.iloc[a:a + 100], p.iloc[b:b + 150]
            where = ";".join(f"{r.lon:.5f},{r.lat:.5f}" for r in [*rows.itertuples(), *cols.itertuples()])
            d = requests.get(f"http://127.0.0.1:5000/table/v1/driving/{where}", params={"annotations": "duration,distance", "sources": ";".join(map(str, range(len(rows)))), "destinations": ";".join(map(str, range(len(rows), len(rows) + len(cols))))}, timeout=600).json()
            assert d.get("code") == "Ok", str(d)[:300]
            theirs[a:a + 100, b:b + 150] = np.array([[np.inf if v is None else v for v in r] for r in d["durations"]], float) / 60
            far[a:a + 100, b:b + 150] = np.array([[np.inf if v is None else v for v in r] for r in d["distances"]], float) / 1609.344
    k = theirs.argmin(1)
    best, their_miles = theirs[np.arange(n), k], far[np.arange(n), k]
    ok = (ours >= 0) & np.isfinite(best)
    w = o.people.to_numpy(float)
    # What OSRM says about the facility that this tool chose: how much longer than OSRM's own choice
    chosen = theirs[np.arange(n), np.where(at >= 0, at, 0)]
    d = pd.DataFrame({"id": o.id, "people": w, "ours": ours, "osrm": best, "our_miles": miles, "osrm_miles": their_miles, "same": at == k, "osrm_for_ours": chosen})[ok]
    d.to_csv(work / f"{state}.csv", index=False)
    print(f"{state}: {int(ok.sum()):,} of {n:,} tracts with a drive in both; correlation of the minutes {np.corrcoef(d.ours, d.osrm)[0, 1]:.4f}, of the miles {np.corrcoef(d.our_miles, d.osrm_miles)[0, 1]:.4f}; same closest facility for {d.people[d.same].sum() / d.people.sum():.1%} of the people; "
          f"where it is another one, OSRM's drive to this tool's choice is {np.median((d.osrm_for_ours - d.osrm)[~d.same]):.1f} minutes longer in the middle")
    for lo, hi in BANDS:
        q = (d.osrm >= lo) & (d.osrm < hi)
        if q.sum() > 5:
            print(f"   OSRM {lo} to {hi} min: {int(q.sum()):5d} tracts, difference in the middle {np.median((d.ours - d.osrm)[q]):+.1f} min ({np.quantile((d.ours - d.osrm)[q], .05):+.1f} to {np.quantile((d.ours - d.osrm)[q], .95):+.1f}), miles {np.median((d.our_miles / d.osrm_miles.clip(lower=.05))[q]):.2f} times OSRM's")


def total(_, work):
    d = pd.concat([pd.read_csv(work / f"{s}.csv") for s in STATES], ignore_index=True)
    apart = d.ours - d.osrm
    out = {"year": LAST, "states": "Colorado, Oklahoma and Texas", "tracts": len(d), "correlation_minutes": round(float(np.corrcoef(d.ours, d.osrm)[0, 1]), 3), "correlation_miles": round(float(np.corrcoef(d.our_miles, d.osrm_miles)[0, 1]), 3),
           "difference_middle": round(float(apart.median()), 1), "difference_5": round(float(apart.quantile(.05)), 1), "difference_95": round(float(apart.quantile(.95)), 1), "within_2_minutes": round(float((apart.abs() <= 2).mean() * 100), 1), "within_5_minutes": round(float((apart.abs() <= 5).mean() * 100), 1),
           "same_facility_people": round(float(d.people[d.same].sum() / d.people.sum() * 100), 1), "other_facility_longer_middle": round(float((d.osrm_for_ours - d.osrm)[~d.same].median()), 1), "other_facility_within_2_minutes": round(float(((d.osrm_for_ours - d.osrm)[~d.same] <= 2).mean() * 100), 1),
           "mean_ours": round(float(np.average(d.ours, weights=d.people)), 1), "mean_osrm": round(float(np.average(d.osrm, weights=d.people)), 1), "miles_ours": round(float(np.average(d.our_miles, weights=d.people)), 1), "miles_osrm": round(float(np.average(d.osrm_miles, weights=d.people)), 1),
           "bands": [{"from": lo, "to": hi, "tracts": int(((d.osrm >= lo) & (d.osrm < hi)).sum()), "difference_middle": round(float(apart[(d.osrm >= lo) & (d.osrm < hi)].median()), 1)} for lo, hi in BANDS]}
    (HERE / "osrm.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out))


if __name__ == "__main__":
    {"before": before, "compare": compare, "sum": total}[sys.argv[1]](sys.argv[2], Path(sys.argv[3]))
