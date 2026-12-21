"""Makes older-records.csv.gz from the files kept with the Flusion model.

    git clone --depth 1 --filter=blob:none --sparse https://github.com/reichlab/flusion
    git -C flusion sparse-checkout set data-raw/influenza-ilinet data-raw/influenza-who-nrevss data-raw/influenza-flusurv
    python build_older.py flusion/data-raw HUB

HUB is a copy of CDC's FluSight folder, for the codes of the states. This does not run each week: the
seasons in the file are over. Run it again to add a season once Flusion's files hold it.
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from forecast import read_places
from older_records import FILE


def read_ili(raw, names):
    """ILI+ by state and for the country: weeks by places. names maps a state's name to its code."""
    ili = pd.concat([pd.read_csv(Path(raw) / f"influenza-ilinet/{f}.csv", low_memory=False) for f in ("ilinet_state", "ilinet")])
    lab = pd.read_csv(Path(raw) / "influenza-who-nrevss/who-nrevss.csv", low_memory=False)
    keys = ["region_type", "region", "year", "week"]
    rows = ili[keys + ["unweighted_ili", "week_start"]].merge(lab[keys + ["percent_positive"]], on=keys, how="left")
    country = lab[lab.region_type == "National"].set_index(["year", "week"]).percent_positive
    # a state without its own laboratory numbers in a week gets the country's share of positive tests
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


def main(raw, hub):
    places = read_places(hub)
    tables = {"ili_plus": read_ili(raw, dict(zip(places.location_name, places.index))), "flusurv": read_flusurv(raw)}
    rows = pd.concat([t.rename_axis(index="date", columns="place").stack().rename("value").reset_index().assign(record=name) for name, t in tables.items()])
    rows[["record", "date", "place", "value"]].to_csv(FILE, index=False, float_format="%.8g", compression={"method": "gzip", "mtime": 0})
    for name, t in tables.items():
        print(name, "weeks", len(t), f"{t.index[0]:%Y-%m-%d} to {t.index[-1]:%Y-%m-%d}", "places", t.shape[1])


if __name__ == "__main__":
    main(*sys.argv[1:3])
