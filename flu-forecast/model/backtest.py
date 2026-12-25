"""Tests the forecast on past seasons.

    python backtest.py HUB            remakes and scores
    python backtest.py HUB --score    only scores the forecasts in tested.csv.gz again
    python backtest.py HUB covid      the same for COVID-19 or rsv, each with the copy of its own folder of CDC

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
from update import NOW, read_forecasts, rounded, use

HERE = Path(__file__).resolve().parent
# forecasts from the launch on are live ones
SPAN = {"flu": ("2023-10-14", "2026-12-19"), "covid": ("2024-11-30", "2026-12-26"), "rsv": ("2024-11-30", "2026-12-26")}


def remake(history, records, disease="flu"):
    examples, tables = Examples(history), {}
    first, launch = (pd.Timestamp(day) for day in SPAN[disease])
    for version in history.versions:
        reference = version + WEEK
        if first <= reference < launch and reference.month in NOW["months"]:
            tables[reference] = rounded(forecast(examples, version, records))
    return pd.concat(tables, names=["reference_date"])


def summary(rows):
    """For one place or a group of places: error against the baseline by season, how often the likely range held, and the usual miss."""
    return {"seasons": {str(s): against_baseline(part) for s, part in rows.groupby("season")},
            "inside": [round(float(v), 4) for v in rows.groupby("horizon").inside.mean()],
            "off": [round(float(v), 4) for v in rows.groupby("horizon").off.median()], "n": len(rows)}


def main(hub, only_score=False, disease="flu"):
    page = use(disease)
    places = read_places(hub)
    versions = read_versions(hub, list(places.index))
    places = places.loc[[p for p in places.index if versions[max(versions)][p].notna().any()]]
    codes = list(places.index)
    history = History(versions, places.population, read_versions(hub, codes, VISITS))
    if not only_score:
        (page / "model").mkdir(parents=True, exist_ok=True)
        remake(history, read_records(places) if NOW["older"] else (), disease).reset_index().to_csv(page / "model/tested.csv.gz", index=False, float_format="%.7g", compression={"method": "gzip", "mtime": 0})
    ours, _ = read_forecasts(page)
    newest = history.versions[-1]
    counts = pd.DataFrame(history.seen[newest], index=history.weeks, columns=history.places)
    teams = [read_team(hub, team, ours.index.unique("reference_date")) for team in NOW["teams"]]
    rows = scores(ours, *teams, counts, places.population)
    out = {"scored_with": f"{newest:%Y-%m-%d}", "weeks": int(ours.index.unique("reference_date").size), "states": summary(rows[rows.location != "US"])}
    out |= {location: summary(part) for location, part in rows.groupby("location")}
    (page / "model/tested-scores.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(json.dumps({k: out[k] for k in ("scored_with", "weeks", "states", "US", "08")}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], "--score" in sys.argv, next((a for a in sys.argv[2:] if a in SPAN), "flu"))
