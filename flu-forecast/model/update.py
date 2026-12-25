"""The weekly update of the flu forecast page.

    python update.py HUB             the flu
    python update.py HUB covid       COVID-19, with a copy of github.com/CDCgov/covid19-forecast-hub
    python update.py HUB rsv         RSV, with a copy of github.com/CDCgov/rsv-forecast-hub

HUB is a copy of CDC's public folder, github.com/cdcepi/FluSight-forecast-hub. When it holds a new week,
this makes the forecast, saves it in forecasts/ and never changes that file again. Then it rewrites the
small files in data/ that the page reads, with CDC's newest counts next to every earlier forecast.
"""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

import forecast as model
from forecast import AHEAD, QUANTILES, VISITS, WEEK, Examples, History, forecast, read_places, read_versions
from older_records import read_records
from score import KEYS, against_baseline, read_team, scores

PAGE = Path(__file__).resolve().parent.parent
SHOWN = [.1, .25, .5, .75, .9]                   # the quantiles that the page draws
SEASON = [10, 11, 12, 1, 2, 3, 4, 5]             # months that get a flu forecast
# Each illness has its own folder on the site, its own teams in CDC's folder and its own months. Only the flu has older records.
ABOUT = {"flu": dict(folder="flu-forecast", teams=("FluSight-baseline", "FluSight-ensemble"), months=SEASON, older=True),
         "covid": dict(folder="covid-forecast", teams=("CovidHub-baseline", "CovidHub-ensemble"), months=list(range(1, 13)), older=False),
         "rsv": dict(folder="rsv-forecast", teams=("RSVHub-baseline", "RSVHub-ensemble"), months=[9, 10, 11, 12, 1, 2, 3, 4, 5], older=False)}
NOW = dict(ABOUT["flu"])
OLDEST = pd.Timedelta(days=10)                   # with older numbers than this, wait for CDC


def use(disease):
    """Switches the model and this file to another illness, and gives the folder of its page."""
    NOW.update(ABOUT[disease])
    model.use(disease)
    return PAGE.parent / NOW["folder"]


def read_forecasts(page=PAGE):
    """Every saved forecast: the ones remade for weeks before the page existed, and the live ones."""
    tested = pd.read_csv(page / "model/tested.csv.gz", dtype={"location": str}, parse_dates=["reference_date"])
    live = [pd.read_csv(f, dtype={"location": str}).assign(reference_date=pd.Timestamp(f.stem)) for f in sorted((page / "forecasts").glob("*.csv"))]
    tables = [t.set_index(KEYS).set_axis(QUANTILES, axis=1) for t in [tested, *live] if len(t)]
    return tables[0], pd.concat(tables[1:]) if live else tables[0].iloc[:0]


def rounded(table):
    """Whole people from 100 on, and one decimal below, where a whole person is a lot."""
    return table.where(table < 100, table.round(0)).round(1)


def check(table, history):
    """Stops the update when a forecast cannot be right, so that nothing wrong goes online."""
    values = table.to_numpy()
    assert values.shape == (AHEAD * len(history.places), len(QUANTILES)), "The forecast has the wrong shape."
    assert np.isfinite(values).all() and (values >= 0).all(), "The forecast has missing or negative numbers."
    assert (np.diff(values, axis=1) >= 0).all(), "The ranges of the forecast cross."
    last = history.seen[history.versions[-1]][-1, history.places.index("US")]
    assert last / 3 < table.loc[(0, "US"), .5] < last * 3, "The forecast for the country is far from the last count."


def make(examples, today, records=(), page=PAGE):
    """The forecast for CDC's newest week, if it is due and not there yet. Returns its file, or None."""
    version = examples.history.versions[-1]
    reference = version + WEEK
    file = page / f"forecasts/{reference:%Y-%m-%d}.csv"
    if file.exists() or reference.month not in NOW["months"] or today - version > OLDEST:
        return None
    table = rounded(forecast(examples, version, records))
    check(table, examples.history)
    file.parent.mkdir(exist_ok=True)
    table.to_csv(file, float_format="%.7g")
    return file


def whole(values):
    """Numbers for the page's files: whole people from 100 on, one decimal below, and nothing for a missing one."""
    return [None if not np.isfinite(v) else round(float(v)) if v >= 100 or v == round(v) else round(float(v), 1) for v in values]


def write(path, content):
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def publish(hub, history, places, page=PAGE):
    """Writes data/index.json, one file for each place, and data/counts.json with all places for the download."""
    tested, live = read_forecasts(page)
    newest = history.versions[-1]
    counts = pd.DataFrame(history.seen[newest], index=history.weeks, columns=history.places)
    before = json.loads((page / "model/tested-scores.json").read_text())
    since = scores(live, *(read_team(hub, team, live.index.unique("reference_date")) for team in NOW["teams"]), counts, places.population)
    every = pd.concat([tested, live])
    latest = every.index.get_level_values("reference_date").max()

    def q(table):
        return [whole(row) for row in table[SHOWN].to_numpy()]

    def record(location):
        rows = since[since.location != "US"] if location == "states" else since[since.location == location]
        return {**before[location], "live": against_baseline(rows)}

    summary = []
    for location, place in places.iterrows():
        mine = every.xs(location, level="location")
        made = []
        for reference, table in mine.groupby(level="reference_date"):
            # what was known then, and what the newest count should grow to once the late reports are in
            i, n, then = history.row[reference - WEEK], history.places.index(location), reference - WEEK if reference - WEEK in history.seen else newest
            made.append({"ref": f"{reference:%Y-%m-%d}", "seen": whole(history.seen[then][i - 2:i + 1, n]), "full": whole([history.counts[then][i, n]])[0], "q": q(table)})
        write(page / f"data/{location}.json", {"weeks": {"first": f"{history.weeks[0]:%Y-%m-%d}", "counts": whole(counts[location])}, "made": made, "scores": record(location)})
        summary.append({"id": location, "ab": place.abbreviation, "name": place.location_name, "last": made[-1]["seen"], "full": made[-1]["full"], "q": made[-1]["q"]})
    write(page / "data/index.json", {"through": f"{newest:%Y-%m-%d}", "ref": f"{latest:%Y-%m-%d}", "live": f"{live.index.get_level_values('reference_date').min():%Y-%m-%d}" if len(live) else None,
                                     "files": sorted(f.stem for f in (page / "forecasts").glob("*.csv")), "places": summary, "scores": record("states")})
    write(page / "data/counts.json", {"first": f"{history.weeks[0]:%Y-%m-%d}", "places": {location: whole(counts[location]) for location in places.index}})


def main(hub, today=None, disease="flu"):
    page = use(disease)
    places = read_places(hub)
    versions = read_versions(hub, list(places.index))
    places = places.loc[[p for p in places.index if versions[max(versions)][p].notna().any()]]
    history = History(versions, places.population, read_versions(hub, list(places.index), VISITS))
    today = today or pd.Timestamp(datetime.now(timezone.utc).date())
    file = make(Examples(history), today, read_records(places) if NOW["older"] else (), page)
    print(f"CDC's newest week is {history.versions[-1]:%Y-%m-%d}.", f"New forecast {file.name}." if file else "No new forecast is due.")
    publish(hub, history, places, page)


if __name__ == "__main__":
    main(sys.argv[1], disease=sys.argv[2] if len(sys.argv) > 2 else "flu")
