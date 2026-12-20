"""One way to score every method in the lab against CDC's forecasts, on the same weeks and places."""
from pathlib import Path

import numpy as np
import pandas as pd

from forecast import QUANTILES, WEEK, History, read_places, read_versions, season
from score import KEYS, happened, read_team, wis

TEAMS = {"baseline": "FluSight-baseline", "combined": "FluSight-ensemble", "flusion": "UMass-flusion"}


class Judge:
    def __init__(self, hub, first="2023-10-14", last="2099-01-01"):
        self.places = read_places(hub)
        codes = list(self.places.index)
        self.history = History(read_versions(hub, codes), self.places.population)
        newest = self.history.versions[-1]
        self.counts = pd.DataFrame(self.history.seen[newest], index=self.history.weeks, columns=self.history.places)
        self.dates = [v + WEEK for v in self.history.versions if pd.Timestamp(first) <= v + WEEK <= pd.Timestamp(last) and (v + WEEK).month in (10, 11, 12, 1, 2, 3, 4, 5)]
        self.teams = {name: read_team(hub, team, self.dates) for name, team in TEAMS.items()}

    def rows(self, forecasts):
        """One row for every forecast that has come due and that CDC's baseline and combined forecast also made."""
        came = happened(forecasts, self.counts)
        f = forecasts[np.isfinite(came)]
        came = came[np.isfinite(came)]
        per = 1e5 / self.places.population.reindex(f.index.get_level_values("location")).to_numpy(float)       # per 100,000 people
        out = pd.DataFrame({"came": came, "ours": wis(f[QUANTILES].to_numpy(float), came) * per}, index=f.index)
        for name, team in self.teams.items():
            out[name] = wis(team.reindex(f.index).to_numpy(float), came) * per
        for lo, hi in ((.25, .75), (.1, .9), (.025, .975)):
            out[f"in{round(100 * (hi - lo))}"] = (f[lo].to_numpy() <= came) & (came <= f[hi].to_numpy())
        out["season"] = [season(d - WEEK) for d in f.index.get_level_values("reference_date")]
        return out.dropna(subset=["baseline", "combined"]).reset_index()

    def summary(self, forecasts, states=True):
        """By season: error as a share of the baseline's for ours and CDC's combined forecast, their ratio, and how often the ranges held."""
        rows = self.rows(forecasts)
        rows = rows[(rows.location != "US") == states]
        def one(g):
            return pd.Series({"n": len(g), "ours": g.ours.mean() / g.baseline.mean(), "cdc": g.combined.mean() / g.baseline.mean(),
                              "ours_to_cdc": g.ours.mean() / g.combined.mean(), "in50": g.in50.mean(), "in80": g.in80.mean(), "in95": g.in95.mean()})
        by = rows.groupby("season").apply(one, include_groups=False)
        by.loc["all"] = one(rows)
        return by


def read_table(path):
    t = pd.read_csv(path, dtype={"location": str}, parse_dates=["reference_date"]).set_index(KEYS)
    t.columns = [float(c) for c in t.columns]
    return t
