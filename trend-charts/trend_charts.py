"""Finds the years when a trend changed and draws the chart.

    import pandas as pd
    from trend_charts import fit_trends, plot_trends

    rates = pd.read_csv("example.csv")       # columns: sex, year, rate, se
    trends = fit_trends(rates, by="sex", leave_out=[2020])
    print(trends.segments)
    print(trends.models)                     # every number of joinpoints that was tried
    print(trends.estimates)                  # intercept, slope and change of slope of the chosen model
    plot_trends(trends, title="Colorectal cancer", unit="New cases per 100,000").savefig("trends.png", dpi=600)

This is joinpoint regression: straight lines on the log scale that meet at the
joinpoints. It follows the methods that the National Cancer Institute documents
for its Joinpoint program. To compare groups, use compare_groups for the tests of
the same line and of parallel lines, and compare_averages for the difference of
their average changes. To draw results that Joinpoint has already worked out,
use read_joinpoint. Rates by quarter, month, week or day go through to_time first, which
turns their dates into the numbers that fit_trends takes as its years.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""

from __future__ import annotations

import csv
import functools
import re
import unicodedata
import warnings
from dataclasses import dataclass, replace
from datetime import date, datetime
from math import ceil, floor, inf, log, log10, nan, sqrt
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.font_manager import FontProperties, fontManager
from matplotlib.patches import Rectangle
from matplotlib.textpath import TextPath
from scipy import linalg, special, stats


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
    """One group's rates, ready for the fit. With standard errors, surer rates count for more.

    scale   "log" for a percent change per year, "linear" for a change in the rate itself
    phi     how much of one year's chance error is still there a year later, from 0 to 1
    spacing how far apart two neighboring points in time are: 1 for years, and 1 / 12 for months that are counted in years.
            phi is the share that is still there one such step later
    jump    the first year that was counted in a new way. The size of the jump is estimated
    ratio   how many the new way counts for each one that the old way did, if that is known. spread is its standard error
    finer   how many places between two years a joinpoint can have. With 0 it is always on a year
    jump_as "program" to compute everything around an estimated jump as NCI's program does. It fits the jump with the trend,
            but leaves it out of the standard errors of the trend, of the weighted BIC, of the count of parameters and of the
            residuals that the permutation test shuffles. Without it, the jump counts everywhere, as its paper describes
    cov     the variance-covariance matrix of the rates, as survey software gives it for estimates that share sampled units
            from year to year. It takes the place of the standard errors, and row i belongs to the i-th rate
    errors_as "matrix" to take the standard errors of the results from the matrix as it is, which is right when the matrix
            is the whole truth about the errors. Without it they are scaled by the scatter around the trend, as weighted
            least squares does. design_df is then the degrees of freedom of the survey design, usually the number of
            sampled clusters minus the number of strata. Without it the intervals come from the normal distribution
    """

    def __init__(self, years, rates, errors=None, scale="log", phi=0.0, jump=None, ratio=None, spread=0.0, finer=0, spacing=1.0, jump_as=None,
                 cov=None, errors_as=None, design_df=None):
        self.x, rates = np.asarray(years, float), np.asarray(rates, float)
        self.n, self.mid, self.linear = len(self.x), self.x.mean(), scale == "linear"
        self.jump, self.ratio, self.finer = jump, ratio, finer
        self.dense, self.tri, self.part = cov is not None, None, None
        self.given, self.free = self.dense and errors_as == "matrix", float(design_df) if design_df and design_df > 0 else inf
        self.phi = phi = 0.0 if self.dense else phi
        errors = None if errors is None else np.asarray(errors, float)
        if self.dense:
            cov = check_matrix(cov, self.n)
        if ratio is not None:
            old = self.x < jump
            # The error of a rate times a ratio that has an error of its own. The last part is tiny, and NCI's program has it too.
            errors = None if errors is None else np.where(old, np.sqrt((errors * ratio) ** 2 + (rates * spread) ** 2 + (errors * spread) ** 2), errors)
            if self.dense:
                # A known ratio scales the old rates and their entries, and its own error widens their variances
                times = np.where(old, ratio, 1.0)
                cov = cov * np.outer(times, times) + np.diag(np.where(old, (rates ** 2 + np.diag(cov)) * spread ** 2, 0.0))
            rates = np.where(old, rates * ratio, rates)
        if self.dense:
            # The errors of the logarithms follow from those of the rates: every entry is divided by its two rates, as in NCI's program
            self.part = cov if self.linear else cov / np.outer(rates, rates)
            self.tri = _triangle(self.part)
            self.root = 1 / np.sqrt(np.diag(self.part))
        else:
            self.root = np.ones(self.n) if errors is None else 1 / errors if self.linear else rates / errors
        # Errors that go together are taken apart first, so that the rest can treat them as independent. With a matrix that is its
        # lower triangle, and with errors that carry over from year to year it is one step back.
        self.keep = phi ** (np.diff(self.x) / spacing) if phi else None
        self.z = self.weigh(rates if self.linear else np.log(rates))
        columns = [np.ones(self.n), self.x - self.mid]
        if jump is not None and ratio is None:
            columns.append((self.x >= jump).astype(float))
        self.fixed = self.weigh(np.column_stack(columns))
        self.parameters = len(columns)
        # What the numbers around the fit count as the model: everything, or only the line where the jump is left out of them
        self.program = jump_as == "program" and len(columns) > 2
        self.aux = self.fixed[:, :2] if self.program else self.fixed
        self.counted = self.aux.shape[1]
        self.basis = np.linalg.qr(self.fixed)[0]
        # Rates that lie exactly on a line leave only rounding errors. Whatever is smaller than this counts as nothing left.
        self.floor = 1e-20 * float(((self.root * rates if self.linear else self.root) ** 2).sum())

    def weigh(self, values):
        if self.tri is not None:
            return linalg.solve_triangular(self.tri, values, lower=True)
        shape = (-1,) + (1,) * (np.ndim(values) - 1)
        values = values * self.root.reshape(shape)
        if self.keep is not None:
            keep = self.keep.reshape(shape)
            values[1:] = (values[1:] - keep * values[:-1]) / np.sqrt(1 - keep ** 2)
        return values

    def strip(self, values):
        """Takes out whatever one straight line explains, and the jump."""
        for _ in range(2):
            values = values - self.basis @ (self.basis.T @ values)
        return values

    def at(self, places):
        """The year of a place. Place 5.5 is halfway between the sixth and the seventh year."""
        return np.interp(np.asarray(places, float), np.arange(self.n), self.x)

    def window(self, start, stop):
        """A stretch of the series on its own, from one place up to another, as a function that takes prepared columns.
        With a matrix, the errors of the stretch are those of its own part of the matrix, so a column goes back to what it
        was and is taken apart again with that part alone. With errors that carry over, only the first point of the stretch
        changes: it no longer has a point before it to lean on."""
        if self.tri is not None:
            low = _triangle(self.part[start:stop, start:stop])
            return lambda values: linalg.solve_triangular(low, (self.tri @ values)[start:stop], lower=True)
        if self.keep is not None and 0 < start < stop:
            def take(values):
                out, first = np.array(values[start:stop], float), values[0]
                for i in range(1, start + 1):
                    first = values[i] * np.sqrt(1 - self.keep[i - 1] ** 2) + self.keep[i - 1] * first
                out[0] = first
                return out
            return take
        return lambda values: values[start:stop]

    def hinges(self, places):
        return self.weigh(np.clip(self.x[:, None] - self.at(list(places)), 0, None))


def check_matrix(cov, n):
    """A matrix of variances and covariances has one row and one column for every rate, the same number on both sides of
    its diagonal, and variances above zero. Returns it as numbers, or says which of these fails."""
    try:
        cov = np.array(cov, float)
    except (TypeError, ValueError):
        raise ValueError("The matrix has an entry that is not a number, or rows of different lengths.") from None
    if cov.shape != (n, n):
        raise ValueError(f"The matrix needs {n} rows and {n} columns, one for every rate. It has {' by '.join(map(str, cov.shape))}.")
    if not np.isfinite(cov).all():
        raise ValueError("The matrix has an entry that is not a number.")
    spread = np.diag(cov)
    if not (spread > 0).all():
        raise ValueError("The variances on the diagonal of the matrix have to be above zero.")
    if (abs(cov - cov.T) > 1e-6 * np.sqrt(np.outer(spread, spread))).any():
        raise ValueError("The matrix has to be the same on both sides of its diagonal.")
    return (cov + cov.T) / 2


def _triangle(v):
    """The lower triangle whose product with itself, turned over, gives the matrix. Only a matrix that can be the variances
    and covariances of real numbers has one, which is called positive definite."""
    try:
        low = np.linalg.cholesky(v)
    except np.linalg.LinAlgError:
        low = None
    if low is None or not (np.diag(low) ** 2 > 1e-10 * np.diag(v)).all():
        raise ValueError("The matrix cannot be the variances and covariances of real numbers, because it is not positive definite.")
    return low


@dataclass
class Model:
    k: int           # number of joinpoints
    joins: tuple     # their places among the points
    b: np.ndarray    # level, first slope and the change at each joinpoint
    sse: float       # what is left unexplained
    rest: np.ndarray
    jump: float = None


def fit_at(s, joins):
    """The model with joinpoints at these places."""
    k = len(joins)
    design = np.column_stack([s.fixed[:, :2], s.hinges(joins), s.fixed[:, 2:]])
    q, r = np.linalg.qr(design)
    b = np.linalg.solve(r, q.T @ s.z)
    rest = s.z - design @ b
    return Model(k, tuple(joins), b[:k + 2], max(s.floor, float(rest @ rest)), rest, float(b[k + 2]) if s.parameters > 2 else None)


TIE = 1e-10  # what can be a rounding error, as a share of all that is to be explained
LIMIT = 3e7  # how many sets of joinpoints to try at most


class Grid:
    """The places where joinpoints can be, and the sums for trying them together."""

    def __init__(self, s, most, ends, between, light=False):
        j = np.add.outer(np.arange(s.n - 1), np.arange(s.finer + 1) / (s.finer + 1)).ravel()
        self.spots = j[(np.ceil(j) >= ends) & (s.n - np.floor(j) - 1 >= ends)]
        # The first place after each one that leaves enough years in between
        self.next = np.searchsorted(np.ceil(self.spots), np.floor(self.spots) + 1 + between)
        self.most = min(most, room_for(s.n, ends, between))
        if not light:  # the sums for trying every set, which a long series does without
            self.h = s.strip(s.hinges(self.spots))
            self.cross = self.h.T @ self.h

    def affordable(self):
        """A long series, such as ten years of months, or places between years can give billions of sets, so that fewer joinpoints have to do."""
        ways = np.ones(len(self.spots))
        for k in range(self.most):
            if k:
                ways = np.r_[ways[::-1].cumsum()[::-1], 0][self.next]
            if ways.sum() > LIMIT:
                return k
        return self.most

    def places(self, path):
        return tuple(int(v) if v % 1 == 0 else float(v) for v in self.spots[list(path)])

    @staticmethod
    def first(now, total):
        """The best place for each series. Two places can explain exactly as much, such as a bend right before or right after
        a jump. Then the earlier one counts."""
        top = (now >= now.max(0) - TIE * total).argmax(0)
        return top, now[top, np.arange(len(top))]

    def walk(self, k, pull, take):
        """Goes through every allowed set of up to k joinpoints. pull has one column for each series of rates.
        take(path, start, now) gets how much each place from start on would explain together with the path."""
        own = np.diag(self.cross)

        def add(path, start, cross, pull, gain):
            size = np.diag(cross).copy()
            fine = size > 1e-12 * own[start:]
            size[~fine] = np.inf  # says nothing that the others do not say already
            now = gain + pull ** 2 / size[:, None]
            take(path, start, now)
            if len(path) + 1 < k:
                for i in np.flatnonzero(fine):
                    skip = self.next[start + i] - start
                    if skip < len(size):
                        c = cross[i, skip:]
                        add(path + (start + i,), start + skip, cross[skip:, skip:] - np.outer(c, c / size[i]), pull[skip:] - np.outer(c, pull[i] / size[i]), now[i])

        if k and len(self.spots):
            add((), 0, self.cross, pull, 0.0)


def search(s, most, ends=2, between=2, quick=False):
    """Tries every allowed set of joinpoints and returns the best model of each size. With quick, a series that is too long
    for that is built knot by knot instead, which finds the same sets."""
    light, rest = Grid(s, most, ends, between, light=True), s.strip(s.z)
    if quick and _can_build(s, ends, between) and (quick == "always" or light.affordable() < light.most):
        models = [fit_at(s, light.places(path)) for path in _build_best(s, light, rest @ rest, rest) if path is not None]
        enough = next((i for i, m in enumerate(models) if m.sse <= s.floor), len(models))
        return models[:enough + 1]
    g = Grid(s, most, ends, between)
    g.most = g.affordable()
    best, where, total = np.full(g.most + 1, -1.0), [()] + [None] * g.most, rest @ rest

    def take(path, start, now):
        d, (top, value) = len(path) + 1, g.first(now, total)
        if value[0] > best[d] + TIE * total or where[d] is None:
            best[d], where[d] = value[0], path + (start + int(top[0]),)

    g.walk(g.most, (g.h.T @ rest)[:, None], take)
    models = [fit_at(s, g.places(path)) for path in where if path is not None]
    enough = next((i for i, m in enumerate(models) if m.sse <= s.floor), len(models))
    return models[:enough + 1]          # nothing is left for more joinpoints to explain


# ---- long series ----

# Trying every set is out of reach for a long series: 7 joinpoints among 120 months are billions of sets. The same answer comes
# from building the line knot by knot. With the joinpoints so far fixed, the smallest error up to the last of them depends only
# on the height of the line there, and it is a parabola in that height. Of all the ways to arrive at a place, only those whose
# parabola is the lowest one for some height can still be part of the best set, and these are few. Fearnhead, Maidstone and
# Letchford (2019) describe this idea for changes of slope. The result is the set that trying every set would find.
# It works for joinpoints on the observations, with at least 2 observations before the first and after the last joinpoint and
# at least 1 between two, and without a jump whose size is estimated.

def _can_build(s, ends, between):
    return type(s) is Series and s.parameters == 2 and not s.finer and not s.dense and ends >= 2 and between >= 1


def _forwards(s, rest):
    """The series as the builder reads it."""
    return {"n": s.n, "x": s.x, "mid": s.mid, "o": s.fixed[:, 0], "l": s.fixed[:, 1], "z": rest}


def _backwards(q):
    """The same series from the end to the start."""
    return {"n": q["n"], "x": (q["mid"] - q["x"])[::-1], "mid": 0.0, "o": q["o"][::-1], "l": -q["l"][::-1], "z": q["z"][::-1]}


def _free_lines(q, most):
    """The smallest error that the observations from i on can have with at most r + 1 separate straight lines, for r up to
    most - 1. No set of r joinpoints after i can do better there, because its line is straight between them and has to be
    continuous too."""
    n, o, l, z = q["n"], q["o"], q["l"], q["z"]
    least = np.zeros((max(1, most), n + 1))
    for i in range(n - 1, -1, -1):
        part = l[i:] - (q["x"][i] - q["mid"]) * o[i:]
        s11, s1l, sll, s1z, slz, szz = (np.cumsum(v) for v in (o[i:] * o[i:], o[i:] * part, part * part, o[i:] * z[i:], part * z[i:], z[i:] * z[i:]))
        det = s11 * sll - s1l * s1l
        fine = det > 1e-12 * s11 * sll
        cost = np.where(fine, np.maximum(0, szz - (s1z * s1z * sll - 2 * s1z * slz * s1l + slz * slz * s11) / np.where(fine, det, 1)), 0.0)
        least[0, i] = cost[-1]                     # cost[j - i] is the error of one line through the observations i to j
        for r in range(1, len(least)):
            least[r, i] = min(least[r - 1, i], (cost[:-1] + least[r - 1, i + 1:n]).min()) if n - i > 1 else least[r - 1, i]
    return least


def _lower(parts, q, tol):
    """The lowest of several parabolas a v² + b v + c: stretches of v, each with the parabola that is lowest there. The new one
    joins where it is lower than the others by more than tol. Returns the same list if that is nowhere."""
    out, won = [], False

    def put(lo, hi, p):
        nonlocal won
        if hi > lo:
            if out and out[-1][2] is p:
                out[-1][1] = hi
            else:
                out.append([lo, hi, p])
            won = won or p is q

    for lo, hi, p in parts:
        da, db, dc = q[0] - p[0], q[1] - p[1], q[2] - p[2] + tol   # the new one is lower where da v² + db v + dc < 0
        start, end, outside = None, None, False                    # that is between start and end, or outside of them
        if da == 0:
            if db == 0:
                if dc < 0:
                    start, end = -inf, inf
            elif db > 0:
                start, end = -inf, -dc / db
            else:
                start, end = -dc / db, inf
        else:
            disc = db * db - 4 * da * dc
            if disc > 0:
                h = -0.5 * (db + (-sqrt(disc) if db < 0 else sqrt(disc)))
                start, end = sorted((h / da, dc / h))
                outside = da < 0
            elif da < 0:
                start, end = -inf, inf
        if start is None:
            put(lo, hi, p)
        elif outside:
            a, b = min(hi, start), max(lo, end)
            put(lo, a, q)
            put(max(lo, a), min(hi, b), p)
            put(b, hi, q)
        else:
            a, b = max(lo, start), min(hi, end)
            if b > a:
                put(lo, a, p)
                put(a, b, q)
                put(b, hi, p)
            else:
                put(lo, hi, p)
    return out if won else parts


def _lowest(qa, qb, qc, limit, tol):
    """Which of these parabolas are the lowest one somewhere below the limit: their numbers, in no particular order."""
    top, parts, left = (0.0, 0.0, limit), None, np.arange(len(qa))
    parts = [[-inf, inf, top]]
    while len(left):
        a, b, c = qa[left], qb[left], qc[left]
        worst, where = np.full(len(left), inf), []
        for lo, hi, p in parts:
            da, db, dc = a - p[0], b - p[1], c - p[2] + tol
            low = (da * lo + db) * lo + dc if lo > -inf else np.where((da < 0) | ((da == 0) & (db > 0)), -inf, inf)
            high = (da * hi + db) * hi + dc if hi < inf else np.where((da < 0) | ((da == 0) & (db < 0)), -inf, inf)
            with np.errstate(divide="ignore", invalid="ignore"):
                v = np.where(da > 0, -db / (2 * da), nan)
                dip = np.where((v > lo) & (v < hi), dc - db * db / (4 * da), np.where((da == 0) & (db == 0), dc, inf))
            here = np.minimum(np.minimum(low, high), dip)
            where.append(int(here.argmin()))
            worst = np.minimum(worst, here)
        lower = worst < 0
        if not lower.any():
            break
        # The one that is lower by the most in each stretch goes in first, and what is left is looked at again
        for i in dict.fromkeys(where):
            if lower[i]:
                parts = _lower(parts, (float(a[i]), float(b[i]), float(c[i]), int(left[i])), tol)
        left = left[lower]
        inside = {p[3] for _, _, p in parts if p is not top}
        left = left[~np.isin(left, list(inside))] if inside else left
    return sorted({p[3] for _, _, p in parts if p is not top})


class _Builder:
    """For every place b, the parabolas that are left when the last of d joinpoints is at b: the error of everything up to b as
    a function of the height v of the line at b. first and last are the parabolas of a straight line from the start to b and
    from b to the end. Nothing whose error is above the limit of its place is kept, because it cannot be part of an answer.
    own says whether the observation at a joinpoint counts with the part before it (1) or with the part after it (0)."""

    def __init__(self, q, spots, reach, tol, own=1):
        self.q, self.spots, self.reach, self.tol, self.m = q, np.asarray(spots, int), np.asarray(reach, int), tol, len(spots)
        self.cut, self.tau, self.levels = self.spots + own, q["x"][self.spots] - q["mid"], []
        self.first, self.last = (np.array([self._free(*rows(b), self.tau[b]) for b in range(self.m)]).reshape(-1, 3)
                                 for rows in (lambda b: (0, self.cut[b]), lambda b: (self.cut[b], q["n"])))

    def _free(self, start, end, t):
        o, z = self.q["o"][start:end], self.q["z"][start:end]
        part = self.q["l"][start:end] - t * o
        s11, s1l, sll, s1z, slz, szz = o @ o, o @ part, part @ part, o @ z, part @ z, z @ z
        return s11 - s1l * s1l / sll, -2 * (s1z - s1l * slz / sll), szz - slz * slz / sll

    def grow(self, limit):
        """The next level, from the one before it. limit[b] is the largest error up to b that still matters. A level holds
        the parabolas a, b and c, where each one comes from (the place and the parabola before it), and where each place starts."""
        d, m, q = len(self.levels), self.m, self.q
        if not d:
            keep = np.flatnonzero(self.first[:, 2] - self.first[:, 1] ** 2 / (4 * self.first[:, 0]) < limit) if m else np.zeros(0, int)
            self.levels.append({"abc": self.first[keep], "place": keep, "from": np.full(len(keep), -1), "start": np.searchsorted(keep, np.arange(m + 1))})
            return
        was, parts, places, parents = self.levels[-1], [], [], []
        o, l, z, xs = q["o"], q["l"], q["z"], q["x"][self.spots]
        for b in range(m):
            count = was["start"][self.reach[b] + 1] if self.reach[b] >= 0 else 0    # the parabolas of all places that b can follow
            if not count or not limit[b] > 0:
                continue
            a = was["place"][:count]
            first = int(self.cut[a[0]])
            # The observations between a and b, with time counted from b, summed from b downwards
            rows = slice(first, int(self.cut[b]))
            part = l[rows] - self.tau[b] * o[rows]
            sums = [np.cumsum(v[::-1]) for v in (o[rows] * o[rows], o[rows] * part, part * part, o[rows] * z[rows], part * z[rows], z[rows] * z[rows])]
            s11, s1l, sll, s1z, slz, szz = (v[self.cut[b] - self.cut[a] - 1] for v in sums)
            # The line between the two joinpoints is set by its heights u at a and v at b, and its error is
            # AA u² + BB v² + 2 AB u v - 2 Az u - 2 Bz v + szz
            gap = xs[b] - xs[a]
            AA = sll / (gap * gap)
            BB, AB, Az, Bz = s11 + 2 * s1l / gap + AA, -s1l / gap - AA, -slz / gap, s1z + slz / gap
            pa, pb, pc = was["abc"][:count].T
            A, e = pa + AA, pb - 2 * Az
            qa, qb, qc = BB - AB * AB / A, -2 * Bz - AB * e / A, pc + szz - e * e / (4 * A)
            fine = np.flatnonzero(qc - qb * qb / (4 * qa) < limit[b])
            if len(fine):
                kept = fine[_lowest(qa[fine], qb[fine], qc[fine], limit[b], self.tol)]
                parts.append(np.column_stack([qa[kept], qb[kept], qc[kept]]))
                places.append(np.full(len(kept), b))
                parents.append(kept)
        place = np.concatenate(places) if places else np.zeros(0, int)
        self.levels.append({"abc": np.concatenate(parts) if parts else np.zeros((0, 3)), "place": place,
                            "from": np.concatenate(parents) if parents else np.zeros(0, int), "start": np.searchsorted(place, np.arange(m + 1))})

    def whole(self, d):
        """The error of the whole series for each parabola of a level, with a straight line after its last joinpoint."""
        level = self.levels[d]
        (a, b, c), (la, lb, lc) = level["abc"].T, self.last[level["place"]].T
        return c + lc - (b + lb) ** 2 / (4 * (a + la))

    def walk(self, d, i):
        """The places of the joinpoints that lead to parabola i of a level."""
        path = []
        for level in self.levels[d::-1]:
            path.insert(0, int(level["place"][i]))
            i = level["from"][i]
        return tuple(path)


def _build_best(s, g, total, rest):
    """The best set of each size, as trying every set finds it. Sets that are equally good within rounding count as the same,
    and then the earliest one is taken, as there. What makes this quick is that most of what could be built is never needed:
    a start of d joinpoints up to a place matters only if its error, plus the least that the rest of the series can add, stays
    within the error of a set that is already known. Such sets come from adding the best single joinpoint to the best smaller
    set."""
    q, m, slack = _forwards(s, rest), len(g.spots), TIE * total
    reach = np.searchsorted(g.next, np.arange(m), side="right") - 1   # the last place before b that leaves enough observations in between
    builder, after, at = _Builder(q, g.spots, reach, 1e-13 * total), _free_lines(q, g.most), [()]
    allowed = lambda path: all(g.next[a] <= b for a, b in zip(path, path[1:]))

    def more(path):
        """The best place for one more joinpoint in a set. What it explains is its share of what the set leaves over, once
        the set is taken out of it as well."""
        can = [v for v in range(m) if v not in path and allowed(tuple(sorted(path + (v,))))]
        if not can:
            return inf, None
        have = np.linalg.qr(np.column_stack([s.fixed, s.hinges(g.spots[list(path)])]))[0]
        strip = lambda v: v - have @ (have.T @ (v - have @ (have.T @ v))) - have @ (have.T @ v)
        h, left = strip(s.hinges(g.spots[can])), strip(rest)
        size = (h * h).sum(0)
        gain = np.where(size > 1e-12, (h.T @ left) ** 2 / np.where(size > 1e-12, size, 1), -1)
        best = tuple(sorted(path + (can[int(gain.argmax())],)))
        return fit_at(s, g.places(best)).sse, best

    # known[k] is the error of some set of k joinpoints, so the best set of that size is no worse
    known, path = np.full(g.most + 1, total), ()
    for k in range(1, g.most + 1):
        sse, path = more(path)
        if path is None:
            break
        known[k] = min(total, sse)
    for d in range(g.most):
        if d and at[d] is not None:
            known[d + 1] = min(known[d + 1], more(at[d])[0])
        # A start of d + 1 joinpoints that ends at b can become a set of k, with k - d - 1 joinpoints after b
        builder.grow(np.max([known[k] - after[k - d - 1][builder.cut] for k in range(d + 1, g.most + 1)], axis=0) + slack)
        ends = builder.whole(d)
        if not len(ends):
            at.append(None)
            continue
        close = sorted(builder.walk(d, i) for i in np.flatnonzero(ends <= ends.min() + slack))
        at.append(close[0])
        known[d + 1] = min(known[d + 1], float(ends.min()))
    return at


def _build_ranges(s, g, k, total, rest, limit):
    """For each joinpoint of a model, the first and the last place that it has in any set whose error is at most the limit.
    The series is built from the start and from the end, and the two meet at each place."""
    q, m, tol, slack = _forwards(s, rest), len(g.spots), 1e-13 * total, TIE * total
    back = _backwards(q)
    ahead = _Builder(q, g.spots, np.searchsorted(g.next, np.arange(m), side="right") - 1, tol, 1)
    behind = _Builder(back, (s.n - 1 - g.spots.astype(int))[::-1], m - 1 - g.next[::-1], tol, 0)
    after, before = _free_lines(q, k), _free_lines(back, k)
    for d in range(k):
        ahead.grow(limit - after[k - d - 1][ahead.cut] + slack)
        behind.grow(limit - before[k - d - 1][behind.cut] + slack)
    low, high = [inf] * k, [-inf] * k
    for i in range(k):
        front, rear = ahead.levels[i], behind.levels[k - i - 1]
        for b in range(m):
            f, e = front["abc"][front["start"][b]:front["start"][b + 1]], rear["abc"][rear["start"][m - 1 - b]:rear["start"][m - b]]
            if len(f) and len(e):
                a, v, c = (f[:, None, j] + e[None, :, j] for j in range(3))
                if (c - v * v / (4 * a)).min() <= limit:
                    low[i], high[i] = min(low[i], b), max(high[i], b)
    return low, high


# ---- how many joinpoints ----

def _span(columns):
    """The directions that the columns span, without columns that say nothing new."""
    basis = np.zeros((len(columns), 0))
    for c in columns.T:
        v = c - basis @ (basis.T @ c)
        v = v - basis @ (basis.T @ v)
        if v @ v > 1e-12 * (c @ c):
            basis = np.column_stack([basis, v / np.sqrt(v @ v)])
    return basis


def _near(s, joins, i):
    """The two segments around a joinpoint on their own, and what a straight line through both explains."""
    edges = (-1, *joins, s.n - 1)
    take = s.window(floor(edges[i]) + 1, floor(edges[i + 2]) + 1)
    return take, _span(take(getattr(s, "aux", s.fixed)))


def bend(s, joins):
    """How much of what is left in two neighboring segments a bend between them explains, from 0 to 1."""
    shares = []
    for i, j in enumerate(joins):
        take, q = _near(s, joins, i)
        y, z = take(s.z), take(s.hinges([j])[:, 0])
        y, z = y - q @ (q.T @ y), z - q @ (q.T @ z)
        size = (y @ y) * (z @ z)
        shares.append((y @ z) ** 2 / size if size > 0 else 0.0)
    return max(shares)


def score(s, models):
    """BIC, the stricter BIC3, the weighted BIC between them and the modified BIC. The lowest score wins."""
    n, p, rows = len(s.z), getattr(s, "counted", s.parameters), []
    cost = log(n) / n
    for m in models:
        base, weight = log(m.sse / n), bend(s, m.joins) if m.k else 0.0
        bic, mbic = base + (2 * m.k + p) * cost, np.inf
        if n - m.k - 3 > 0:
            size = 2 * np.log(abs(np.diag(np.linalg.qr(np.column_stack([s.fixed, s.hinges(m.joins)]))[1]))).sum()
            mbic = bic + size / n - 2 / n * special.gammaln((n - m.k - 3) / 2) - (m.k + 3) / n * log(m.sse)
        rows.append(dict(joinpoints=m.k, sse=m.sse, weight=weight, bic=bic, bic3=base + (3 * m.k + p) * cost,
                         wbic=base + ((2 + weight) * m.k + p) * cost, mbic=mbic))
    return pd.DataFrame(rows)


def choose_by_data(s, models):
    """BIC finds small changes and BIC3 avoids false ones. Where they disagree, the data decide which of the two to trust."""
    scores, largest = score(s, models), models[-1]
    a, b = models[int(scores.bic.idxmin())], models[int(scores.bic3.idxmin())]
    scatter = largest.sse / (len(s.z) - getattr(s, "counted", s.parameters) - 2 * largest.k)

    def plainness(m):
        """How plainly the weakest joinpoint shows, measured against the scatter around the largest model."""
        shown = []
        for i, j in enumerate(m.joins):
            take, q = _near(s, m.joins, i)
            z = take(s.hinges([j])[:, 0])
            z = z - q @ (q.T @ z)
            shown.append(m.b[i + 2] ** 2 * (z @ z) / scatter)
        return min(shown, default=0.0)

    one, two = plainness(a), plainness(b)
    return a.k if a.k == b.k or max(one, two) <= 10 or abs(one - two) > 200 else b.k


def dice(count, seed):
    """Random numbers from 0 to 1, the same ones as on the web page."""
    t = np.uint32(seed) + np.arange(1, count + 1, dtype=np.uint32) * np.uint32(0x6D2B79F5)
    t = (t ^ t >> 15) * (t | 1)
    t ^= t + (t ^ t >> 7) * (t | 61)
    return (t ^ t >> 14) / 2 ** 32


def shuffles(n, draws, seed):
    """Random orders of n points, one per column."""
    roll, order, rows = dice(draws * (n - 1), seed).reshape(draws, n - 1), np.tile(np.arange(n), (draws, 1)), np.arange(draws)
    for step, i in enumerate(range(n - 1, 0, -1)):
        j = (roll[:, step] * (i + 1)).astype(int)
        order[rows, i], order[rows, j] = order[rows, j], order[rows, i]
    return order.T


B_LIMIT = 2.5758293035489004  # how far the B-value may go before a permutation test stops: the normal point that leaves 0.005 beyond


@functools.lru_cache(maxsize=64)
def bvalue(draws, level, c=B_LIMIT):
    """The B-value rule that stops a permutation test early (Fay, Kim and Hachey 2007, Kim 2010).

    After n draws, w of them at least as extreme as the data, the B-value is (w - n level) / sqrt(draws level (1 - level)).
    The test stops once it leaves -c..c, or once the draws that are left can no longer change the answer. Returns
    verdict(w, n), which is 1 once the test stops as not significant, -1 once it stops as significant and 0 while it
    goes on, and the valid p of every point (w, n) where it can stop: the chance, with every true p equally likely, that
    a test stops at a point whose share w / n is at most the share of this point."""
    wide, edge = c * sqrt(draws * level * (1 - level)), level * (draws + 1)

    def verdict(w, n):
        up, down = (1 + w >= edge) | (w - n * level >= wide), (1 + w + draws - n < edge) | (w - n * level <= -wide)
        return np.where(up, 1, np.where(down, -1, 0))

    start, chance, stops = 0, np.ones(1), []
    for n in range(1, draws + 1):
        if not len(chance):
            break
        w, after = start + np.arange(len(chance)), np.zeros(len(chance) + 1)
        after[:-1] += chance * (n - w) / (n + 1)
        after[1:] += chance * (w + 1) / (n + 1)
        still = np.flatnonzero(verdict(start + np.arange(len(after)), n) == 0)
        a, b = (int(still[0]), int(still[-1]) + 1) if len(still) else (len(after), len(after))
        stops += [(start + i, n, float(after[i])) for i in range(a)] + [(start + i, n, float(after[i])) for i in range(len(after) - 1, b - 1, -1)]
        start, chance = start + a, after[a:b]
    stops.sort(key=functools.cmp_to_key(lambda x, y: x[0] * y[1] - y[0] * x[1]))
    p, total, i = {}, 0.0, 0
    while i < len(stops):
        j = i
        while j < len(stops) and stops[j][0] * stops[i][1] == stops[i][0] * stops[j][1]:
            total += stops[j][2]
            j += 1
        for w, n, _ in stops[i:j]:
            p[w, n] = min(1.0, total)
        i = j
    return verdict, p


def shuffle_test(s, small, big, ends=2, between=2, draws=4499, seed=7160, level=0.0, rule=None):
    """Is the bigger model better than shuffled residuals would make it look? Returns p and the draws used.

    With a level above 0 it stops as soon as the test can no longer be significant, which is faster and leaves the
    decision unchanged, but the p then rests on fewer draws. With rule="bvalue" it stops by the B-value rule instead.
    Without either, the choice of joinpoints uses every draw."""
    # NCI's program shuffles what is left after the trend alone, so the jump is still in it
    rest = small.rest + small.jump * s.fixed[:, 2] if getattr(s, "program", False) and small.jump is not None else small.rest
    y = s.strip((s.z - rest)[:, None] + rest[shuffles(len(s.z), draws, seed)])
    g, most = Grid(s, big.k, ends, between), {small.k: np.zeros(draws), big.k: np.zeros(draws)}

    def take(path, start, now):
        if len(path) + 1 in most:
            np.maximum(most[len(path) + 1], now.max(0), out=most[len(path) + 1])

    g.walk(big.k, g.h.T @ y, take)
    total = (y ** 2).sum(0)
    over = (total - most[small.k] >= small.sse / big.sse * (1 - 1e-12) * (total - most[big.k])).cumsum()
    if rule == "bvalue" and level:
        verdict, valid = bvalue(draws, level)
        used = int(np.flatnonzero(verdict(over, np.arange(1, draws + 1)))[0]) + 1
        return valid[int(over[used - 1]), used], used
    if level and (stop := np.flatnonzero(1 + over >= level * (draws + 1))).size:
        draws = int(stop[0]) + 1  # it can no longer be significant
    return (1 + over[draws - 1]) / (draws + 1), draws


def choose_by_shuffling(s, models, alpha=0.05, seed=7160, fewest=0, early=False, **rules):
    """Starts with the fewest against the most allowed. Each test rules out the smallest or the largest number left.
    With early, a test stops as soon as it can no longer be significant, which Joinpoint calls curtailed. With
    early="bvalue" it stops by the B-value rule. Joinpoint's command-line version has the same three choices."""
    few, many, tests = min(fewest, models[-1].k), models[-1].k, []
    most = many
    while few < many:
        level = alpha / (most - few)
        p, draws = shuffle_test(s, models[few], models[many], seed=seed + len(tests), level=level if early else 0.0, rule="bvalue" if early == "bvalue" else None, **rules)
        tests.append(dict(few=few, many=many, p=p, level=level, draws=draws))
        few, many = (few + 1, many) if p < level else (few, many - 1)
    return few, tests


