"""A weekly forecast of flu hospital admissions for the United States, the states, DC and Puerto Rico.

It reads what CDC shares with forecasting teams every week, the admissions and the share of emergency visits that
are for the flu, and gives 23 quantiles for each of the next four weeks: a middle number and the ranges around it.

1. The newest counts are raised by as much as earlier newest counts turned out to be too low,
   because some hospitals report late.
2. Two models learn from every place and every earlier week how admissions move next: boosted trees
   (LightGBM) and a linear model with a small penalty (ridge). The middle number is their average.
   Emergency visits help because people often go there before they are admitted. CDC has shared them week by
   week since November 2025, so forecasts for earlier weeks do without.
3. Admissions by state only exist since 2022. So the models also learn from older flu records of the same
   places (older_records.py), each in units of its place's own usual peak: more winters to learn from.
4. The ranges come from how far these models missed on the admissions of seasons that they had not seen.

Nothing looks ahead: a forecast made from week w only uses the numbers as they stood in week w, and of the
older records only seasons that were over by then.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import warnings
from pathlib import Path

import lightgbm
import numpy as np
import pandas as pd

QUANTILES = np.array([.01, .025, .05, .1, .15, .2, .25, .3, .35, .4, .45, .5,
                      .55, .6, .65, .7, .75, .8, .85, .9, .95, .975, .99])
AHEAD = 4                        # weeks in one forecast
# What differs between illnesses: the name in CDC's files, the months to learn from, the months that set the size of a
# usual peak, the month in which a season begins, and how many weeks a version of CDC's table needs to be of any use.
# COVID-19 has waves in summer too, so every month counts. The settings of the flu are the ones this model was built with.
DISEASES = {"flu": dict(target="flu", learn=(9, 5), peak=(10, 4), season=8, least=0),
            "covid": dict(target="covid", learn=(1, 12), peak=(1, 12), season=8, least=52),
            "rsv": dict(target="rsv", learn=(9, 5), peak=(10, 4), season=8, least=0)}
SET = dict(DISEASES["flu"])


def use(disease):
    """Switches every function here to another illness: "flu", "covid" or "rsv"."""
    SET.update(DISEASES[disease])


def in_months(month, span):
    """Whether a month lies in a span such as (10, 4), which runs over New Year, or (1, 12)."""
    first, last = span
    return (month >= first) | (month <= last) if first > last else (month >= first) & (month <= last)
WEEK = pd.Timedelta(days=7)
FLOOR = .01                      # added to rates per 100,000, so that a week without admissions has a root


def season(day):
    """The year in which the season of this day began. Seasons begin in August here."""
    return day.year if day.month >= SET["season"] else day.year - 1


def from_christmas(day):
    """Weeks between this day and Christmas of its season."""
    return (day - pd.Timestamp(season(day), 12, 25)).days / 7


# ---------------------------------------------------------------- CDC's files

def read_places(hub):
    """Name, abbreviation and population of every place, by its two-digit code ("US" for the country)."""
    places = pd.read_csv(Path(hub) / "auxiliary-data/locations.csv", dtype={"location": str})
    return places.set_index("location")[["abbreviation", "location_name", "population"]]


ADMISSIONS = "hosp", "target-hospital-admissions"
VISITS = "prop ed visits", "target-ed-visits-prop"        # the share of all emergency visits


def read_versions(hub, places, what=ADMISSIONS):
    """Every weekly version of one of CDC's tables: {its newest week: numbers by week and place}."""
    target, name = f"wk inc {SET['target']} {what[0]}", what[1]
    rows = pd.read_parquet(Path(hub) / "target-data/time-series.parquet",
                           columns=["as_of", "target", "target_end_date", "location", "observation"])
    rows = rows[rows.target == target]
    parts = [part.rename(columns={"target_end_date": "date", "observation": "value"}) for _, part in rows.groupby("as_of")]
    # a few weeks are only in the folder where CDC keeps each week's file
    for file in sorted((Path(hub) / "auxiliary-data/target-data-archive").glob(f"{name}_*.csv")):
        parts.append(pd.read_csv(file, dtype={"location": str}))
    versions = {}
    for part in parts:
        table = part.assign(date=pd.to_datetime(part.date)).pivot(index="date", columns="location", values="value")
        table = table.reindex(columns=places).dropna(how="all").astype(float)
        if len(table) >= SET["least"]:                  # CDC's first COVID-19 table held two weeks
            versions.setdefault(table.index.max(), table)
    return versions


# ---------------------------------------------------------------- what was known, and when

