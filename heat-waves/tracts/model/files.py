"""Third step for the heat by census tract: limits, summers, the files that the page reads and the tables to download.

There are two ways to say which days are hot, and every file has both:

- fixed: the limit is the heat index that only 5% (or 10%) of the tract's summer days went over from 1991 to 2020, May to
  September. It is the same in every year, as in the county version.
- summer: the limit is new in each summer, and only 5% (or 10%) of the days from June to August of that year went over it.
  This is the rule of the pilot study in Houston. It finds the hottest stretches of each summer, and every summer gets about
  the same number of hot days.

A heat wave is two or three hot days in a row, or more. Hot nights work in the same two ways with the low of the day.

    python files.py folder out       reads folder/heat-tracts-daily-*.parquet and folder/squares.npz
"""
import csv
import gzip
import io
import json
import sys
import time
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.sparse.csgraph import breadth_first_order, minimum_spanning_tree

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "model")]
from days import read  # noqa: E402
from heat import heat_waves  # noqa: E402

BASE = range(1991, 2021)
SUMMER, JUNE, SEPTEMBER = 153, 31, 123               # days from May 1: the pilot's summer is June 1 to August 31
SIZE = 100                                           # tracts in a file of days, counted along the county's tracts of 2020
LOWEST = {"heat": 10, "low": -28}                    # the files of days hold half degrees above these
# The marks that a summer day carries: (hot day, hot night) for each rule and level
MARKS = {"fixed": {5: (1, 4), 10: (2, 8)}, "summer": {5: (16, 64), 10: (32, 128)}}
COUNTS = ["days-5-2", "days-5-3", "waves-5-2", "waves-5-3", "longest-5", "days-10-2", "days-10-3", "waves-10-2", "waves-10-3", "longest-10"]
PLAIN = ["mean", "highest", "over-90", "over-100"]
LAYERS = PLAIN + ["fixed-" + k for k in ["hot-5", "night-5", "hot-10", "night-10", *COUNTS]] + ["summer-" + k for k in ["limit-5", "limit-10", *COUNTS]]
TENTHS = {"mean", "summer-limit-5", "summer-limit-10"}       # two bytes, in tenths of a degree. All others are one byte.


def quantiles(values, levels=(.95, .90)):
    """Limits in tenths of a degree. A day is hot when it is warmer, so the whole tenth below gives the same days as the exact value."""
    return np.floor(np.quantile(values, levels, axis=0) + 1e-6).astype("i2")


def one_summer(heat, low, fixed):
    """Everything about one summer. heat and low are days x tracts in tenths, fixed holds the limits (5%, 10%) of days and nights.
    Gives the marks of each day, and {layer: a number for each tract}."""
    marks, out = np.zeros(heat.shape, "u1"), {}
    june = slice(JUNE, SEPTEMBER)
    out["mean"] = np.rint(heat[june].mean(0)).astype("u2")
    out["highest"] = np.rint(heat.max(0) / 10).astype("u1")
    out["over-90"], out["over-100"] = (heat >= 900).sum(0).astype("u1"), (heat >= 1000).sum(0).astype("u1")
    own = quantiles(heat[june]), quantiles(low[june])
    for rule, (days, nights) in (("fixed", fixed), ("summer", own)):
        for i, level in enumerate((5, 10)):
            hot, warm = heat > days[i], low > nights[i]
            if rule == "summer":
                hot[:JUNE], warm[:JUNE], hot[SEPTEMBER:], warm[SEPTEMBER:] = False, False, False, False
                out[f"summer-limit-{level}"] = days[i].astype("u2")
            else:
                out[f"fixed-hot-{level}"], out[f"fixed-night-{level}"] = hot.sum(0).astype("u1"), warm.sum(0).astype("u1")
            day, night = MARKS[rule][level]
            marks |= hot * np.uint8(day) | warm * np.uint8(night)
            for shortest in (2, 3):
                n, total, longest = heat_waves(hot, shortest)
                out[f"{rule}-days-{level}-{shortest}"], out[f"{rule}-waves-{level}-{shortest}"] = total.astype("u1"), n.astype("u1")
                if shortest == 2:
                    out[f"{rule}-longest-{level}"] = longest.astype("u1")
    return marks, out


