"""Writes cases.json, the answers that patterns.test.mjs expects from the browser code.

    python make_cases.py            # writes cases.json
    python make_cases.py --check    # fails when cancer_patterns.py no longer gives the saved answers

The answers come from cancer_patterns.py. Before they are saved, a second calculation in this file, written from the
definitions with plain loops, has to agree with them.
"""
import json, math, sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import cancer_patterns as cp  # noqa: E402

SITE = HERE.parent.parent
REAL = [("deaths", "lung", "everyone"), ("new cases", "colorectal", "everyone"), ("new cases", "liver", "everyone"), ("deaths", "breast", "women")]
STEP = 37       # of the real tables, the numbers of every 37th county are saved, and the spots and patterns of all
CODES = {name: letter for letter, name in zip("abcdefghijklmnopqrstuvwxyz", ["", "few", *(f"{k} {q}" for k in ("hot", "cold") for q in ("new", "consecutive", "intensifying", "persistent", "diminishing", "sporadic", "oscillating", "historical"))])}


def slow(rate, low, high, near, us, alpha, correct):
    """The whole analysis once more, from the definitions"""
    n, T = len(rate), len(rate[0]); nan = math.nan; z = [[nan] * T for _ in range(n)]
    for t in range(T):
        have = [i for i in range(n) if rate[i][t] == rate[i][t]]; N = len(have)
        if N < 2: continue
        mean = sum(rate[i][t] for i in have) / N; s = math.sqrt(max(sum(rate[i][t] ** 2 for i in have) / N - mean**2, 0))
        if not s > 0: continue
        for i in have:
            group = [j for j in [i, *near[i]] if rate[j][t] == rate[j][t]]; w = len(group); below = s * math.sqrt((N * w - w * w) / (N - 1))
            if below > 0: z[i][t] = (sum(rate[j][t] for j in group) - mean * w) / below
    p = [[cp.p_of(v) for v in row] for row in z]
    def bh(values, a):
        q = sorted(v for v in values if v == v); best = -1.0
        for k, v in enumerate(q, 1):
            if v <= a * k / len(q): best = v
        return best
    flat = [v for row in p for v in row]; cut = bh(flat, alpha) if correct else alpha
    spot = [[9 if v != v else (0 if p[i][t] > cut else (1 if v > 0 else -1 if v < 0 else 0)) for t, v in enumerate(row)] for i, row in enumerate(z)]
    se = lambda i, t: math.sqrt(((high[i][t] - low[i][t]) / 3.92) ** 2 + 0.01 / 12)
    both = [rate[i][0] == rate[i][0] and rate[i][-1] == rate[i][-1] for i in range(n)]; around = [nan] * n; own = [nan] * n; percent = [nan] * n
    for i in range(n):
        if not both[i]: continue
        if rate[i][0] > 0 and rate[i][-1] > 0:
            spread = lambda t: (math.log(high[i][t]) - math.log(low[i][t])) / 3.92 if low[i][t] > 0 else se(i, t) / rate[i][t]
            own[i] = math.log(rate[i][-1] / rate[i][0]) / math.sqrt(spread(0) ** 2 + spread(-1) ** 2); percent[i] = (rate[i][-1] / rate[i][0] - 1) * 100
        if us[0] > 0 and us[-1] > 0:
            group = [j for j in [i, *near[i]] if both[j]]; m = len(group)
            change = sum(rate[j][-1] / us[-1] for j in group) / m - sum(rate[j][0] / us[0] for j in group) / m
            around[i] = change / math.sqrt(sum((se(j, 0) / us[0]) ** 2 + (se(j, -1) / us[-1]) ** 2 for j in group) / m**2)
    def rule(spots, zc, pc, a):
        n_ = len(spots)
        for side, kind in ((1, "hot"), (-1, "cold")):
            many = spots.count(side)
            if not many: continue
            if many >= 0.9 * n_:
                if spots[-1] != side: return kind, "historical"
                if pc <= a: return kind, "intensifying" if zc * side > 0 else "diminishing"
                return kind, "persistent"
            if spots[-1] != side: continue
            run = 0
            for s_ in reversed(spots):
                if s_ != side: break
                run += 1
            if run == many and -side not in spots: return kind, "new" if many == 1 else "consecutive"
            return kind, "oscillating" if -side in spots else "sporadic"
        return None, None
    found, lasting = [(None, None)] * n, []
    for i in range(n):
        spots = [s_ for s_ in spot[i] if s_ != 9]
        if not spots or spot[i][-1] == 9 or len(spots) < 5: continue
        found[i] = rule(spots, 0, 2, alpha)
        if found[i][1] == "persistent" and around[i] == around[i]: lasting.append(i)
    cut_around = bh([cp.p_of(around[i]) for i in lasting], alpha) if correct else alpha
    for i in lasting:
        found[i] = rule([s_ for s_ in spot[i] if s_ != 9], around[i], cp.p_of(around[i]), cut_around)
    return z, spot, own, percent, around, found, cut, cut_around