class History:
    """All versions of the table as arrays of weeks by places, with the newest counts corrected."""

    def __init__(self, versions, population, visits=None):
        self.versions = sorted(versions)
        self.places = list(population.index)
        self.population = population.to_numpy(float)
        first = min(table.index.min() for table in versions.values())
        self.weeks = pd.date_range(first, self.versions[-1], freq="7D")
        self.row = {week: i for i, week in enumerate(self.weeks)}
        self.seen = {v: versions[v].reindex(index=self.weeks, columns=self.places).to_numpy(float) for v in self.versions}
        self.counts, self.raised = {}, {}
        for v in self.versions:
            self._correct(v)
        self.visits = {v: ((100 * table + .05) ** .25).reindex(columns=self.places) for v, table in sorted((visits or {}).items())}

    def visits_by(self, version):
        """The emergency visits as they stood then, or None before CDC began to share them."""
        known = [v for v in self.visits if v <= version]
        return self.visits[known[-1]] if known else None

    def _correct(self, version, span=20, pull=4):
        """Raise the newest two weeks by the usual shortfall of the last 20 weeks' newest numbers.
        A place with few earlier versions is pulled toward the average of all places."""
        now, newest = self.seen[version], self.row[version]
        counts, raised = now.copy(), np.zeros((2, len(self.places)))
        earlier = [v for v in self.versions if version - span * WEEK < v <= version - 2 * WEEK]
        for back in (1, 0):
            if len(earlier) >= 4:
                then = np.array([np.where(unreported(self.seen[v], self.row[v] - back), np.nan,
                                          np.log((now[self.row[v] - back] + 1) / (self.seen[v][self.row[v] - back] + 1))) for v in earlier])
                then = np.clip(then, -.7, .7)
                raised[back] = (np.nansum(then, axis=0) + pull * np.nanmean(then)) / (np.isfinite(then).sum(axis=0) + pull)
            i = newest - back
            if i >= 1:
                counts[i] = np.where(unreported(now, i), counts[i - 1], (counts[i] + 1) * np.exp(raised[back]) - 1)
        self.counts[version], self.raised[version] = np.maximum(counts, 0), raised


def unreported(counts, week):
    """Places whose count fell by more than 85% in one week from 100 or more. The flu does not leave a state that fast.
    It happens when most hospitals have not reported yet, so the model keeps the count of the week before."""
    return (counts[week - 1] >= 100) & (counts[week] < .15 * counts[week - 1])


def root(counts, population):
    """The fourth root of the rate per 100,000. On this scale small and large weeks vary about alike."""
    return (counts / population * 1e5 + FLOOR) ** .25


def unroot(z, population):
    return (np.maximum(z, FLOOR ** .25) ** 4 - FLOOR) * population / 1e5


# The first group is measured in units of each place's usual winter peak, the second is not.
SCALED = ["now", "change_1", "change_2", "change_3", "mean_2", "mean_4", "slope_3", "slope_4", "slope_6", "curve_4", "curve_6",
          "below_top", "us_now", "us_change", "us_slope", "all_change", "all_slope"]
PLAIN = ["weeks_since_top", "from_christmas", "log_population", "raised", "share_falling"]
# Emergency visits, in units of their own usual peak. "er_ahead" is how much further along they are than admissions.
ER = ["er_now", "er_change_1", "er_change_2", "er_slope", "er_ahead", "er_all_change"]


def describe_visits(history, week, version, now):
    """The same for emergency visits. Weeks from before CDC shared them are read from its first table, for learning only."""
    table = history.visits_by(version)
    if table is None:
        table = next(iter(history.visits.values()), None)
    if table is None:
        return np.full((len(history.places), len(ER)), np.nan)
    e = table[table.index <= week].reindex(pd.date_range(week - 60 * WEEK, week, freq="7D"))
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")                  # places without any numbers stay empty
        e = e.to_numpy() / e[in_months(e.index.month, SET["peak"])].quantile(.95).to_numpy()
        z = root(history.counts[version], history.population)
        top = np.nanmax(np.where(np.isfinite(z), z, -1), axis=0)
        change = e[-1] - e[-2]
        return np.column_stack([e[-1], change, e[-2] - e[-3], (-1.5 * e[-4] - .5 * e[-3] + .5 * e[-2] + 1.5 * e[-1]) / 5,
                                e[-1] - now / top, np.full(len(now), np.nanmean(change))])