def likeness(x):
    """Chains the tracts of a file so that each follows the one whose days look most like its own, which makes small files"""
    n = x.shape[1]
    if n == 1:
        return [0], [-1]
    apart = np.array([np.abs(x - x[:, [i]]).mean(0) for i in range(n)])
    tree = minimum_spanning_tree(apart + .01)
    order, parent = breadth_first_order(tree + tree.T, int(apart.sum(1).argmin()), directed=False)
    return order.tolist(), np.where(parent < 0, -1, parent).tolist()


def pack_days(ids, heat, low, marks, sample):
    """One file of days. A line of JSON names the tracts and their chain. Then come heat, low and marks, tract after tract:
    half degrees as the step from the tract before in the chain (the first one from day to day), and marks as what differs."""
    order, parent = likeness(sample)
    body = []
    for name, v in (("heat", heat), ("low", low)):
        v = np.clip(np.rint((v / 10 - LOWEST[name]) * 2), 0, 255).astype(int).T
        body.append(np.array([v[c] - (v[parent[c]] if parent[c] >= 0 else np.r_[0, v[c][:-1]]) for c in order]) & 255)
    m = marks.T
    body.append(np.array([m[c] ^ (m[parent[c]] if parent[c] >= 0 else 0) for c in order]))
    head = json.dumps({"ids": " ".join(i[5:] for i in ids), "order": order, "parent": parent}, separators=(",", ":")).encode()
    return head + b"\n" + b"".join(b.astype("u1").tobytes() for b in body)


def save(path, data):
    """The same bytes every time, so that nothing changes when the numbers did not"""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(data if isinstance(data, bytes) else json.dumps(data, separators=(",", ":")).encode(), 9, mtime=0))


def _days_file(job):
    path, *rest = job
    save(path, pack_days(*rest))
    return path.stat().st_size


HEAD = ["tract", "summer", "heat_index_mean", "heat_index_highest", "days_90", "days_100", "hot_days", "hot_nights", "heat_waves", "heat_wave_days", "longest_heat_wave", "hot_day_limit_f", "hot_night_limit_f",
        "own_limit_f", "own_heat_waves", "own_heat_wave_days", "own_longest_heat_wave"]


def _summer_table(job):
    """The table of one summer as CSV"""
    year, tracts, t, limits = job
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(HEAD)
    tenth = lambda v: (v / 10).tolist()
    w.writerows(zip(tracts, [year] * len(tracts), tenth(t["mean"]), t["highest"].tolist(), t["over-90"].tolist(), t["over-100"].tolist(), t["fixed-hot-5"].tolist(), t["fixed-night-5"].tolist(), t["fixed-waves-5-2"].tolist(),
                    t["fixed-days-5-2"].tolist(), t["fixed-longest-5"].tolist(), tenth(limits[0]), tenth(limits[1]), tenth(t["summer-limit-5"]), t["summer-waves-5-2"].tolist(), t["summer-days-5-2"].tolist(), t["summer-longest-5"].tolist()))
    return year, out.getvalue().encode()