def pick(s, models, rule="wbic", alpha=0.05, seed=7160, draws=4499, fewest=0, ends=2, between=2, early=False):
    """The number of joinpoints by one rule, and the steps of the permutation test if that was the rule."""
    fewest = min(fewest, models[-1].k)
    if isinstance(rule, (int, np.integer)):
        return models[-1].k, []
    if rule == "shuffle":
        return choose_by_shuffling(s, models, alpha, seed, fewest=fewest, early=early, draws=draws, ends=ends, between=between)
    if rule == "data":
        return choose_by_data(s, models[fewest:]), []
    return int(score(s, models)[rule].iloc[fewest:].idxmin()), []


# ---- what a model says ----

def percent(slope):
    return 100 * np.expm1(slope)


def _apart(s, model):
    """Standard errors of the slopes as in Joinpoint, from separate lines for each segment, without the points that sit
    on the joinpoints. With a jump whose size is estimated, the segment that holds the jump has it in its line, as the
    paper of the jump model says (Chen and others 2020), and the error of the jump comes from that line too. NCI's program
    takes the errors of the slopes from lines without the jump instead, and with jump_as="program" so does this.
    Returns the errors, their degrees of freedom, and the error of the jump with its degrees of freedom (or None)."""
    edges, leap, room = (-1, *model.joins, s.n), s.parameters > 2, 0.0
    plain, full = {"sse": 0.0, "df": 0, "spread": []}, {"sse": 0.0, "df": 0, "spread": []}
    for a, b in zip(edges, edges[1:]):
        part = slice(floor(a) + 1, ceil(b))
        y, line = s.z[part], s.fixed[part, 1]
        for into, columns in ((plain, s.fixed[part, :1]), (full, np.delete(s.fixed[part], 1, axis=1))) if leap else ((plain, s.fixed[part, :1]),):
            q = _span(columns)
            r = line - q @ (q.T @ line)
            size = r @ r if len(y) > 1 and r @ r > 1e-12 * (line @ line) else 0.0
            used = q.shape[1] + 1
            if size:
                q = np.column_stack([q, r / np.sqrt(size)])
            into["sse"], into["df"] = into["sse"] + ((y - q @ (q.T @ y)) ** 2).sum(), into["df"] + len(y) - min(used, len(y))
            into["spread"].append(size)
        if leap:
            # What this segment knows about the jump beyond its own line. Only the segment that the jump falls into knows anything.
            q, v = _span(s.fixed[part, :2]) if len(y) > 1 else _span(s.fixed[part, :1]), s.fixed[part, 2]
            left = v - q @ (q.T @ v)
            if left @ left > 1e-12 * (v @ v):
                room = left @ left
    use, last = full if leap and not s.program else plain, full if leap else plain
    with np.errstate(divide="ignore", invalid="ignore"):
        errors = np.sqrt(max(s.floor, use["sse"]) / use["df"] / np.array(use["spread"])) if use["df"] else np.full(len(use["spread"]), np.nan)
    jump = (np.sqrt(max(s.floor, last["sse"]) / last["df"] / room), last["df"]) if room and last["df"] > 0 else None
    return errors, use["df"], jump