def describe(history, week, version):
    """What version knew about every place in this week: the level, the recent changes, the country, the time of year."""
    newest = history.row[week]
    if newest < 8:
        return None
    z = pd.DataFrame(root(history.counts[version][:newest + 1], history.population)).ffill(limit=4).to_numpy()

    def fit(weeks, degree):
        x = np.arange(weeks) - (weeks - 1)
        return np.linalg.pinv(np.vander(x, degree + 1, increasing=True)) @ z[-weeks:]

    n, us = z.shape[1], history.places.index("US")
    states = np.arange(n) != us
    began = max(0, newest - round((week - pd.Timestamp(season(week), SET["season"], 1)).days / 7))
    this_season = np.where(np.isnan(z[began:]), -1, z[began:])
    change, slope = z[-1] - z[-2], fit(4, 1)[1]
    every = lambda value: np.full(n, value)
    f = {"now": z[-1], "change_1": change, "change_2": z[-2] - z[-3], "change_3": z[-3] - z[-4],
         "mean_2": z[-2:].mean(axis=0) - z[-1], "mean_4": z[-4:].mean(axis=0) - z[-1],
         "slope_3": fit(3, 1)[1], "slope_4": slope, "slope_6": fit(6, 1)[1], "curve_4": fit(4, 2)[2], "curve_6": fit(6, 2)[2],
         "below_top": this_season.max(axis=0) - z[-1],
         "us_now": every(z[-1, us]), "us_change": every(change[us]), "us_slope": every(slope[us]),
         "all_change": every(np.nanmean(change[states])), "all_slope": every(np.nanmean(slope[states])),
         "weeks_since_top": len(this_season) - 1 - this_season.argmax(axis=0), "from_christmas": every(from_christmas(week)),
         "log_population": np.log(history.population), "raised": history.raised[version][0],
         "share_falling": every(np.nanmean(change[states] < 0))}
    return np.column_stack([*(f[name] for name in SCALED + PLAIN), describe_visits(history, week, version, z[-1])])


class Examples:
    """For every past week and place: what was known then, and what happened in the next four weeks."""

    def __init__(self, history, start="2022-04-02"):
        self.history, self.known = history, {}
        start = max(pd.Timestamp(start), history.weeks[8])        # a week needs eight weeks before it
        for week in history.weeks[history.weeks >= start]:
            first_version = min(v for v in history.versions if v >= week)
            self.known[week] = describe(history, week, first_version)

    def up_to(self, version):
        """Everything that could be learned when this version was the newest. For the flu and RSV only weeks from September to May count."""
        h = self.history
        z = root(h.counts[version], h.population)
        winter = [h.row[w] for w in h.weeks if w <= version and in_months(w.month, SET["peak"])]
        peak = np.nanquantile(z[winter], .95, axis=0)
        n, place = len(peak), np.arange(len(peak))

        def in_peaks(known, ahead):
            known = known.copy()
            known[:, :len(SCALED)] /= peak[:, None]
            return np.column_stack([known, peak, np.full(n, ahead)])

        X, y, who = [], [], []
        for week, known in self.known.items():
            if week >= version or not in_months(week.month, SET["learn"]):
                continue
            for ahead in range(min(AHEAD, h.row[version] - h.row[week])):
                X.append(in_peaks(known, ahead))
                y.append(z[h.row[week] + ahead + 1] / peak - X[-1][:, 0])
                who.append(np.column_stack([np.full(n, season(week)), place]))
        X, y, who = np.vstack(X), np.concatenate(y), np.vstack(who)
        good = np.isfinite(y) & np.isfinite(X[:, 0])
        now = describe(h, version, version)
        new = np.vstack([in_peaks(now, ahead) for ahead in range(AHEAD)])
        if h.visits_by(version) is None:                 # nobody could have used them then
            first = len(SCALED) + len(PLAIN)
            X[:, first:first + len(ER)] = new[:, first:first + len(ER)] = np.nan
        return X[good], y[good], who[good, 0], who[good, 1], new, peak


# ---------------------------------------------------------------- the two models

TREES = dict(objective="regression", num_leaves=20, learning_rate=.07, min_data_in_leaf=60, feature_fraction=.5, bagging_fraction=.6,
             bagging_freq=1, lambda_l2=2., verbosity=-1, num_threads=2, deterministic=True, force_row_wise=True)


def trees(X, y, new, bags, seed):
    total = np.zeros(len(new))
    for bag in range(bags):
        total += lightgbm.train(TREES | dict(seed=seed + bag), lightgbm.Dataset(X, y), 120).predict(new)
    return total / bags


