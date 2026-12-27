"""Space-time patterns in the cancer rates that CDC publishes by county, with the same numbers as the cancer pattern explorer.

    from cancer_patterns import load, analyze

    table = load("deaths", "lung", "everyone")      # CDC's rates for nine five-year periods, as the site holds them
    result = analyze(table)
    result.counties                                 # one row for each county: its pattern, its change and the tests behind them
    result.periods                                  # one row for each county and period: rate, limits, Gi* z score, hot or cold

How it works: https://omar-rosales.github.io/cancer-patterns/
Please cite: Rosales O. Cancer pattern explorer. 2026. https://omar-rosales.github.io/cancer-patterns/
The rates are from the U.S. Cancer Statistics data tables of CDC and NCI. They are for statistical reporting and analysis only, and CDC's
policy prohibits linking them with other data to identify a person.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import json
import math
import warnings
from dataclasses import dataclass, field
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd

SITE = "https://omar-rosales.github.io/"
LEAST = 5                  # a pattern needs a rate in the last period and in at least this many periods
HALF = 0.5                 # hot spots are looked for when at least this share of the counties has a rate in the last period
ROUNDING = 0.1**2 / 12     # CDC prints one decimal, and rounding to it has this variance
LEVELS = (0.01, 0.05, 0.1)
EVENTS = {"new cases": "I", "incidence": "I", "i": "I", "deaths": "M", "mortality": "M", "m": "M"}
SEXES = {"everyone": "B", "both": "B", "b": "B", "women": "F", "female": "F", "f": "F", "men": "M", "male": "M", "m": "M"}
WHY = {0: "", 1: "fewer than 16 cases", 2: "not published"}


def _get(name, source):
    raw = urlopen(Request(str(source) + name, headers={"User-Agent": "Python, omar-rosales.github.io"}), timeout=120).read() if str(source).startswith("http") else (Path(source) / name).read_bytes()
    return gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw


def county_neighbors(source=SITE):
    """(codes of the 3,143 counties of 2020, for each the places in that list of the counties that touch it)"""
    d = json.loads(_get("hot-spots/data/neighbors.gz", source))
    return d["ids"], d["near"]


def cancers(source=SITE):
    """What the site holds: the cancers, and for each measure and sex the number of counties with a rate in the newest period"""
    return json.loads(_get("cancer-patterns/data/index.json", source))


@dataclass
class Table:
    """CDC's rates for one cancer, measure and sex. The arrays have one row for each county and one column for each period."""
    head: dict
    ids: list
    near: list
    windows: list
    rate: np.ndarray
    low: np.ndarray
    high: np.ndarray
    count: np.ndarray
    why: np.ndarray
    us: np.ndarray                      # the rate of the whole country in every period
    by_year: pd.DataFrame = field(repr=False, default=None)      # the states and the country, year by year
    by_period: pd.DataFrame = field(repr=False, default=None)    # the states and the country, period by period
    names: pd.DataFrame = field(repr=False, default=None)


def load(event="deaths", cancer="lung", sex="everyone", source=SITE):
    """Reads one of the site's files. event: "new cases" or "deaths". cancer: a key from cancers(). sex: "everyone", "women" or "men"."""
    e, s = EVENTS[str(event).lower()], SEXES[str(sex).lower()]
    raw = _get(f"cancer-patterns/data/{e.lower()}-{cancer}-{s.lower()}.gz", source)
    cut = raw.index(b"\n"); head = json.loads(raw[:cut]); at = cut + 1; layers = {}
    for l in head["layers"]:
        size = l["count"] * l["bytes"]; part = raw[at:at + size]; at += size
        if len(part) != size:
            raise ValueError("The file does not have the size it should have")
        a = np.frombuffer(part, dtype={1: "u1", 2: "<u2", 4: "<u4"}[l["bytes"]])
        layers[l["key"]] = a if l["bytes"] == 1 else np.where(a == {2: 65535, 4: 4294967295}[l["bytes"]], np.nan, a.astype(float))
    n, T, A = head["counties"], len(head["windows"]), len(head["areas"]); Y = head["years"][1] - head["years"][0] + 1
    shape = lambda key, rows, cols, scale=1: (layers[key] / scale).reshape(rows, cols)
    ids, near = county_neighbors(source)
    if len(ids) != n:
        raise ValueError("The file and the list of counties do not belong together")
    wide = lambda r, c, keys, cols, times: pd.DataFrame({"area": np.repeat(head["areas"], cols), times[0]: np.tile(times[1], A), **{name: shape(k, A, cols, sc).ravel() for name, k, sc in keys}})
    by_year = wide(A, Y, [("rate", "srate", head["scale"]), ("low", "slow", head["scale"]), ("high", "shigh", head["scale"]), ("count", "scount", 1)], Y, ("year", np.arange(head["years"][0], head["years"][1] + 1)))
    by_period = wide(A, T, [("rate", "frate", head["scale"]), ("low", "flow", head["scale"]), ("high", "fhigh", head["scale"]), ("count", "fcount", 1)], T, ("period", head["windows"]))
    c = json.loads(_get("places/data/counties.gz", source)); names = pd.DataFrame({"fips": c["ids"], "name": c["names"], "people": c["people"]}).set_index("fips").reindex(ids)
    return Table(head, ids, near, head["windows"], shape("rate", n, T, head["scale"]), shape("low", n, T, head["scale"]), shape("high", n, T, head["scale"]), shape("count", n, T), layers["why"].reshape(n, T),
                 by_period[by_period.area == "US"].rate.to_numpy(), by_year, by_period, names)


