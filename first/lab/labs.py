"""Lab test positivity as a signal for the flu forecast.

Each week CDC reports what share of flu tests at clinical labs came back positive, by state (FluView). On the
Wednesday when the forecast is made, the newest report is five days old and ends one week before the newest
admissions. So every column here uses the positivity up to the week before.

  lab_now      share of tests positive in the place, as a share of its usual winter peak
  lab_c1, c2   its change over one and two weeks
  lab_slope    its trend over four weeks
  lab_us ...   the same for the country

For the older records the numbers are the final ones. For the admissions since 2022 they are the numbers as
first reported, week by week (Versions), so that a past forecast only uses what was known that day.
"""
import numpy as np
import pandas as pd

import forecast as fc
import older
from forecast import AHEAD, SCALED, season

NAMES = ["lab_now", "lab_c1", "lab_c2", "lab_slope", "lab_us", "lab_us_c1", "lab_us_c2"]
BEHIND = 1          # weeks between the newest admissions and the newest lab report on a Wednesday


def final_table(raw, names):
    """Share of tests positive (0 to 1) by week and place from the file kept with Flusion, and each place's usual winter peak."""
    lab = pd.read_csv(f"{raw}/influenza-who-nrevss/who-nrevss.csv", low_memory=False)
    lab["place"] = np.where(lab.region_type == "National", "US", lab.region.map(names))
    lab["date"] = pd.to_datetime(lab.wk_date) + pd.Timedelta(days=6)
    table = lab.dropna(subset=["place"]).pivot_table(index="date", columns="place", values="percent_positive").asfreq("7D") / 100
    ordinary = table[[season(d) not in older.SKIP and (d.month >= 10 or d.month <= 4) for d in table.index]]
    usual = ordinary.quantile(.95).clip(lower=.05)
    return table, usual.fillna(usual.median())


def columns(recent, us, usual):
    """The seven columns from the last five reported weeks. recent holds weeks by places, newest last; usual is each place's usual peak."""
    r = recent / usual
    n = r.shape[1]
    slope = (-1.5 * r[-4] - .5 * r[-3] + .5 * r[-2] + 1.5 * r[-1]) / 5
    every = lambda value: np.full(n, value)
    return np.column_stack([r[-1], r[-1] - r[-2], r[-1] - r[-3], slope, every(r[-1, us]), every(r[-1, us] - r[-2, us]), every(r[-1, us] - r[-3, us])])


class Record:
    """An older record (older.Record) with the lab columns between the emergency visits and the peak."""

    def __init__(self, table, source, lab, usual, population=None, lab_of=None):
        table = table.sort_index().asfreq("7D")
        table[[season(d) in older.SKIP for d in table.index]] = np.nan
        self.places, self.source = list(table.columns), source
        z = ((table + older.FLOOR) ** .25).ffill(limit=2)
        winter = z[(z.index.month >= 10) | (z.index.month <= 4)]
        peak = winter.quantile(.95).to_numpy()
        us = self.places.index("US")
        logs = np.log(population.reindex(self.places).to_numpy(float)) if population is not None else np.full(len(self.places), np.nan)
        cols = [(lab_of or {}).get(p, p) for p in self.places]                       # the place whose labs stand for this one
        labs = lab.reindex(index=z.index, columns=cols).ffill(limit=1).to_numpy()
        scale = usual.reindex(cols).fillna(usual.median()).to_numpy()
        weeks, values = z.index, z.to_numpy()
        X, y, when, seasons = [], [], [], []
        for i in range(8, len(weeks) - 1):
            week = weeks[i]
            if not (week.month >= 9 or week.month <= 5) or season(week) in older.SKIP:
                continue
            known = older.describe(values[:i + 1], us, week, logs)
            known[:, :len(SCALED)] /= peak[:, None]
            extra = columns(labs[i - BEHIND - 4:i - BEHIND + 1], us, scale)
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


SITES = {"California": "06", "Colorado": "08", "Connecticut": "09", "Georgia": "13", "Maryland": "24", "Minnesota": "27", "New Mexico": "35",
         "New York - Albany": "36", "New York - Rochester": "36", "Oregon": "41", "Tennessee": "47", "Michigan": "26", "Ohio": "39", "Utah": "49"}


def read_records(raw, places):
    names = dict(zip(places.location_name, places.index))
    lab, usual = final_table(raw, names)
    return [Record(older.read_ili(raw, names), 1, lab, usual, places.population), Record(older.read_flusurv(raw), 2, lab, usual, lab_of=SITES)], lab, usual


class Versions:
    """Lab positivity as it was reported week by week: {the last week of a report: weeks by places, share positive}."""

    def __init__(self, reports, usual, places):
        self.reports, self.places = dict(sorted(reports.items())), list(places)
        self.usual = usual.reindex(self.places).fillna(usual.median()).to_numpy()
        self.us = self.places.index("US")

    def at(self, week):
        """The seven columns for a forecast whose newest admissions are of this week, or empty ones if no report was kept."""
        newest = week - BEHIND * fc.WEEK
        report = self.reports.get(newest)
        if report is None:
            return np.full((len(self.places), len(NAMES)), np.nan)
        recent = report.reindex(index=pd.date_range(newest - 4 * fc.WEEK, newest, freq="7D"), columns=self.places).ffill(limit=1).to_numpy()
        return columns(recent, self.us, self.usual)


class Admissions:
    """The current model's examples (forecast.Examples) with the lab columns. Same rows, in the same order."""

    def __init__(self, examples, versions):
        self.examples, self.versions = examples, versions
        self.known = {week: versions.at(week) for week in examples.known}

    def up_to(self, version):
        e, h = self.examples, self.examples.history
        z = fc.root(h.counts[version], h.population)
        winter = [h.row[w] for w in h.weeks if w <= version and (w.month >= 10 or w.month <= 4)]
        peak = np.nanquantile(z[winter], .95, axis=0)
        n, place = len(peak), np.arange(len(peak))

        def in_peaks(known, extra, ahead):
            known = known.copy()
            known[:, :len(SCALED)] /= peak[:, None]
            return np.column_stack([known, extra, peak, np.zeros(n), np.full(n, ahead)])

        X, y, who = [], [], []
        for week, known in e.known.items():
            if week >= version or not (week.month >= 9 or week.month <= 5):
                continue
            for ahead in range(min(AHEAD, h.row[version] - h.row[week])):
                X.append(in_peaks(known, self.known[week], ahead))
                y.append(z[h.row[week] + ahead + 1] / peak - X[-1][:, 0])
                who.append(np.column_stack([np.full(n, season(week)), place]))
        X, y, who = np.vstack(X), np.concatenate(y), np.vstack(who)
        good = np.isfinite(y) & np.isfinite(X[:, 0])
        new = np.vstack([in_peaks(fc.describe(h, version, version), self.versions.at(version), ahead) for ahead in range(AHEAD)])
        first = len(SCALED) + len(fc.PLAIN)
        if h.visits_by(version) is None:
            X[:, first:first + len(fc.ER)] = new[:, first:first + len(fc.ER)] = np.nan
        return X[good], y[good], who[good, 0], who[good, 1], new, peak