def _joined(s, model):
    """With a matrix, or with errors that carry over, the errors of the years go together, so the lines of the segments cannot
    be fitted one by one. They are fitted together instead. Each segment has a level and a slope of its own, and every point
    that sits on a joinpoint gets a level of its own, which leaves that point out. Without correlation this gives the numbers
    of _apart. Returns the errors of the slopes, their degrees of freedom, the error of the jump with its degrees of
    freedom (or None), how the errors of the slopes go together, and what estimates needs for the intercepts."""
    edges, k, leap, index = (-1, *model.joins, s.n), model.k, s.parameters > 2, np.arange(s.n)
    level, slope, columns, hold = [], [], [], -1
    for i, (a, b) in enumerate(zip(edges, edges[1:])):
        start, stop = floor(a) + 1, ceil(b)
        inside = (index >= start) & (index < stop)
        level.append(len(columns) if stop > start else -1)
        if stop > start:
            columns.append(inside.astype(float))
        slope.append(len(columns) if stop - start > 1 else -1)
        if stop - start > 1:
            columns.append(np.where(inside, s.x - s.mid, 0.0))
        if leap and stop > start and s.x[start] < s.jump <= s.x[stop - 1]:
            hold = i                                                  # this segment has years before and after the jump
    columns += [(index == j).astype(float) for j in model.joins if j % 1 == 0]
    design, tail = s.weigh(np.column_stack(columns)), None
    if hold >= 0:
        # The jump as its own segment sees it, so that the levels of the later segments stay their own. The jump is part of these
        # lines where its segment can tell it from its own line. A segment of two years around the jump cannot.
        step = s.weigh(((index > edges[hold]) & (index < edges[hold + 1]) & (s.x >= s.jump)).astype(float))
        q = np.linalg.qr(design)[0]
        left = step - q @ (q.T @ step)
        left = left - q @ (q.T @ left)
        tail = step if left @ left > 1e-12 * (step @ step) else None

    def read(d):
        q, r = np.linalg.qr(d)
        back = np.linalg.inv(r)
        rest = s.z - q @ (q.T @ s.z)
        rest, left = rest - q @ (q.T @ rest), s.n - d.shape[1]
        with np.errstate(divide="ignore"):
            square = 1.0 if s.given else np.divide(max(s.floor, float(rest @ rest)), left)
        return left, s.free if s.given else left, back @ back.T * square

    plain = read(design)
    full = read(np.column_stack([design, tail])) if tail is not None else plain
    left, df, v = plain if s.program else full
    lost = hold >= 0 and tail is None and not s.program
    at = lambda i, j: v[i, j] if i >= 0 and j >= 0 else nan
    errors = np.array([inf if slope[i] < 0 or (lost and i == hold) else sqrt(at(slope[i], slope[i])) for i in range(k + 1)])
    links = np.array([[at(slope[i], slope[j]) if slope[i] >= 0 and slope[j] >= 0 else inf if i == j else 0.0 for j in range(k + 1)] for i in range(k + 1)])
    with np.errstate(invalid="ignore"):
        wide = np.sqrt(np.array([at(level[i], level[i]) - 2 * s.mid * at(level[i], slope[i]) + s.mid ** 2 * at(slope[i], slope[i]) for i in range(k + 1)]))
    together = np.array([at(level[i], slope[i]) - s.mid * at(slope[i], slope[i]) for i in range(k + 1)])
    jump = (sqrt(full[2][-1, -1]), full[1]) if tail is not None and (s.given or full[0] > 0) else None
    return errors, df, jump, links, (wide, together)


def _at_once(s, model):
    """Standard errors from the whole model at once. The slopes then share information, and links says how."""
    v = np.linalg.inv(np.linalg.qr(np.column_stack([s.fixed[:, :2], s.hinges(model.joins), s.fixed[:, 2:]]))[1])
    left, k = s.n - s.parameters - 2 * model.k, model.k
    df = s.free if s.given else left
    v = v @ v.T * (1.0 if s.given else model.sse / left)
    links = v[1:k + 2, 1:k + 2].cumsum(0).cumsum(1)
    return np.sqrt(np.diag(links)), df, links, np.sqrt(v[-1, -1]) if s.parameters > 2 else None


def _errors(s, model):
    """The standard errors of the slopes, their degrees of freedom, how they go together (None if they do not), the
    standard error of the jump with its degrees of freedom (None without an estimated jump), and what estimates needs
    for the intercepts where the lines were fitted together (None otherwise)."""
    leap = s.parameters > 2
    one = _joined(s, model) if s.dense or s.phi else (*_apart(s, model), None, None)
    whole = _at_once(s, model) if leap else None
    jump = None
    if leap:
        # From the lines where one of them holds the jump. Where a joinpoint sits right beside the jump, no line does, and the error
        # comes from the whole model at once. NCI's program then divides by the degrees of freedom that it counts without the jump.
        if one[2] is not None:
            jump = one[2]
        elif s.program and not s.given:
            jump = (whole[3] * np.sqrt(whole[1] / (s.n - 2 - 2 * model.k)), one[1] if one[1] > 0 else whole[1])
        else:
            jump = (whole[3], whole[1])
    if not leap or s.program or (one[1] > 0 and np.isfinite(one[0]).all()):
        return one[0], one[1], one[3], jump, one[4]
    return whole[0], whole[1], whole[2], jump, None


def describe(s, model, level=0.95, jump_level=None):
    """Change per year in each segment, with its interval. Returns the table of the segments, how the errors of their
    slopes go together (None if they do not), and what is known about the jump."""
    se, df, links, leap, _ = _errors(s, model)
    slopes, per = np.cumsum(model.b[1:]), (lambda v: v) if s.linear else percent
    turns, limit = np.r_[s.x[0], s.at(list(model.joins)), s.x[-1]], stats.t.ppf((1 + level) / 2, df)
    # With a known ratio the model is in the new way of counting, and the heights go back to the old one
    height = model.b[0] + model.b[1] * (s.x[0] - s.mid) - (0 if s.ratio is None else log(s.ratio))
    start = height + np.r_[0, np.cumsum(slopes * np.diff(turns))[:-1]]
    table = pd.DataFrame({"from": turns[:-1], "to": turns[1:], "apc": per(slopes), "low": per(slopes - limit * se), "high": per(slopes + limit * se),
                          "p": 2 * stats.t.sf(abs(slopes / se), df), "slope": slopes, "se": se, "start": start}).assign(significant=lambda q: q.p < 1 - level + 1e-12)
    jump = None
    if s.jump is not None:
        i = int(np.argmax(s.x >= s.jump))
        jump = {"at": (s.x[i - 1] + s.x[i]) / 2, "first": s.x[i], "ratio": s.ratio, "low": np.nan, "high": np.nan, "p": np.nan}
        if s.ratio is None:
            # The interval of the ratio comes from the interval of its logarithm, so it agrees with the test. NCI's program also
            # shows an interval that is the same distance to both sides of the ratio, which is ratio_low and ratio_high here.
            size, (wide, free) = model.jump, leap
            far, ratio = stats.t.ppf((1 + (jump_level or level)) / 2, free), np.exp(size)
            jump |= {"ratio": ratio, "low": np.exp(size - far * wide), "high": np.exp(size + far * wide), "p": 2 * stats.t.sf(abs(size / wide), free),
                     "value": size, "value_se": wide, "df": free, "ratio_se": ratio * wide, "ratio_low": ratio - far * ratio * wide,
                     "ratio_high": ratio + far * ratio * wide, "ratio_p": 2 * stats.t.sf(abs((ratio - 1) / (ratio * wide)), free)}
    return table, links, jump


def estimates(s, model):
    """The numbers of a model as the Model Estimates tab of Joinpoint lists them. Every segment has an intercept, which is
    the height of its line in year 0 on the fitted scale, and a slope. From the second segment on there is also the change
    of the slope at its start. The standard errors of the slopes are those of describe. Where they come from separate
    lines for each segment, so do those of the intercepts, and the error of a change is the root of the summed squares
    of the errors of its two slopes, as in Joinpoint. covariance is that of a segment's intercept with its slope."""
    k, joins = model.k, s.at(list(model.joins))
    se, df, links, _, lines = _errors(s, model)
    slopes, changes = np.cumsum(model.b[1:]), np.r_[np.nan, model.b[2:]]
    heights = model.b[0] - model.b[1] * s.mid - np.r_[0.0, np.cumsum(model.b[2:] * joins)]
    wide, change_se, together = np.full(k + 1, np.nan), np.full(k + 1, np.nan), np.full(k + 1, np.nan)
    if lines is not None:
        # Lines that were fitted together: the errors of two neighboring slopes go together, which the error of their difference takes in
        wide, together = lines
        with np.errstate(invalid="ignore"):
            change_se[1:] = np.sqrt(se[1:] ** 2 + se[:-1] ** 2 - 2 * np.diag(links, -1))
    elif links is None:
        # The same lines as for the slopes: one for each segment, with the jump in the segment that holds it unless it is left out
        edges, width = (-1, *model.joins, s.n), 2 if s.program else s.parameters
        for i, (a, b) in enumerate(zip(edges, edges[1:])):
            d = s.fixed[slice(floor(a) + 1, ceil(b)), :width]
            if len(d) < 2:
                continue
            keep = [0, 1] + [j for j in range(2, width) if (lambda v, q: (v - q @ (q.T @ v)) @ (v - q @ (q.T @ v)) > 1e-12 * (v @ v))(d[:, j], _span(d[:, :1]))]
            d = d[:, keep]
            others = _span(np.delete(d, 1, axis=1))
            slope = d[:, 1] - others @ (others.T @ d[:, 1])
            size = slope @ slope                                       # what the years of the segment say beyond its level and the jump
            if not size > 1e-12 * (d[:, 1] @ d[:, 1]):
                continue
            v = np.linalg.inv(d.T @ d) * se[i] ** 2 * size             # se squared times size is the scatter of all segments
            wide[i] = np.sqrt(v[0, 0] - 2 * s.mid * v[0, 1] + s.mid ** 2 * v[1, 1])
            together[i] = v[0, 1] - s.mid * v[1, 1]
        change_se[1:] = np.hypot(se[1:], se[:-1])
    else:
        r = np.linalg.inv(np.linalg.qr(np.column_stack([s.fixed[:, :2], s.hinges(model.joins), s.fixed[:, 2:]]))[1])
        v = r @ r.T * (1.0 if s.given else model.sse / (len(s.z) - s.parameters - 2 * k))
        for i in range(k + 1):
            level, slope = np.zeros(len(v)), np.zeros(len(v))
            level[0], level[1], level[2:2 + i], slope[1:2 + i] = 1, -s.mid, -joins[:i], 1
            wide[i], together[i] = np.sqrt(level @ v @ level), level @ v @ slope
        change_se[1:] = np.hypot(se[1:], se[:-1]) if links is None else np.sqrt(np.diag(v)[2:2 + k])
    turns = np.r_[s.x[0], joins, s.x[-1]]
    table = pd.DataFrame({"segment": np.arange(1, k + 2), "from": turns[:-1], "to": turns[1:], "df": df})
    with np.errstate(divide="ignore", invalid="ignore"):
        for name, value, error in (("intercept", heights, wide), ("slope", slopes, se), ("change", changes, change_se)):
            t = value / error
            table[name], table[f"{name}_se"], table[f"{name}_t"], table[f"{name}_p"] = value, error, t, 2 * stats.t.sf(abs(t), df)
    return table.assign(covariance=together)


def average(segments, start=None, end=None, links=None, linear=False, level=0.95):
    """Average change per year over any stretch of years. slope and se are the average on the fitted scale and its
    standard error, which compare_averages needs."""
    start = segments["from"].iloc[0] if start is None else start
    end = segments["to"].iloc[-1] if end is None else end
    years = (segments["to"].clip(upper=end) - segments["from"].clip(lower=start)).clip(lower=0).to_numpy()
    if (years > 1e-9).sum() == 1:
        one = segments[years > 1e-9].iloc[0]
        return {"from": start, "to": end, "aapc": one.apc, "low": one.low, "high": one.high, "p": one.p, "slope": one.slope, "se": one.se}
    share, per = years / (end - start), (lambda v: v) if linear else percent
    b = share @ segments.slope.to_numpy()
    se = np.sqrt(share @ links @ share if links is not None else ((share * segments.se.to_numpy()) ** 2).sum())
    z = stats.norm.ppf((1 + level) / 2)
    return {"from": start, "to": end, "aapc": per(b), "low": per(b - z * se), "high": per(b + z * se), "p": 2 * stats.norm.sf(abs(b / se)), "slope": b, "se": se}


