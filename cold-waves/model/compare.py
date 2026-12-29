"""What check.py works out: how close the cold wave finder comes to the thermometers at the airports.

Every number that the page gives under "How it was checked" comes from here.
"""
import numpy as np
import pandas as pd

SINCE = 2011                # the day by day comparison starts with the winter of 2010-11, as it does for the heat wave finder
BASE = (1991, 2020)         # the years that the limits come from
EARLY, LATE = (1952, 1971), (2007, 2026)


def clean(air):
    """The airport days that can be right: a low and a high, the high not under the low, and nothing beyond any winter on record"""
    a = air.rename(columns={"min_temp_f": "air_low", "max_temp_f": "air_high"}).dropna(subset=["air_low", "air_high"])
    wrong = (a.air_high < a.air_low) | (a.air_low < -70) | (a.air_high > 105) | (a.air_high - a.air_low > 80)
    return a[~wrong], int(wrong.sum())


def closeness(difference):
    d = difference.dropna()
    return dict(within3=round(float((d.abs() <= 3).mean() * 100), 1), within5=round(float((d.abs() <= 5).mean() * 100), 1), bias=round(float(d.mean()), 2))


def compare(grid, air):
    """grid: one row for each airport and day with grid_low, grid_high and filed_low. air: the days of the archive."""
    air, wrong = clean(air)
    t = grid.merge(air[["station", "day", "air_low", "air_high"]], on=["station", "day"])
    t["grid_mean"], t["air_mean"], t["filed_mean"] = (t.grid_low + t.grid_high) / 2, (t.air_low + t.air_high) / 2, (t.filed_low + t.grid_high) / 2
    recent = t[t.winter >= SINCE]
    out = dict(airports=int(t.station.nunique()), first=int(t.winter.min()), last=int(t.winter.max()), all_days=int(len(t)), left_out=wrong, since=SINCE, days=int(len(recent)),
               mean=closeness(recent.grid_mean - recent.air_mean), low=closeness(recent.grid_low - recent.air_low), high=closeness(recent.grid_high - recent.air_high),
               # the same with the lows under the date that NOAA files them, which the tool does not use
               filed=dict(mean=closeness(recent.filed_mean - recent.air_mean), low=closeness(recent.filed_low - recent.air_low)))
    # The first 20 winters, when fewer thermometers were read in the morning and the airports wrote down whole degrees
    first = t[t.winter.between(*EARLY)]
    out["early"] = dict(days=int(len(first)), airports=int(first.station.nunique()), mean=closeness(first.grid_mean - first.air_mean))
    # The days that matter most here: an airport mean of 20 °F or less
    hard = recent[recent.air_mean <= 20]
    out["hard"] = dict(days=int(len(hard)), mean=closeness(hard.grid_mean - hard.air_mean))
    # The lowest temperature of a winter, for winters that the airport has nearly whole
    least = recent.groupby(["station", "winter"]).agg(n=("air_low", "size"), air=("air_low", "min"), here=("grid_low", "min"))
    least = least[least.n >= 140]
    out["lowest"] = dict(winters=int(len(least)), bias=round(float((least.here - least.air).mean()), 1), within5=round(float(((least.here - least.air).abs() <= 5).mean() * 100), 1))
    # Cold days, each side by its own limit from the days of 1991 to 2020 that both have. An airport needs nine in ten of those days.
    base = t[t.day.dt.year.between(*BASE)]
    limits = base.groupby("station").agg(n=("air_mean", "size"), air=("air_mean", lambda v: v.quantile(.05)), grid=("grid_mean", lambda v: v.quantile(.05)))
    limits = limits[limits.n >= .9 * 4538]
    c = t[t.station.isin(limits.index)].join(limits[["air", "grid"]].add_suffix("_limit"), on="station")
    c["cold_air"], c["cold_grid"] = c.air_mean < c.air_limit, c.grid_mean < c.grid_limit
    r = c[c.winter >= SINCE].set_index(["station", "day"]).sort_index()
    near = r.cold_grid.copy()
    for step in (-1, 1):
        moved = pd.Series(r.cold_grid.values, r.index.set_levels(r.index.levels[1] + pd.Timedelta(days=step), level=1))
        near |= moved.reindex(r.index).fillna(False).astype(bool)
    both = int((r.cold_air & r.cold_grid).sum())
    out["cold"] = dict(airports=int(len(limits)), airport_days=int(r.cold_air.sum()), here_days=int(r.cold_grid.sum()), of_airport=round(both / r.cold_air.sum() * 100, 1), of_here=round(both / r.cold_grid.sum() * 100, 1),
                       within_a_day=round(float((r.cold_air & near).sum() / r.cold_air.sum() * 100), 1))
    # Winter by winter, for winters that the airport has nearly whole
    w = c.groupby(["station", "winter"]).agg(days=("cold_air", "size"), air=("cold_air", "sum"), here=("cold_grid", "sum")).reset_index()
    w = w[w.days >= 140]
    out["winters"] = dict(n=int(len(w)), correlation=round(float(np.corrcoef(w.air, w.here)[0, 1]), 3), difference=round(float((w.air - w.here).abs().mean()), 2))
    # The long run, at the airports with at least 18 of the first 20 winters and 18 of the last 20
    spans = {name: w[w.winter.between(*span)] for name, span in (("early", EARLY), ("late", LATE))}
    enough = set.intersection(*(set(d.groupby("station").size()[lambda v: v >= 18].index) for d in spans.values()))
    by = w[w.station.isin(enough)].groupby("winter")[["air", "here"]].mean()
    out["long"] = dict(airports=len(enough), early=list(EARLY), late=list(LATE), correlation=round(float(np.corrcoef(by.air, by.here)[0, 1]), 3),
                       **{f"{side}_{name}": round(float(d[d.station.isin(enough)][side].mean()), 1) for name, d in spans.items() for side in ("air", "here")})
    return out