def agree(a, b, what, tol=1e-10):
    a, b = np.asarray(a, float), np.asarray(b, float)
    if a.shape != b.shape or not np.array_equal(np.isnan(a), np.isnan(b)): raise SystemExit(f"{what}: the two calculations do not have numbers in the same places")
    gap = np.nanmax(np.abs(a - b) / np.maximum(1, np.abs(b))) if np.isfinite(a).any() else 0
    if gap > tol: raise SystemExit(f"{what}: the two calculations differ by {gap:.2e}")
    return float(gap)


def table_of(rate, low, high, near, us, ids=None):
    n, T = rate.shape
    return cp.Table({}, ids or [f"{i:05d}" for i in range(n)], near, [f"p{t}" for t in range(T)], rate, low, high, np.full((n, T), np.nan), np.zeros((n, T), int), np.asarray(us, float))


def made_up(seed, n, T, holes, trend=0.0, tied=False):
    """A table that nobody measured: places on a ring with a few longer links, rates with a smooth pattern, and limits as wide as small counts give"""
    rng = np.random.default_rng(seed); near = [sorted({(i - 1) % n, (i + 1) % n, *(rng.integers(0, n, 2).tolist() if rng.random() < .3 else [])} - {i}) for i in range(n)]
    for i, list_ in enumerate(near):
        for j in list_:
            if i not in near[j]: near[j] = sorted({*near[j], i})
    wave = 1 + .5 * np.sin(np.arange(n) / n * 4 * np.pi) + rng.normal(0, .08, n); us = 50 * (1 - .03) ** np.arange(T)
    rate = np.round(wave[:, None] * us[None, :] * (1 + trend * np.outer(np.sin(np.arange(n) / n * 2 * np.pi), np.arange(T) / (T - 1))) * rng.normal(1, .05, (n, T)), 0 if tied else 1)
    width = rate * rng.uniform(.05, .5, (n, 1)); low = np.round(np.maximum(rate - width, .1), 1); high = np.round(rate + width * 1.1, 1)
    gone = rng.random((n, T)) < holes; gone[rng.integers(0, n, 2), :] = True; gone[rng.integers(0, n), -1] = True
    rate[gone] = low[gone] = high[gone] = np.nan
    return rate, low, high, near, np.round(us, 1)


def answers(t, alpha, correct, keep=None):
    r = cp.analyze(t, alpha, correct); n, T = t.rate.shape; rows = range(n) if keep is None else keep
    z, spot, own, percent, around, found, cut, cut_around = slow(t.rate.tolist(), t.low.tolist(), t.high.tolist(), t.near, t.us.tolist(), alpha, correct)
    gaps = [agree(r.z, z, "Gi*"), agree(r.counties.change_z, own, "own change"), agree(r.counties.change_percent, percent, "percent"), agree(r.counties.relative_z, around, "change against the country")]
    if not np.array_equal(r.spot, np.array(spot)): raise SystemExit("the hot and cold spots of the two calculations differ")
    text = lambda v: v if isinstance(v, str) else None
    if [(text(k), text(p_)) for k, p_ in zip(r.counties.kind, r.counties.pattern)] != list(found): raise SystemExit("the patterns of the two calculations differ")
    if abs(r.cut - cut) > 1e-15 or abs(r.cut_around - cut_around) > 1e-15: raise SystemExit("the cut-offs of the two calculations differ")
    c = r.counties; num = lambda a: [None if v != v else float(v) for v in a]
    return {"alpha": alpha, "correct": correct, "cut": r.cut, "cut_change": r.cut_change, "cut_around": r.cut_around, "lasting": r.lasting,
            "spot": "".join("x" if s == 9 else "h" if s == 1 else "c" if s == -1 else "." for s in r.spot.ravel()),
            "level": "".join("x" if s == 9 else "0123"[abs(s)] for s in r.level.ravel()),
            "pattern": "".join(CODES[f"{k} {p_}" if isinstance(k, str) else ("few" if f else "")] for k, p_, f in zip(c.kind, c.pattern, c.too_few_periods)),
            "rows": list(rows), "z": [num(r.z[i]) for i in rows], "change": [num(c.loc[i, ["change_percent", "change_z", "change_p", "relative_before", "relative_after", "relative_z", "relative_p"]]) for i in rows],
            "changed": "".join("x" if s == 9 else "u" if s == 1 else "d" if s == -1 else "." for s in c.change_beyond_chance), "size": [int(c.relative_counties[i]) for i in rows]}, max(gaps)