def place_intervals(s, model, ends=2, between=2, level=0.95, quick=False):
    """From the first to the last place that each joinpoint has in the sets that fit about as well as the best one, and one place
    further on both sides, as in Joinpoint. It never goes beyond the places that the joinpoint may have at all. With quick, a
    long series gets the same intervals without going through every set."""
    if not model.k:
        return []
    light = Grid(s, model.k, ends, between, light=True)
    build = quick and _can_build(s, ends, between) and (quick == "always" or light.affordable() < model.k)
    g, rest = light if build else Grid(s, model.k, ends, between), s.strip(s.z)
    df, total = s.n - s.parameters - 2 * model.k, rest @ rest
    low = np.searchsorted(g.spots, model.joins).tolist()
    high, first, last = list(low), [0], [len(g.spots) - 1]
    for _ in range(model.k - 1):
        first.append(int(g.next[first[-1]]))
        last.insert(0, int(np.flatnonzero(g.next <= last[0])[-1]))
    least = total - model.sse * (1 + model.k / df * stats.f.ppf(level, model.k, df)) - 1e-12 * total
    if build:
        found = _build_ranges(s, g, model.k, total, rest, total - least)
        low, high = np.minimum(low, found[0]).astype(int), np.maximum(high, found[1]).astype(int)
        low, high = g.spots[np.maximum(first, low - 1)], g.spots[np.minimum(last, high + 1)]
        return [{"year": a, "low": b, "high": c} for a, b, c in zip(s.at(list(model.joins)), s.at(low), s.at(high))]

    def take(path, start, now):
        good = np.flatnonzero(now[:, 0] >= least) if len(path) + 1 == model.k else []
        if len(good):
            for i, spot in enumerate(path):
                low[i], high[i] = min(low[i], spot), max(high[i], spot)
            low[-1], high[-1] = min(low[-1], start + int(good[0])), max(high[-1], start + int(good[-1]))

    g.walk(model.k, (g.h.T @ rest)[:, None], take)
    low, high = g.spots[np.maximum(first, np.array(low) - 1)], g.spots[np.minimum(last, np.array(high) + 1)]
    return [{"year": a, "low": b, "high": c} for a, b, c in zip(s.at(list(model.joins)), s.at(low), s.at(high))]


def _best_of_many(s, k, y, ends, between):
    """The best k joinpoints for every column of y. Returns what is left unexplained, and the places."""
    g, y = Grid(s, k, ends, between), s.strip(y)
    best, won, total = np.zeros(y.shape[1]), np.zeros((k, y.shape[1]), int), (y ** 2).sum(0)

    def take(path, start, now):
        if len(path) + 1 == k:
            top, value = g.first(now, total)
            better = value > best + TIE * total
            best[better] = value[better]
            for i, spot in enumerate(path):
                won[i, better] = spot
            won[-1, better] = start + top[better]

    g.walk(k, g.h.T @ y, take)
    return total - best, g.spots[won] if k else np.zeros((0, y.shape[1]))


def resample(s, model, ranges=(), ends=2, between=2, draws=5001, seed=10000, level=0.95, levels=None):
    """Intervals from resampling. Draws new residuals from the ones that the model left, fits the model again with its
    joinpoints wherever they fall now, and takes the middle 95% of the answers, or another share. Joinpoint calls this the empirical
    quantile method. Returns low, high and p for the slopes, the places, the averages over the ranges and the jump."""
    n, k, rest = s.n, model.k, np.sort(model.rest)
    room = np.log(3 + np.log(n)) * np.subtract(*np.quantile(rest, [0.75, 0.25]))
    # The residuals as a smooth curve from the smallest to the largest, with a little room beyond both
    y = (s.z - model.rest)[:, None] + np.interp(dice(draws * n, seed) * (n + 1), np.arange(n + 2), np.r_[rest[0] - room, rest, rest[-1] + room]).reshape(draws, n).T
    places = _best_of_many(s, k, y, ends, between)[1]
    b = np.empty((s.parameters + k, draws))
    sets, which = np.unique(places, axis=1, return_inverse=True)  # the same places give the same equations
    for i, joins in enumerate(sets.T if k else [()]):
        here = which.ravel() == i if k else np.ones(draws, bool)
        q, r = np.linalg.qr(np.column_stack([s.fixed[:, :2], s.hinges(joins), s.fixed[:, 2:]]))
        b[:, here] = np.linalg.solve(r, q.T @ y[:, here])
    slopes = b[1:k + 2].cumsum(0)
    turns = np.vstack([np.full(draws, s.x[0]), s.at(places) if k else np.zeros((0, draws)), np.full(draws, s.x[-1])])

    own = {"joinpoints": level, "averages": level, "jump": level, **(levels or {})}

    def say(values, level=level):
        under = (values < 0).sum()
        return {"low": np.quantile(values, (1 - level) / 2), "high": np.quantile(values, (1 + level) / 2), "p": min(1.0, 2 * min(under, draws - under) / draws)}

    means = [(slopes * (np.minimum(b, turns[1:]) - np.maximum(a, turns[:-1])).clip(0)).sum(0) / (b - a) for a, b in ranges]
    return ([say(v) for v in slopes], [say(v, own["joinpoints"]) for v in turns[1:-1]], [say(v, own["averages"]) for v in means],
            say(b[-1], own["jump"]) if s.parameters > 2 else None)


def carry_over(s, model):
    """How much of one year's error is still there in the next year, from what the largest model leaves."""
    if model.sse <= s.floor:
        return 0.0
    return float(np.clip(model.rest[1:] @ model.rest[:-1] / (model.rest @ model.rest), 0, 0.95))


# ---- comparing two groups ----

class _Stack:
    """Several groups as one model: the same line for all, or lines that run side by side, each at a height of its own."""

    def __init__(self, groups, parallel, by=None):
        """by gives each group a factor for its rows, which is how a group whose rates scatter more counts for less."""
        first = groups[0]
        self.pair, self.n, self.x, self.finer, self.at, self.linear = tuple(groups), first.n, first.x, first.finer, first.at, first.linear
        self.by = [1.0] * len(groups) if by is None else list(by)
        self.dense = any(s.dense for s in groups)
        self.z, self.fixed = np.concatenate([s.z * c for s, c in zip(groups, self.by)]), np.vstack([s.fixed * c for s, c in zip(groups, self.by)])
        if parallel:
            own = [np.concatenate([s.fixed[:, 0] * c if i == g else np.zeros(s.n) for i, (s, c) in enumerate(zip(groups, self.by))]) for g in range(1, len(groups))]
            self.fixed = np.column_stack([self.fixed, *own])
        self.parameters, self.basis, self.floor = self.fixed.shape[1], np.linalg.qr(self.fixed)[0], sum(s.floor * c * c for s, c in zip(groups, self.by))

    strip = Series.strip

    def hinges(self, places):
        return np.vstack([s.hinges(places) * c for s, c in zip(self.pair, self.by)])

    def window(self, start, stop):
        each = [s.window(start, stop) for s in self.pair]
        return lambda values: np.concatenate([take(values[g * self.n:(g + 1) * self.n]) for g, take in enumerate(each)])


class _Pair(_Stack):
    """Two groups as one model: the same line for both, or lines that run side by side."""

    def __init__(self, a, b, parallel):
        super().__init__([a, b], parallel)


PAIR_LIMIT = 5e9  # how many sets of joinpoints times shuffles a comparison of two groups may take, which is a few minutes


def pair_work(n, k, ends=2, between=2, draws=4499):
    """How many sets of k joinpoints times shuffles a comparison of two series of n points has to go through."""
    j = np.arange(n - 1.0)
    spots = j[(j >= ends) & (n - j - 1 >= ends)]
    after, ways = np.searchsorted(spots, spots + 1 + between), np.ones(len(spots))
    for _ in range(1, k):
        ways = np.r_[ways[::-1].cumsum()[::-1], 0][after]
    return (ways.sum() if k else 1) * draws


def compare(a, b, test="parallel", k=0, ends=2, between=2, draws=4499, seed=7160):
    """Do two series have the same trend? test is "same" for one line for both and "parallel" for lines with the same
    slopes. All models have k joinpoints. Returns the joinpoints that they share, F and p."""
    if a.n != b.n or (a.x != b.x).any():
        raise ValueError("Both groups need the same years.")
    if not a.finer and pair_work(a.n, k, ends, between, draws) > PAIR_LIMIT:
        raise ValueError(f"Series of {a.n} points are too long to compare with {k} joinpoints: each test fits thousands of shuffled series and has to "
                         "try every set of joinpoints for each. Fewer joinpoints, or fewer draws, bring it within reach.")
    c, n, rules = _Pair(a, b, test == "parallel"), a.n, dict(ends=ends, between=between)
    more, df = 2 * (2 * k + a.parameters) - (2 * k + c.parameters), 2 * n - 2 * (2 * k + a.parameters)
    model = fit_at(c, _best_of_many(c, k, c.z[:, None], **rules)[1][:, 0])

    def f(y):
        shared, apart = _best_of_many(c, k, y, **rules)[0], _best_of_many(a, k, y[:n], **rules)[0] + _best_of_many(b, k, y[n:], **rules)[0]
        left = np.maximum(c.floor, apart)
        return (np.maximum(left, shared) - left) / more / (left / df)

    seen = f(c.z[:, None])[0]
    drawn = f((c.z - model.rest)[:, None] + model.rest[shuffles(2 * n, draws, seed)])
    return {"test": test, "k": k, "joinpoints": a.at(list(model.joins)).tolist(), "f": seen, "p": (1 + (drawn >= seen * (1 - 1e-9)).sum()) / (draws + 1)}


# ---- groups that share a trend ----

def apartness(s, a, b):
    """How far apart two trends are, as the distance between two clusters of Kim and others (2014): at every point in time
    that is not a joinpoint of either model, the difference between their changes per year without its sign, and then the
    average of those. NCI's help says that its weights allow for unequal spacing without giving them. Here each point
    counts for the time around it, which is the paper's plain average when the points are equally spaced. a and b are
    models of the same years."""
    per = (lambda v: v) if s.linear else percent
    n = len(s.x)
    spots, joins = np.arange(n, dtype=float), np.r_[np.array(a.joins, float), np.array(b.joins, float)]
    keep = np.array([not np.any(np.abs(joins - i) < 1e-9) for i in spots])
    of = lambda m: per(np.cumsum(m.b[1:m.k + 2]))[np.searchsorted(np.array(m.joins, float), spots)]
    gaps = np.diff(s.x)
    weight = np.ones(n) if n < 2 else np.r_[gaps[0], (gaps[1:] + gaps[:-1]) / 2, gaps[-1]]
    return float((weight * abs(of(a) - of(b)))[keep].sum() / weight[keep].sum()) if keep.any() else 0.0