def p_of(z):
    return math.erfc(abs(z) / math.sqrt(2)) if z == z else math.nan


_p = np.frompyfunc(p_of, 1, 1)


def cut_off(p, alpha):
    """The largest p that counts when a share alpha of the finds may be false (Benjamini and Hochberg)"""
    p = np.asarray(p, float); p = np.sort(p[~np.isnan(p)])
    ok = np.flatnonzero(p <= alpha * np.arange(1, len(p) + 1) / len(p))
    return float(p[ok[-1]]) if len(ok) else -1.0


def error_of(low, high):
    """The standard error of a published rate, from its 95% confidence limits"""
    return np.sqrt(((high - low) / 3.92) ** 2 + ROUNDING)


def gi_star(rate, near):
    """Gi* of Getis and Ord for every county in every period, against all counties of the same period. NaN where there is no rate."""
    n, T = rate.shape; z = np.full((n, T), np.nan)
    for t in range(T):
        x = rate[:, t]; ok = ~np.isnan(x); N = int(ok.sum())
        if N < 2:
            continue
        mean = x[ok].mean(); s = math.sqrt(max((x[ok] ** 2).mean() - mean**2, 0.0))
        if not s > 0:
            continue
        filled = np.where(ok, x, 0.0)
        for i in np.flatnonzero(ok):
            j = [i, *near[i]]; w = int(ok[j].sum()); spread = s * math.sqrt((N * w - w * w) / (N - 1))
            if spread > 0:
                z[i, t] = (filled[j].sum() - mean * w) / spread
    return z


def pattern(spots, z, p, alpha):
    """The pattern of one place by the rules of the Emerging Hot Spot Analysis. spots: 1 hot, -1 cold, 0 neither, for every period tested."""
    n = len(spots)
    if not n:
        return None, None
    last = spots[-1]
    for side, kind in ((1, "hot"), (-1, "cold")):
        on = [s == side for s in spots]; many = sum(on)
        if not many:
            continue
        if many / n >= 0.9:
            if last != side:
                return kind, "historical"
            return kind, ("intensifying" if z * side > 0 else "diminishing") if p <= alpha else "persistent"
        if last != side:
            continue
        run = 0
        while run < n and on[n - 1 - run]:
            run += 1
        if run == many and -side not in spots:
            return kind, "new" if many == 1 else "consecutive"
        return kind, "oscillating" if -side in spots else "sporadic"
    return None, None


def own_change(rate, low, high, a=0, b=-1):
    """Each county's own change from the first period to the last: percent, and z and p of the ratio of the two rates on the log scale"""
    x1, x2 = rate[:, a], rate[:, b]
    with np.errstate(all="ignore"):
        spread = lambda t: np.where(low[:, t] > 0, (np.log(high[:, t]) - np.log(low[:, t])) / 3.92, error_of(low[:, t], high[:, t]) / rate[:, t])
        ok = ~np.isnan(x1) & ~np.isnan(x2) & (x1 > 0) & (x2 > 0)
        percent = np.where(ok, (x2 / x1 - 1) * 100, np.nan); z = np.where(ok, (np.log(x2) - np.log(x1)) / np.hypot(spread(a), spread(b)), np.nan)
    return percent, z, _p(z).astype(float)


def change_around(rate, low, high, near, us, a=0, b=-1):
    """The change of a county and its neighbors together against the country: the average of their rates, each divided by the country's rate"""
    n = len(rate); before = np.full(n, np.nan); after = before.copy(); z = before.copy(); size = np.zeros(n, int)
    if not (us[a] > 0 and us[b] > 0):
        return before, after, z, z.copy(), size
    both = ~np.isnan(rate[:, a]) & ~np.isnan(rate[:, b])
    y1, y2 = rate[:, a] / us[a], rate[:, b] / us[b]; v = (error_of(low[:, a], high[:, a]) / us[a]) ** 2 + (error_of(low[:, b], high[:, b]) / us[b]) ** 2
    for i in np.flatnonzero(both):
        j = [i, *(k for k in near[i] if both[k])]; m = len(j)
        before[i], after[i], size[i] = y1[j].sum() / m, y2[j].sum() / m, m; z[i] = (after[i] - before[i]) / (math.sqrt(v[j].sum()) / m)
    return before, after, z, _p(z).astype(float), size


