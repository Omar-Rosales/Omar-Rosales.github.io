"""Older flu records as extra examples for the flu forecast.

Hospital admissions by state exist since 2022. Two older records show how flu seasons rise and fall in the
same places: the share of outpatient visits that were flu (visits for flu-like illness times the share of
lab tests that were positive, "ILI+"), by state since 2010, and FluSurv-NET, hospitalization rates in the
catchment areas of 14 sites since 2009. Each record is described with the same columns as the admissions
(forecast.describe), in units of each place's own usual peak, so that one model can learn from all of them.
A column says which record a row comes from.

The files are those kept with the Flusion model (Ray and others, 2025): https://github.com/reichlab/flusion
"""
from pathlib import Path

import numpy as np
import pandas as pd

from forecast import AHEAD, ER, PLAIN, SCALED, WEEK, from_christmas, season

SKIP = {2008, 2009, 2020, 2021}          # seasons that began in these years were not ordinary flu seasons
FLOOR = .01


def read_ili(raw, names):
    """ILI+ by state and for the country: weeks by places. names maps a state's name to its code."""
    ili = pd.concat([pd.read_csv(Path(raw) / f"influenza-ilinet/{f}.csv", low_memory=False) for f in ("ilinet_state", "ilinet")])
    lab = pd.read_csv(Path(raw) / "influenza-who-nrevss/who-nrevss.csv", low_memory=False)
    keys = ["region_type", "region", "year", "week"]
    rows = ili[keys + ["unweighted_ili", "week_start"]].merge(lab[keys + ["percent_positive"]], on=keys, how="left")
    country = lab[lab.region_type == "National"].set_index(["year", "week"]).percent_positive
    rows["positive"] = rows.percent_positive.fillna(pd.Series(country.reindex(pd.MultiIndex.from_frame(rows[["year", "week"]])).to_numpy(), index=rows.index))
    rows["place"] = np.where(rows.region_type == "National", "US", rows.region.map(names))
    rows["date"] = pd.to_datetime(rows.week_start) + pd.Timedelta(days=6)
    rows["value"] = rows.unweighted_ili * rows.positive / 100
    return rows.dropna(subset=["place"]).pivot_table(index="date", columns="place", values="value")


def read_flusurv(raw):
    """FluSurv-NET weekly rates per 100,000 by site, all ages: weeks by sites. "US" is the whole network."""
    rows = pd.read_csv(Path(raw) / "influenza-flusurv/flusurv-rates/flusurv-rates.csv", low_memory=False)
    rows = rows[(rows.age_label == "Overall") & (rows.race_label == "Overall") & (rows.sexid == 0)]
    rows = rows.assign(date=pd.to_datetime(rows.weekend), place=rows.region.replace({"Entire Network": "US"}))
    return rows.pivot_table(index="date", columns="place", values="weeklyrate")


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
    with np.errstate(invalid="ignore"):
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
        z = ((table + FLOOR) ** .25).ffill(limit=2)
        winter = z[(z.index.month >= 10) | (z.index.month <= 4)]
        peak = winter.quantile(.95).to_numpy()
        us = self.places.index("US")
        logs = np.log(population.reindex(self.places).to_numpy(float)) if population is not None else np.full(len(self.places), np.nan)
        weeks, values = z.index, z.to_numpy()
        X, y, when, seasons = [], [], [], []
        for i in range(8, len(weeks) - 1):
            week = weeks[i]
            if not (week.month >= 9 or week.month <= 5) or season(week) in SKIP:
                continue
            known = describe(values[:i + 1], us, week, logs)
            known[:, :len(SCALED)] /= peak[:, None]
            for ahead in range(min(AHEAD, len(weeks) - 1 - i)):
                X.append(np.column_stack([known, peak, np.full(len(peak), source), np.full(len(peak), ahead)]))
                y.append(values[i + ahead + 1] / peak - X[-1][:, 0])
                when.append(np.full(len(peak), weeks[i + ahead + 1].value))
                seasons.append(np.full(len(peak), season(week)))
        X, y, when, seasons = np.vstack(X), np.concatenate(y), np.concatenate(when), np.concatenate(seasons)
        good = np.isfinite(y) & np.isfinite(X[:, 0]) & np.isfinite(X[:, 1:len(SCALED)]).all(axis=1)
        self.X, self.y, self.when, self.seasons = X[good], y[good], when[good], seasons[good]

    def before(self, version):
        """The examples of seasons that were over when this version of the admissions came out."""
        over = (self.when <= version.value) & (self.seasons < season(version))
        return self.X[over], self.y[over], self.seasons[over]


def read_records(raw, places):
    """Both older records. places is the table of forecast.read_places."""
    names = dict(zip(places.location_name, places.index))
    return [Record(read_ili(raw, names), 1, places.population), Record(read_flusurv(raw), 2)]


def with_source(X, source=0):
    """Adds the column that says which record a row comes from, before the last one (weeks ahead)."""
    return np.column_stack([X[:, :-1], np.full(len(X), source), X[:, -1]])