def cluster(groups, choose="wbic", most=None, fewest=0, ends=2, between=2, clusters=None, worth=0.0, alpha=0.05, seed=7160, draws=4499, early=False, own_scatter=False):
    """Groups in a fixed order, such as age groups, are put into clusters of neighbors whose trends run side by side. This is
    the Multi-Group Clustering of NCI's program, after Kim, Luo, Kim, Chen and Feuer (2014). groups holds the Series in order.

    1. Every stretch of neighboring groups gets one model with lines side by side, for each number of joinpoints, and choose
       says how many it has. The number that counts is the largest of that one and of what each of its groups gets alone.
    2. For each number of clusters, the best way to cut the groups into that many stretches leaves the least unexplained.
    3. BIC chooses the number of clusters. It counts a parameter for every cut, two for every joinpoint, one slope for every
       cluster and one height for every group.
    4. With worth, clusters whose trends are less than that far apart are not worth telling apart, so the number goes down
       until all neighbors are at least that far apart.

    own_scatter gives every group an error variance of its own, as the paper does: what the group's own model leaves, for
    each degree of freedom. Its rows are divided by that, so that a group whose rates scatter more than their standard
    errors allow counts for less. NCI's help does not say which weights its program uses.

    Returns a dict. rows has one entry for each number of clusters with its parts (first and last group of each stretch),
    their joinpoints and models, what is left (q), the parameters and bic. best is the number that BIC chooses, final the
    one after worth, steps what worth found on the way, alone the joinpoints of each group by itself, and scatter what the
    model of each group leaves for each degree of freedom, which is 1 where the rates scatter as their standard errors say."""
    size, first = len(groups), groups[0]
    n = first.n
    if any(s.n != n or (s.x != first.x).any() for s in groups):
        raise ValueError("Every group needs the same years.")
    if any(s.parameters != 2 for s in groups):
        raise ValueError("Groups are clustered with the standard model, without a jump.")
    room = max(0, min(room_for(n, ends, between), (n - 3) // 3))
    limit = min(room, choose if isinstance(choose, (int, np.integer)) else usual_most(n) if most is None else most)
    found = {}

    def fitted(c):
        models = search(c, limit, ends, between)
        return pick(c, models, choose, alpha, seed, draws, min(fewest, models[-1].k), ends, between, early)[0], models

    # Each group alone comes first, because its own scatter is what the weights of the paper are made of
    # scatter is what the model of each group leaves for each degree of freedom. With standard errors as weights it is 1
    # where the rates scatter as much as those errors say, and more where they scatter more.
    weight, scatter = [1.0] * size, [nan] * size
    for g in range(size):
        k, models = found[g, g] = fitted(groups[g])
        df = n - groups[g].parameters - 2 * k
        if df > 0:
            scatter[g] = models[k].sse / df
        if own_scatter and scatter[g] > 0:
            weight[g] = 1 / scatter[g]
            found[g, g] = (k, [replace(m, sse=m.sse * weight[g]) for m in models])
    for i in range(size):
        for j in range(i + 1, size):
            found[i, j] = fitted(_Stack(groups[i:j + 1], True, [sqrt(w) for w in weight[i:j + 1]] if own_scatter else None))

    def best(i, j):
        k, models = found[i, j]
        return models[min(max(k, *(found[g, g][0] for g in range(i, j + 1))), len(models) - 1)]

    top = max(1, min(size if clusters is None else clusters, size))
    least, start = np.full((top, size), np.inf), np.full((top, size), -1)
    for m in range(top):
        for j in range(m, size):
            for i in ([0] if m == 0 else range(m, j + 1)):
                q = (least[m - 1, i - 1] if m else 0.0) + best(i, j).sse
                if q < least[m, j] - 1e-12 * q:
                    least[m, j], start[m, j] = q, i
    total, rows = size * n, []
    for m in range(top):
        parts, j = [], size - 1
        for level in range(m, -1, -1):
            i = int(start[level, j])
            parts.insert(0, (i, j))
            j = i - 1
        models = [best(i, j) for i, j in parts]
        q, joinpoints = sum(f.sse for f in models), [f.k for f in models]
        parameters = m + 2 * sum(joinpoints) + (m + 1) + size
        rows.append({"clusters": m + 1, "parts": parts, "joinpoints": joinpoints, "models": models, "q": q, "parameters": parameters,
                     "bic": log(q / total) + parameters * log(total) / total})
    chosen = rows[0]
    for row in rows[1:]:
        if row["bic"] < chosen["bic"] - 1e-12:
            chosen = row
    final, steps = chosen["clusters"], []
    while worth > 0:
        row = rows[final - 1]
        gaps = [apartness(first, a, b) for a, b in zip(row["models"], row["models"][1:])]
        passed = all(d >= worth for d in gaps)
        steps.append({"clusters": final, "gaps": gaps, "passed": passed})
        if passed or final == 1:
            break
        final -= 1
    return {"groups": size, "points": n, "alone": [found[g, g][0] for g in range(size)], "scatter": scatter, "rows": rows, "best": chosen["clusters"], "final": final, "steps": steps}


# ---- tables in, tables out ----

@dataclass
class Trends:
    """What fit_trends and read_joinpoint give back. Each part is a table."""
    segments: pd.DataFrame    # group, from, to, apc, low, high, p, slope, se, start, significant
    averages: pd.DataFrame    # group, from, to, aapc, low, high, p
    yearly: pd.DataFrame      # group, year, rate, se, trend, left_out
    joinpoints: pd.DataFrame = None   # group, year, low, high
    jumps: pd.DataFrame = None        # group, at, first, ratio, low, high, p, if the counting changed. With an estimated jump also value (its logarithm), value_se, df, and the ratio's error and interval by the delta method, as NCI's program shows them
    scale: str = "log"                # with "linear", the changes are in the rate itself
    correlations: dict = None         # with phi="estimate", the correlation that was found for each group. It is nearly always 0
    models: pd.DataFrame = None       # group, joinpoints, observations, parameters, df, sse, mse, bic, bic3, weight, wbic, mbic, chosen
    estimates: pd.DataFrame = None    # group, segment, from, to, df, then intercept, slope and change, each with _se, _t and _p, and covariance
    tests: pd.DataFrame = None        # group, few, many, p, level, draws: the steps of the permutation test, if it chose
    choices: pd.DataFrame = None      # group, rule, joinpoints: what each rule would have chosen
    checks: pd.DataFrame = None       # group, lag1, limit, flagged, joinpoints_if_correlated: do the errors carry over from year to year? With a matrix also scatter, scatter_df and scatter_p
    level: float = 0.95               # the level of the intervals
    levels: dict = None               # the levels of the joinpoints, the averages and the jump, which can differ from level

    @property
    def groups(self):
        return list(self.segments.group.unique())

    def jump(self, group):
        """Where the rates of a group jump and by how much, or None."""
        rows = self.jumps[self.jumps.group == group] if self.jumps is not None and len(self.jumps) else ()
        return rows.iloc[0] if len(rows) else None


def trend_at(segments, years, jump=None, linear=False):
    """The height of the fitted line in any years."""
    heights = []
    for year in years:
        here = segments[segments["to"] >= year]
        row = here.iloc[0] if len(here) else segments.iloc[-1]
        height = row.start + row.slope * (year - row["from"])
        heights.append(height if linear else np.exp(height) * (jump["ratio"] if jump is not None and year > jump["at"] else 1))
    return np.array(heights)


def _gather(parts, scale="log"):
    """Puts the tables of all groups under each other. Each part is a name and its tables."""
    if not parts:
        raise ValueError("No group has a trend to show.")
    tables = []
    for i in range(1, len(parts[0])):
        rows = [part[i].assign(group=part[0]) for part in parts if len(part[i])] or [parts[0][i].assign(group=[])]
        tables.append(pd.concat(rows, ignore_index=True))
        tables[-1].insert(0, "group", tables[-1].pop("group"))
        for column in {"from", "to", "year", "low_year", "first"} & set(tables[-1]):
            if len(tables[-1]) and (tables[-1][column] % 1 == 0).all():
                tables[-1][column] = tables[-1][column].astype(int)
    return Trends(*tables, scale=scale)


def _named(data, by):
    """The name of the group on every row."""
    by = [by] if isinstance(by, str) else list(by or [])
    unnamed = int(data[by].isna().any(axis=1).sum()) if by else 0
    if unnamed:
        raise ValueError(f"The {' or '.join(map(str, by))} is empty on {unnamed} of the rows. "
                         "Fill it in, for example with ffill() if the cells were merged.")
    return data[by].astype(str).agg(", ".join, axis=1) if by else pd.Series("All", data.index)


# ---- quarters, months, weeks and days ----

_PER_YEAR = {"quarter": 4, "month": 12, "week": 365.25 / 7, "day": 365.25}
_MONTHS = [names.split() for names in ("january enero", "february febrero", "march marzo", "april abril", "may mayo", "june junio", "july julio",
                                       "august agosto", "september septiembre setiembre", "october octubre", "november noviembre", "december diciembre")]
_MONTH_WORDS = {
    "en": ("January February March April May June July August September October November December".split(), "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()),
    "es": ("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(), "ene feb mar abr may jun jul ago sep oct nov dic".split()),
}


def _day(year, month, day):
    """Days since January 1, 1970, or None for a day that does not exist, such as February 30."""
    try:
        return date(int(year), int(month), int(day)).toordinal() - 719163
    except ValueError:
        return None


def _date(day):
    found = date.fromordinal(int(day) + 719163)
    return found.year, found.month, found.day


def _week_one(year, sunday):
    """The first day of week 1, the week that holds January 4. ISO weeks begin on Monday, and CDC's MMWR weeks on Sunday."""
    day = _day(year, 1, 4)
    return day - ((day + 4) % 7 + (0 if sunday else 6)) % 7


def _weeks_in(year, sunday):
    return (_week_one(year + 1, sunday) - _week_one(year, sunday)) // 7


def _month_of(word):
    """The month that a word names, from 1 to 12, or 0. Three letters are enough, in English or in Spanish."""
    plain = unicodedata.normalize("NFD", word).encode("ascii", "ignore").decode().lower().rstrip(".")
    return next((i + 1 for i, names in enumerate(_MONTHS) if len(plain) >= 3 and any(n.startswith(plain) for n in names)), 0)


def _a_day(year, month, day):
    found = _day(year, month, day)
    return None if found is None else ("day", found)


def _a_month(year, month):
    return ("month", year * 12 + month - 1) if 1 <= month <= 12 else None


def _full(year):
    """12 is 2012, and 99 is 1999."""
    return year if year > 99 else 2000 + year if year < 70 else 1900 + year


_Y, _W, _D, _YY = r"(1[89]\d\d|2[01]\d\d)", r"([^\W\d_]{3,10})\.?", r"(\d{1,2})", r"(\d{4}|\d{2})"
# Each way of writing a point in time, with what it gives. Days are counted in days, months in months and quarters in quarters.
_WAYS = [(re.compile(pattern), read) for pattern, read in (
    (_Y + "[-/]" + _D + "[-/]" + _D + r"(?:[T ][\d:.]+(?:Z|[+-]\d\d:?\d\d)?)?", lambda m: _a_day(m[1], m[2], m[3])),          # 2012-03-15
    (_D + "([/.-])" + _D + r"\2" + _YY, lambda m: ("open", (int(m[1]), int(m[3]), _full(int(m[4]))))),                     # 3/15/2012 or 15/3/2012: the column decides
    (_D + "(?:[- ]| de )" + _W + "(?:[-, ]+| de )" + _YY, lambda m: _a_day(_full(int(m[3])), _month_of(m[2]), m[1])),     # 15 Mar 2012, 15 de marzo de 2012
    (_W + " " + _D + ",? " + _Y, lambda m: _a_day(m[3], _month_of(m[1]), m[2])),                                         # March 15, 2012
    (_Y + "[- ]?(?:[Ww]|[Ss][Ee])[- ]?" + _D, lambda m: ("week", (int(m[1]), int(m[2]))) if 1 <= int(m[2]) <= 53 else None),  # 2012-W11
    (_Y + "[-/: ]?[QqTt]([1-4])", lambda m: ("quarter", int(m[1]) * 4 + int(m[2]) - 1)),                                # 2012 Q1, 2012-T1
    ("(?:[QqTt]([1-4])|([1-4])[QqTt])[-/ ]?" + _Y, lambda m: ("quarter", int(m[3]) * 4 + int(m[1] or m[2]) - 1)),       # Q1 2012, 1T 2012
    (_Y + " ?(?:-|/|to|a|al) ?" + _Y, lambda m: ("span", (int(m[1]), int(m[2]))) if int(m[2]) > int(m[1]) else None),   # 1999-2000
    # 2012-03 is a month, and 2011-12 can also be the school year that ends in 2012: the column decides
    (_Y + r"[-/](\d\d)", lambda m: ("month", int(m[1]) * 12 + int(m[2]) - 1 if 1 <= int(m[2]) <= 12 else None, int(m[1]), int(m[2]))),
    (_Y + "(?:[-/]|[-/ ]?[Mm])" + _D, lambda m: _a_month(int(m[1]), int(m[2]))),                                        # 2012-3, 2012M03
    (_D + "[-/]" + _Y, lambda m: _a_month(int(m[2]), int(m[1]))),                                                       # 03/2012
    (_W + "(?:[-/, ]+| de )" + _YY, lambda m: _a_month(_full(int(m[2])), _month_of(m[1]))),                             # Mar 2012, Mar-12, marzo de 2012
    (_Y + "[-/ ]" + _W, lambda m: _a_month(int(m[1]), _month_of(m[2]))),                                                # 2012 Mar
)]


def _moment(text):
    """What one value says, or None."""
    text = re.sub(r"\s+", " ", str(text).strip().translate({0x2212: "-", 0x2013: "-", 0x2014: "-"}))
    for pattern, read in _WAYS:
        match = pattern.fullmatch(text)
        found = read(match) if match else None
        if found:
            return found
    return None


def to_time(values, step=None, per="step", shift=0.0, weeks=None, day_first=False):
    """Turns quarters, months, weeks, days and periods of several years into the numbers that fit_trends takes as its years.

        rates["time"] = to_time(rates["month"])                  # 2012-03 becomes 24146, and changes are per month
        rates["time"] = to_time(rates["month"], per="year")      # 2012-03 becomes 2012.1667, and changes are per year
        trends = fit_trends(rates, year="time")
        time_name(24146, "month")                                # Mar 2012

    values     text such as 2012-Q1, Mar 2012, 2012-03, 2012-W11, 2012-03-15 or 1999-2000, dates, or numbers, which stay as they are
    step       "year", "quarter", "month", "week" or "day" for what one step of a column of dates is. Without it, the dates
               decide: the same day of every month means months, steps of seven days mean weeks, and anything else means days
    per        "step" counts in steps, so that changes are per quarter, month, week or day, as in Joinpoint.
               "year" counts in years, so that changes are per year
    shift      moves every point by this share of one step, such as 0.5 for the middle of a year. Joinpoint calls it shift data points
    weeks      "iso" or "mmwr" for week numbers such as 2012-W11. Without it, a week 53 decides, and otherwise they count as ISO weeks
    day_first  True reads 3/4/2012 as April 3 when no date in the column settles the order

    A period of several years, such as 1999-2000, stands at its middle, 1999.5. A value that says no point in time becomes NaN.
    The result keeps how it was made in its attrs, which time_name and plot_trends take as their step, per, shift and weeks.
    """
    if per not in ("step", "year") or step not in (None, "year", "quarter", "month", "week", "day", "other"):
        raise ValueError('per is "step" or "year", and step is "year", "quarter", "month", "week", "day" or "other".')
    values = values if isinstance(values, pd.Series) else pd.Series(list(values))

    def read(value):
        if isinstance(value, (pd.Timestamp, datetime, date, np.datetime64)):
            stamp = pd.Timestamp(value)
            return None if pd.isna(stamp) else ("day", _day(stamp.year, stamp.month, stamp.day))
        if isinstance(value, (int, float, np.number)) and not isinstance(value, bool):
            return ("number", float(value))
        try:
            return ("number", float(str(value).strip()))
        except ValueError:
            return _moment(value)

    found = [read(v) for v in values]
    kinds = ["day" if f and f[0] == "open" else f[0] if f else None for f in found]
    written = [k for k in dict.fromkeys(kinds) if k not in (None, "number")]
    calendar = False
    if not written:
        unit, n = step or "year", [f[1] if f else nan for f in found]
    else:
        unit = max(written, key=kinds.count)
        mine = [f if k == unit else None for f, k in zip(found, kinds)]
        some, calendar = [f for f in mine if f], True
        if unit == "day":
            # The month comes first in the United States and the day nearly everywhere else. A number above 12 gives the order away.
            opens = [f[1] for f in some if f[0] == "open"]
            first = True if any(a > 12 for a, _, _ in opens) else False if any(b > 12 for _, b, _ in opens) else bool(day_first)
            days = [None if f is None else (_day(f[1][2], f[1][1], f[1][0]) if first else _day(f[1][2], f[1][0], f[1][1])) if f[0] == "open" else f[1] for f in mine]
            real = sorted({d for d in days if d is not None})
            parts, gaps = [_date(d) for d in real], np.diff(real)
            turns = np.diff([y * 12 + m - 1 for y, m, _ in parts])
            # The same day of every month, or always its last day, means that the dates stand for months, quarters or years
            monthly = len(real) > 1 and (turns > 0).all() and (all(p[2] == parts[0][2] for p in parts) or all(_date(d + 1)[2] == 1 for d in real))
            if step in (None, "other"):
                step = ("year" if (turns % 12 == 0).all() else "quarter" if (turns % 3 == 0).all() else "month") if monthly else "week" if len(real) > 2 and (gaps % 7 == 0).all() else "day"
            unit, calendar, weeks = step, step != "year", "date"
            by_step = {"year": lambda d: _date(d)[0], "quarter": lambda d: _date(d)[0] * 4 + (_date(d)[1] - 1) // 3, "month": lambda d: _date(d)[0] * 12 + _date(d)[1] - 1, "week": lambda d: d / 7, "day": lambda d: d}[unit]
            n = [nan if d is None else by_step(d) for d in days]
        elif unit == "week":
            # Week 53 exists in other years for ISO weeks than for CDC's MMWR weeks, which tells the two apart
            over = lambda sunday: any(w > _weeks_in(y, sunday) for _, (y, w) in some)
            sunday = weeks == "mmwr" if weeks else over(False) and not over(True)
            n, weeks = [nan if f is None or f[1][1] > _weeks_in(f[1][0], sunday) else (_week_one(f[1][0], sunday) + 7 * (f[1][1] - 1)) / 7 for f in mine], "mmwr" if sunday else "iso"
        elif unit == "month" and step is None and all(len(f) == 4 and f[3] == (f[2] + 1) % 100 for f in some):
            unit, mine = "span", [("span", (f[2], f[2] + 1)) if f else None for f in mine]
        elif unit in ("month", "quarter"):
            n = [nan if f is None or f[1] is None else f[1] for f in mine]
        if unit == "span":
            # A single year among the periods is a period of one year. A period that holds several others is a total.
            mine = [("span", (int(f[1]), int(f[1]))) if own is None and f and f[0] == "number" and f[1] % 1 == 0 and 1800 <= f[1] < 2200 else own for own, f in zip(mine, found)]
            spans = {f[1] for f in mine if f}
            n = [nan if f is None or sum(o != f[1] and o[0] >= f[1][0] and o[1] <= f[1][1] for o in spans) > 1 else (f[1][0] + f[1][1]) / 2 for f in mine]
            unit, calendar = "year", False
    dated = calendar and unit in _PER_YEAR
    size = 1 / _PER_YEAR[unit] if dated and per == "year" else 1
    origin = 1970 if size != 1 and unit in ("week", "day") else 0
    out = pd.Series([origin + (v + shift) * size for v in n], index=values.index, name="time", dtype=float)
    # Numbers that came as numbers keep no calendar: months counted from 1 are plain numbers to time_name and plot_trends
    out.attrs.update(step=unit if dated or unit == "year" else "other", per="year" if size != 1 else "step", shift=shift, weeks=weeks if dated and unit == "week" else "date", dated=bool(dated))
    return out


def _clock(step, per, shift):
    """How a number stands for a quarter, a month, or a day: the size of one step and where the count starts."""
    yearly = per == "year" and step in _PER_YEAR
    return (1 / _PER_YEAR[step] if yearly else 1), (1970 if yearly and step in ("week", "day") else 0), (7 if step == "week" else 1)


def time_name(number, step="year", per="step", shift=0.0, weeks="date", language="en", long=False):
    """What a number of to_time is called, such as Mar 2012 for 24146 with step="month".

    step, per, shift and weeks are the ones that went into to_time. long=True writes the month out.
    """
    if step not in _PER_YEAR:
        return f"{number:.{2 if step == 'year' else 4}f}".rstrip("0").rstrip(".")
    size, origin, parts = _clock(step, per, shift)
    whole = floor(((number - origin) / size - shift) * parts + 1e-6)
    if step == "quarter":
        return f"{'T' if language == 'es' else 'Q'}{whole % 4 + 1} {whole // 4}"
    if step == "month":
        name = _MONTH_WORDS[language][0 if long else 1][whole % 12]
        return f"{name} de {whole // 12}" if long and language == "es" else f"{name} {whole // 12}"
    if step == "week" and weeks != "date":
        year = _date(whole)[0] + 1
        while _week_one(year, weeks == "mmwr") > whole:
            year -= 1
        return f"{year}-W{(whole - _week_one(year, weeks == 'mmwr')) // 7 + 1:02d}"
    return "%d-%02d-%02d" % _date(whole)


def _time_ticks(first, last, width, wide, step="year", per="step", shift=0.0, weeks="date", language="en"):
    """Where the axis gets a tick and what it says there, as pairs of a number and its words. wide measures the words."""
    name = lambda v: time_name(v, step, per, shift, weeks, language)
    each, ends = width / (last - first or 1), [(first, name(first)), (last, name(last))]
    room = lambda ticks: max(wide(words) for _, words in ticks) * 1.35
    fits = lambda ticks: len(ticks) > 1 and min(b[0] - a[0] for a, b in zip(ticks, ticks[1:])) * each >= room(ticks)
    if step not in _PER_YEAR:
        # The first and the last point always show, with round numbers between them where they fit
        reach, size = last - first, room(ends)
        gaps = ([5, 10, 20, 25, 50, 100] if reach > 12 else [1, 2, 5, 10]) if step == "year" else [float(f"{m * 10.0 ** e:.1g}") for e in range(floor(log10(reach or 1)) - 1, floor(log10(reach or 1)) + 4) for m in (1, 2, 5)]
        for gap in gaps:
            if each * gap >= size:
                inner = [float(f"{i * gap:.12g}") for i in range(ceil(first / gap - 1e-9), floor(last / gap + 1e-9) + 1)]
                return [(v, name(v)) for v in dict.fromkeys([first, *(v for v in inner if v - first >= size / each and last - v >= size / each), last])]
        return ends[:1] if first == last else ends
    size, origin, parts = _clock(step, per, shift)
    whole = lambda v: floor(((v - origin) / size - shift) * parts + 1e-6)
    spot = lambda count: origin + count / parts * size               # where a quarter, a month or a day stands, without the shift
    said = lambda count: name(spot(count) + shift * size)
    start, end, in_days = whole(first), whole(last), step in ("week", "day")
    year_of = (lambda k: k // 4) if step == "quarter" else (lambda k: k // 12) if step == "month" else (lambda k: _date(k)[0])
    year_at = (lambda y: y * 4) if step == "quarter" else (lambda y: y * 12) if step == "month" else (lambda y: _day(y, 1, 1))
    # A long stretch shows its years, at the start of each
    y0, y1 = year_of(start) + (year_at(year_of(start)) < start), year_of(end)
    for gap in (1, 2, 5, 10, 20, 25, 50):
        ticks = [(spot(year_at(y)), str(y)) for y in range(ceil(y0 / gap) * gap, y1 + 1, gap)]
        if len(ticks) < 2:
            break
        if fits(ticks):
            return ticks
    # A shorter one shows quarters or months
    if step == "quarter":
        for gap in (1, 2):
            ticks = [(spot(q), said(q)) for q in range(ceil(start / gap) * gap, end + 1, gap)]
            if fits(ticks):
                return ticks
    else:
        m0 = (lambda y, m, d: y * 12 + m - 1 + (d > 1))(*_date(start)) if in_days else start
        m1 = (lambda y, m, d: y * 12 + m - 1)(*_date(end)) if in_days else end
        for gap in (1, 2, 3, 6):
            ticks = [(spot(_day(m // 12, m % 12 + 1, 1) if in_days else m), time_name(m, "month", language=language)) for m in range(ceil(m0 / gap) * gap, m1 + 1, gap)]
            if len(ticks) < 2:
                break
            if fits(ticks):
                return ticks
    # A few weeks or days show their dates
    if in_days:
        for gap in (1, 2, 7, 14, 28, 56):
            ticks = [(spot(d), said(d)) for d in range(start, end + 1, gap)]
            if fits(ticks):
                return ticks
    return ends[:1] if start == end else ends


def rates_from_counts(data, by=None, year="year", count="count", population="population", age=None, standard=None,
                      delay=None, kind="rate", per=100000):
    """Works out rates, proportions, percents or counts from counts, with the standard errors that NCI's Joinpoint
    program gives them when it calculates the dependent variable. Returns one row for each group and year with the
    columns of by, the year, rate and se, ready for fit_trends.

    kind        "rate" for a crude rate, or for an age-adjusted rate when age and standard are given.
                "proportion" and "percent" take count as the numerator and population as the size of the sample.
                "count" analyzes the counts themselves and needs no population
    age         the column with the age groups. Every group and year needs the same ones
    standard    the column with the standard population of each age group
    delay       the column with the delay factors, from 1 to 20, which multiply the counts of the age groups
    per         crude and age-adjusted rates are per this many people

    The standard errors take the counts as Poisson counts: the root of the count over the population for a crude
    rate, and the root of the sum of (weight squared x count / population squared) over the age groups for an
    age-adjusted rate, where the weight of an age group is its share of the standard population. With delay factors
    the count is multiplied by the factor in the rate and by its square in the standard error. A proportion p of a
    sample of n has the standard error root(p (1 - p) / n). A count of 0 is taken as 0.5 for counts and crude rates,
    as Joinpoint does, because 0 has no logarithm and no standard error.
    """
    if kind not in ("rate", "proportion", "percent", "count"):
        raise ValueError('kind is "rate", "proportion", "percent" or "count".')
    by = [by] if isinstance(by, str) else list(by or [])
    needed = [year, count] + ([] if kind == "count" else [population]) + [c for c in (age, standard, delay) if c]
    table = data.dropna(subset=needed)
    if (age is None) != (standard is None):
        raise ValueError("An age-adjusted rate needs both age and standard.")
    if age is not None and kind != "rate":
        raise ValueError('Age groups are only put together for kind="rate".')
    if delay is not None and age is None:
        raise ValueError("Delay factors go with age and standard, as in Joinpoint.")
    if (table[count] < 0).any() or (kind != "count" and (table[population] < 0).any()):
        raise ValueError("A count or a population is below 0.")
    keys = by + [year]
    if age is None:
        if table.duplicated(keys).any():
            raise ValueError("Some groups have two rows for the same year. Name the column that tells them apart in by, or in age.")
        n, zero = table[count].astype(float), table[count] == 0
        if kind in ("rate", "count") and zero.any():
            warnings.warn(f"{int(zero.sum())} counts of 0 were taken as 0.5, as Joinpoint does.", stacklevel=2)
            n = n.where(~zero, 0.5)
        if kind == "count":
            value, error = n, np.sqrt(n)
        else:
            people = table[population].astype(float)
            if (people <= 0).any():
                raise ValueError("A population or a sample size is 0.")
            if kind == "rate":
                value, error = n / people * per, np.sqrt(n) / people * per
            else:
                if (n > people).any():
                    raise ValueError("A count is larger than the size of its sample.")
                share, times = n / people, 100 if kind == "percent" else 1
                value, error = share * times, np.sqrt(share * (1 - share) / people) * times
        return table[keys].assign(rate=value.to_numpy(), se=error.to_numpy()).reset_index(drop=True)
    if table.duplicated(keys + [age]).any():
        raise ValueError("Some groups have two rows for the same year and age group.")
    ages, rows = None, []
    for key, part in table.groupby(keys, sort=False):
        mine = sorted(part[age].astype(str))
        if ages is None:
            ages = mine
        if mine != ages or len(mine) < 2:
            raise ValueError(f"Every group and year needs the same age groups, and more than one. See {key}.")
        n, people, weight = part[count].to_numpy(float), part[population].to_numpy(float), part[standard].to_numpy(float)
        factor = np.ones(len(part)) if delay is None else part[delay].to_numpy(float)
        if (weight <= 0).any():
            raise ValueError(f"Every age group needs a standard population above 0. See {key}.")
        if ((factor < 1) | (factor > 20)).any():
            raise ValueError(f"Delay factors run from 1 to 20. See {key}.")
        if delay is not None and ((people == 0) & (n > 0)).any():
            raise ValueError(f"An age group has cases and no population, so the delay-adjusted rate cannot be worked out. See {key}.")
        people = np.where(people == 0, n, people)   # cases without people count against as many people, as in Joinpoint
        with np.errstate(invalid="ignore", divide="ignore"):
            each = np.where(people > 0, n * factor / people, 0.0)
            spread = np.where(people > 0, n * factor ** 2 / people ** 2, 0.0)
        weight = weight / weight.sum()
        rows.append([*(key if isinstance(key, tuple) else (key,)), (weight * each).sum() * per, np.sqrt((weight ** 2 * spread).sum()) * per])
    return pd.DataFrame(rows, columns=keys + ["rate", "se"])


def _compress(counts, least=0, backward=False):
    """Before age groups are clustered, neighbors are put together until every count is above the least one allowed, in
    every year. counts has a row for each age group and a column for each year. Going forward, an age group with too few
    cases joins the group before it, and going backward the group after it, as in the count compression of NCI's program.
    Returns the first and the last age group of each new group, or None when even all age groups together have too few."""
    order = list(range(len(counts)))[::-1 if backward else 1]
    small = lambda rows: bool((counts[rows].sum(axis=0) <= least).any())
    parts, now = [], [order[0]]
    for a in order[1:]:
        if small(now) or small([a]):
            now.append(a)
        else:
            parts.append(now)
            now = [a]
    parts.append(now)
    return None if small(parts[-1]) else sorted((min(part), max(part)) for part in parts)


def _age_span(first, last):
    """What to call age groups that were put together, in the way the table writes its ages: 5-9 with 80-84 is 5-84,
    10-14 with 85+ is 10+, and "05-09 years" with "80-84 years" is "05-84 years", as in NCI's program."""
    first, last = str(first), str(last)
    if first == last:
        return first
    under, start, numbers = re.match(r"\s*(<|under|less than|menos de|menores de)", first, re.I), re.search(r"\d+", first), list(re.finditer(r"\d+", last))
    if start is None or not numbers:
        return f"{first} to {last}"
    lead, begin, end = ("" if under else first[:start.start()]), ("0" if under else start[0]), numbers[-1]
    tail = last[end.end():]
    if re.match(r"\s*(≥|>=|>)", last):
        return f"{lead}{begin}+"
    if re.match(r"\s*\+", tail):
        return f"{lead}{begin}+" + re.sub(r"^\s*\+", "", tail)
    worded = re.search(r"\b(and|or) (over|older|more)\b|\b[yo] m[aá]s\b|\bplus\b", tail, re.I)
    return f"{lead}{begin}{tail}" if worded else f"{lead}{begin}-{end[0]}{tail}"


def _pooled(cases, spread, people, standard=None, per=100000):
    """The rate of one or several age groups in each year. cases, spread and people have a row for each age group and a
    column for each year: the count (times its delay factor), the count times the factor squared, and the population.
    One row gives a crude rate. Several rows are weighted by their standard populations, which gives an age-adjusted rate.
    Without standard populations the rows are added up."""
    if len(cases) == 1 or standard is None:
        return cases.sum(axis=0) / people.sum(axis=0) * per, np.sqrt(spread.sum(axis=0)) / people.sum(axis=0) * per
    w = (np.asarray(standard, float) / np.sum(standard))[:, None]
    return (w * cases / people).sum(axis=0) * per, np.sqrt((w ** 2 * spread / people ** 2).sum(axis=0)) * per


@dataclass
class Clusters:
    """What cluster_ages gives back. Each part is a table."""
    rates: pd.DataFrame       # the columns of by, cluster, year, rate, se: the age-adjusted rate of each cluster, ready for fit_trends
    ages: pd.DataFrame        # the age groups after those with few cases were put together: ages, the least, mean and most cases in a year, and scatter: what its own model leaves for each degree of freedom, which is 1 where the rates scatter as their standard errors say
    selection: pd.DataFrame   # one row for each number of clusters: the clusters, their joinpoints, q, parameters, bic, and whether it is best or final
    steps: pd.DataFrame       # with worth: each number of clusters that was looked at, the smallest gap between neighbors, and whether it passed
    summary: pd.DataFrame     # one row for each group: age groups, years, the most clusters allowed, the best number by BIC, the final number and its q


SEER_AGES = ["0", "1-4"] + [f"{a}-{a + 4}" for a in range(5, 85, 5)] + ["85+"]   # the 19 age groups that SEER*Stat numbers 0 to 18


def cluster_ages(data, by=None, year="year", count="count", population="population", age="age", standard=None, delay=None,
                 per=100000, order=None, names=None, min_count=0, backward=False, leave_out=(), weighted=True, scale="log", choose="wbic",
                 most=None, fewest=0, least=2, ends=None, between=None, max_clusters=None, worth=0.0, alpha=0.05, seed=7160,
                 draws=4499, stop_early=False, own_scatter=False):
    """Clusters age groups whose trends run side by side, as the Multi-Group Clustering of NCI's Joinpoint program does,
    and returns the rate of each cluster as Clusters. fit_trends(clusters.rates, by="cluster") then fits their trends.

    data has one row for each group of by, year and age group, with the cases in count and the people in population.
    standard     the column with the standard population of each age group. With it, each cluster gets an age-adjusted
                 rate. Without it the rate of a cluster is its cases over its people
    delay        the column with delay factors, which multiply the counts
    order        the age groups from youngest to oldest. Without it they are sorted by the first number in their names
    names        what to call the age groups: a list in their order, such as SEER_AGES for the age groups that SEER*Stat
                 numbers 0 to 18, or a dict from the names in the table to the names to show
    min_count    age groups are put together with their neighbors until every count is above this number in every year,
                 from the youngest on, or with backward=True from the oldest. NCI's program calls this count compression
    leave_out    years that stay out of the clustering. The rates that come back still have them
    weighted     False gives every year the same weight. Otherwise the rates are weighted by their standard errors,
                 which take the counts as Poisson counts
    choose       how many joinpoints a stretch of neighboring age groups gets while clustering: "wbic", "bic", "bic3",
                 "mbic", "data", "shuffle" for the permutation test, or a number. most, fewest, least, ends and between
                 are those of fit_trends
    max_clusters the most clusters allowed. Without it, as many as there are age groups
    worth        clusters whose changes per year differ by less than this on average are not worth telling apart, so the
                 number of clusters goes down until all neighbors differ by at least that much. NCI's program calls this
                 the clustering MADWD. It is in percentage points per year, or in the unit of the rates on the linear scale
    own_scatter  True gives every age group an error variance of its own, from the scatter around its own trend, as the
                 paper of the method does. Age groups whose rates scatter more than their standard errors allow, which
                 are often those with the most cases, then count for less

    The steps are those that NCI documents. Every stretch of neighboring age groups gets one model with lines side by
    side, and its number of joinpoints is the largest of what the stretch and each of its age groups get. For each
    number of clusters, the best cut into stretches leaves the least unexplained (q). BIC then chooses the number of
    clusters, counting a parameter for every cut, two for every joinpoint, one slope for every cluster and one height
    for every age group (Kim, Luo, Kim, Chen and Feuer 2014).
    """
    by = [by] if isinstance(by, str) else list(by or [])
    needed = [year, age, count, population] + [c for c in (standard, delay) if c]
    table, keys = data.dropna(subset=needed), _named(data.dropna(subset=needed), by)
    if table.duplicated(by + [year, age]).any():
        raise ValueError("Some groups have two rows for the same year and age group.")
    labels = list(order) if order is not None else sorted(table[age].astype(str).unique(), key=lambda a: (0 if re.match(r"\s*(<|under|less than|menos de|menores de)", a, re.I) else 1, int((re.search(r"\d+", a) or ["0"])[0]), a))
    if isinstance(names, dict):
        called = {str(a): str(b) for a, b in names.items()}
        names = [called.get(a, a) for a in labels]
    shown = labels if names is None else [str(a) for a in names]
    if len(shown) != len(labels):
        raise ValueError(f"names has {len(shown)} names, and the table has {len(labels)} age groups.")
    rule = dict(ends=ends or least, between=between or least)
    rates, before, selection, steps, summary = [], [], [], [], []
    for name, rows in table.groupby(keys, sort=False):
        key = {c: rows[c].iloc[0] for c in by}
        wide = lambda column: rows.assign(**{age: rows[age].astype(str)}).pivot(index=age, columns=year, values=column).reindex(labels)
        n, people = wide(count), wide(population)
        if n.isna().any().any() or people.isna().any().any():
            raise ValueError(f"{name} needs every age group in every year. An age group or a year is missing.")
        years, factor = np.array(n.columns, float), np.ones(n.shape) if delay is None else wide(delay).to_numpy(float)
        n, people = n.to_numpy(float), people.to_numpy(float)
        shares = None if standard is None else wide(standard).iloc[:, 0].to_numpy(float)
        used = ~np.isin(years, list(leave_out))
        parts = _compress(n[:, used], min_count, backward)
        if parts is None:
            raise ValueError(f"{name} has too few cases. Even all age groups together do not have more than {min_count} in every year.")
        span = lambda part: slice(part[0], part[1] + 1)
        label = lambda a, b: _age_span(shown[parts[a][0]], shown[parts[b][1]])
        cases, spread, crowd = (np.array([m[span(part)].sum(axis=0) for part in parts]) for m in (n * factor, n * factor ** 2, people))
        weights = None if shares is None else np.array([shares[span(part)].sum() for part in parts])
        if (crowd[:, used] <= 0).any():
            raise ValueError(f"{name} has an age group without population in some year.")
        first = len(before)
        for i, part in enumerate(parts):
            counts = n[span(part)].sum(axis=0)[used]
            before.append({**key, "ages": label(i, i), "least": counts.min(), "mean": counts.mean(), "most": counts.max()})
        series = []
        for i in range(len(parts)):
            value, error = _pooled(cases[i:i + 1, used], spread[i:i + 1, used], crowd[i:i + 1, used], None, per)
            series.append(Series(years[used], value, error if weighted else None, scale))
        found = cluster(series, choose, most, fewest, rule["ends"], rule["between"], max_clusters, worth, alpha, seed, draws, stop_early, own_scatter)
        for i, value in enumerate(found["scatter"]):
            before[first + i]["scatter"] = value
        for row in found["rows"]:
            selection.append({**key, "clusters": row["clusters"], "ages": " | ".join(label(i, j) for i, j in row["parts"]), "joinpoints": ", ".join(map(str, row["joinpoints"])),
                              "q": row["q"], "parameters": row["parameters"], "bic": row["bic"], "best": row["clusters"] == found["best"], "final": row["clusters"] == found["final"]})
        for step in found["steps"]:
            steps.append({**key, "clusters": step["clusters"], "smallest_gap": min(step["gaps"], default=np.nan), "gaps": ", ".join(f"{d:.4g}" for d in step["gaps"]), "passed": step["passed"]})
        final = found["rows"][found["final"] - 1]
        summary.append({**key, "age_groups": len(parts), "years": int(used.sum()), "most_clusters": len(found["rows"]), "best": found["best"], "final": found["final"], "q": final["q"]})
        for i, j in final["parts"]:
            with np.errstate(divide="ignore", invalid="ignore"):
                value, error = _pooled(cases[i:j + 1], spread[i:j + 1], crowd[i:j + 1], None if weights is None else weights[i:j + 1], per)
            rates.append(pd.DataFrame({**key, "cluster": label(i, j), year: n_years(years), "rate": value, "se": error}))
    table = lambda rows, columns: pd.DataFrame(rows, columns=by + columns)
    return Clusters(pd.concat(rates, ignore_index=True), table(before, ["ages", "least", "mean", "most", "scatter"]),
                    table(selection, ["clusters", "ages", "joinpoints", "q", "parameters", "bic", "best", "final"]),
                    table(steps, ["clusters", "smallest_gap", "gaps", "passed"]), table(summary, ["age_groups", "years", "most_clusters", "best", "final", "q"]))


def n_years(years):
    """Years as whole numbers where they are whole, so that a table of rates reads 2005 and not 2005.0."""
    return years.astype(int) if (years % 1 == 0).all() else years


def _matrix_of(covariance, name, position, groups):
    """The matrix of one group. covariance is one matrix when there is one group, a dict by the names of the groups, or a
    list of matrices in the order of the groups."""
    if covariance is None:
        return None
    if isinstance(covariance, dict):
        if name not in covariance:
            raise ValueError(f"covariance has no matrix for {name}. Its names are {', '.join(map(str, covariance))}.")
        return np.array(covariance[name], float)
    if isinstance(covariance, (list, tuple)) and len(covariance) and np.ndim(covariance[0]) == 2:
        if position >= len(covariance):
            raise ValueError(f"covariance has {len(covariance)} matrices, and {name} is group number {position + 1}.")
        return np.array(covariance[position], float)
    if groups > 1:
        raise ValueError("With several groups, covariance is a dict with one matrix for the name of each group, or a list of matrices in the order of the groups.")
    return np.array(covariance, float)


def _cut(matrix, name, every, used):
    """The part of a group's matrix that belongs to the years in use. The matrix has one row for every year of the group
    that has a rate, in order of time, or only for the years in the fit."""
    every, used = list(every), list(used)
    if matrix is None or matrix.shape == (len(used), len(used)):
        return matrix
    if matrix.shape == (len(every), len(every)):
        keep = [i for i, y in enumerate(every) if y in set(used)]
        return matrix[np.ix_(keep, keep)]
    raise ValueError(f"The matrix of {name} needs {len(every)} rows and {len(every)} columns, one for every year with a rate in order of time"
                     + (f", or {len(used)} for the years in the fit" if len(used) != len(every) else "") + f". It has {' by '.join(map(str, matrix.shape))}.")


def fit_trends(data, by=None, year="year", rate="rate", se="se", leave_out=(), choose="wbic", most=None, least=2,
               recent=None, periods=(), alpha=0.05, seed=7160, scale="log", intervals="parametric", phi=0.0,
               jump=None, ratio=None, ratio_se=0.0, finer=0, worth=0.0, draws=None, ends=None, between=None,
               fewest=0, level=0.95, resamples=None, resample_seed=10000, stop_early=False, spacing=1.0,
               joinpoint_level=None, average_level=None, jump_level=None, resample_seed_varies=False, jump_as=None,
               covariance=None, errors_as=None, design_df=None):
    """Fits the trends of every group in a table and returns them as Trends.

    by         the column, or columns, that name the groups
    se         the column with standard errors. Without it, or with se=None, every year counts the same,
               which Joinpoint calls constant variance
    leave_out  years that stay out of the fit, such as [2020]
    choose     "wbic", "shuffle" for the permutation test, "data" for the data-driven choice between BIC and BIC3,
               "bic", "bic3", "mbic" or a number of joinpoints
    most       the most joinpoints allowed. The usual limit grows with the number of years
    fewest     the fewest joinpoints allowed
    least      the fewest years before, between and after joinpoints. ends and between set the two separately:
               ends for the years from a joinpoint to either end, between for the years between two joinpoints
    recent     also average the change over this many of the last years. A list such as [5, 10] gives several
    spacing    how far apart two neighboring points in time are, for recent and phi. It is 1 for years, and 1 / 12 for
               months that to_time counted in years
    periods    also average the change over these years, such as [(2010, 2019)]
    scale      "log" for percent changes, or "linear" for changes in the rate itself
    intervals  "parametric", or "resampled" for the empirical quantile method
    level      the level of all intervals, 0.95 unless you change it. A change counts as significant below 1 - level.
               joinpoint_level, average_level and jump_level give the joinpoints, the averages and the jump a level
               of their own, as Joinpoint can
    alpha      the overall significance level of the permutation test
    phi        how much of one year's chance error is still there a year later, or "estimate"
    jump       the first year that was counted in a new way, such as 1999 for causes of death under ICD-10
    ratio      how many the new way counts for each one that the old way did, with its standard error in ratio_se.
               Without it, the size of the jump is estimated
    jump_as    "program" computes everything around an estimated jump as NCI's program does: the jump is fitted with the
               trend, but left out of the standard errors of the trend, of the weighted BIC, of the count of parameters and
               of the residuals that the permutation test shuffles. Without it the jump counts everywhere, as the paper of
               the jump model describes (Chen and others 2020), so intervals and the permutation test can differ from the program's
    finer      how many places between two years a joinpoint can have. With 0 it is always on a year
    covariance the variance-covariance matrix of the rates, for estimates from a survey whose years share sampled units. It
               takes the place of the standard errors. Survey software gives it, such as the COV option of PROC SURVEYMEANS
               in SAS, COVMEAN in SUDAAN, or vcov() of a svyby() result in R. Its rows and columns follow the years of the
               group that have a rate, in order of time. Years in leave_out can be in it or not. With several groups it is a
               dict with one matrix for the name of each group, or a list of matrices in the order of the groups. On the log
               scale the errors of the logarithms follow by dividing every entry by its two rates, as in NCI's program
    errors_as  "matrix" takes the standard errors of the results from the matrix as it is, which is right when the matrix is
               the whole truth about the errors. Without it they are scaled by the scatter around the trend, as weighted
               least squares does and as with standard errors. The choice of joinpoints and their intervals stay the same
    design_df  with errors_as="matrix", the degrees of freedom of the survey design for the intervals and tests, usually
               the number of sampled clusters minus the number of strata. Without it they come from the normal distribution
    A series that is too long for trying every set of joinpoints, such as ten years of months, is built from one
    joinpoint to the next instead, which finds the same joinpoints. The permutation test, resampled intervals, a jump
    of unknown size, finer places and a matrix still try every set, so a long series gets fewer joinpoints with them.
    worth      the smallest change of the trend that is worth a joinpoint, such as 0.5 for half a percentage point a year
    draws      how often to shuffle or to resample. The usual numbers are 4,499 and 5,001, as in Joinpoint.
               resamples sets the second number on its own
    seed       where the random numbers of the permutation test start. resample_seed does the same for the resampled
               intervals. The usual numbers are 7160 and 10000, as in Joinpoint. With resample_seed_varies the
               first group starts from resample_seed, the second from resample_seed + 1 and so on
    stop_early True lets each permutation test stop as soon as it can no longer be significant. The choice of
               joinpoints stays the same and takes less time, but a p that is not significant then rests on fewer draws.
               "bvalue" stops by the B-value rule of Fay, Kim and Hachey (2007), also once a test is clearly
               significant. Its p is the valid p of that rule, and the choice can differ from the full test in rare cases

    Besides the segments, the result has the tables that Joinpoint shows on its other tabs: models for every number
    of joinpoints, estimates for the chosen model, tests for the steps of the permutation test, choices for what each
    rule would have chosen, and checks for errors that carry over from year to year. With a matrix, checks also says how
    the scatter around the trend compares with what the matrix says: scatter is 1 when they agree, and scatter_p is the
    chance of a scatter at least this large if the matrix is right, from a chi-square test with scatter_df degrees of freedom.
    """
    rules = ("wbic", "bic", "bic3", "mbic", "data", "shuffle")
    if not isinstance(choose, (int, np.integer)) and choose not in rules:
        raise ValueError(f"choose is a number of joinpoints or one of {', '.join(rules)}.")
    if scale not in ("log", "linear") or intervals not in ("parametric", "resampled"):
        raise ValueError('scale is "log" or "linear", and intervals is "parametric" or "resampled".')
    if scale == "linear" and jump is not None:
        raise ValueError("The jump is a ratio, so it needs the log scale.")
    if not 0 < level < 1 or not 0 < alpha < 1:
        raise ValueError("level and alpha are between 0 and 1, such as 0.95 and 0.05.")
    own = {"joinpoints": joinpoint_level or level, "averages": average_level or level, "jump": jump_level or level}
    if not all(0 < v < 1 for v in own.values()):
        raise ValueError("Every level is between 0 and 1, such as 0.95.")
    if covariance is not None and phi:
        raise ValueError("A matrix already says how the errors go together, so it cannot be combined with phi.")
    if errors_as not in (None, "matrix") or (errors_as and covariance is None):
        raise ValueError('errors_as is "matrix", and it needs covariance.')
    leave_out, parts, names, carried = list(leave_out), [], _named(data, by), {}
    rule, fixed = dict(ends=ends or least, between=between or least), isinstance(choose, (int, np.integer))
    # A series too long for trying every set is built knot by knot, unless the permutation test or resampling has to fit it thousands of times
    quick = choose != "shuffle" and intervals != "resampled"
    recent = [recent] if isinstance(recent, (int, np.integer)) else list(recent or [])
    more = {"models": [], "estimates": [], "tests": [], "choices": [], "checks": []}
    count = names[data[rate].notna()].nunique()
    for index, (name, rows) in enumerate(data[data[rate].notna()].groupby(names, sort=False)):
        rows = rows.sort_values(year)
        use = rows[~rows[year].isin(leave_out)]
        whole = _matrix_of(covariance, name, index, count)
        matrix = _cut(whole, name, rows[year], use[year])
        n, zero, twice = len(use), use.loc[use[rate] <= 0, year] if scale == "log" else (), use.loc[use[year].duplicated(), year]
        if len(twice):
            raise ValueError(f"{name} has two rows for {twice.iloc[0]}. Add the column that tells them apart to by.")
        if n < 4 or len(zero):
            reason = "needs at least 4 years with a rate" if n < 4 else f"has a rate of 0 in {zero.iloc[0]}, which has no logarithm"
            warnings.warn(f"{name} {reason}, so it was skipped.", stacklevel=2)
            continue
        if jump is not None and not 2 <= (use[year] < jump).sum() <= n - 2:
            raise ValueError(f"{name} needs at least 2 years before {jump} and 2 from then on.")

        weighted = se in use and (use[se] > 0).all()
        model = lambda phi: Series(use[year], use[rate], use[se] if weighted else None, scale, phi, jump, ratio, ratio_se, finer, spacing, jump_as, matrix, errors_as, design_df)
        s = model(0.0 if phi == "estimate" else phi)
        room = max(0, min(room_for(n, **rule), (n - s.parameters - 1) // 3))
        limit = min(room, choose if fixed else usual_most(n) if most is None else most)
        if phi == "estimate":
            s = model(carry_over(s, search(s, min(room, usual_most(n) if most is None else most), **rule, quick=quick)[-1]))
            carried[name] = s.phi
        models = search(s, limit, **rule, quick=quick)
        low = min(fewest, models[-1].k)
        k, tests = pick(s, models, choose, alpha, seed, draws or 4499, low, early=stop_early, **rule)
        first = k
        while worth and not fixed and k > low and (describe(s, models[k])[0].apc.diff().abs() < worth).any():
            k -= 1

        (segments, links, gap), linear = describe(s, models[k], level, own["jump"]), scale == "linear"
        stretches = [(s.x[0], s.x[-1])] + [(s.x[-1] - (last - 1) * spacing, s.x[-1]) for last in recent if s.x[-1] - (last - 1) * spacing > s.x[0] + 1e-6 * spacing]
        for start, end in periods:
            if not s.x[0] <= start < end <= s.x[-1]:
                raise ValueError(f"{name} has no trend from {start} to {end}.")
            stretches.append((start, end))
        averages = pd.DataFrame([average(segments, *years, links, linear, own["averages"]) for years in stretches])
        places = pd.DataFrame(place_intervals(s, models[k], **rule, level=own["joinpoints"], quick=quick), columns=["year", "low", "high"])
        if intervals == "resampled" and models[k].sse > s.floor:
            per, parts_of = (lambda v: v) if linear else percent, resample(s, models[k], stretches, draws=resamples or draws or 5001, seed=resample_seed + (index if resample_seed_varies else 0), level=level, levels=own, **rule)
            for table, column, found in ((segments, per, parts_of[0]), (places, None, parts_of[1]), (averages, per, parts_of[2])):
                for side in ("low", "high"):
                    table[side] = [column(v[side]) if column else v[side] for v in found]
                if column:
                    table["p"] = [v["p"] for v in found]
            segments["significant"] = segments.p < 1 - level + 1e-12
            if parts_of[3]:
                gap |= {"low": np.exp(parts_of[3]["low"]), "high": np.exp(parts_of[3]["high"]), "p": parts_of[3]["p"]}
        yearly = pd.DataFrame({
            "year": rows[year], "rate": rows[rate],
            "se": rows[se] if se in rows else np.nan if whole is None else np.sqrt(np.diag(whole)) if len(whole) == len(rows) else rows[year].map(dict(zip(use[year], np.sqrt(np.diag(matrix))))),
            "trend": trend_at(segments, rows[year], gap, linear), "left_out": rows[year].isin(leave_out),
        })
        parts.append((name, segments, averages, yearly, places, pd.DataFrame([gap] if gap else [], columns=["at", "first", "ratio", "low", "high", "p", "value", "value_se", "df", "ratio_se", "ratio_low", "ratio_high", "ratio_p"])))

        # The tables of Joinpoint's other tabs, and two that it does not have
        scores, size = score(s, models), len(s.z)
        scores.insert(1, "observations", size)
        scores.insert(2, "parameters", 2 * scores.joinpoints + s.counted)
        scores.insert(3, "df", size - scores.parameters)
        scores.insert(5, "mse", scores.sse / scores.df)
        more["models"].append(scores.assign(chosen=scores.joinpoints == k, group=name))
        more["estimates"].append(estimates(s, models[k]).assign(group=name))
        more["tests"].append(pd.DataFrame(tests, columns=["few", "many", "p", "level", "draws"]).assign(group=name))
        if not fixed:
            others = {r: pick(s, models, r, fewest=low)[0] for r in rules[:5]} | ({"shuffle": first} if choose == "shuffle" else {})
            more["choices"].append(pd.DataFrame({"rule": list(others), "joinpoints": list(others.values())}).assign(group=name))
        rest = models[k].rest
        lag1 = float(rest[1:] @ rest[:-1] / (rest @ rest)) if models[k].sse > s.floor else 0.0
        check = {"lag1": lag1, "limit": 2 / np.sqrt(size), "flagged": bool(lag1 > 2 / np.sqrt(size) and not s.phi and not s.dense), "joinpoints_if_correlated": np.nan}
        if s.dense:
            # Is the scatter around the trend what the matrix says it should be? 1 means exactly that
            left = size - s.parameters - 2 * k
            check |= {"scatter": models[k].sse / left if left > 0 else np.nan, "scatter_df": left, "scatter_p": float(stats.chi2.sf(models[k].sse, left)) if left > 0 else np.nan}
        if check["flagged"] and not fixed and choose != "shuffle":
            again = model(carry_over(s, models[-1]))
            check["joinpoints_if_correlated"] = pick(again, search(again, limit, **rule, quick=quick), choose, fewest=low)[0]
        more["checks"].append(pd.DataFrame([check]).assign(group=name))
    found = _gather(parts, scale)
    found.correlations, found.level, found.levels = carried or None, level, own
    for name, tables in more.items():
        table = pd.concat(tables, ignore_index=True) if tables else pd.DataFrame()
        if len(table.columns):
            table.insert(0, "group", table.pop("group"))
            for column in {"from", "to"} & set(table):
                if (table[column] % 1 == 0).all():
                    table[column] = table[column].astype(int)
        setattr(found, name, table)
    return found


def compare_averages(trends, first=None, second=None, level=None):
    """Is the average change of two groups different? Returns one row for each pair of groups, or for the two that you
    name, and for each stretch of years that both have. As Joinpoint does, it treats the groups as independent, and
    the interval of the difference comes from the standard errors of both averages: on the log scale the difference
    of the two percent changes, give or take z times 100 times the root of exp(2 a) var(a) + exp(2 b) var(b), where
    a and b are the average slopes. z and p are the test that goes with that interval."""
    if "slope" not in trends.averages:
        raise ValueError("These trends were read from Joinpoint's files, which do not have the standard errors that this needs.")
    level, groups, linear = (trends.levels or {}).get("averages", trends.level) if level is None else level, trends.groups, trends.scale == "linear"
    far = stats.norm.ppf((1 + level) / 2)
    pairs = [(first, second)] if first is not None and second is not None else [(a, b) for i, a in enumerate(groups) for b in groups[i + 1:]]
    rows = []
    for a, b in pairs:
        one, two = (trends.averages[trends.averages.group == g] for g in (a, b))
        if one.empty or two.empty:
            raise ValueError(f"There is no group called {a if one.empty else b}. The groups are {', '.join(groups)}.")
        for _, r in one.iterrows():
            same = two[(two["from"] == r["from"]) & (two["to"] == r["to"])]
            if len(same):
                q = same.iloc[0]
                apart = r.slope - q.slope if linear else r.aapc - q.aapc
                error = np.hypot(r.se, q.se) if linear else 100 * np.sqrt(np.exp(2 * r.slope) * r.se ** 2 + np.exp(2 * q.slope) * q.se ** 2)
                rows.append({"first": a, "second": b, "from": r["from"], "to": r["to"], "first_change": r.aapc, "second_change": q.aapc, "difference": apart,
                             "low": apart - far * error, "high": apart + far * error, "z": apart / error, "p": 2 * stats.norm.sf(abs(apart / error))})
    return pd.DataFrame(rows, columns=["first", "second", "from", "to", "first_change", "second_change", "difference", "low", "high", "z", "p"])


def compare_groups(data, by, choose="wbic", most=None, least=2, ends=None, between=None, fewest=0, year="year", rate="rate", se="se",
                   leave_out=(), scale="log", alpha=0.05, draws=4499, seed=7160, pairs=None, select_alpha=None, select_draws=None, covariance=None):
    """Compares every pair of groups, or the pairs that you list: do both have the same trend, and are their trends parallel?

    As in Joinpoint, all models of a test have the same number of joinpoints, the largest of three: what each group gets
    alone, and what both get together when the tested assumption holds. choose says how those three are found, with
    the same rules as in fit_trends. Returns one row for each pair and test, with these columns among others.

    alone_first, alone_second, together   the three numbers of joinpoints
    k, joinpoints                         the number used in the test, and the years that both groups share under the assumption
    f, p, different                       the test, and whether p is below alpha

    alpha and draws are the significance level and the number of permutations of the two tests. With choose="shuffle",
    the three numbers of joinpoints come from permutation tests of their own, whose overall level and number of
    permutations are select_alpha and select_draws. Without them, they are alpha and draws as well.
    covariance is a dict or a list with the matrix of each group, as in fit_trends. The two groups of a pair still count as
    independent of each other, as in Joinpoint.
    """
    names, rule, fixed, rows = _named(data, by), dict(ends=ends or least, between=between or least), isinstance(choose, (int, np.integer)), []
    groups = list(names.unique())
    for first, second in pairs or [(a, b) for i, a in enumerate(groups) for b in groups[i + 1:]]:
        pair, every = [], []
        for name in (first, second):
            mine = data[(names == name) & data[rate].notna() & ~data[year].isin(list(leave_out))].sort_values(year)
            if mine.empty:
                raise ValueError(f"There is no group called {name}. The groups are {', '.join(groups)}.")
            pair.append(mine)
            every.append(data.loc[(names == name) & data[rate].notna(), year].sort_values())
        shared = sorted(set(pair[0][year]) & set(pair[1][year]))
        pair = [mine[mine[year].isin(shared)] for mine in pair]
        weighted = all(se in mine and (mine[se] > 0).all() for mine in pair)
        a, b = (Series(mine[year], mine[rate], mine[se] if weighted else None, scale, cov=_cut(_matrix_of(covariance, name, groups.index(name), len(groups)), name, years, mine[year]))
                for mine, years, name in zip(pair, every, (first, second)))
        room = max(0, min(room_for(a.n, **rule), (a.n - 3) // 3))
        limit = min(room, choose if fixed else usual_most(a.n) if most is None else most)
        number = lambda s: pick(s, models := search(s, limit, **rule), choose, alpha if select_alpha is None else select_alpha, seed, select_draws or draws, min(fewest, models[-1].k), **rule)[0]
        alone = [number(a), number(b)]
        for test in ("same", "parallel"):
            both = number(_Pair(a, b, test == "parallel"))
            found = compare(a, b, test, max(both, *alone), draws=draws, seed=seed, **rule)
            rows.append({"first": first, "second": second, **found, "alone_first": alone[0], "alone_second": alone[1], "together": both, "different": bool(found["p"] < alpha)})
    return pd.DataFrame(rows, columns=["first", "second", "test", "alone_first", "alone_second", "together", "k", "joinpoints", "f", "p", "different"])


def compare_trends(data, by, first, second, joinpoints, year="year", rate="rate", se="se", leave_out=(), least=2,
                   scale="log", phi=0.0, draws=4499, seed=7160, spacing=1.0, covariance=None):
    """Do two groups have the same trend? Returns a table with two tests, each with F and p.

    same      one line for both groups
    parallel  lines that run side by side, so that both rates change equally fast
    joinpoints is how many both groups get, such as the larger of the two numbers that fit_trends found.
    spacing   how far apart two neighboring points in time are, for phi, as in fit_trends.
    covariance is a dict or a list with the matrix of each group, as in fit_trends.
    """
    names, pair, every = _named(data, by), [], []
    groups = list(names.unique())
    for name in (first, second):
        rows = data[(names == name) & data[rate].notna() & ~data[year].isin(list(leave_out))].sort_values(year)
        if rows.empty:
            raise ValueError(f"There is no group called {name}. The groups are {', '.join(groups)}.")
        pair.append(rows)
        every.append(data.loc[(names == name) & data[rate].notna(), year].sort_values())
    shared = sorted(set(pair[0][year]) & set(pair[1][year]))
    pair = [rows[rows[year].isin(shared)] for rows in pair]
    weighted = all(se in rows and (rows[se] > 0).all() for rows in pair)
    a, b = (Series(rows[year], rows[rate], rows[se] if weighted else None, scale, phi, spacing=spacing, cov=_cut(_matrix_of(covariance, name, groups.index(name), len(groups)), name, years, rows[year]))
            for rows, years, name in zip(pair, every, (first, second)))
    k = min(joinpoints, room_for(a.n, least, least))
    return pd.DataFrame([compare(a, b, test, k, least, least, draws, seed) for test in ("same", "parallel")])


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
        turns = pd.DataFrame({"year": segments["from"].iloc[1:].to_numpy()}).assign(low=np.nan, high=np.nan)
        parts.append((name, segments, pd.DataFrame(means.get(name, []), columns=["from", "to", "aapc", "low", "high", "p"]), yearly, turns, pd.DataFrame()))
    return _gather(parts)


# ---- the chart ----

COLORS = ["#2b50c8", "#d95f02", "#00998a", "#4a148c", "#8e1526", "#9b6ef3", "#55555f", "#0f2a5c"]
GREYS = ["#111111", "#767676", "#444444", "#999999"] * 2
DASHES = ["-", "-", (0, (3, 1.3)), (0, (3, 1.3)), (0, (0.9, 1.1)), (0, (0.9, 1.1)), (0, (4, 1.3, 0.9, 1.3)), (0, (4, 1.3, 0.9, 1.3))]
MARKERS = ["o", "s", "^", "D"]
INK, SOFT, LINE, REST, MID = "#1b1b1f", "#5d5d66", "#e3e3e8", "#c9c9d1", "#8f8f99"


def signed(value, digits=1):
    """One decimal, with a real minus sign."""
    return ("\u2212" if round(value, digits) < 0 else "") + f"{abs(value):.{digits}f}"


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
        "rate": "Rate", "observed": "Observed rate", "fitted": "Fitted trend", "not_sure": "Not significant", "some": "{some} {many}", "and": " and ",
        "out": ", left out of the trend", "change": "Percent change {per}", "below": "The numbers under each chart are the percent change {per}.",
        "slope": "Change in the rate {per}", "slope_below": "The numbers under each chart are the change in the rate {per}.", "new_way": "Counted in a new way from ",
        # what the points in time are called, what a change is measured over, and how to say "some" of them
        "steps": {"year": ("years", "per year", "Some"), "quarter": ("quarters", "per quarter", "Some"), "month": ("months", "per month", "Some"), "week": ("weeks", "per week", "Some"),
                  "day": ("days", "per day", "Some"), "other": ("observations", "per unit", "Some")},
    },
    "es": {
        "rate": "Tasa", "observed": "Tasa observada", "fitted": "Tendencia estimada", "not_sure": "No significativo", "some": "{some} {many}", "and": " y ",
        "out": ", fuera de la tendencia", "change": "Cambio porcentual {each}", "below": "Los números debajo de cada gráfica son el cambio porcentual {each}.",
        "slope": "Cambio de la tasa {per}", "slope_below": "Los números debajo de cada gráfica son el cambio de la tasa {per}.", "new_way": "Otra forma de contar desde ",
        "steps": {"year": ("años", "por año", "Algunos", "anual"), "quarter": ("trimestres", "por trimestre", "Algunos", "trimestral"), "month": ("meses", "por mes", "Algunos", "mensual"),
                  "week": ("semanas", "por semana", "Algunas", "semanal"), "day": ("días", "por día", "Algunos", "diario"), "other": ("observaciones", "por unidad", "Algunas", "por unidad")},
    },
}


def plot_trends(trends, title="", unit=None, source="", layout="auto", highlight=None, axis="auto", colors="color",
                changes=True, width=7.0, text=9, language="en", step="year", per="step", shift=0.0, weeks="date"):
    """Draws the rates, the fitted trends and the percent change per year. Returns a matplotlib figure.

    layout     "one" chart, or "many" small ones. With "auto", up to five groups share a chart
    highlight  a group to show in color, with the others in grey
    axis       "zero", "fit" to stay close to the data, "log" or "auto"
    colors     "color" or "grey"
    changes    False leaves out the percent changes under the chart
    width      in inches. A journal page is 7, a column 3.5 (with text=8) and a slide 13.3 (with text=18)
    language   "en" or "es", for the words that you do not write yourself
    step       "quarter", "month", "week" or "day" when the years of the trends are numbers from to_time, so that the
               axis and the words say what they stand for. per, shift and weeks are the ones that went into to_time.
               "other" is for any other numbers that are not years, and a word of your own, such as "decade", names
               one step of such numbers
    """
    if language not in WORDS:
        raise ValueError('The language is "en" or "es".')
    kinds = WORDS[language]["steps"]
    if step not in kinds:  # a word of your own for one step of plain numbers, such as decade, with its plural after a comma if needed
        one, _, many = (part.strip().lower() for part in str(step).partition(","))
        if language == "es":
            many = many or (one + "s" if one[-1:] in "aeiouáéó" else one[:-1] + "ces" if one.endswith("z") else one[:-3] + "iones" if one.endswith("ión") else one + "es")
            kinds = {**kinds, "other": (many, f"por {one}", "Algunas" if re.search(r"(a|ción|sión|dad|tud)$", one) else "Algunos", f"por {one}")}
        else:
            many = many or (one + "es" if re.search(r"(s|x|z|ch|sh)$", one) else one[:-1] + "ies" if re.search(r"[^aeiou]y$", one) else one + "s")
            kinds = {**kinds, "other": (many, f"per {one}", "Some")}
        step = "other"
    points, pace = kinds.get(step, kinds["other"]), kinds["year" if per == "year" and step in _PER_YEAR else step if step in kinds else "other"]
    say = {key: words.format(many=points[0], some=points[2], per=pace[1], each=pace[-1]) if isinstance(words, str) else words for key, words in WORDS[language].items()}
    name = lambda v: time_name(float(v), step, per, shift, weeks, language)
    # A small chart has room for the month of a week or a day, but not for its date
    def brief(v):
        if step not in ("week", "day"):
            return name(v)
        size, origin, parts = _clock(step, per, shift)
        year, month, _ = _date(floor(((v - origin) / size - shift) * parts + 1e-6))
        return time_name(year * 12 + month - 1, "month", language=language)
    groups = [(g, trends.yearly[trends.yearly.group == g], trends.segments[trends.segments.group == g]) for g in trends.groups]
    linear, jumps = trends.scale == "linear", {g: trends.jump(g) for g in trends.groups}
    height = lambda g, years: trend_at(g[2], years, jumps[g[0]], linear)
    # Percent changes have one decimal. A change in the rate itself can be small, so it gets as many as the largest one needs.
    digits = min(5, max(1, 1 - floor(log10(trends.segments.apc.abs().max() or 1)))) if linear else 1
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
    out = sorted({float(y) for _, yearly, _ in told for y in yearly.year[yearly.left_out]})
    stars = changes and any(q.significant.any() for _, _, q in told)
    hollow = changes and any(not q.significant.all() for _, _, q in told)
    left = (say["some"] if len(out) > 3 else (say["and"] if len(out) < 3 else ", ").join(map(name, out))) + say["out"]
    cuts = sorted({float(jumps[g[0]]["first"]) for g in told if jumps[g[0]] is not None})
    key = [("dot", say["observed"]), ("ring", left if out else ""), ("line", say["fitted"]), ("cut", say["new_way"] + ", ".join(map(name, cuts)) if cuts else ""), ("open", say["not_sure"] if hollow else ""), ("", "* p < 0.05" if stars else "")]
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
        for year, words in years:
            at = (year - first + edge) / (last - first + 2 * edge) * wide
            half = pen.width(words) / 2
            over = 0 if many else 10 * u
            at = min(max(at, half - over), wide - half + over)
            pen.page.plot([left + (year - first + edge) / (last - first + 2 * edge) * wide] * 2, [top + tall + 3 * u, top + tall + 7 * u], color=MID, lw=0.75 * text / 9)
            pen.put(pen.page, left + at, top + tall + 9 * u + body * 0.8, words, color=SOFT, ha="center", va="baseline")
        def line(g, **look):
            """The fitted trend. A jump breaks it in two."""
            segments, jump = g[2], jumps[g[0]]
            fine = np.unique(np.r_[np.linspace(segments["from"].iloc[0], segments["to"].iloc[-1], 120), segments["from"]])
            parts = [fine] if jump is None else [np.r_[fine[fine < jump["at"]], jump["at"]], np.r_[jump["at"] + 1e-9, fine[fine > jump["at"]]]]
            for i, part in enumerate(parts):
                ax.plot(part, height(g, part), **look, **({"label": g[0]} if not i and look["color"] != REST else {}))

        for g in behind:
            line(g, color=REST, lw=0.9 * text / 9, zorder=1)
        for at in {jumps[g[0]]["at"] for g, (color, *_) in shown if color != REST and jumps[g[0]] is not None}:
            ax.axvline(at, color=MID, lw=0.75 * text / 9, ls=(0, (5, 3)), zorder=1)
        for g, (color, dash, marker) in shown:
            yearly, pale = g[1], color == REST
            line(g, color=color, ls=dash, lw=(1.1 if pale else 1.75) * text / 9, zorder=2 if pale else 3, solid_capstyle="round")
            dense = min(1, wide / max(1, last - first) / (13 * u))
            size = 4.1 * (0.55 + 0.45 * dense) * text / 9
            dots, rings = yearly[~yearly.left_out], yearly[yearly.left_out]
            ax.plot(dots.year, dots.rate, marker, color=color, ms=size, mec="white", mew=0 if pale or dense < 0.75 else 0.65 * text / 9, zorder=2 if pale else 4, clip_on=False)
            if not pale:
                ax.plot(rings.year, rings.rate, marker, ms=size * 1.05, mfc="white", mec=color, mew=text / 9, zorder=4, clip_on=False)
        own = [g for g, (color, *_) in shown if color != REST]
        if len(own) == 1 and changes:  # with one group in color, a thin line leads from each joinpoint to its year
            turns = own[0][2]["from"].iloc[1:]
            ax.vlines(turns, ticks[1], height(own[0], turns), color=MID, lw=0.75 * text / 9, ls=(0, (2, 2.5)), zorder=1)
        return ax

    def timeline(top, left, wide, segments, color):
        """When the trend changed, and the percent change per year in between. Returns the middle of the bars."""
        at = lambda year: left + inside + (year - first) / max(1, last - first) * (wide - 2 * inside)
        labels = [signed(a, digits) + ("*" if star else "") for a, star in zip(segments.apc, segments.significant)]
        start, end = left + inside - 6 * u, left + wide - inside + 6 * u
        size = pen.body if sum(pen.width(t, bold=True) + 5 * u for t in labels) <= end - start else pen.small
        base, y = top + body * 0.84, top + body * 0.84 + 5 * u
        middles = _spread([at((a + b) / 2) for a, b in zip(segments["from"], segments["to"])], [pen.width(t, size, True) for t in labels], start, end, 5 * u)
        for i, (words, middle, q) in enumerate(zip(labels, middles, segments.itertuples())):
            a, b = at(segments["from"].iloc[i]) + (1.6 * u if i else 0), at(segments["to"].iloc[i]) - (1.6 * u if i < len(segments) - 1 else 0)
            rim = 0 if q.significant else 0.6 * u
            pen.page.add_patch(Rectangle((a + rim, y + rim), b - a - 2 * rim, bar - 2 * rim, facecolor=color if q.significant else "white", edgecolor=color, lw=0 if q.significant else 1.2 * u * 72))
            pen.put(pen.page, middle, base, words, size, ha="center", va="baseline", weight="bold")
        turns = [name(t) for t in segments["from"].iloc[1:]]
        for words, middle in zip(turns, _spread([at(float(t)) for t in segments["from"].iloc[1:]], [pen.width(t, pen.small) for t in turns], start, end, 4 * u)):
            pen.put(pen.page, middle, y + bar + small * 1.02, words, pen.small, SOFT, ha="center", va="baseline")
        return y + bar / 2

    if not many:
        single = len(groups) == 1
        names = [[] if single else pen.wrap(g[0], max(inner * 0.2, min(inner * 0.3, 150 * u))) for g in groups]
        name_room = 4 * u if single else max(pen.width(line, bold=highlight == g[0]) for g, lines in zip(groups, names) for line in lines) + 12 * u
        ends = [height(g, [g[2]["to"].iloc[-1]])[0] for g in groups]
        order = [i for i in np.argsort(ends)[::-1] if highlight in (None, groups[i][0])]
        extra = [max(0, len(n) * body * 1.12 + 6 * u - deep) for n in names]
        under = years_room + (13 * u + pen.small * pen.line + sum(deep + extra[i] for i in order) if changes else 0)
        stack = sum(len(n) * body * 1.12 + 3 * u for n in names)  # the chart is at least as tall as the names beside it
        tall = max(170 * u, stack, min(330 * u, (inner - name_room) * 0.56))
        ticks = _rate_ticks(low, high, axis, max(3, min(6, int(tall / (2.9 * body)))))
        pen.sheet(width, 2 * pad + head + tall + under + foot)
        left = pad + max(pen.width(f"{t:,.6g}") for t in ticks[0]) + 9 * u
        wide, top, high_up = inner + pad - name_room - left, pad + head + body * 0.5, tall - body * 0.5
        ax = chart(top, left, wide, high_up, [(g, look(i)) for i, g in enumerate(groups)], [], ticks, _time_ticks(first, last, wide - 2 * inside, pen.width, step, per, shift, weeks, language), True)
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
            pen.put(pen.page, left, y + small * 0.8, say["slope" if linear else "change"], pen.small, SOFT, va="baseline")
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
        note = pen.wrap(say["slope_below" if linear else "below"], inner - edge, pen.small) if changes else []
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
            chart(top + body * 0.4, left, wide, tall - body * 0.4, [(g, look(i))], [o for o in groups if o is not g], ticks, [(first, brief(first)), (last, brief(last))], column == 0)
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
            elif mark == "cut":
                pen.page.plot([pad + x + 8 * u] * 2, [middle - small * 0.62, middle + small * 0.62], color=MID, lw=0.75 * text / 9, ls=(0, (5, 3)))
            elif mark == "open":
                pen.page.add_patch(Rectangle((pad + x + 0.6 * u, middle - bar / 2 + 0.6 * u), 14 * u, bar - 1.2 * u, facecolor="white", edgecolor=tint, lw=1.2 * u * 72))
            pen.put(pen.page, pad + x + (20 * u if mark else 0), y + small * 0.84, words, pen.small, SOFT, va="baseline")
        y += small * 1.5
    for line in sources:
        pen.put(pen.page, pad, y + small * 0.84, line, pen.small, SOFT, va="baseline")
        y += pen.small * pen.line
    return pen.fig