def make():
    out = {"about": "Made by make_cases.py from cancer_patterns.py, after a second calculation agreed with it", "codes": CODES, "made_up": [], "real": [], "rules": []}; worst = 0
    for k, (n, T, holes, trend, tied, alpha, correct) in enumerate([(40, 9, .05, .4, False, .05, True), (60, 9, .1, 0, False, .05, True), (30, 6, 0, .6, False, .1, False), (50, 9, .02, .8, False, .05, False),
                                                                 (25, 5, .1, .3, True, .05, True), (80, 9, .03, 1.2, False, .01, True), (36, 9, 0, 0, True, .05, False), (45, 7, .2, .5, False, .05, True)]):
        rate, low, high, near, us = made_up(100 + k, n, T, holes, trend, tied); a, gap = answers(table_of(rate, low, high, near, us), alpha, correct); worst = max(worst, gap)
        nums = lambda m: [[None if v != v else float(v) for v in row] for row in m]
        out["made_up"].append({"n": n, "T": T, "rate": nums(rate), "low": nums(low), "high": nums(high), "near": near, "us": us.tolist(), **a})
    for event, cancer, sex in REAL:
        t = cp.load(event, cancer, sex, source=str(SITE) + "/")
        alpha, correct = (.1, False) if cancer == "liver" else (.05, True)
        a, gap = answers(t, alpha, correct, keep=range(0, len(t.ids), STEP)); worst = max(worst, gap)
        out["real"].append({"file": f"{cp.EVENTS[event].lower()}-{cancer}-{cp.SEXES[sex].lower()}.gz", **a})
    for spots, z, p, alpha in [([0, 0, 0, 1], 0, 1, .05), ([0, 0, 1, 1], 0, 1, .05), ([1] * 9, 2.5, .01, .05), ([1] * 9, -2.5, .01, .05), ([1] * 9, 2.5, .2, .05), ([1, 0, 1, 0, 1], 0, 1, .05), ([-1, 0, 1, 0, 1], 0, 1, .05),
                               ([1] * 9 + [0], 0, 1, .05), ([0, 0, 0, -1], 0, 1, .05), ([0, -1, -1, -1], 0, 1, .05), ([-1] * 9, -2.5, .01, .05), ([-1] * 9, 2.5, .01, .05), ([-1] * 8, 0, .5, .05), ([-1, 0, -1], 0, 1, .05),
                               ([1, 0, -1], 0, 1, .05), ([-1] * 10 + [0], 0, 1, .05), ([0, 0, 0], 0, 1, .05), ([1, 1, 0], 0, 1, .05), ([1, 0, 0, 1, 1], 0, 1, .05), ([1] * 8 + [0, 1], 3, .001, .05), ([1] * 9 + [-1], 0, 1, .05),
                               ([-1, 1, 1], 0, 1, .05), ([1], 0, 1, .05), ([1, 1, 1, 1, 0, 1, 1, 1, 1], 2, .04, .05), ([1] * 9, 2, .05, .05), ([1] * 9, 2, 2, -1)]:
        out["rules"].append({"spots": spots, "z": z, "p": p, "alpha": alpha, "is": list(cp.pattern(spots, z, p, alpha))})
    return out, worst


if __name__ == "__main__":
    made, worst = make(); text = json.dumps(made, separators=(",", ":")) + "\n"; path = HERE / "cases.json"
    if "--check" in sys.argv:
        old = json.loads(path.read_text()); same = json.dumps(old, separators=(",", ":")) + "\n" == text
        if not same:
            def near_(a, b):
                if isinstance(a, dict): return a.keys() == b.keys() and all(near_(a[k], b[k]) for k in a)
                if isinstance(a, list): return len(a) == len(b) and all(near_(x, y) for x, y in zip(a, b))
                if isinstance(a, float) and isinstance(b, (int, float)): return abs(a - b) <= 1e-9 * max(1, abs(b))
                return a == b
            if not near_(made, old): raise SystemExit("cancer_patterns.py no longer gives the answers in cases.json")
        print("cancer_patterns.py gives the answers in cases.json")
    else:
        path.write_text(text); print(f"cases.json written, {len(text) / 1e3:.0f} kB. The second calculation agrees to {worst:.1e}")
