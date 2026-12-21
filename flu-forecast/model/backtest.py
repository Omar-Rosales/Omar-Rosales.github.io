"""Tests the forecast on past seasons.

    python backtest.py HUB            remakes and scores
    python backtest.py HUB --score    only scores the forecasts in tested.csv.gz again

It remakes the forecast for every past week that CDC kept a version of, with only the numbers that were known
that week, and scores it next to CDC's baseline and CDC's combined forecast. It writes tested.csv.gz and
tested-scores.json. Run it again after changing forecast.py. It takes about twenty minutes.
"""
import json
import sys
from pathlib import Path

import pandas as pd

from forecast import VISITS, WEEK, Examples, History, forecast, read_places, read_versions
from older_records import read_records
from score import against_baseline, read_team, scores
from update import SEASON, read_forecasts, rounded

HERE = Path(__file__).resolve().parent
FIRST, LAUNCH = pd.Timestamp("2023-10-14"), pd.Timestamp("2026-12-19")    # forecasts from the launch on are live ones


def remake(history, records):
    examples, tables = Examples(history), {}
    for version in history.versions:
        reference = version + WEEK
        if FIRST <= reference < LAUNCH and reference.month in SEASON:
            tables[reference] = rounded(forecast(examples, version, records))
    return pd.concat(tables, names=["reference_date"])


def summary(rows):
    """For one place or a group of places: error against the baseline by season, how often the likely range held, and the usual miss."""
    return {"seasons": {str(s): against_baseline(part) for s, part in rows.groupby("season")},
            "inside": [round(float(v), 4) for v in rows.groupby("horizon").inside.mean()],
            "off": [round(float(v), 4) for v in rows.groupby("horizon").off.median()], "n": len(rows)}


def main(hub, only_score=False):
    places = read_places(hub)
    codes = list(places.index)
    history = History(read_versions(hub, codes), places.population, read_versions(hub, codes, VISITS))
    if not only_score:
        remake(history, read_records(places)).reset_index().to_csv(HERE / "tested.csv.gz", index=False, float_format="%.7g", compression={"method": "gzip", "mtime": 0})
    ours, _ = read_forecasts()
    newest = history.versions[-1]
    counts = pd.DataFrame(history.seen[newest], index=history.weeks, columns=history.places)
    teams = [read_team(hub, team, ours.index.unique("reference_date")) for team in ("FluSight-baseline", "FluSight-ensemble")]
    rows = scores(ours, *teams, counts, places.population)
    out = {"scored_with": f"{newest:%Y-%m-%d}", "weeks": int(ours.index.unique("reference_date").size), "states": summary(rows[rows.location != "US"])}
    out |= {location: summary(part) for location, part in rows.groupby("location")}
    (HERE / "tested-scores.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(json.dumps({k: out[k] for k in ("scored_with", "weeks", "states", "US", "08")}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], "--score" in sys.argv)