def line_columns(X):
    """One linear model for each week ahead, with bumps that let it learn what the holidays do."""
    n = len(SCALED)
    ahead, christmas = X[:, -1].astype(int), X[:, n + PLAIN.index("from_christmas")]
    bumps = lambda x, centers: np.exp(-.5 * ((x[:, None] - np.array(centers)) / 1.2) ** 2)
    er = X[:, n + len(PLAIN):n + len(PLAIN) + len(ER)]
    base = np.column_stack([np.nan_to_num(X[:, :n]), bumps(christmas + ahead + 1, [-12, -9, -6, -4, -2, 0, 2, 4, 6, 9, 12, 16, 20]),
                            bumps(christmas, [-6, -4, -2, 0, 2, 4]), np.ones(len(X)), np.nan_to_num(er)])
    out = np.zeros((len(X), AHEAD * base.shape[1]))
    for k in range(AHEAD):
        out[ahead == k, k * base.shape[1]:(k + 1) * base.shape[1]] = base[ahead == k]
    return out


def ridge(A, y, penalty):
    return np.linalg.solve(A.T @ A + np.diag(np.broadcast_to(penalty, A.shape[1])), A.T @ y)


def middle(X, y, new, bags=5, seed=0):
    """The average of both models: the change from now, in units of each place's usual peak."""
    return (trees(X, y, new, bags, seed) + line_columns(new) @ ridge(line_columns(X), y, 30.)) / 2


# ---------------------------------------------------------------- the ranges

def miss_columns(X, change, peak, population, place):
    """What makes a miss larger: looking further ahead, many admissions, fast changes, the holidays, and the place itself.
    The country gets a column of its own, because the sum of all states is steadier than any one of them."""
    n, ahead = len(SCALED), X[:, -1].astype(int)
    z = np.maximum((X[:, 0] + change) * peak[place], FLOOR ** .25)
    size = np.log(unroot(z, population[place]) + 2)
    holiday = np.exp(-.5 * ((X[:, n + PLAIN.index("from_christmas")] + ahead + 1) / 1.5) ** 2)
    moving = np.abs(np.nan_to_num(X[:, [SCALED.index("slope_4"), SCALED.index("change_1")]]))
    country = population[place] == population.max()
    return np.column_stack([np.eye(AHEAD)[ahead], size, size ** 2, z, moving, holiday, country]), np.eye(len(peak))[place]


def misses(X, y, seasons, mine, bags=1, seed=7):
    """The change that the models expected for the admissions (the rows marked mine) of each season,
    when they had seen nothing of that season, in the admissions or in an older record."""
    expected = np.full(mine.sum(), np.nan)
    for s in np.unique(seasons[mine]):
        held = seasons == s
        if (mine & ~held).sum() > 2000:
            expected[held[mine]] = middle(X[~held], y[~held], X[mine & held], bags, seed)
    return expected


def spread(X, y, place, expected, new, change, peak, population, pull=300.):
    """The 23 quantiles around the new middle numbers, on the scale of the fourth root."""
    ok = np.isfinite(expected)
    X, place, expected, miss = X[ok], place[ok], expected[ok], ((y - expected) * peak[place])[ok]
    columns, places = miss_columns(X, expected, peak, population, place)
    mean, sd = columns.mean(axis=0), columns.std(axis=0)
    join = lambda c, p: np.column_stack([(c - mean) / sd, np.ones(len(c)), p])
    A = join(columns, places)
    weights = ridge(A, np.log(np.abs(miss) + .003), np.r_[np.full(columns.shape[1] + 1, 5.), np.full(places.shape[1], pull)])
    standard = np.quantile(miss / np.exp(A @ weights), QUANTILES)
    new_place = np.tile(np.arange(len(peak)), AHEAD)
    size = np.exp(join(*miss_columns(new, change, peak, population, new_place)) @ weights)
    return ((new[:, 0] + change) * peak[new_place])[:, None] + size[:, None] * standard


def with_source(X, source=0):
    """Adds the column that says which record a row comes from (0: the admissions), before the last one, the weeks ahead."""
    return np.column_stack([X[:, :-1], np.full(len(X), source), X[:, -1]])


def forecast(examples, version, records=(), bags=5):
    """23 quantiles for every place and each of the next four weeks, made from one version of the table.
    records are the older flu records of older_records.read_records, which add winters to learn from."""
    h = examples.history
    X, y, seasons, place, new, peak = examples.up_to(version)
    parts = [(with_source(X), y, seasons), *(record.before(version) for record in records)]
    X, y, seasons = (np.concatenate([part[k] for part in parts]) for k in range(3))
    new = with_source(new)
    mine = np.arange(len(y)) < len(place)                 # the rows of the admissions come first
    change = middle(X, y, new, bags)
    z = spread(X[mine], y[mine], place, misses(X, y, seasons, mine), new, change, peak, h.population)
    counts = unroot(z, np.tile(h.population, AHEAD)[:, None])
    index = pd.MultiIndex.from_product([range(AHEAD), h.places], names=["horizon", "location"])
    return pd.DataFrame(np.maximum.accumulate(counts, axis=1), index=index, columns=QUANTILES)
