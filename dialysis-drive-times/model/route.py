"""What the router needs from the list of facilities, and what it gives back.

    python route.py before <folder>   writes places.csv and sets.txt for roads.cpp: the facilities and, for each year, which of them were open
    python route.py check <folder> <work>   picks the census tracts of Colorado and the facilities closest to them, to route them again one by one
    python route.py same <folder> <work>    stops if that second routing gives another time than the first, and writes check.json
    python route.py after <folder>    turns the router's near.bin into near.npz, with tenths of minutes and of miles

A facility counts in a year if its certification by Medicare had begun by December 31 of that year and had not ended by then, if it
offers hemodialysis in the facility, and if it is not one for a special purpose, such as a summer camp. A facility that moved has one row
for each address, with the years that it was there. A trip of more than eight hours counts as no road.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
FIRST, LAST = 1985, 2025
LONGEST = 8 * 3600      # seconds: a longer trip counts as no road. Only chains of ferries in Alaska take that long.


def places():
    """The rows of facilities.csv that the drive times use, in the order of the router's numbers"""
    f = pd.read_csv(HERE / "facilities.csv", dtype=str, keep_default_na=False)
    f = f[(f.in_center_hemodialysis == "yes") & (f.special_purpose == "no")].reset_index(drop=True)
    f["from_year"], f["to_year"] = f.from_year.astype(int), f.to_year.astype(int)
    f["latitude"], f["longitude"] = f.latitude.astype(float), f.longitude.astype(float)
    return f


def before(folder):
    f = places()
    f.rename(columns={"latitude": "lat", "longitude": "lon"})[["lat", "lon", "ccn", "from_year", "to_year"]].to_csv(folder / "places.csv", index=False)
    sets = [np.flatnonzero((f.from_year <= y) & (f.to_year >= y)) for y in range(FIRST, LAST + 1)]
    (folder / "sets.txt").write_text("".join(" ".join(map(str, s)) + "\n" for s in sets))
    print(f"{len(f):,} places of {f.ccn.nunique():,} facilities; open at the end of {FIRST}: {len(sets[0]):,}, of {LAST}: {len(sets[-1]):,}")


def read(folder):
    """The router's answer: seconds, meters and the number of the closest place, each years x origins"""
    n = sum(1 for _ in open(folder / "sets.txt"))
    raw = np.fromfile(folder / "near.bin", np.uint8)
    size = raw.size // 12 // n
    assert raw.size == 12 * n * size, "near.bin does not have the size of years x origins"
    return n, size, raw[:4 * n * size].view(np.float32).reshape(n, size), raw[4 * n * size:8 * n * size].view(np.float32).reshape(n, size), raw[8 * n * size:].view(np.int32).reshape(n, size)


def check(folder, work, state="08"):
    """The search for the closest of many places is checked on the real streets: every census tract of Colorado gets routed again to each
    facility that is the closest for some tract there in the last year, one facility at a time, as the drive time finder does for cancer centers"""
    n, size, seconds, meters, place = read(folder)
    o = pd.read_csv(folder / "origins.csv.gz", dtype={"id": str})
    rows = np.flatnonzero((o.kind == "tract-2020") & o.id.str.startswith(state) & (seconds[-1] >= 0))
    owners = np.unique(place[-1][rows])
    p = pd.read_csv(folder / "places.csv")
    o.iloc[rows][["lat", "lon"]].to_csv(work / "check-origins.csv", index=False)
    p.iloc[owners][["lat", "lon"]].to_csv(work / "check-places.csv", index=False)
    np.savez(work / "check.npz", rows=rows, owners=owners)
    print(f"to route again: {len(rows):,} census tracts and {len(owners)} facilities")


def same(folder, work):
    n, size, seconds, meters, place = read(folder)
    z = np.load(work / "check.npz")
    rows, owners = z["rows"], z["owners"]
    if not len(rows):
        return
    again = np.fromfile(work / "check.bin", np.float32).reshape(2, len(rows), len(owners))
    mine = np.searchsorted(owners, place[-1][rows])
    one, far = again[0][np.arange(len(rows)), mine], again[1][np.arange(len(rows)), mine]
    least = np.where(again[0] < 0, np.inf, again[0]).min(1)
    apart = np.abs(one - seconds[-1][rows])
    result = {"state": "Colorado", "year": LAST, "tracts": int(len(rows)), "facilities": int(len(owners)), "same_time": int((apart <= .5).sum()), "same_miles": int((np.abs(far - meters[-1][rows]) <= 1).sum()), "none_closer": int((least >= seconds[-1][rows] - .5).sum()), "largest_difference_seconds": round(float(apart.max()), 3)}
    print("routed again one facility at a time:", result)
    # The time has to be the same for every tract. The length may differ for a few, where two ways take exactly the same time.
    assert result["same_time"] == result["none_closer"] == len(rows) and result["same_miles"] >= .995 * len(rows), "the search for the closest of many places and the search for one place disagree"
    (folder / "check.json").write_text(json.dumps(result))


def after(folder):
    n, size, seconds, meters, place = read(folder)
    none = (seconds < 0) | (seconds > LONGEST)
    whole = lambda v: np.where(none, 65535, np.rint(np.where(none, 0, v) * 10)).clip(0, 65534 + none).astype(np.uint16)
    assert place.max() < 65535 and (place[~none] >= 0).all()
    np.savez_compressed(folder / "near.npz", minutes=whole(seconds / 60), miles=whole(meters / 1609.344), place=np.where(none, 65535, place).astype(np.uint16))
    print(f"{n} years x {size:,} origins; without a road in the last year: {int(none[-1].sum()):,}, of which {int((seconds[-1] > LONGEST).sum()):,} with a trip of more than {LONGEST // 3600} hours; middle of the last year {np.median(seconds[-1][~none[-1]]) / 60:.1f} minutes")


if __name__ == "__main__":
    {"before": before, "check": check, "same": same, "after": after}[sys.argv[1]](*map(Path, sys.argv[2:4]))