@dataclass
class Result:
    counties: pd.DataFrame
    periods: pd.DataFrame
    z: np.ndarray = field(repr=False)
    spot: np.ndarray = field(repr=False)
    level: np.ndarray = field(repr=False)
    cut: float = 0.0
    cut_change: float = 0.0
    cut_around: float = 0.0
    lasting: int = 0


def analyze(table, alpha=0.05, correct=True):
    """Hot and cold spots of every period, the pattern of every county over the periods, and the change from the first period to the last"""
    rate, low, high, near, n, T = table.rate, table.low, table.high, table.near, *table.rate.shape
    if np.mean(~np.isnan(rate[:, -1])) < HALF:
        warnings.warn("Fewer than half of the counties have a rate in the last period. The page shows no hot spots for such a table, because most neighborhoods are empty.", stacklevel=2)
    z = gi_star(rate, near); p = _p(z).astype(float)
    cut = cut_off(p.ravel(), alpha) if correct else alpha; cuts = [cut_off(p.ravel(), a) if correct else a for a in LEVELS]
    with np.errstate(invalid="ignore"):
        spot = np.where(np.isnan(z), 9, np.where(p <= cut, np.sign(z), 0)).astype(int)
        level = np.where(np.isnan(z), 9, np.where(p <= cuts[0], 3, np.where(p <= cuts[1], 2, np.where(p <= cuts[2], 1, 0))) * np.sign(z)).astype(int)
    percent, own_z, own_p = own_change(rate, low, high); cut_change = cut_off(own_p, alpha) if correct else alpha
    before, after, around_z, around_p, size = change_around(rate, low, high, near, table.us)
    kinds, patterns, tested, few, lasting, kept = [None] * n, [None] * n, np.zeros(n, int), np.zeros(n, bool), [], {}
    for i in range(n):
        at = np.flatnonzero(spot[i] != 9); tested[i] = len(at)
        if not len(at):
            continue
        if at[-1] != T - 1 or len(at) < LEAST:
            few[i] = True
            continue
        kept[i] = [int(s) for s in spot[i, at]]; kinds[i], patterns[i] = pattern(kept[i], 0, 2, alpha)
        if patterns[i] == "persistent" and not math.isnan(around_z[i]):
            lasting.append(i)
    cut_around = cut_off(around_p[lasting], alpha) if correct else alpha
    for i in lasting:
        kinds[i], patterns[i] = pattern(kept[i], around_z[i], around_p[i], cut_around)
    with np.errstate(invalid="ignore"):
        changed = np.where(np.isnan(own_z), 9, np.where(own_p <= cut_change, np.sign(own_z), 0)).astype(int)
    names = table.names if table.names is not None else pd.DataFrame(index=table.ids)
    counties = pd.DataFrame({"fips": table.ids, "name": names["name"].to_numpy() if "name" in names else None, "people": names["people"].to_numpy() if "people" in names else None, "kind": np.array(kinds, dtype=object), "pattern": np.array(patterns, dtype=object), "periods_tested": tested, "too_few_periods": few,
                             "periods_hot": (spot == 1).sum(1), "periods_cold": (spot == -1).sum(1), "change_percent": percent, "change_z": own_z, "change_p": own_p, "change_beyond_chance": changed,
                             "relative_before": before, "relative_after": after, "relative_z": around_z, "relative_p": around_p, "relative_counties": size}).reset_index(drop=True)
    periods = pd.DataFrame({"fips": np.repeat(table.ids, T), "period": np.tile(table.windows, n), "rate": rate.ravel(), "low": low.ravel(), "high": high.ravel(), "count": table.count.ravel(),
                            "no_rate_because": [WHY[int(w)] for w in table.why.ravel()], "gi_z": z.ravel(), "gi_p": p.ravel(), "spot": np.where(spot.ravel() == 9, np.nan, spot.ravel()),
                            "confidence": np.where(level.ravel() == 9, np.nan, np.select([np.abs(level.ravel()) == 3, np.abs(level.ravel()) == 2, np.abs(level.ravel()) == 1], [99, 95, 90], 0))})
    return Result(counties, periods, z, spot, level, cut, cut_change, cut_around, len(lasting))
