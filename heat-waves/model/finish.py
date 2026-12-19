"""Second step for the heat tool: limits, summers and the files that the page reads.

A hot day has a heat index above the local limit. The limit is the value that only 5% (or 10%) of summer days went
over from 1991 to 2020, summer being May to September. It is the same for every year, so a hot summer has more hot
days than a mild one. Hot nights work the same way with the lowest temperature of the day.

    python finish.py            works with every year that build.py has prepared
    python finish.py 2026       renews only that year and keeps the limits that are already there
"""
import gzip
import json
import sys
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.sparse.csgraph import breadth_first_order, minimum_spanning_tree

from build import WORK
from heat import heat_waves

OUT = Path(__file__).parent.parent / "data"
BASE = range(1991, 2021)
SUMMER = 153
# What is kept for every county and summer, in this order
MEASURES = ["hot-5", "night-5", "days-5-2", "days-5-3", "waves-5-2", "waves-5-3", "longest-5",
            "hot-10", "night-10", "days-10-2", "days-10-3", "waves-10-2", "waves-10-3", "longest-10", "over-90", "over-100", "highest"]


def save(path, data):
    """Compressed, and the same bytes every time, so that nothing changes when the numbers did not"""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(data, 9, mtime=0))


def days(year):
    z = np.load(WORK / "days" / f"{year}.npz")
    return z["heat"], z["low"]


def summer(values, year):
    first = (date(year, 5, 1) - date(year, 1, 1)).days
    return values[first:first + SUMMER]


def find_limits():
    """Limits in tenths of °F: columns are hot day 5%, hot day 10%, hot night 5%, hot night 10%"""
    heat, low = (np.concatenate(x) for x in zip(*((summer(h, y), summer(l, y)) for y in BASE for h, l in [days(y)])))
    return np.rint(np.stack([np.quantile(v, q, axis=0) for v in (heat, low) for q in (.95, .90)], 1)).astype(int)


def one_summer(heat, low, limits):
    """The measures of one summer, counties x measures, and the bits for each day"""
    out, bits = [], np.zeros(heat.shape, "u1")
    for i, (day, night) in enumerate(((1, 4), (2, 8))):
        hot, warm = heat > limits[:, i], low > limits[:, 2 + i]
        bits |= hot * np.uint8(day) | warm * np.uint8(night)
        two, three = heat_waves(hot, 2), heat_waves(hot, 3)
        out += [hot.sum(0), warm.sum(0), two[1], three[1], two[0], three[0], two[2]]
    highest = np.rint(heat.max(0) / 10) if len(heat) else np.zeros(heat.shape[1])
    out += [(heat >= 900).sum(0), (heat >= 1000).sum(0), highest]
    return np.stack(out, 1).astype("u1"), bits


def likeness(k, years=(1984, 1999, 2011, 2022)):
    """Chains the counties of a state so that each follows the one whose days look most like its own"""
    x = np.concatenate([v[:, k] for y in years for v in days(y)]).astype("f4")
    apart = np.array([np.abs(x - x[:, [i]]).mean(0) for i in range(len(k))])
    if len(k) == 1:
        return [0], [-1]
    tree = minimum_spanning_tree(apart + .01)
    order, parent = breadth_first_order(tree + tree.T, int(apart.sum(1).argmin()), directed=False)
    return order.tolist(), np.where(parent < 0, -1, parent).tolist()


def pack(values, lowest, order, parent):
    """Half degrees above `lowest`, each county as the difference from the one before it in the chain"""
    v = np.clip(np.rint((values / 10 - lowest) * 2), 0, 255).astype(int).T
    rows = [v[c] - (v[parent[c]] if parent[c] >= 0 else np.r_[0, v[c][:-1]]) for c in order]
    return (np.array(rows) & 255).astype("u1").tobytes()


def zip_codes(counties):
    """Every ZIP code and its county as the steps from one to the next, which makes a small file"""
    z = pd.read_csv(WORK / "zips.csv.gz", dtype={"zip": str, "fips": str}).sort_values("zip")
    county = pd.Index(counties.fips).get_indexer(z.fips)
    assert (county >= 0).all()
    steps = lambda v: np.diff(v, prepend=0).tolist()
    (OUT / "zips.json").write_text(json.dumps(dict(zip=steps(z.zip.astype(int).values), county=steps(county)), separators=(",", ":")))


def main(only=None):
    counties = pd.read_csv(WORK / "counties.csv", dtype={"fips": str})
    years = sorted(int(p.stem) for p in (WORK / "days").glob("*.npz"))
    if only is None:
        limits, chain = find_limits(), {}
        for state, k in counties.groupby("state").groups.items():
            order, parent = likeness(k.values)
            chain[state] = dict(first=int(k[0]), order=order, parent=parent)
        book = dict(first=years[0], baseline=[BASE[0], BASE[-1]], measures=MEASURES, states=chain,
                    counties=[[c.fips, c.name_, c.state, int(c.people), *map(int, l)] for c, l in zip(counties.rename(columns={"name": "name_"}).itertuples(), limits)])
        table = np.zeros((len(counties), len(years), len(MEASURES)), "u1")
        zip_codes(counties)
    else:
        book = json.loads((OUT / "index.json").read_text())
        limits = np.array([c[4:8] for c in book["counties"]])
        have = book["last"] - book["first"] + 1
        table = np.stack([np.frombuffer(gzip.decompress((OUT / "summers" / f"{m}.gz").read_bytes()), "u1").reshape(len(counties), have) for m in MEASURES], 2)
        years = [only]
        if only > book["last"]:
            table = np.pad(table, ((0, 0), (0, only - book["last"]), (0, 0)))
    for y in years:
        heat, low = days(y)
        found, bits = one_summer(summer(heat, y), summer(low, y), limits)
        table[:, y - book["first"]] = found
        for state, s in book["states"].items():
            k = np.arange(s["first"], s["first"] + len(s["order"]))
            save(OUT / "days" / str(y) / f"{state}.gz", pack(heat[:, k], 10, s["order"], s["parent"]) + pack(low[:, k], -28, s["order"], s["parent"]) + bits[:, k].T.tobytes())
    book["last"] = book["first"] + table.shape[1] - 1
    if book["last"] in years:
        book["through"] = str(date(book["last"], 1, 1) + timedelta(len(days(book["last"])[0]) - 1))
    for i, m in enumerate(MEASURES):
        save(OUT / "summers" / f"{m}.gz", table[:, :, i].tobytes())
    for state, s in book["states"].items():
        save(OUT / "counties" / f"{state}.gz", table[s["first"]:s["first"] + len(s["order"])].tobytes())
    (OUT / "index.json").write_text(json.dumps(book, separators=(",", ":"), ensure_ascii=False))
    print(f"{book['first']} to {book['last']}, through {book['through']}, {len(counties)} counties")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else None)
