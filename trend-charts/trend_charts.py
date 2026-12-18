"""Finds the years when a trend changed and draws the chart.

    import pandas as pd
    from trend_charts import fit_trends, plot_trends

    rates = pd.read_csv("example.csv")       # columns: sex, year, rate, se
    trends = fit_trends(rates, by="sex", leave_out=[2020])
    print(trends.segments)
    plot_trends(trends, title="Colorectal cancer", unit="New cases per 100,000").savefig("trends.png", dpi=600)

This is joinpoint regression: straight lines on the log scale that meet at the
joinpoints. It follows the methods that the National Cancer Institute documents
for its Joinpoint program, with uncorrelated errors and parametric intervals.
To draw results that Joinpoint has already worked out, use read_joinpoint.
"""

from __future__ import annotations

import csv
import re
import warnings
from dataclasses import dataclass
from math import ceil, floor, log, log10
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.font_manager import FontProperties, fontManager
from matplotlib.patches import Rectangle
from matplotlib.textpath import TextPath
from scipy import stats


# ---- where joinpoints can be ----

def usual_most(n):
    """The usual limit for n points: one joinpoint from 7 points, two from 12, up to seven."""
    return min(7, max(0, (n - 2) // 5))


def room_for(n, ends=2, between=2):
    """The most joinpoints that fit, with enough points before, between and after them."""
    k = 0
    while 2 * ends + k * between + k + 1 <= n:
        k += 1
    return k


# ---- least squares ----

class Series:
    """One group's rates. With standard errors, surer rates count for more."""

    def __init__(self, years, rates, errors=None):
        self.x = np.asarray(years, float)
        rates = np.asarray(rates, float)
        self.n, self.mid = len(self.x), self.x.mean()
        self.root = np.ones(self.n) if errors is None else rates / np.asarray(errors, float)
        self.z = np.log(rates) * self.root
        self.straight = np.column_stack([np.ones(self.n), self.x - self.mid]) * self.root[:, None]
        self.basis = np.linalg.qr(self.straight)[0]

    def strip(self, values):
        """Takes out whatever one straight line explains."""
        for _ in range(2):
            values = values - self.basis @ (self.basis.T @ values)
        return values

    def hinges(self, at):
        return np.clip(self.x[:, None] - self.x[list(at)], 0, None) * self.root[:, None]


@dataclass
class Model:
    k: int           # number of joinpoints
    joins: tuple     # their positions among the points
    b: np.ndarray    # level, first slope and the change at each joinpoint
    sse: float       # what is left unexplained
    rest: np.ndarray


def search(s, most, ends=2, between=2):
    """Tries every allowed set of joinpoints and returns the best model of each size."""
    most = min(most, room_for(s.n, ends, between))
    spots, step = np.arange(ends, s.n - ends), between + 1
    best, where = np.full(most + 1, -1.0), [()] + [None] * most

    def add(path, spots, cross, pull, gain):
        size = np.diag(cross)
        now = gain + pull ** 2 / size
        d, top = len(path) + 1, now.argmax()
        if now[top] > best[d]:
            best[d], where[d] = now[top], path + (int(spots[top]),)
        if d < most:
            for i in range(len(spots) - step):
                c, rest = cross[i, i + step:], slice(i + step, None)
                add(path + (int(spots[i]),), spots[rest], cross[rest, rest] - np.outer(c, c / size[i]), pull[rest] - c * (pull[i] / size[i]), now[i])

    if most:
        h = s.strip(s.hinges(spots))
        add((), spots, h.T @ h, h.T @ s.strip(s.z), 0.0)
    models = []
    for k, joins in enumerate(where):
        design = np.column_stack([s.straight, s.hinges(joins)]) if k else s.straight
        q, r = np.linalg.qr(design)
        b = np.linalg.solve(r, q.T @ s.z)
        rest = s.z - design @ b
        models.append(Model(k, joins, b, float(rest @ rest), rest))
    return models


# ---- how many joinpoints ----

def bend(s, joins):
    """How much of what is left in two neighboring segments a bend between them explains, from 0 to 1."""
    edges, shares = (-1, *joins, s.n - 1), []
    for i, j in enumerate(joins):
        part = slice(edges[i] + 1, edges[i + 2] + 1)
        q = np.linalg.qr(s.straight[part])[0]
        y, z = s.z[part], s.hinges([j])[part, 0]
        y, z = y - q @ (q.T @ y), z - q @ (q.T @ z)
        shares.append((y @ z) ** 2 / ((y @ y) * (z @ z)))
    return max(shares)


def score(s, models):
    """BIC, the stricter BIC3, and the weighted BIC between them. The lowest score wins."""
    cost, rows = log(s.n) / s.n, []
    for m in models:
        base, weight = log(m.sse / s.n), bend(s, m.joins) if m.k else 0.0
        rows.append(dict(joinpoints=m.k, sse=m.sse, weight=weight, bic=base + (2 * m.k + 2) * cost,
                         bic3=base + (3 * m.k + 2) * cost, wbic=base + ((2 + weight) * m.k + 2) * cost))
    return pd.DataFrame(rows)


def shuffles(n, draws, seed):
    """Random orders of n points, one per column. The web page makes the same ones."""
    t = np.uint32(seed) + np.arange(1, draws * (n - 1) + 1, dtype=np.uint32) * np.uint32(0x6D2B79F5)
    t = (t ^ t >> 15) * (t | 1)
    t ^= t + (t ^ t >> 7) * (t | 61)
    roll = ((t ^ t >> 14) / 2 ** 32).reshape(draws, n - 1)
    order, rows = np.tile(np.arange(n), (draws, 1)), np.arange(draws)
    for step, i in enumerate(range(n - 1, 0, -1)):
        j = (roll[:, step] * (i + 1)).astype(int)
        order[rows, i], order[rows, j] = order[rows, j], order[rows, i]
    return order.T


def shuffle_test(s, small, big, ends=2, between=2, draws=4499, seed=7160, level=0.0):
    """Is the bigger model better than shuffled residuals would make it look? Returns p and the draws used."""
    y = s.strip((s.z - small.rest)[:, None] + small.rest[shuffles(s.n, draws, seed)])
    h, step = s.strip(s.hinges(range(ends, s.n - ends))), between + 1
    most = {small.k: np.zeros(draws), big.k: np.zeros(draws)}

    def add(d, cross, pull, gain):
        size = np.diag(cross)
        now = gain + pull ** 2 / size[:, None]
        if d in most:
            np.maximum(most[d], now.max(0), out=most[d])
        if d < big.k:
            for i in range(len(size) - step):
                c, rest = cross[i, i + step:], slice(i + step, None)
                add(d + 1, cross[rest, rest] - np.outer(c, c / size[i]), pull[rest] - np.outer(c, pull[i] / size[i]), now[i])

    add(1, h.T @ h, h.T @ y, 0.0)
    total = (y ** 2).sum(0)
    over = (total - most[small.k] >= small.sse / big.sse * (1 - 1e-12) * (total - most[big.k])).cumsum()
    if level and (stop := np.flatnonzero(1 + over >= level * (draws + 1))).size:
        draws = int(stop[0]) + 1  # it can no longer be significant
    return (1 + over[draws - 1]) / (draws + 1), draws


def choose_by_shuffling(s, models, alpha=0.05, seed=7160, **rules):
    """Starts with none against the most allowed. Each test rules out the smallest or the largest number left."""
    few, many, tests = 0, models[-1].k, []
    most = many
    while few < many:
        level = alpha / (most - few)
        p, draws = shuffle_test(s, models[few], models[many], seed=seed + len(tests), level=level, **rules)
        tests.append(dict(few=few, many=many, p=p, level=level, draws=draws))
        few, many = (few + 1, many) if p < level else (few, many - 1)
    return few, tests


# ---- what a model says ----

def percent(slope):
    return 100 * np.expm1(slope)


def describe(s, model):
    """Change per year in each segment, with its interval. As in Joinpoint, the standard errors come from
    separate lines for each segment, without the points that sit on the joinpoints."""
    edges, slopes, spread, sse, df = (-1, *model.joins, s.n), np.cumsum(model.b[1:]), [], 0.0, 0
    for a, b in zip(edges, edges[1:]):
        part = slice(a + 1, b)
        q, r = np.linalg.qr(s.straight[part])
        y = s.z[part]
        sse, df = sse + ((y - q @ (q.T @ y)) ** 2).sum(), df + len(y) - 2
        spread.append(abs(r[1, 1]))
    se = np.sqrt(sse / df) / np.array(spread)
    turns, limit = s.x[[0, *model.joins, -1]], stats.t.ppf(0.975, df)
    start = model.b[0] + model.b[1] * (s.x[0] - s.mid) + np.r_[0, np.cumsum(slopes * np.diff(turns))[:-1]]
    return pd.DataFrame({"from": turns[:-1], "to": turns[1:], "apc": percent(slopes), "low": percent(slopes - limit * se),
                         "high": percent(slopes + limit * se), "p": 2 * stats.t.sf(abs(slopes / se), df), "slope": slopes, "se": se, "start": start}).assign(
                         significant=lambda q: q.p < 0.05)


def average(segments, start=None, end=None):
    """Average change per year over any stretch of years."""
    start = segments["from"].iloc[0] if start is None else start
    end = segments["to"].iloc[-1] if end is None else end
    years = (segments["to"].clip(upper=end) - segments["from"].clip(lower=start)).clip(lower=0)
    if (years > 0).sum() == 1:
        one = segments[years > 0].iloc[0]
        return {"from": start, "to": end, "aapc": one.apc, "low": one.low, "high": one.high, "p": one.p}
    share = years / (end - start)
    b, se = (share * segments.slope).sum(), np.sqrt(((share * segments.se) ** 2).sum())
    z = stats.norm.ppf(0.975)
    return {"from": start, "to": end, "aapc": percent(b), "low": percent(b - z * se), "high": percent(b + z * se), "p": 2 * stats.norm.sf(abs(b / se))}


# ---- tables in, tables out ----

@dataclass
class Trends:
    """What fit_trends and read_joinpoint give back. Each part is a table."""
    segments: pd.DataFrame   # group, from, to, apc, low, high, p, slope, se, start, significant
    averages: pd.DataFrame   # group, from, to, aapc, low, high, p
    yearly: pd.DataFrame     # group, year, rate, se, trend, left_out

    @property
    def groups(self):
        return list(self.segments.group.unique())


def trend_at(segments, years):
    """The height of the fitted line in any years."""
    heights = []
    for year in years:
        here = segments[segments["to"] >= year]
        row = here.iloc[0] if len(here) else segments.iloc[-1]
        heights.append(np.exp(row.start + row.slope * (year - row["from"])))
    return np.array(heights)


def _gather(parts):
    """Puts the tables of all groups under each other. Each part is a name and its three tables."""
    if not parts:
        raise ValueError("No group has a trend to show.")
    tables = []
    for i in (1, 2, 3):
        tables.append(pd.concat([part[i].assign(group=part[0]) for part in parts], ignore_index=True))
        tables[-1].insert(0, "group", tables[-1].pop("group"))
        for column in {"from", "to", "year"} & set(tables[-1]):
            if (tables[-1][column] % 1 == 0).all():
                tables[-1][column] = tables[-1][column].astype(int)
    return Trends(*tables)


def fit_trends(data, by=None, year="year", rate="rate", se="se", leave_out=(), choose="wbic", most=None, least=2,
               recent=None, alpha=0.05, seed=7160):
    """Fits the trends of every group in a table and returns them as Trends.

    by         the column, or columns, that name the groups
    se         the column with standard errors. Without it, every year counts the same
    leave_out  years that stay out of the fit, such as [2020]
    choose     "wbic", "shuffle" for the permutation test, "bic", "bic3" or a number of joinpoints
    most       the most joinpoints allowed. The usual limit grows with the number of years
    least      the fewest years before, between and after joinpoints
    recent     also average the change over this many of the last years
    """
    by, leave_out, parts = [by] if isinstance(by, str) else list(by or []), list(leave_out), []
    unnamed = int(data[by].isna().any(axis=1).sum()) if by else 0
    if unnamed:
        raise ValueError(f"The {' or '.join(map(str, by))} is empty on {unnamed} of the rows. "
                         "Fill it in, for example with ffill() if the cells were merged.")
    names = data[by].astype(str).agg(", ".join, axis=1) if by else pd.Series("All", data.index)
    for name, rows in data[data[rate].notna()].groupby(names, sort=False):
        rows = rows.sort_values(year)
        use = rows[~rows[year].isin(leave_out)]
        n, zero, twice = len(use), use.loc[use[rate] <= 0, year], use.loc[use[year].duplicated(), year]
        if len(twice):
            raise ValueError(f"{name} has two rows for {twice.iloc[0]}. Add the column that tells them apart to by.")
        if n < 4 or len(zero):
            reason = "needs at least 4 years with a rate" if n < 4 else f"has a rate of 0 in {zero.iloc[0]}, which has no logarithm"
            warnings.warn(f"{name} {reason}, so it was skipped.", stacklevel=2)
            continue

        weighted = se in use and (use[se] > 0).all()
        s = Series(use[year], use[rate], use[se] if weighted else None)
        room = max(0, min(room_for(n, least, least), (n - 3) // 3))
        fixed = isinstance(choose, int)
        models = search(s, min(room, choose if fixed else usual_most(n) if most is None else most), least, least)
        if fixed:
            k = models[-1].k
        elif choose == "shuffle":
            k, _ = choose_by_shuffling(s, models, alpha, seed, ends=least, between=least)
        else:
            k = int(score(s, models)[choose].idxmin())

        segments = describe(s, models[k])
        averages, since = [average(segments)], s.x[-1] - (recent or 1) + 1
        if recent and since > s.x[0]:
            averages.append(average(segments, since))
        yearly = pd.DataFrame({
            "year": rows[year], "rate": rows[rate], "se": rows[se] if se in rows else np.nan,
            "trend": trend_at(segments, rows[year]), "left_out": rows[year].isin(leave_out),
        })
        parts.append((name, segments, pd.DataFrame(averages), yearly))
    return _gather(parts)


# ---- results from Joinpoint ----

def _open(file):
    """A text file from Joinpoint as its header and its rows."""
    raw = Path(file).read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252")
    lines = text.splitlines()
    mark = max("\t;,", key=lines[0].count)
    head, *rows = [[cell.strip() for cell in row] for row in csv.reader(lines, delimiter=mark) if any(row)]
    # Some computers write 12,3 for 12.3. A comma that cannot stand between thousands gives them away.
    cells = [cell for row in rows for cell in row]
    if any(re.fullmatch(r"-?\d*,(\d{1,2}|\d{4,})[*^]?", c) for c in cells) and not any(re.fullmatch(r"-?\d*\.\d+[*^]?", c) for c in cells):
        rows = [[c.replace(",", ".") if re.fullmatch(r"<?\s*-?\d*,\d+[*^]?", c) else c for c in row] for row in rows]
    return head, [row + [""] * (len(head) + 2 - len(row)) for row in rows]


def _number(text):
    try:
        return float(text.rstrip("*^ "))
    except ValueError:
        return np.nan


def _chance(text):
    """A p-value, which can be written as <0.001."""
    below = re.fullmatch(r"<\s*(\d*\.\d+)", text)
    return 0.0 if below and float(below[1]) <= 0.001 else _number(text)


def _unit(text):
    """How far apart two numbers are that look the same after rounding, such as 0.01 for 12.34."""
    digits = re.sub(r"[^\d.]", "", text)
    return 10.0 ** -len(digits.partition(".")[2]) if digits else 0.0


def _find(head, pattern):
    return next((i for i, title in enumerate(head) if re.fullmatch(pattern, title, re.I)), None)


def _need(found, name):
    if found is None:
        raise ValueError(f"This is not Joinpoint's {name} file. Its name ends in Export.{name}.txt.")
    return found


def _name(cells):
    return ", ".join(" ".join(cell.replace("_", " ").split()) for cell in cells) or "All"


def _years_at(rows, guess):
    """The column with the first year of each segment. Version 6.1 runs two of its titles together, so the numbers
    decide. Before the years come the number of joinpoints and the number of the segment."""
    def fits(at, as_years):
        if at < 2 or not rows:
            return False
        joins, segment, start, end = np.array([[_number(c) for c in r[at - 2:at + 2]] for r in rows]).T
        ordered = (np.minimum(start, end) >= 1800) & (np.maximum(start, end) < 2200) if as_years else start < end
        return bool(np.all((joins % 1 == 0) & (segment % 1 == 0) & (segment <= joins + 1) & ordered))
    return next((at for as_years in (True, False) for at in (guess, guess + 1, guess - 1) if fits(at, as_years)), guess)


def _read_apc(file):
    """The percent changes with their intervals and p-values, for each group and each number of joinpoints."""
    head, rows = _open(file)
    rows = [r for r in rows if sum(not np.isnan(_number(c)) for c in r) > 4]  # the titles can come again before each group
    at = _years_at(rows, _need(_find(head, ".*Segment Start.*"), "APC"))
    stars = [_number(r[at + 5]) == 1 for r in rows]
    tails = [[p for p in map(_chance, r[at + 6:]) if not np.isnan(p)] for r in rows]

    # After the star come a test statistic and a p-value, in an order that depends on the version. The p-values are the
    # ones that agree with the star. With resampled intervals a few can sit on either side of the limit.
    def agrees(i):
        good = [len(t) <= i or (0 <= t[i] <= 1 and (star if t[i] <= 0.0495 else t[i] < 0.0505 or not star)) for t, star in zip(tails, stars)]
        return any(len(t) > i for t in tails) and sum(good) >= 0.9 * len(good)

    titled = (_find(head, "P-?Value") or 0) - at - 6
    p = next((i for i in (titled, 0, 1) if i >= 0 and agrees(i)), None)
    groups = {}
    for r, star, tail in zip(rows, stars, tails):
        chance = tail[p] if p is not None and len(tail) > p else np.nan
        segment = (*map(_number, r[at:at + 5]), chance, star, _unit(r[at + 2]))
        groups.setdefault(_name(r[:at - 2]), {}).setdefault(_number(r[at - 2]), []).append(segment)
    return groups


def _read_aapc(file):
    head, rows = _open(file)
    at, p, means = _need(_find(head, "Start Obs"), "AAPC"), _find(head, "P-?Value"), {}
    for r in rows:
        if not np.isnan(_number(r[at])):
            means.setdefault(_name(r[:at - 2]), []).append([*map(_number, r[at:at + 5]), _chance(r[p]) if p else np.nan])
    return means


def _from_rates(points, has_flags):
    """The segments as the file with the rates tells them, without intervals."""
    inner = points[~points.gone].reset_index(drop=True)
    beside = lambda steps: next((inner.change[j] for j in steps if not inner.turn[j]), None)
    # Without flags, a year that was left out looks like a joinpoint, but the change is the same on both sides of it
    turns = [i for i in range(1, len(inner) - 1) if inner.turn[i] and (has_flags or beside(range(i - 1, -1, -1)) != beside(range(i + 1, len(inner))))]
    segments, edges = [], [0, *turns, len(inner) - 1]
    for a, b in zip(edges, edges[1:]):
        own = next((inner.change[i] for i in (*range(a + 1, b), a, b) if not np.isnan(_number(inner.change[i]))), None)
        apc = _number(own) if own else percent(np.log(inner.trend[b] / inner.trend[a]) / (inner.year[b] - inner.year[a]))
        segments.append((inner.year[a], inner.year[b], apc, np.nan, np.nan, np.nan, bool(own and own.endswith(("*", "^"))), _unit(own or "")))
    return segments


def _lay(segments, points):
    """Joins the segments at their ends, as high as the modeled rates. None if those do not follow them."""
    q = pd.DataFrame(sorted(segments), columns=["from", "to", "apc", "low", "high", "p", "significant", "unit"])
    q["slope"] = np.log1p(q.apc / 100)
    q["start"] = np.r_[0, np.cumsum(q.slope * (q["to"] - q["from"]))[:-1]]
    first, last = q["from"].iloc[0], q["to"].iloc[-1]
    inside = points[(points.trend > 0) & points.year.between(first, last)]
    # The file rounds the modeled rates, so the height of the line comes from all of them together
    q["start"] += np.average(np.log(inside.trend / trend_at(q, inside.year)), weights=inside.trend ** 2)
    room = 1.5 * inside.unit + inside.trend * (0.002 + q.unit.max() / 100 * (last - first))
    return q.drop(columns="unit") if (abs(trend_at(q, inside.year) - inside.trend) <= room).all() else None


def read_joinpoint(data, apc=None, aapc=None, left_out=()):
    """Reads the text files that Joinpoint exports, so that plot_trends can draw its trends.

    data      the file that ends in Export.Data.txt
    apc       the file that ends in Export.APC.txt, for intervals and p-values
    aapc      the file that ends in Export.AAPC.txt, for the averages
    left_out  years that Joinpoint left out of the fit, if the files do not tell. They show as open circles
    """
    head, rows = _open(data)
    if _find(head, r"Slope\b.*") is not None:
        raise ValueError("This run used a straight line model. Run it again in Joinpoint with the log transformation.")
    fitted, observed = _find(head, r"Modeled\b.*|Model"), _find(head, r"Observed\b.*")
    observed = fitted - 1 if observed is None and fitted is not None else observed
    change, flag, se = (_find(head, p) for p in ("APC", "Flag", "Standard Error"))
    joins, final = _find(head, "Joinpoints"), _find(head, "Final Selected Model")
    _need(None if _find(head, ".*Segment Start.*") is not None or (change is None and flag is None and apc is None) else observed, "Data")

    groups = {}
    for r in rows:
        year, rate, trend = (_number(r[i]) for i in (observed - 1, observed, fitted))
        chosen = joins is None or final is None or _number(r[joins]) == _number(r[final])
        if chosen and not np.isnan([year, rate]).any():
            flagged, changed = r[flag] if flag is not None else "", r[change] if change is not None else ""
            turn = bool(re.match(r"\W*joinpoint\b", flagged, re.I)) if flag is not None else np.isnan(_number(changed))
            gone = np.isnan(trend) or bool(re.search("exclu|omit|left out|not (used|included|in)", flagged, re.I))
            error, best = _number(r[se]) if se is not None else np.nan, _number(r[final]) if final is not None else np.nan
            groups.setdefault(_name(r[:observed - 1]), []).append((year, rate, error, trend, _unit(r[fitted]), changed, turn, gone, best))

    known, means, parts = _read_apc(apc) if apc else {}, _read_aapc(aapc) if aapc else {}, []
    for name, points in groups.items():
        points = pd.DataFrame(points, columns=["year", "rate", "se", "trend", "unit", "change", "turn", "gone", "best"]).sort_values("year", ignore_index=True)
        if points.gone.all():
            continue
        if points.year.duplicated().any():
            raise ValueError(f"{name} has more than one row for {points.year[points.year.duplicated()].iloc[0]:g}. Export only the final selected model.")
        plain, models = _from_rates(points, flag is not None), known.get(name)
        # The file with the percent changes can hold several models. The chosen one is the one that the modeled rates follow.
        order = sorted(models, key=lambda k: (k != points.best[0], k != len(plain) - 1)) if models else []
        segments = next((q for q in (_lay(m, points) for m in ([models[k] for k in order] or [plain])) if q is not None), None)
        if segments is None:
            raise ValueError(f"The modeled rates for {name} do not follow " + ("the trends in the APC file. Check that the files come from the same run." if models else
                             "one connected line. If the run did not use the jump model, give the APC file too."))
        beyond, empty = ~points.year.between(segments["from"].iloc[0], segments["to"].iloc[-1]), points.change.map(_number).isna()
        # A year without a percent change that is not a joinpoint was left out. Version 6.0.0 leaves the changes of whole groups out.
        alone = empty & ~points.year.isin([*segments["from"], *segments["to"]]) & (empty.mean() < 0.5)
        yearly = points[["year", "rate", "se"]].assign(trend=trend_at(segments, points.year), left_out=points.gone | beyond | alone | points.year.isin(left_out))
        parts.append((name, segments, pd.DataFrame(means.get(name, []), columns=["from", "to", "aapc", "low", "high", "p"]), yearly))
    return _gather(parts)


# ---- the chart ----

COLORS = ["#2b50c8", "#d95f02", "#00998a", "#4a148c", "#8e1526", "#9b6ef3", "#55555f", "#0f2a5c"]
GREYS = ["#111111", "#767676", "#444444", "#999999"] * 2
DASHES = ["-", "-", (0, (3, 1.3)), (0, (3, 1.3)), (0, (0.9, 1.1)), (0, (0.9, 1.1)), (0, (4, 1.3, 0.9, 1.3)), (0, (4, 1.3, 0.9, 1.3))]
MARKERS = ["o", "s", "^", "D"]
INK, SOFT, LINE, REST, MID = "#1b1b1f", "#5d5d66", "#e3e3e8", "#c9c9d1", "#8f8f99"


def signed(value):
    """One decimal, with a real minus sign."""
    return ("\u2212" if round(value, 1) < 0 else "") + f"{abs(value):.1f}"


def _rate_ticks(low, high, kind, most):
    """Round numbers for the rate axis, and where the axis starts and ends."""
    if kind == "log":
        low, high = low / 1.04, high * 1.04
        found = []
        for steps in ([1], [1, 3], [1, 2, 5], [1, 2, 3, 5, 7], [1, 1.5, 2, 3, 4, 5, 6, 8], [1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9]):
            ticks = [float(f"{m * 10.0 ** e:.3g}") for e in range(floor(log10(low)), ceil(log10(high)) + 1) for m in steps]
            ticks = [t for t in ticks if low <= t <= high]
            if len(ticks) > most and len(found) > 1:
                break
            found = ticks
            if len(ticks) >= min(4, most):
                break
        return found, low, high
    # From zero, unless the rates stay so far above it that the trend would be squeezed flat
    zero = kind == "zero" or (kind != "fit" and low < 0.4 * high)
    reach = (high if zero else high - low) / most or 1
    power = 10.0 ** floor(log10(reach))
    step = next(m for m in (1, 2, 2.5, 5, 10) if m * power >= reach * (1 - 1e-9)) * power
    bottom = 0 if zero else floor(low / step + 1e-9) * step
    over = (high - bottom) / step
    top = bottom + ceil(over - 1e-9) * step if over % 1 > 0.55 or over % 1 < 1e-9 else high * 1.02
    return list(np.arange(bottom, top * (1 + 1e-9), step).round(10)), bottom, top


def _year_ticks(first, last, width, size):
    """The first and the last year always show, with round years between them where they fit."""
    for step in [5, 10, 20, 25, 50, 100] if last - first > 12 else [1, 2, 5, 10]:
        each = width / max(1, last - first)
        if each * step >= size * 1.35:
            room = size * 1.35 / each
            return [first, *(y for y in range(ceil(first / step) * step, int(last) + 1, step) if y - first >= room and last - y >= room), last]
    return [first, last]


def _spread(wants, sizes, start, end, gap):
    """Moves labels along a line just enough that none of them touch."""
    order = sorted(range(len(wants)), key=lambda i: wants[i])
    gap = min(gap, max(0, (end - start - sum(sizes)) / max(1, len(sizes) - 1)))
    place = lambda b: max(start, min(end - b[1], b[2] - b[1] / 2))
    blocks = [([i], sizes[i], wants[i]) for i in order]  # members, size, where the middle wants to be
    i = 1
    while i < len(blocks):
        a, b = blocks[i - 1], blocks[i]
        if place(a) + a[1] + gap <= place(b) + 1e-9:
            i += 1
            continue
        members, size = a[0] + b[0], a[1] + gap + b[1]
        edges = np.r_[0, np.cumsum([sizes[m] + gap for m in members])[:-1]]
        middle = np.mean([wants[m] - e - sizes[m] / 2 for m, e in zip(members, edges)]) + size / 2
        blocks[i - 1:i + 1], i = [(members, size, middle)], max(1, i - 1)
    out = np.zeros(len(wants))
    for block in blocks:
        at = place(block)
        for m in block[0]:
            out[m], at = at + sizes[m] / 2, at + sizes[m] + gap
    return out


class _Pen:
    """Text and lengths in inches, measured from the top left corner of the figure."""

    def __init__(self, text):
        have = {f.name for f in fontManager.ttflist}
        self.font = next(f for f in ("Arial", "Helvetica", "Liberation Sans", "DejaVu Sans") if f in have)
        self.unit = text / 9 / 96                      # every distance grows with the text
        self.body, self.small, self.big = text, text * 0.885, text * 1.22
        self.line = 1.24 / 72

    def width(self, words, size=None, bold=False):
        font = FontProperties(family=self.font, weight="bold" if bold else "normal")
        return TextPath((0, 0), words, size=size or self.body, prop=font).get_extents().width / 72 if words.strip() else 0

    def wrap(self, words, width, size=None, bold=False):
        lines = []
        for word in words.split():
            if lines and self.width(f"{lines[-1]} {word}", size, bold) <= width:
                lines[-1] += f" {word}"
            else:
                lines.append(word)
        return lines

    def sheet(self, width, height):
        """An empty figure, with one set of axes in inches that covers all of it."""
        self.fig = plt.figure(figsize=(width, height), facecolor="white")
        self.size = width, height
        self.page = self.axes(0, 0, width, height, (0, width), (height, 0))

    def axes(self, left, top, width, height, across, down):
        w, h = self.size
        ax = self.fig.add_axes([left / w, 1 - (top + height) / h, width / w, height / h], xlim=across, ylim=down, facecolor="none")
        ax.spines[:].set_visible(False)
        ax.tick_params(length=0, pad=0)
        ax.set(xticks=[], yticks=[])
        return ax

    def put(self, ax, x, y, words, size=None, color=INK, **how):
        return ax.text(x, y, words, size=size or self.body, color=color, family=self.font, clip_on=False, **how)


# The words that the figure writes by itself
WORDS = {
    "en": {
        "rate": "Rate", "observed": "Observed rate", "fitted": "Fitted trend", "not_sure": "Not significant", "some": "Some years", "and": " and ",
        "out": ", left out of the trend", "change": "Percent change per year", "below": "The numbers under each chart are the percent change per year.",
    },
    "es": {
        "rate": "Tasa", "observed": "Tasa observada", "fitted": "Tendencia estimada", "not_sure": "No significativo", "some": "Algunos años", "and": " y ",
        "out": ", fuera de la tendencia", "change": "Cambio porcentual anual", "below": "Los números debajo de cada gráfica son el cambio porcentual anual.",
    },
}


def plot_trends(trends, title="", unit=None, source="", layout="auto", highlight=None, axis="auto", colors="color",
                changes=True, width=7.0, text=9, language="en"):
    """Draws the rates, the fitted trends and the percent change per year. Returns a matplotlib figure.

    layout     "one" chart, or "many" small ones. With "auto", up to five groups share a chart
    highlight  a group to show in color, with the others in grey
    axis       "zero", "fit" to stay close to the data, "log" or "auto"
    colors     "color" or "grey"
    changes    False leaves out the percent changes under the chart
    width      in inches. A journal page is 7, a column 3.5 (with text=8) and a slide 13.3 (with text=18)
    language   "en" or "es", for the words that you do not write yourself
    """
    if language not in WORDS:
        raise ValueError('The language is "en" or "es".')
    say = WORDS[language]
    groups = [(g, trends.yearly[trends.yearly.group == g], trends.segments[trends.segments.group == g]) for g in trends.groups]
    if highlight is not None and highlight not in trends.groups:
        raise ValueError(f"There is no group called {highlight}. The groups are {', '.join(trends.groups)}.")
    many = layout == "many" or (layout == "auto" and highlight is None and len(groups) > 5)
    if not many and highlight is None and len(groups) > len(COLORS):
        raise ValueError("One chart has colors for 8 groups. Use layout='many', or highlight one group.")
    many = many and len(groups) > 1 and highlight is None
    pen = _Pen(text)
    u, body, small = pen.unit, pen.body / 72, pen.small / 72
    pad, inner = 12 / 96, width - 24 / 96

    def look(i):
        if highlight is not None:
            return (COLORS if colors == "color" else GREYS)[0] if groups[i][0] == highlight else REST, "-", "o"
        if many:
            return (COLORS if colors == "color" else GREYS)[0 if len(groups) > len(COLORS) or colors != "color" else i], "-", "o"
        return (COLORS[i], "-", "o") if colors == "color" else (GREYS[i], DASHES[i], MARKERS[i % 4])

    # What the axes have to cover
    first, last = trends.yearly.year.min(), trends.yearly.year.max()
    heights = np.r_[trends.yearly.rate, trends.yearly.trend]
    low, high = heights[heights > 0].min(), heights.max()
    told = [g for g in groups if highlight in (None, g[0])]

    # The words above and below
    titles, units = pen.wrap(title, inner, pen.big, True), pen.wrap(say["rate"] if unit is None else unit, inner)
    head = len(titles) * pen.big * pen.line + (3 * u if titles else 0) + len(units) * pen.body * pen.line + 8 * u
    out = sorted({int(y) for _, yearly, _ in told for y in yearly.year[yearly.left_out]})
    stars = changes and any(q.significant.any() for _, _, q in told)
    hollow = changes and any(not q.significant.all() for _, _, q in told)
    left = (say["some"] if len(out) > 3 else (say["and"] if len(out) < 3 else ", ").join(map(str, out))) + say["out"]
    key = [("dot", say["observed"]), ("ring", left if out else ""), ("line", say["fitted"]), ("open", say["not_sure"] if hollow else ""), ("", "* p < 0.05" if stars else "")]
    rows, x = [[]], 0.0
    for mark, words in key:
        if words:
            room = (20 * u if mark else 0) + pen.width(words, pen.small)
            if x and x + room > inner:
                rows, x = [*rows, []], 0.0
            rows[-1].append((mark, words, x))
            x += room + 16 * u
    sources = pen.wrap(source, inner, pen.small)
    foot = 10 * u + len(rows) * small * 1.5 + len(sources) * pen.small * pen.line

    bar, deep = 4.2 * u, body * 1.02 + 8.2 * u + small * 1.25 + 8 * u  # the bars, and one row with its words
    years_room, inside = 9 * u + body * 1.15, 5 * u

    def chart(top, left, wide, tall, shown, behind, ticks, years, numbers):
        """One set of axes with the rates and the trends in it."""
        edge = (last - first) / max(1e-9, wide - 2 * inside) * inside if last > first else 0.5
        ax = pen.axes(left, top, wide, tall, (first - edge, last + edge), ticks[1:])
        if axis == "log":
            ax.set_yscale("log")
            ax.minorticks_off()
        for t in ticks[0]:
            ax.axhline(t, color=MID if t == 0 else LINE, lw=0.75 * text / 9, zorder=0)
        ax.set_ylim(ticks[1:])
        ax.set_yticks(ticks[0], [f"{t:,.6g}" for t in ticks[0]] if numbers else [], family=pen.font, size=text, color=SOFT)
        ax.tick_params(axis="y", pad=6 * u * 72)
        ax.set_xticks([])
        for year in years:
            at = (year - first + edge) / (last - first + 2 * edge) * wide
            half = pen.width(str(int(year))) / 2
            over = 0 if many else 10 * u
            at = min(max(at, half - over), wide - half + over)
            pen.page.plot([left + (year - first + edge) / (last - first + 2 * edge) * wide] * 2, [top + tall + 3 * u, top + tall + 7 * u], color=MID, lw=0.75 * text / 9)
            pen.put(pen.page, left + at, top + tall + 9 * u + body * 0.8, str(int(year)), color=SOFT, ha="center", va="baseline")
        for _, _, segments in behind:
            fine = np.linspace(first, last, 80)
            fine = fine[(fine >= segments["from"].iloc[0]) & (fine <= segments["to"].iloc[-1])]
            ax.plot(fine, trend_at(segments, fine), color=REST, lw=0.9 * text / 9, zorder=1)
        for (name, yearly, segments), (color, dash, marker) in shown:
            pale = color == REST
            fine = np.unique(np.r_[np.linspace(segments["from"].iloc[0], segments["to"].iloc[-1], 120), segments["from"]])
            ax.plot(fine, trend_at(segments, fine), color=color, ls=dash, lw=(1.1 if pale else 1.75) * text / 9, zorder=2 if pale else 3, solid_capstyle="round", label=name)
            dense = min(1, wide / max(1, last - first) / (13 * u))
            size = 4.1 * (0.55 + 0.45 * dense) * text / 9
            dots, rings = yearly[~yearly.left_out], yearly[yearly.left_out]
            ax.plot(dots.year, dots.rate, marker, color=color, ms=size, mec="white", mew=0 if pale or dense < 0.75 else 0.65 * text / 9, zorder=2 if pale else 4, clip_on=False)
            if not pale:
                ax.plot(rings.year, rings.rate, marker, ms=size * 1.05, mfc="white", mec=color, mew=text / 9, zorder=4, clip_on=False)
        own = [g for g, (color, *_) in shown if color != REST]
        if len(own) == 1 and changes:  # with one group in color, a thin line leads from each joinpoint to its year
            turns = own[0][2]["from"].iloc[1:]
            ax.vlines(turns, ticks[1], trend_at(own[0][2], turns), color=MID, lw=0.75 * text / 9, ls=(0, (2, 2.5)), zorder=1)
        return ax

    def timeline(top, left, wide, segments, color):
        """When the trend changed, and the percent change per year in between. Returns the middle of the bars."""
        at = lambda year: left + inside + (year - first) / max(1, last - first) * (wide - 2 * inside)
        labels = [signed(a) + ("*" if star else "") for a, star in zip(segments.apc, segments.significant)]
        start, end = left + inside - 6 * u, left + wide - inside + 6 * u
        size = pen.body if sum(pen.width(t, bold=True) + 5 * u for t in labels) <= end - start else pen.small
        base, y = top + body * 0.84, top + body * 0.84 + 5 * u
        middles = _spread([at((a + b) / 2) for a, b in zip(segments["from"], segments["to"])], [pen.width(t, size, True) for t in labels], start, end, 5 * u)
        for i, (words, middle, q) in enumerate(zip(labels, middles, segments.itertuples())):
            a, b = at(segments["from"].iloc[i]) + (1.6 * u if i else 0), at(segments["to"].iloc[i]) - (1.6 * u if i < len(segments) - 1 else 0)
            rim = 0 if q.significant else 0.6 * u
            pen.page.add_patch(Rectangle((a + rim, y + rim), b - a - 2 * rim, bar - 2 * rim, facecolor=color if q.significant else "white", edgecolor=color, lw=0 if q.significant else 1.2 * u * 72))
            pen.put(pen.page, middle, base, words, size, ha="center", va="baseline", weight="bold")
        turns = [str(int(t)) for t in segments["from"].iloc[1:]]
        for words, middle in zip(turns, _spread([at(int(t)) for t in turns], [pen.width(t, pen.small) for t in turns], start, end, 4 * u)):
            pen.put(pen.page, middle, y + bar + small * 1.02, words, pen.small, SOFT, ha="center", va="baseline")
        return y + bar / 2

    if not many:
        single = len(groups) == 1
        names = [[] if single else pen.wrap(g[0], max(inner * 0.2, min(inner * 0.3, 150 * u))) for g in groups]
        name_room = 4 * u if single else max(pen.width(line, bold=highlight == g[0]) for g, lines in zip(groups, names) for line in lines) + 12 * u
        ends = [trend_at(g[2], [g[2]["to"].iloc[-1]])[0] for g in groups]
        order = [i for i in np.argsort(ends)[::-1] if highlight in (None, groups[i][0])]
        extra = [max(0, len(n) * body * 1.12 + 6 * u - deep) for n in names]
        under = years_room + (13 * u + pen.small * pen.line + sum(deep + extra[i] for i in order) if changes else 0)
        stack = sum(len(n) * body * 1.12 + 3 * u for n in names)  # the chart is at least as tall as the names beside it
        tall = max(170 * u, stack, min(330 * u, (inner - name_room) * 0.56))
        ticks = _rate_ticks(low, high, axis, max(3, min(6, int(tall / (2.9 * body)))))
        pen.sheet(width, 2 * pad + head + tall + under + foot)
        left = pad + max(pen.width(f"{t:,.6g}") for t in ticks[0]) + 9 * u
        wide, top, high_up = inner + pad - name_room - left, pad + head + body * 0.5, tall - body * 0.5
        ax = chart(top, left, wide, high_up, [(g, look(i)) for i, g in enumerate(groups)], [], ticks, _year_ticks(first, last, wide - 2 * inside, pen.width("2000")), True)
        if not single:
            share = [(np.log(e / ticks[1]) / np.log(ticks[2] / ticks[1])) if axis == "log" else (e - ticks[1]) / (ticks[2] - ticks[1]) for e in ends]
            wants = [top + high_up * (1 - s) for s in share]
            spots = _spread(wants, [len(n) * body * 1.12 for n in names], top - body, top + high_up + body * 0.4, 3 * u)
            for i, (want, spot) in enumerate(zip(wants, spots)):
                pale = highlight not in (None, groups[i][0])
                if abs(want - spot) > body * 0.7:
                    pen.page.plot([left + wide - inside + 4 * u, left + wide + 8 * u], [want, spot], color=look(i)[0], lw=0.75 * text / 9)
                for j, line in enumerate(names[i]):
                    pen.put(pen.page, left + wide + 10 * u, spot + (j - (len(names[i]) - 1) / 2) * body * 1.12 + body * 0.34, line, color=SOFT if pale else INK, va="baseline", weight="bold" if highlight == groups[i][0] else "normal")
        y = top + high_up + years_room
        if changes:
            y += 10 * u
            pen.put(pen.page, left, y + small * 0.8, say["change"], pen.small, SOFT, va="baseline")
            y += pen.small * pen.line + 3 * u
            for i in order:
                middle = timeline(y + extra[i] / 2, left, wide, groups[i][2], look(i)[0])
                for j, line in enumerate(names[i]):
                    pen.put(pen.page, left + wide + 10 * u, middle + (j - (len(names[i]) - 1) / 2) * body * 1.12 + body * 0.34, line, va="baseline", weight="bold" if highlight else "normal")
                y += deep + extra[i]
    else:
        gap = 16 * u
        edge = max(pen.width(f"{t:,.6g}") for t in _rate_ticks(low, high, axis, 4)[0]) + 9 * u
        fits = max(1, min(len(groups), int((inner - edge + gap) / (112 * u + gap))))
        columns = min(range(fits, max(1, ceil(fits * 0.6)) - 1, -1), key=lambda c: -len(groups) % c)
        lanes, wide = ceil(len(groups) / columns), (inner - edge - gap * (columns - 1)) / columns
        names = [pen.wrap(g[0], wide, bold=True) for g in groups]
        tops = [max(len(n) for n in names[i * columns:(i + 1) * columns]) * body * 1.18 + 5 * u for i in range(lanes)]
        tall, under = max(84 * u, min(170 * u, wide * 0.72)), years_room + (4 * u + deep if changes else 6 * u)
        ticks = _rate_ticks(low, high, axis, max(2, min(4, int(tall / (2.6 * body)))))
        note = pen.wrap(say["below"], inner - edge, pen.small) if changes else []
        told_room = len(note) * pen.small * pen.line + 4 * u if note else 0
        pen.sheet(width, 2 * pad + head + sum(tops) + lanes * (tall + under) + told_room + foot)
        y = pad + head
        for i, g in enumerate(groups):
            lane, column = divmod(i, columns)
            if not column and i:
                y += tops[lane - 1] + tall + under
            left, top = pad + edge + column * (wide + gap), y + tops[lane]
            for j, line in enumerate(names[i]):
                pen.put(pen.page, left, y + body * 0.84 + j * body * 1.18, line, va="baseline", weight="bold")
            chart(top + body * 0.4, left, wide, tall - body * 0.4, [(g, look(i))], [o for o in groups if o is not g], ticks, [first, last], column == 0)
            if changes:
                timeline(top + tall + years_room + 4 * u, left, wide, g[2], look(i)[0])
        y += tops[-1] + tall + under
        for j, line in enumerate(note):
            pen.put(pen.page, pad + edge, y + small * 0.8 + j * pen.small * pen.line, line, pen.small, SOFT, va="baseline")
        y += told_room

    # The title on top, and what the marks mean at the bottom
    at = pad
    for line in titles:
        pen.put(pen.page, pad, at + pen.big / 72 * 0.8, line, pen.big, va="baseline", weight="bold")
        at += pen.big * pen.line
    at += 3 * u if titles else 0
    for line in units:
        pen.put(pen.page, pad, at + body * 0.8, line, color=SOFT, va="baseline")
        at += pen.body * pen.line
    y += 10 * u
    tint = SOFT if len(groups) > 1 and highlight is None else look([g[0] for g in groups].index(told[0][0]))[0]
    for row in rows:
        for mark, words, x in row:
            middle = y + small * 0.5
            if mark in ("dot", "ring"):
                pen.page.plot(pad + x + 8 * u, middle, "o", ms=4.2 * text / 9, color=tint, mfc=tint if mark == "dot" else "white", mec=tint, mew=0 if mark == "dot" else text / 9)
            elif mark == "line":
                pen.page.plot([pad + x, pad + x + 15 * u], [middle, middle], color=tint, lw=1.75 * text / 9, solid_capstyle="round")
            elif mark == "open":
                pen.page.add_patch(Rectangle((pad + x + 0.6 * u, middle - bar / 2 + 0.6 * u), 14 * u, bar - 1.2 * u, facecolor="white", edgecolor=tint, lw=1.2 * u * 72))
            pen.put(pen.page, pad + x + (20 * u if mark else 0), y + small * 0.84, words, pen.small, SOFT, va="baseline")
        y += small * 1.5
    for line in sources:
        pen.put(pen.page, pad, y + small * 0.84, line, pen.small, SOFT, va="baseline")
        y += pen.small * pen.line
    return pen.fig
