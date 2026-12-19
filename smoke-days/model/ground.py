"""Compares the smoke over a county with the fine particles that air monitors measured on the ground on the same day. It ran once.

python ground.py <folder with the website's files> <file for the results>

The measurements are the daily files of EPA's Air Quality System, for PM2.5 from reference monitors (code 88101).
"""
import io
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from smoke_days import add_smoke  # noqa: E402

FILES = "https://aqs.epa.gov/aqsweb/airdata/daily_88101_{}.zip"


def measured(year):
    a = requests.get(FILES.format(year), timeout=600)
    a.raise_for_status()
    z = zipfile.ZipFile(io.BytesIO(a.content))
    d = pd.read_csv(z.open(z.namelist()[0]), dtype={"State Code": str, "County Code": str}, usecols=["State Code", "County Code", "Site Num", "Date Local", "Sample Duration", "Event Type", "Arithmetic Mean"], low_memory=False)
    d = d[d["Sample Duration"].isin(["24 HOUR", "24-HR BLK AVG"]) & (d["Event Type"] != "Events Excluded") & (d["Event Type"] != "Excluded")]
    d["fips"] = d["State Code"] + d["County Code"]
    site = d.groupby(["fips", "Site Num", "Date Local"])["Arithmetic Mean"].mean()
    return site.groupby(["fips", "Date Local"]).mean().rename("pm").reset_index().rename(columns={"Date Local": "date"})


def main(source, target):
    parts = []
    for year in range(2011, 2027):
        try:
            d = measured(year)
        except requests.HTTPError as e:
            print(year, e)
            continue
        d = add_smoke(d, place="fips", date="date", kind="county", source=source)
        parts.append(d)
        print(year, f"{len(d):,} county days with a measurement in {d.fips.nunique():,} counties", d.columns.tolist() if year == 2011 else "", flush=True)
    d = pd.concat(parts, ignore_index=True)
    name = [c for c in d.columns if c.startswith("smoke")][0]
    d = d[d[name].notna()].copy()
    d["month"], d["year"] = d.date.str[:7], d.date.str[:4].astype(int)
    print(d[name].value_counts().to_dict())
    clear = d[d[name].astype(str).isin(["none", "0", "No smoke"])].groupby(["fips", "month"]).pm.mean().rename("clear")
    d = d.join(clear, on=["fips", "month"])
    for label, part in (("all years", d), ("2011 to 2020", d[d.year <= 2020]), ("2021 on", d[d.year > 2020])):
        g = part.groupby(name)
        t = pd.DataFrame({"days": g.size(), "mean": g.pm.mean(), "median": g.pm.median(), "over 35": g.pm.apply(lambda v: (v > 35).mean() * 100), "over 12": g.pm.apply(lambda v: (v > 12).mean() * 100), "more than on clear days of the same county and month": g.apply(lambda q: (q.pm - q.clear).mean())})
        print(label, "\n", t.round(2).to_string(), flush=True)
    high = d[d.pm > 35]
    print("days over 35 by smoke", high[name].value_counts(normalize=True).round(3).to_dict(), len(high))
    high = d[d.pm > 55.4]
    print("days over 55.4 by smoke", high[name].value_counts(normalize=True).round(3).to_dict(), len(high))
    t.to_csv(target)


if __name__ == "__main__":
    main(*sys.argv[1:3])
