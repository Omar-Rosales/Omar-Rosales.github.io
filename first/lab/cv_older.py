"""Chooses settings on the older flu records only, one season held out at a time.

The seasons since 2023, on which the lab compares methods with CDC, play no part here. So a setting chosen
with this file has not seen them.
"""
import lightgbm
import numpy as np

import forecast as fc


def rows(records):
    X = np.vstack([r.X for r in records])
    y = np.concatenate([r.y for r in records])
    seasons = np.concatenate([r.seasons for r in records])
    return X, y, seasons


def pinball(q, y):
    miss = y[:, None] - q
    return 2 * np.maximum(fc.QUANTILES * miss, (fc.QUANTILES - 1) * miss).mean(axis=1)


def middle_scores(X, y, seasons, trees=None, penalty=30., share=.5, bags=1):
    """Mean absolute miss of the middle number on each held-out season, in units of the usual peak: overall, and in weeks of fast change."""
    settings = fc.TREES | (trees or {})
    rounds = settings.pop("rounds", 120)
    out = []
    for s in np.unique(seasons):
        held = seasons == s
        if held.sum() < 500:
            continue
        a = np.zeros(held.sum())
        for bag in range(bags):
            a += lightgbm.train(settings | dict(seed=bag), lightgbm.Dataset(X[~held], y[~held]), rounds).predict(X[held]) / bags
        b = fc.line_columns(X[held]) @ fc.ridge(fc.line_columns(X[~held]), y[~held], penalty)
        guess = share * a + (1 - share) * b
        fast = np.abs(y[held]) > np.quantile(np.abs(y[held]), .8)
        out.append((np.abs(guess - y[held]).mean(), np.abs(guess[fast] - y[held][fast]).mean(), np.abs(a - y[held]).mean(), np.abs(b - y[held]).mean()))
    return np.array(out).mean(axis=0)


def direct_scores(X, y, seasons, settings=None, rounds=100, levels=(.025, .1, .25, .5, .75, .9, .975)):
    """For directly fitted quantiles on each held-out season: the score, and how often the 50%, 80% and 95% ranges held."""
    params = dict(objective="quantile", num_leaves=31, learning_rate=.1, min_data_in_leaf=20, verbosity=-1, num_threads=2, deterministic=True, force_row_wise=True) | (settings or {})
    loss, inside = [], []
    for s in np.unique(seasons):
        held = seasons == s
        if held.sum() < 500:
            continue
        data = lightgbm.Dataset(X[~held], y[~held], free_raw_data=False).construct()
        q = np.sort(np.column_stack([lightgbm.train(params | dict(alpha=a, seed=1), data, rounds).predict(X[held]) for a in levels]), axis=1)
        miss = y[held][:, None] - q
        loss.append((2 * np.maximum(np.array(levels) * miss, (np.array(levels) - 1) * miss)).mean())
        inside.append([((q[:, i] <= y[held]) & (y[held] <= q[:, -1 - i])).mean() for i in (2, 1, 0)])
    return float(np.mean(loss)), np.mean(inside, axis=0).round(3)
