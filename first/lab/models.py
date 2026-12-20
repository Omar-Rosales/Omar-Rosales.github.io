"""Variants of the flu forecast for the lab: with older flu records, and with ranges fitted directly."""
import lightgbm
import numpy as np
import pandas as pd

from forecast import AHEAD, ER, PLAIN, QUANTILES, SCALED, TREES, line_columns, middle, spread, unroot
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


ALIKE = ["now", "change_1", "change_2", "slope_4", "curve_4", "below_top", "us_slope", "all_slope"]


def analog(examples, records, version, older=True, k=400):
    """The method of analogs: for each place, the k past weeks (any place, any season) that looked most like now.
    What happened after them, as a change from then, gives the quantiles directly."""
    Xall, yall, sall, mine, place, new, peak = prepare(examples, records, version, older)
    columns = [SCALED.index(c) for c in ALIKE] + [len(SCALED) + PLAIN.index("from_christmas")]
    A, B = Xall[:, columns], new[:, columns]
    mean, sd = np.nanmean(A, axis=0), np.nanstd(A, axis=0)
    A, B = np.nan_to_num((A - mean) / sd), np.nan_to_num((B - mean) / sd)
    change = np.empty((len(new), len(QUANTILES)))
    for ahead in range(AHEAD):
        past, now = Xall[:, -1] == ahead, new[:, -1] == ahead
        distance = ((B[now][:, None, :] - A[past][None, :, :]) ** 2).sum(axis=2)
        near = np.argpartition(distance, k, axis=1)[:, :k]
        change[now] = np.quantile(yall[past][near], QUANTILES, axis=1).T
    new_place = np.tile(np.arange(len(peak)), AHEAD)
    return table(examples, (new[:, :1] + change) * peak[new_place][:, None])


def net_columns(X):
    """Inputs of the neural network: all columns, the week ahead as four columns, and a mark where emergency visits are missing."""
    return np.column_stack([X[:, :-1], np.eye(AHEAD)[X[:, -1].astype(int)], np.isnan(X[:, len(SCALED) + len(PLAIN)])])


def net(X, y, new, nets=3, seed=0):
    """A small neural network (two hidden layers) for the change from now, averaged over a few starts."""
    from sklearn.neural_network import MLPRegressor
    A, B = net_columns(X), net_columns(new)
    mean, sd = np.nanmean(A, axis=0), np.nanstd(A, axis=0) + 1e-9
    A, B = (np.clip(np.nan_to_num((M - mean) / sd), -6, 6) for M in (A, B))
    total = np.zeros(len(new))
    for k in range(nets):
        fitted = MLPRegressor(hidden_layer_sizes=(64, 32), alpha=1e-3, batch_size=512, learning_rate_init=2e-3, max_iter=25, early_stopping=True,
                              n_iter_no_change=4, random_state=seed + k).fit(A, y)
        total += fitted.predict(B)
    return total / nets


def with_middle(examples, records, version, full, quick):
    """The model with older records and another way to get the middle numbers. `quick` is used for the misses that set the ranges."""
    Xall, yall, sall, mine, place, new, peak = prepare(examples, records, version, True)
    change = full(Xall, yall, new)
    expected = np.full(mine.sum(), np.nan)
    for s in np.unique(sall[mine]):
        held = mine & (sall == s)
        if (mine & ~held).sum() > 2000:
            expected[held[mine]] = quick(Xall[~held], yall[~held], Xall[held])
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
    "analog": lambda e, r, v: analog(e, r, v),
    "net": lambda e, r, v: with_middle(e, r, v, lambda X, y, new: net(X, y, new, 3), lambda X, y, new: net(X, y, new, 1, 7)),
    "trio": lambda e, r, v: with_middle(e, r, v, lambda X, y, new: (2 * middle(X, y, new, 5) + net(X, y, new, 3)) / 3,
                                        lambda X, y, new: (2 * middle(X, y, new, 1, 7) + net(X, y, new, 1, 7)) / 3),
    "older_w1": lambda e, r, v: weighted(e, r, v, 1.),
    "older_w2": lambda e, r, v: weighted(e, r, v, 2.),
    "older_w4": lambda e, r, v: weighted(e, r, v, 4.),
    "older_w8": lambda e, r, v: weighted(e, r, v, 8.),
}
