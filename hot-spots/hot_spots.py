"""Finds hot and cold spots in space and time, with the same numbers as the hot spot tracker.

    import pandas as pd
    from hot_spots import find_hot_spots

    d = pd.read_csv("rates.csv", dtype={"fips": str})            # one row for each county and year
    places, years = find_hot_spots(d, place="fips", time="year", value="rate")

places has one row for each place with its pattern, and years one row for each place and year with its Gi* z score.
How it works: https://omar-rosales.github.io/hot-spots/
Please cite: Rosales O. Hot spot tracker. 2026. https://omar-rosales.github.io/hot-spots/

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import json
import math
import warnings
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd

SITE = "https://omar-rosales.github.io/"
# Counties that changed, each with the county of 2020 that holds the same people. The last nine are Connecticut's planning regions.
COUNTIES = {"12025": "12086", "30113": "30031", "46113": "46102", "51515": "51019", "51560": "51005", "51780": "51083", "02261": "02063", "02270": "02158", "09110": "09003",
            "09120": "09001", "09130": "09007", "09140": "09009", "09150": "09015", "09160": "09005", "09170": "09009", "09180": "09011", "09190": "09001"}


def county_neighbors(source=SITE):
    """{county code: [codes of the counties that touch it]}, for the counties of 2020"""
    name = "hot-spots/data/neighbors.gz"
    raw = urlopen(Request(source + name, headers={"User-Agent": "Python, omar-rosales.github.io"}), timeout=120).read() if str(source).startswith("http") else (Path(source) / name).read_bytes()
    d = json.loads(gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw)
    return {c: [d["ids"][j] for j in near] for c, near in zip(d["ids"], d["near"])}


def neighbors_of(shapes, place):
    """The same for your own map, from a GeoDataFrame with one row for each place. Two places are neighbors when they touch."""
    from itertools import chain
    a, b = shapes.sindex.query(shapes.geometry, predicate="intersects")
    ids, out = shapes[place].to_numpy(), {c: [] for c in shapes[place]}
    for i, j in zip(chain(a), chain(b)):
        if i != j:
            out[ids[i]].append(ids[j])
    return out


def p_of(z):
    return math.erfc(abs(z) / math.sqrt(2)) if z == z else math.nan


def cut_off(p, alpha):
    """The largest p that counts when a share alpha of the finds may be false (Benjamini and Hochberg)"""
    p = np.sort(p[~np.isnan(p)])
    ok = np.flatnonzero(p <= alpha * np.arange(1, len(p) + 1) / len(p))
    return p[ok[-1]] if len(ok) else -1.0


def gi_star(x, near, lag=1, all_years=True):
    """Gi* of Getis and Ord for every row (place) and column (year). near[i] holds the rows around row i."""
    n, years = x.shape
    z = np.full(x.shape, np.nan)
    seen, filled = ~np.isnan(x), np.nan_to_num(x)
    rows = np.repeat(np.arange(n), [len(v) + 1 for v in near])
    cols = np.concatenate([np.r_[i, np.asarray(v, int)] for i, v in enumerate(near)])
    number, total = np.zeros(x.shape), np.zeros(x.shape)
    np.add.at(number, rows, seen[cols].astype(float))
    np.add.at(total, rows, filled[cols])
    for t in range(years):
        first = max(0, t - lag)
        part = x if all_years else x[:, first:t + 1]
        size, mean, s = (~np.isnan(part)).sum(), np.nanmean(part), np.nanstd(part)
        if not s > 0:
            continue
        w, total_t = number[:, first:t + 1].sum(1), total[:, first:t + 1].sum(1)
        spread = s * np.sqrt(np.maximum(0, (size * w - w * w) / (size - 1)))
        good = seen[:, t] & (spread > 0)
        z[good, t] = (total_t[good] - mean * w[good]) / spread[good]
    return z


def mann_kendall(x):
    """z, p and tau, with the corrections for ties and for continuity"""
    x = x[~np.isnan(x)]
    n = len(x)
    if n < 4:
        return math.nan, math.nan, math.nan
    s = int(np.sign(x[None, :] - x[:, None])[np.triu_indices(n, 1)].sum())
    ties = np.unique(x, return_counts=True)[1]
    variance = (n * (n - 1) * (2 * n + 5) - (ties * (ties - 1) * (2 * ties + 5)).sum()) / 18
    z = 0.0 if s == 0 or variance == 0 else (s - math.copysign(1, s)) / math.sqrt(variance)
    return z, p_of(z), s / (n * (n - 1) / 2)


def pattern(spots, z, p, alpha):
    """The name of the pattern, by the published rules of the Emerging Hot Spot Analysis in ArcGIS Pro"""
    spots = list(spots)
    n = len(spots)
    for side, kind in ((1, "hot"), (-1, "cold")):
        many = spots.count(side)
        if not many:
            continue
        if many / n >= 0.9:
            if spots[-1] != side:
                return f"historical {kind} spot"
            return f"{'persistent' if p != p or p > alpha else 'intensifying' if z * side > 0 else 'diminishing'} {kind} spot"
        if spots[-1] != side:
            continue
        run = next((k for k, s in enumerate(reversed(spots)) if s != side), n)
        if run == many and -side not in spots:
            return f"{'new' if many == 1 else 'consecutive'} {kind} spot"
        return f"{'oscillating' if -side in spots else 'sporadic'} {kind} spot"
    return "no pattern"


def smooth_rates(counts, people):
    """Pulls the rates of small places towards the rate of all places of the year (global empirical Bayes, Marshall 1991)"""
    r, use = counts / np.where(people > 0, people, np.nan), (people > 0) & ~np.isnan(counts)
    n = np.where(use, people, 0.0)
    mean = np.where(use, counts, 0.0).sum(0) / n.sum(0)
    a = np.maximum(0, np.nansum(n * (r - mean) ** 2, 0) / n.sum(0) - mean / (n.sum(0) / use.sum(0)))
    with np.errstate(invalid="ignore", divide="ignore"):
        c = np.where(a + mean / n > 0, a / (a + mean / n), 0.0)
    return np.where(use, mean + c * (r - mean), np.nan)


def find_hot_spots(df, place, time, value=None, count=None, population=None, neighbors=None, lag=1, all_years=None, alpha=0.05, correct=True, source=SITE):
    """Returns two tables: one row for each place, and one row for each place and year.

    place, time     the columns with the codes and the years (or any other steps that sort in order)
    value           the column with a rate or another number. Or give count and population instead, and the rates are smoothed
    neighbors       {code: [codes around it]}. Left out, the codes are those of U.S. counties
    lag             how many years before count as neighbors too
    all_years       True compares with all places in all years, so a change in the whole country makes nearly every place hot or
                    cold. False compares with the years of the neighborhood. Left out, it is True for a value and False for counts
    alpha, correct  the level of the tests, and whether it is corrected for doing so many (false discovery rate)

    Rows with the same place and time are added up if they are counts, and averaged if they are values.
    """
    all_years = value is not None if all_years is None else all_years
    d = df.assign(**{place: df[place].astype(str).str.strip()})
    if neighbors is None:
        neighbors = county_neighbors(source)
        d[place] = d[place].str.replace(r"\.0$", "", regex=True).str.zfill(5).replace(COUNTIES)
    known = d[place].isin(neighbors)
    if not known.all():
        warnings.warn(f"{(~known).sum():,} of {len(d):,} rows have a place without neighbors, such as {d[place][~known].iloc[0]}. They are left out.", stacklevel=2)
    d = d[known]
    if value is None:
        # A row without a count says nothing about its people. One without people leaves the place out in that year.
        g = d[d[count].notna()].groupby([place, time])
        counts = g[count].sum().astype(float).unstack()
        people = g[population].sum().astype(float).mask(g[population].count() < g.size()).unstack()
        x = pd.DataFrame(smooth_rates(counts.to_numpy(), people.to_numpy()) * 1e5, counts.index, counts.columns)
    else:
        x = d.pivot_table(index=place, columns=time, values=value, aggfunc="mean").astype(float)
    row = {c: i for i, c in enumerate(x.index)}
    near = [[row[c] for c in neighbors[i] if c in row] for i in x.index]
    z = gi_star(x.to_numpy(), near, lag, all_years)
    p = np.vectorize(p_of, otypes=[float])(z)
    cut = cut_off(p.ravel(), alpha) if correct else alpha
    spot = np.where(np.isnan(z), np.nan, np.where(p <= cut, np.sign(z), 0))
    out = []
    for i, code in enumerate(x.index):
        ok = ~np.isnan(z[i])
        s = spot[i, ok].astype(int)
        t = mann_kendall(z[i])
        out.append((code, pattern(s, t[0], t[1], alpha) if ok[-1] else "not tested", int(ok.sum()), int((s == 1).sum()), int((s == -1).sum()), *t))
    places = pd.DataFrame(out, columns=[place, "pattern", "years_tested", "years_hot", "years_cold", "trend_z", "trend_p", "trend_tau"])
    years = pd.DataFrame({place: np.repeat(x.index, x.shape[1]), time: np.tile(x.columns, len(x)), "value": x.to_numpy().ravel(), "gi_z": z.ravel(), "gi_p": p.ravel(), "spot": pd.Series(spot.ravel()).map({1: "hot", -1: "cold", 0: "neither"})})
    places.attrs["p_needed"] = cut
    return places, years