def main(folder, out, areas):
    folder, out, began = Path(folder), Path(out), time.time()
    say = lambda *text: print(*text, f"({time.time() - began:.0f} s)", flush=True)
    z = np.load(folder / "squares.npz")
    tracts, people = [str(t) for t in z["tracts"]], z["people"].astype(float)
    files = {int(p.stem.rsplit("-", 1)[1]): p for p in folder.glob("heat-tracts-daily-*.parquet")}
    years = sorted(files)
    assert years == list(range(years[0], years[-1] + 1)) and set(BASE) - {2020} <= set(years), years
    heat, low = np.empty((len(years), SUMMER, len(tracts)), "i2"), np.empty((len(years), SUMMER, len(tracts)), "i2")
    for i, y in enumerate(years):
        names, v = read(files[y])
        assert list(names) == tracts, y
        heat[i], low[i] = v["heat"], v["low"]
    say(f"{len(years)} summers, {len(tracts):,} tracts, heat index from {heat.min() / 10} to {heat.max() / 10} °F, lows from {low.min() / 10} to {low.max() / 10} °F")
    assert heat.max() < 1370 and low.min() > -270 and low.max() < 990

    base = [years.index(y) for y in BASE if y in years]
    fixed = []
    for v in (heat, low):
        parts = [quantiles(v[base][:, :, a:a + 4000].reshape(len(base) * SUMMER, -1)) for a in range(0, len(tracts), 4000)] if len(tracts) < 8000 else [quantiles(np.concatenate([v[b, :, a:a + 4000] for b in base])) for a in range(0, len(tracts), 4000)]
        fixed.append(np.concatenate(parts, 1))
    say("limits", [f"{q / 10:.1f}" for q in np.median(np.concatenate(fixed), 1)], "from", len(base), "summers")

    marks, table = np.empty(heat.shape, "u1"), {k: np.empty((len(tracts), len(years)), "u2" if k in TENTHS else "u1") for k in LAYERS}
    for i, y in enumerate(years):
        marks[i], found = one_summer(heat[i], low[i], fixed)
        for k in LAYERS:
            table[k][:, i] = found[k]
    say("summers")
    national = {k: [round(float(x), 2) for x in (people @ table[k]) / people.sum() / (10 if k in TENTHS else 1)] for k in LAYERS}
    print({k: national[k][::10] for k in ("mean", "fixed-days-5-2", "fixed-hot-5", "summer-days-5-2", "summer-limit-5", "over-100")})

    state = np.array([t[:2] for t in tracts])
    for st in np.unique(state):
        k = np.flatnonzero(state == st)
        save(out / "site" / "tracts" / f"{st}.gz", {"ids": " ".join(tracts[i][2:] for i in k), "people": people[k].astype(int).tolist(), "limits": np.concatenate(fixed)[:, k].T.tolist()})
        for name in LAYERS:
            save(out / "site" / "summers" / st / f"{name}.gz", table[name][k].astype("<u2" if name in TENTHS else "u1").tobytes())
    book = {"first": years[0], "last": years[-1], "baseline": [BASE[0], BASE[-1]], "size": SIZE, "tracts": len(tracts), "people": int(people.sum()), "states": sorted(set(state)), "layers": LAYERS, "national": national}
    (out / "site" / "index.json").write_text(json.dumps(book, separators=(",", ":")))
    say("files of the summers,", f"{sum(p.stat().st_size for p in (out / 'site').rglob('*.gz')) / 1e6:.0f} MB")

    # Where each tract is among all tracts of its county in 2020, also those without people, says in which file its days are
    known = gzip.decompress(Path(areas).read_bytes()).decode().split("\n")
    place, n = {}, {}
    for t in known:
        n[t[:5]] = n.get(t[:5], -1) + 1
        place[t] = f"{t[:5]}-{n[t[:5]] // SIZE}"
    groups = {}
    for i, t in enumerate(tracts):
        groups.setdefault(place[t], []).append(i)
    some = [years.index(y) for y in (1984, 1999, 2011, 2016)]

    def jobs():
        for name, k in groups.items():
            flat = lambda v: v[:, :, k].reshape(-1, len(k))
            yield out / "site" / "days" / f"{name}.gz", [tracts[i] for i in k], flat(heat), flat(low), flat(marks), np.concatenate([heat[some][:, :, k].reshape(-1, len(k)), low[some][:, :, k].reshape(-1, len(k))]).astype("f4")
    total = 0
    with ProcessPoolExecutor(4) as pool:
        waiting = []
        for job in jobs():                           # a few at a time, so that they do not fill the memory
            waiting.append(pool.submit(_days_file, job))
            if len(waiting) >= 40:
                total += waiting.pop(0).result()
        total += sum(w.result() for w in waiting)
        say(f"{len(groups):,} files of days, {total / 1e6:.0f} MB")
        tables = pool.map(_summer_table, ((y, tracts, {k: table[k][:, i] for k in LAYERS}, (fixed[0][0], fixed[1][0])) for i, y in enumerate(years)))
        with zipfile.ZipFile(out / "summers.zip", "w", zipfile.ZIP_DEFLATED, compresslevel=9) as f:
            for year, text in tables:
                f.writestr(f"heat-tracts-{year}.csv", text)
    say(f"tables, {(out / 'summers.zip').stat().st_size / 1e6:.0f} MB")
    with zipfile.ZipFile(out / "heat-tracts-site.zip", "w", zipfile.ZIP_STORED) as f:
        for p in sorted((out / "site").rglob("*")):
            if p.is_file():
                f.write(p, p.relative_to(out / "site"))
    say(f"all of it, {(out / 'heat-tracts-site.zip').stat().st_size / 1e6:.0f} MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], HERE.parents[2] / "deprivation-index" / "data" / "areas" / "tract-2020.gz")
