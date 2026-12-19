"""Second step for the heat tool: limits, summers and the files that the page reads.

A hot day has a heat index above the local limit. The limit is the value that only 5% (or 10%) of summer days went
over from 1991 to 2020, summer being May to September. It is the same for every year, so a hot summer has more hot
days than a mild one. Hot nights work the same way with the lowest temperature of the day.

    python finish.py        works with every year that build.py has prepared

update.py uses the same steps to renew one year with the limits that are already there.
"""
import gzip
import json
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.sparse.csgraph import breadth_first_order, minimum_spanning_tree

from build import PLACES, WORK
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
    z = pd.read_csv(PLACES / "zips.csv.gz", dtype={"zip": str, "fips": str}).sort_values("zip")
    county = pd.Index(counties.fips).get_indexer(z.fips)
    assert (county >= 0).all()
    steps = lambda v: np.diff(v, prepend=0).tolist()
    (OUT / "zips.json").write_text(json.dumps(dict(zip=steps(z.zip.astype(int).values), county=steps(county)), separators=(",", ":")))


def write_days(year, heat, low, bits, states):
    """The daily numbers of a year, one file for each state. Summer days that are still to come have no marks."""
    bits = np.pad(bits, ((0, SUMMER - len(bits)), (0, 0)))
    for state, s in states.items():
        k = np.arange(s["first"], s["first"] + len(s["order"]))
        save(OUT / "days" / str(year) / f"{state}.gz", pack(heat[:, k], 10, s["order"], s["parent"]) + pack(low[:, k], -28, s["order"], s["parent"]) + bits[:, k].T.tobytes())


def write_summers(table, states):
    """Every summer of the closed years: one file for each measure and one for each state"""
    for i, m in enumerate(MEASURES):
        save(OUT / "summers" / f"{m}.gz", table[:, :, i].tobytes())
    for state, s in states.items():
        save(OUT / "counties" / f"{state}.gz", table[s["first"]:s["first"] + len(s["order"])].tobytes())


def write_book(book):
    (OUT / "index.json").write_text(json.dumps(book, separators=(",", ":"), ensure_ascii=False))


def everything():
    """Limits, summers and days of every year that build.py has prepared. The newest year stays open."""
    counties = pd.read_csv(PLACES / "counties.csv", dtype={"fips": str})
    years = sorted(int(p.stem) for p in (WORK / "days").glob("*.npz"))
    limits, chain = find_limits(), {}
    for state, k in counties.groupby("state").groups.items():
        order, parent = likeness(k.values)
        chain[state] = dict(first=int(k[0]), order=order, parent=parent)
    book = dict(first=years[0], last=years[-2], baseline=[BASE[0], BASE[-1]], measures=MEASURES, states=chain,
                counties=[[f, name, state, int(people), *map(int, l)] for f, people, state, name, l in zip(counties.fips, counties.people, counties.state, counties.name, limits)])
    table = []
    for y in years[:-1]:
        heat, low = days(y)
        found, bits = one_summer(summer(heat, y), summer(low, y), limits)
        table.append(found)
        write_days(y, heat, low, bits, chain)
    write_summers(np.stack(table, 1), chain)
    write_book(book)
    zip_codes(counties)
    renew(years[-1], False)


def renew(year, closed):
    """Writes one year again with the limits that are there. A closed year goes in with all the others."""
    book = json.loads((OUT / "index.json").read_text())
    limits = np.array([c[4:8] for c in book["counties"]])
    heat, low = days(year)
    found, bits = one_summer(summer(heat, year), summer(low, year), limits)
    write_days(year, heat, low, bits, book["states"])
    if closed:
        n, have = len(limits), book["last"] - book["first"] + 1
        table = np.stack([np.frombuffer(gzip.decompress((OUT / "summers" / f"{m}.gz").read_bytes()), "u1").reshape(n, have) for m in MEASURES], 2)
        if year == book["last"] + 1:
            table, book["last"] = np.concatenate([table, found[:, None]], 1), year
        else:
            table = table.copy()
            table[:, year - book["first"]] = found
        write_summers(table, book["states"])
        write_book(book)
    else:
        save(OUT / "now.gz", found.tobytes())
        (OUT / "now.json").write_text(json.dumps(dict(year=year, through=str(date(year, 1, 1) + timedelta(len(heat) - 1)))))
    print(year, "closed" if closed else "open", len(heat), "days")


if __name__ == "__main__":
    everything()
