"""Older flu records, which give the forecast more winters to learn from.

Hospital admissions by state exist since 2022. Two older records show how flu seasons rise and fall in the
same places:

- ILI+, by state since 2010: the share of outpatient visits that were for flu-like illness (CDC's ILINet),
  times the share of laboratory tests that were positive for flu (WHO/NREVSS laboratories).
- FluSurv-NET, since 2009: weekly hospitalization rates per 100,000 in the catchment areas of its sites.

Each record is described with the same columns as the admissions (forecast.describe), in units of each
place's own usual peak, so that one model can learn from all of them. A column says which record a row
comes from. A forecast only learns from seasons of these records that were over when it was made, and a
place's usual peak is measured on those seasons alone.

older-records.csv.gz holds both records as they were kept with the Flusion model (Ray and others, 2025),
https://github.com/reichlab/flusion (MIT License, Copyright (c) 2023 The Reich Lab at UMass-Amherst), in
its version of June 19, 2024. The numbers are CDC's. build_older.py made the file.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

from forecast import AHEAD, ER, FLOOR, PLAIN, SCALED, from_christmas, season

FILE = Path(__file__).resolve().parent / "older-records.csv.gz"
SKIP = {2008, 2009, 2020, 2021}          # seasons that began in these years were not ordinary flu seasons
SOURCES = {"ili_plus": 1, "flusurv": 2}  # the admissions themselves are 0


def describe(z, us, week, log_population):
    """The columns of forecast.describe for any table of weeks by places on the fourth-root scale. The last row is this week."""
    def fit(weeks, degree):
        x = np.arange(weeks) - (weeks - 1)
        return np.linalg.pinv(np.vander(x, degree + 1, increasing=True)) @ z[-weeks:]

    n = z.shape[1]
    states = np.arange(n) != us
    began = max(0, len(z) - 1 - round((week - pd.Timestamp(season(week), 8, 1)).days / 7))
    this_season = np.where(np.isnan(z[began:]), -1, z[began:])
    change, slope = z[-1] - z[-2], fit(4, 1)[1]
    every = lambda value: np.full(n, value)
    with np.errstate(invalid="ignore"), warnings.catch_warnings():
        warnings.simplefilter("ignore")                  # weeks from before the states reported have nothing to average
        f = {"now": z[-1], "change_1": change, "change_2": z[-2] - z[-3], "change_3": z[-3] - z[-4],
             "mean_2": z[-2:].mean(axis=0) - z[-1], "mean_4": z[-4:].mean(axis=0) - z[-1],
             "slope_3": fit(3, 1)[1], "slope_4": slope, "slope_6": fit(6, 1)[1], "curve_4": fit(4, 2)[2], "curve_6": fit(6, 2)[2],
             "below_top": this_season.max(axis=0) - z[-1],
             "us_now": every(z[-1, us]), "us_change": every(change[us]), "us_slope": every(slope[us]),
             "all_change": every(np.nanmean(change[states])), "all_slope": every(np.nanmean(slope[states])),
             "weeks_since_top": len(this_season) - 1 - this_season.argmax(axis=0), "from_christmas": every(from_christmas(week)),
             "log_population": log_population, "raised": every(0.), "share_falling": every(np.nanmean(change[states] < 0))}
    return np.column_stack([*(f[name] for name in SCALED + PLAIN), np.full((n, len(ER)), np.nan)])


class Record:
    """One older record: every example that it holds, with the week in which its last number became known."""

    def __init__(self, table, source, population=None):
        table = table.sort_index().asfreq("7D")
        table[[season(d) in SKIP for d in table.index]] = np.nan
        self.places, self.source = list(table.columns), source
        self.z = ((table + FLOOR) ** .25).ffill(limit=2)
        us, n = self.places.index("US"), len(self.places)
        logs = np.log(population.reindex(self.places).to_numpy(float)) if population is not None else np.full(n, np.nan)
        weeks, values = self.z.index, self.z.to_numpy()
        known, came, when, seasons, place, ahead = [], [], [], [], [], []
        for i in range(8, len(weeks) - 1):
            week = weeks[i]
            if not (week.month >= 9 or week.month <= 5) or season(week) in SKIP:
                continue
            now = describe(values[:i + 1], us, week, logs)
            for k in range(min(AHEAD, len(weeks) - 1 - i)):
                known.append(now)
                came.append(values[i + k + 1])
                when.append(np.full(n, weeks[i + k + 1].value))
                seasons.append(np.full(n, season(week)))
                place.append(np.arange(n))
                ahead.append(np.full(n, k))
        known, came = np.vstack(known), np.concatenate(came)
        good = np.isfinite(came) & np.isfinite(known[:, :len(SCALED)]).all(axis=1)
        self.known, self.came = known[good], came[good]
        self.when, self.seasons, self.place, self.ahead = (np.concatenate(a)[good] for a in (when, seasons, place, ahead))
        self.peaks = {}

    def peak(self, before):
        """Each place's usual peak: the 95th percentile of its winter weeks in the seasons that began before this year."""
        if before not in self.peaks:
            winter = [season(d) < before and (d.month >= 10 or d.month <= 4) for d in self.z.index]
            self.peaks[before] = self.z[winter].quantile(.95).to_numpy()
        return self.peaks[before]

    def before(self, version):
        """The examples of seasons that were over when this version of the admissions came out: columns, what came, seasons."""
        over = (self.when <= version.value) & (self.seasons < season(version))
        peak = self.peak(season(version))[self.place[over]]
        X = self.known[over].copy()
        X[:, :len(SCALED)] /= peak[:, None]
        y = self.came[over] / peak - X[:, 0]
        X = np.column_stack([X, peak, np.full(len(peak), self.source), self.ahead[over]])
        good = np.isfinite(y) & np.isfinite(X[:, :len(SCALED)]).all(axis=1)
        return X[good], y[good], self.seasons[over][good]


def read_records(places, file=FILE):
    """Both older records. places is the table of forecast.read_places; ILI+ gets its populations."""
    rows = pd.read_csv(file, dtype={"place": str}, parse_dates=["date"])
    tables = {name: part.pivot(index="date", columns="place", values="value") for name, part in rows.groupby("record")}
    return [Record(tables["ili_plus"], SOURCES["ili_plus"], places.population), Record(tables["flusurv"], SOURCES["flusurv"])]
