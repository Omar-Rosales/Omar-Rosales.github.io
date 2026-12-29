"""Second step for the cold wave finder: limits, winters and the files that the page reads.

A cold day has a mean temperature below the local limit, the mean being halfway between the low and the high of the
day. The limit is the value that only 5% (or 10%) of the winter days stayed under from 1991 to 2020, winter being
November to March. It is the same for every winter, so a harsh winter has more cold days than a mild one. Cold nights
work the same way with the lowest temperature of the day. Two cold days in a row are a cold wave.

    python finish.py        works with every winter that build.py has prepared

update.py uses the same steps to renew one winter with the limits that are already there.
"""
import gzip
import json
import sys
from datetime import timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.sparse.csgraph import breadth_first_order, minimum_spanning_tree

from build import PLACES, WORK
from cold import COLD, FROST, ICE, NIGHT, ZERO, cold_waves, days_of, first_day, length, name

OUT = Path(__file__).parent.parent / "data"
BASE = (1991, 2020)     # the years of NOAA's current climate normals
# What is kept for every county and winter, in this order. Days are counted, and the last two are tenths of °F.
MEASURES = ["cold-5", "night-5", "days-5-2", "days-5-3", "waves-5-2", "waves-5-3", "longest-5",
            "cold-10", "night-10", "days-10-2", "days-10-3", "waves-10-2", "waves-10-3", "longest-10", "frost", "ice", "zero", "lowest", "mean"]
FLOOR = -90             # the daily files hold whole degrees above this


def save(path, data):
    """Compressed, and the same bytes every time, so that nothing changes when the numbers did not"""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(data, 9, mtime=0))


def days(winter):
    """Mean, low and high of every day of a winter in tenths of °F, days x counties. The mean can end in a half."""
    z = np.load(WORK / "winters" / f"{winter}.npz")
    low, high = z["low"].astype(int), z["high"].astype(int)
    return (low + high) / 2, low, high


def find_limits():
    """Limits in tenths of °F: columns are cold day 5%, cold day 10%, cold night 5%, cold night 10%"""
    means, lows = [], []
    for winter in range(BASE[0], BASE[1] + 2):
        mean, low, _ = days(winter)
        inside = np.array([BASE[0] <= d.year <= BASE[1] for d in days_of(winter, len(mean))])
        means.append(mean[inside]); lows.append(low[inside])
    mean, low = np.concatenate(means), np.concatenate(lows)
    return np.rint(np.stack([np.quantile(v, q, axis=0) for v in (mean, low) for q in (.05, .10)], 1)).astype(int), len(mean)


def one_winter(mean, low, high, limits):
    """The measures of one winter, counties x measures, and the marks of each day"""
    out, bits = [], ((low <= 320) * np.uint8(FROST) | (high <= 320) * np.uint8(ICE) | (low <= 0) * np.uint8(ZERO)).astype("u1")
    for i, level in enumerate((5, 10)):
        cold, night = mean < limits[:, i], low < limits[:, 2 + i]
        bits |= (cold * np.uint8(COLD[level]) | night * np.uint8(NIGHT[level])).astype("u1")
        two, three = cold_waves(cold, 2), cold_waves(cold, 3)
        out += [cold.sum(0), night.sum(0), two[1], three[1], two[0], three[0], two[2]]
    some = len(mean) > 0
    out += [(low <= 320).sum(0), (high <= 320).sum(0), (low <= 0).sum(0), low.min(0) if some else np.zeros(low.shape[1]), np.rint(mean.mean(0)) if some else np.zeros(low.shape[1])]
    return np.stack(out, 1).astype("<i2"), bits


def likeness(k, winters):
    """Chains the counties of a state so that each follows the one whose days look most like its own"""
    x = np.concatenate([v[:, k] for w in winters for v in days(w)[:2]]).astype("f4")
    apart = np.array([np.abs(x - x[:, [i]]).mean(0) for i in range(len(k))])
    if len(k) == 1:
        return [0], [-1]
    tree = minimum_spanning_tree(apart + .01)
    order, parent = breadth_first_order(tree + tree.T, int(apart.sum(1).argmin()), directed=False)
    return order.tolist(), np.where(parent < 0, -1, parent).tolist()


def pack(values, order, parent):
    """Whole degrees above FLOOR, each county as the difference from the one before it in the chain"""
    v = np.clip(np.rint(values / 10 - FLOOR), 0, 255).astype(int).T
    rows = [v[c] - (v[parent[c]] if parent[c] >= 0 else np.r_[0, v[c][:-1]]) for c in order]
    return (np.array(rows) & 255).astype("u1").tobytes()


