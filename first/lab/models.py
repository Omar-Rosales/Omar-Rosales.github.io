"""Variants of the flu forecast for the lab: with older flu records, and with ranges fitted directly."""
import lightgbm
import numpy as np
import pandas as pd

from forecast import AHEAD, QUANTILES, TREES, line_columns, middle, spread, unroot
from older import with_source


def prepare(examples, records, version, older=True):
    """All examples known at this version. Rows of the admissions come first; `mine` marks them."""
    X, y, seasons, place, new, peak = examples.up_to(version)
    X, new = with_source(X), with_source(new)
    parts = [(X, y, seasons)] + ([r.before(version) for r in records] if older else [])
    Xall, yall, sall = (np.concatenate([p[k] for p in parts]) for k in range(3))
    mine = np.arange(len(yall)) < len(y)
    return Xall, yall, sall, mine, place, new, peak


def table(examples, z):
    h = examples.history
    counts = unroot(z, np.tile(h.population, AHEAD)[:, None])
    index = pd.MultiIndex.from_product([range(AHEAD), h.places], names=["horizon", "location"])
    return pd.DataFrame(np.maximum.accumulate(counts, axis=1), index=index, columns=QUANTILES)


def with_spread(examples, records, version, older=True, bags=5):
    """The current model, which may also learn from the older records. The ranges still come from its misses on admissions."""
    Xall, yall, sall, mine, place, new, peak = prepare(examples, records, version, older)
    change = middle(Xall, yall, new, bags)
    expected = np.full(mine.sum(), np.nan)
    for s in np.unique(sall[mine]):
        held = mine & (sall == s)
        if (mine & ~held).sum() > 2000:
            expected[held[mine]] = middle(Xall[~held], yall[~held], Xall[held], 1, 7)
    return table(examples, spread(Xall[mine], yall[mine], place, expected, new, change, peak, examples.history.population))


def middle_weighted(X, y, new, weight, bags=5, seed=0):
    """The same two models as `forecast.middle`, with a weight on every row. The weights average 1, so the penalties keep their meaning."""
    weight = weight / weight.mean()
    total = np.zeros(len(new))
    for bag in range(bags):
        total += lightgbm.train(TREES | dict(seed=seed + bag), lightgbm.Dataset(X, y, weight=weight), 120).predict(new)
    A = line_columns(X)
    line = np.linalg.solve(A.T @ (A * weight[:, None]) + 30. * np.eye(A.shape[1]), A.T @ (weight * y))
    return (total / bags + line_columns(new) @ line) / 2


def weighted(examples, records, version, weight=3., bags=5):
    """The model with older records, in which a row of the admissions counts `weight` times as much as a row of the older records."""
    Xall, yall, sall, mine, place, new, peak = prepare(examples, records, version, True)
    w = np.where(mine, weight, 1.)
    change = middle_weighted(Xall, yall, new, w, bags)
    expected = np.full(mine.sum(), np.nan)
    for s in np.unique(sall[mine]):
        held = mine & (sall == s)
        if (mine & ~held).sum() > 2000:
            expected[held[mine]] = middle_weighted(Xall[~held], yall[~held], Xall[held], w[~held], 1, 7)
    return table(examples, spread(Xall[mine], yall[mine], place, expected, new, change, peak, examples.history.population))


QUANTILE_TREES = dict(objective="quantile", num_leaves=31, learning_rate=.1, min_data_in_leaf=20, verbosity=-1, num_threads=4,
                      deterministic=True, force_row_wise=True)


def direct(examples, records, version, older=True, bags=10, share=.7, rounds=100, seed=0, settings=None):
    """Every quantile is fitted by itself with boosted trees, on a random 70% of the seasons each time. The median of the bags counts."""
    Xall, yall, sall, mine, place, new, peak = prepare(examples, records, version, older)
    rng, all_seasons = np.random.default_rng(seed), np.unique(sall)
    out = np.empty((bags, len(new), len(QUANTILES)))
    for bag in range(bags):
        chosen = np.isin(sall, rng.choice(all_seasons, max(2, round(share * len(all_seasons))), replace=False))
        data = lightgbm.Dataset(Xall[chosen], yall[chosen], free_raw_data=False).construct()
        for k, q in enumerate(QUANTILES):
            params = QUANTILE_TREES | (settings or {}) | dict(alpha=float(q), seed=int(rng.integers(1e8)))
            out[bag, :, k] = lightgbm.train(params, data, rounds).predict(new)
    change = np.sort(np.median(out, axis=0), axis=1)
    new_place = np.tile(np.arange(len(peak)), AHEAD)
    return table(examples, (new[:, :1] + change) * peak[new_place][:, None])


METHODS = {
    "current": lambda e, r, v: with_spread(e, r, v, older=False),
    "older": lambda e, r, v: with_spread(e, r, v, older=True),
    "direct": lambda e, r, v: direct(e, r, v, older=False),
    "direct_older": lambda e, r, v: direct(e, r, v, older=True),
    "older_w1": lambda e, r, v: weighted(e, r, v, 1.),
    "older_w2": lambda e, r, v: weighted(e, r, v, 2.),
    "older_w4": lambda e, r, v: weighted(e, r, v, 4.),
    "older_w8": lambda e, r, v: weighted(e, r, v, 8.),
}
