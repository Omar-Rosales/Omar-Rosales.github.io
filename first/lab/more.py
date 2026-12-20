"""More columns for the models of the lab: how much of a season is already over.

A flu season ends when enough people have had the flu. The columns of the current model describe the last few
weeks, but not the season so far. These do:

  season_sum    all admissions (or visits) of this season so far, in weeks at the place's usual peak
  top           the highest week of this season so far, as a share of the usual peak
  last_top      the highest week of the season before
  us_sum        season_sum of the country
  all_sum       the average season_sum of the states

They are made the same way for the admissions and for the older records.
"""
import numpy as np
import pandas as pd

import forecast as fc
from forecast import AHEAD, SCALED, season

NAMES = ["season_sum", "top", "last_top", "us_sum", "all_sum"]


def raw(z, week):
    """Sums and tops of this season and the last, before they are put in units of the usual peak. z holds weeks by places up to this week."""
    began = max(0, len(z) - 1 - round((week - pd.Timestamp(season(week), 8, 1)).days / 7))
    before = max(0, began - 52)
    this, last = z[began:], z[before:began]
    with np.errstate(invalid="ignore", all="ignore"):
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            total = np.nansum(this ** 4, axis=0)
            top = np.nanmax(np.where(np.isnan(this), -np.inf, this), axis=0)
            last_top = np.nanmax(np.where(np.isnan(last), -np.inf, last), axis=0) if len(last) >= 20 else np.full(z.shape[1], np.nan)
    enough = np.isfinite(last).sum(axis=0) >= 15 if len(last) else np.zeros(z.shape[1], bool)
    return total, np.where(np.isfinite(top), top, np.nan), np.where(enough & np.isfinite(last_top), last_top, np.nan)


def finish(parts, peak, us):
    """The five columns in units of each place's usual peak."""
    total, top, last_top = parts
    n = len(peak)
    share = total / peak ** 4
    states = np.arange(n) != us
    return np.column_stack([share, top / peak, last_top / peak, np.full(n, share[us]), np.full(n, np.nanmean(share[states]))])


class Admissions:
    """The current model's examples (forecast.Examples) with the extra columns. Same rows, in the same order."""

    def __init__(self, examples):
        self.examples, h = examples, examples.history
        self.us = h.places.index("US")
        self.parts = {}
        for week in examples.known:
            first_version = min(v for v in h.versions if v >= week)
            self.parts[week] = raw(self.z(first_version, week), week)

    def z(self, version, week):
        h = self.examples.history
        return pd.DataFrame(fc.root(h.counts[version][:h.row[week] + 1], h.population)).ffill(limit=4).to_numpy()

    def up_to(self, version):
        """Like forecast.Examples.up_to, with the extra columns between the emergency visits and the peak."""
        e, h = self.examples, self.examples.history
        z = fc.root(h.counts[version], h.population)
        winter = [h.row[w] for w in h.weeks if w <= version and (w.month >= 10 or w.month <= 4)]
        peak = np.nanquantile(z[winter], .95, axis=0)
        n, place = len(peak), np.arange(len(peak))

        def in_peaks(known, parts, ahead):
            known = known.copy()
            known[:, :len(SCALED)] /= peak[:, None]
            return np.column_stack([known, finish(parts, peak, self.us), peak, np.zeros(n), np.full(n, ahead)])

        X, y, who = [], [], []
        for week, known in e.known.items():
            if known is None or week >= version or not (week.month >= 9 or week.month <= 5):
                continue
            for ahead in range(min(AHEAD, h.row[version] - h.row[week])):
                X.append(in_peaks(known, self.parts[week], ahead))
                y.append(z[h.row[week] + ahead + 1] / peak - X[-1][:, 0])
                who.append(np.column_stack([np.full(n, season(week)), place]))
        X, y, who = np.vstack(X), np.concatenate(y), np.vstack(who)
        good = np.isfinite(y) & np.isfinite(X[:, 0])
        now = fc.describe(h, version, version)
        parts = raw(self.z(version, version), version)
        new = np.vstack([in_peaks(now, parts, ahead) for ahead in range(AHEAD)])
        first = len(SCALED) + len(fc.PLAIN)
        if h.visits_by(version) is None:
            X[:, first:first + len(fc.ER)] = new[:, first:first + len(fc.ER)] = np.nan
        return X[good], y[good], who[good, 0], who[good, 1], new, peak


class Record:
    """An older record (older.Record) with the extra columns."""

    def __init__(self, table, source, population=None):
        import older
        table = table.sort_index().asfreq("7D")
        table[[season(d) in older.SKIP for d in table.index]] = np.nan
        self.places, self.source = list(table.columns), source
        z = ((table + older.FLOOR) ** .25).ffill(limit=2)
        winter = z[(z.index.month >= 10) | (z.index.month <= 4)]
        peak = winter.quantile(.95).to_numpy()
        us = self.places.index("US")
        logs = np.log(population.reindex(self.places).to_numpy(float)) if population is not None else np.full(len(self.places), np.nan)
        weeks, values = z.index, z.to_numpy()
        X, y, when, seasons = [], [], [], []
        for i in range(8, len(weeks) - 1):
            week = weeks[i]
            if not (week.month >= 9 or week.month <= 5) or season(week) in older.SKIP:
                continue
            known = older.describe(values[:i + 1], us, week, logs)
            known[:, :len(SCALED)] /= peak[:, None]
            extra = finish(raw(values[:i + 1], week), peak, us)
            for ahead in range(min(AHEAD, len(weeks) - 1 - i)):
                X.append(np.column_stack([known, extra, peak, np.full(len(peak), source), np.full(len(peak), ahead)]))
                y.append(values[i + ahead + 1] / peak - X[-1][:, 0])
                when.append(np.full(len(peak), weeks[i + ahead + 1].value))
                seasons.append(np.full(len(peak), season(week)))
        X, y, when, seasons = np.vstack(X), np.concatenate(y), np.concatenate(when), np.concatenate(seasons)
        good = np.isfinite(y) & np.isfinite(X[:, 0]) & np.isfinite(X[:, 1:len(SCALED)]).all(axis=1)
        self.X, self.y, self.when, self.seasons = X[good], y[good], when[good], seasons[good]

    def before(self, version):
        over = (self.when <= version.value) & (self.seasons < season(version))
        return self.X[over], self.y[over], self.seasons[over]


def read_records(raw_folder, places):
    import older
    names = dict(zip(places.location_name, places.index))
    return [Record(older.read_ili(raw_folder, names), 1, places.population), Record(older.read_flusurv(raw_folder), 2)]