def zip_codes(counties):
    """Every ZIP code and its county as the steps from one to the next, which makes a small file"""
    z = pd.read_csv(PLACES / "zips.csv.gz", dtype={"zip": str, "fips": str}).sort_values("zip")
    county = pd.Index(counties.fips).get_indexer(z.fips)
    assert (county >= 0).all()
    steps = lambda v: np.diff(v, prepend=0).tolist()
    (OUT / "zips.json").write_text(json.dumps(dict(zip=steps(z.zip.astype(int).values), county=steps(county)), separators=(",", ":")))


def write_days(winter, mean, low, bits, states):
    """The daily numbers of a winter, one file for each state: the mean, the low and the marks of every day so far"""
    for state, s in states.items():
        k = np.arange(s["first"], s["first"] + len(s["order"]))
        save(OUT / "days" / str(winter) / f"{state}.gz", pack(mean[:, k], s["order"], s["parent"]) + pack(low[:, k], s["order"], s["parent"]) + bits[:, k].T.tobytes())


def write_winters(table, states):
    """Every closed winter: one file for each measure and one for each state"""
    for i, m in enumerate(MEASURES):
        save(OUT / "winters" / f"{m}.gz", np.ascontiguousarray(table[:, :, i]).tobytes())
    for state, s in states.items():
        save(OUT / "counties" / f"{state}.gz", np.ascontiguousarray(table[s["first"]:s["first"] + len(s["order"])]).tobytes())


def write_book(book):
    (OUT / "index.json").write_text(json.dumps(book, separators=(",", ":"), ensure_ascii=False))


def write_open(winter, found, n):
    """The winter that is still running, or the last one if none is"""
    save(OUT / "now.gz", found.tobytes())
    (OUT / "now.json").write_text(json.dumps(dict(winter=winter, days=n, through=str(first_day(winter) + timedelta(n - 1)))))


def everything():
    """Limits, winters and days of every winter that build.py has prepared. A winter without all of its days stays open."""
    counties = pd.read_csv(PLACES / "counties.csv", dtype={"fips": str})
    winters = sorted(int(p.stem) for p in (WORK / "winters").glob("*.npz"))
    if winters != list(range(winters[0], winters[-1] + 1)):
        raise ValueError("A winter is missing")
    (limits, base_days), chain = find_limits(), {}
    for state, k in counties.groupby("state").groups.items():
        order, parent = likeness(k.values, [w for w in (1984, 1999, 2011, 2022) if w in winters] or winters[:1])
        chain[state] = dict(first=int(k[0]), order=order, parent=parent)
    table, last = [], None
    for w in winters:
        mean, low, high = days(w)
        found, bits = one_winter(mean, low, high, limits)
        write_days(w, mean, low, bits, chain)
        if len(mean) == length(w):
            if last is not None and w != last + 1:
                raise ValueError(f"{name(w)} is whole but the winter before it is not")
            table.append(found); last = w
        elif w != winters[-1]:
            raise ValueError(f"{name(w)} has {len(mean)} of {length(w)} days")
        if w == winters[-1]:
            write_open(w, found, len(mean))
    book = dict(first=winters[0], last=last, baseline=list(BASE), baseline_days=base_days, floor=FLOOR, measures=MEASURES, states=chain,
                counties=[[f, county, state, int(people), *map(int, l)] for f, people, state, county, l in zip(counties.fips, counties.people, counties.state, counties.name, limits)])
    checks = Path(__file__).parent / "checks.json"
    if checks.exists():
        book["checks"] = json.loads(checks.read_text())
    write_winters(np.stack(table, 1), chain)
    write_book(book)
    zip_codes(counties)
    print(f"{name(winters[0])} to {name(last)} are whole, {len(winters) - len(table)} open, limits from {base_days} days")


def renew(winter):
    """Writes one winter again with the limits that are there. A winter with all of its days goes in with all the others."""
    book = json.loads((OUT / "index.json").read_text())
    limits = np.array([c[4:8] for c in book["counties"]])
    mean, low, high = days(winter)
    found, bits = one_winter(mean, low, high, limits)
    write_days(winter, mean, low, bits, book["states"])
    closed = len(mean) == length(winter)
    if closed:
        n, have = len(limits), book["last"] - book["first"] + 1
        table = np.stack([np.frombuffer(gzip.decompress((OUT / "winters" / f"{m}.gz").read_bytes()), "<i2").reshape(n, have) for m in MEASURES], 2)
        if winter == book["last"] + 1:
            table, book["last"] = np.concatenate([table, found[:, None]], 1), winter
        elif book["first"] <= winter <= book["last"]:
            table = table.copy()
            table[:, winter - book["first"]] = found
        else:
            raise ValueError(f"{name(winter)} does not follow the winters that are there")
        write_winters(table, book["states"])
        write_book(book)
    now = json.loads((OUT / "now.json").read_text()) if (OUT / "now.json").exists() else dict(winter=0)
    if winter >= now["winter"]:
        write_open(winter, found, len(mean))
    print(name(winter), "whole" if closed else "open", len(mean), "days")


if __name__ == "__main__":
    everything()
