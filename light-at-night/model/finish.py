"""Turns the light of every place into the files that the page reads, and into the files to download.

python finish.py <folder with light-*.npz> <folder for the page> [<folder for the downloads>]

The files of 2022 to 2024 hold the measured light as it is, and the earlier ones ten times as much, which build.py has divided by ten
everywhere. So the last three years are multiplied by ten here.
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "places"))
from pack import pack, write_gz  # noqa: E402
from share import dictionary, write_zip  # noqa: E402

STEPS = 200                 # the light below which 0.5%, 1%, 1.5% ... of all people live, for every year
BROKEN = [2009]             # in this year of the long record, almost a third of the tracts have the same highest value
STATES = {"01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY"}


def steps(v, people):
    """The light at each step of the people of the country, from the darkest tract to the brightest"""
    o = np.argsort(v, kind="stable")
    share = (np.cumsum(people[o]) - people[o] / 2) / people.sum()
    return np.interp(np.arange(STEPS + 1) / STEPS, share, v[o])


def rank(v, table):
    """The share of people who live in a darker place, from 0 to 100. Where many places have the same light, it is the middle of them."""
    low, high = np.searchsorted(table, v, "left"), np.searchsorted(table, v, "right")
    inside = np.interp(v, np.maximum.accumulate(table + np.arange(len(table)) * 1e-9), np.arange(len(table)))
    return np.where(high > low, (low + high - 1) / 2, inside) * 100 / STEPS


def main(source, page, downloads=None):
    source, page = Path(source), Path(page)
    get = {(k, c): np.load(source / f"light-{k}-{c}.npz") for k, c in (("tract", 2020), ("tract", 2010), ("tract", 2000), ("county", 2020), ("zip", 2020))}
    measured = {}
    for key, z in get.items():
        v = z["watt"].astype(float)
        v[:, z["watt_years"] >= 2022] *= 10
        measured[key] = v.round(1)
    z = get["tract", 2020]
    years, first, last = z["watt_years"], int(z["long_years"][0]), int(z["long_years"][-1])
    people = z["people"].astype(float)
    light = np.stack([steps(measured["tract", 2020][:, i], people) for i in range(len(years))]).round(2)
    long_steps = np.stack([steps(z["long"][:, i].astype(float), people) for i in range(last - first + 1)])
    ranks = {}
    for key, g in get.items():
        r = np.stack([rank(g["long"][:, i].astype(float), long_steps[i]) for i in range(last - first + 1)], 1)
        for y in BROKEN:
            r[:, y - first] = np.nan
        ranks[key] = np.rint(r * 2) / 2
    layers = lambda key, rows=slice(None): {"light": (int(years[0]), 10, measured[key][rows]), "long": (first, 2, ranks[key][rows])}
    write_gz(page / "counties.gz", pack([str(i) for i in get["county", 2020]["ids"]], layers(("county", 2020))))
    write_gz(page / "zips.gz", pack([str(i) for i in get["zip", 2020]["ids"]], layers(("zip", 2020)), people=[int(n) for n in get["zip", 2020]["people"]]))
    for census in (2000, 2010, 2020):
        ids = get["tract", census]["ids"].astype(str)
        for st in sorted({i[:2] for i in ids}):
            mine = np.flatnonzero(np.char.startswith(ids, st))
            write_gz(page / f"tracts/{census}/{st}.gz", pack(list(ids[mine]), layers(("tract", census), mine), people=[int(n) for n in get["tract", census]["people"][mine]]))
    mean = [round(float(np.average(measured["tract", 2020][:, i], weights=people)), 2) for i in range(len(years))]
    book = {"first": first, "last": last, "measured": [int(years[0]), int(years[-1])], "whole": int(years[-1]), "broken": BROKEN, "national": {"light": mean, "long": [None if first + i in BROKEN else 50 for i in range(last - first + 1)]}, "steps": light.tolist()}
    (page / "index.json").write_text(json.dumps(book, separators=(",", ":")))
    print("measured", book["measured"], "long record", first, "to", last, "average", mean)
    print({str(p.relative_to(page)): sum(f.stat().st_size for f in p.rglob("*.gz")) / 1e6 for p in page.iterdir() if p.is_dir()}, "MB")
    if downloads:
        share(Path(downloads), get, measured, ranks, light, years, first, last, page)


def share(out, get, measured, ranks, light, years, first, last, page):
    out.mkdir(parents=True, exist_ok=True)
    names = {r["fips"]: r["name"] for r in csv.DictReader(open(ROOT / "places/model/counties.csv", encoding="utf-8"))}
    sizes = {}
    know = ["The value of a place is the light where its average resident lives. Every census block counts with its people and has the light of the satellite pixel over its center.",
            "Columns that begin with light come from the measured record. They are in nanowatts per square centimeter and steradian, and they compare well from year to year.",
            "Columns that begin with long come from the long record, which joins older and newer satellites. It is coarser, so it only gives ranks. Use it for years before 2012.",
            "In both records the rank is the share of all people in the country who live in a darker census tract in the same year. The quintile cuts it into fifths, and 5 is the brightest.",
            "The long record has no 2009, because the satellite of that year was blinded by the brightest third of the places.",
            "Satellites do not see blue light well. Where a city changed its street lights to LEDs, the numbers can fall although the nights did not get darker.",
            "Satellites do not see the light inside of homes."]
    sources = ["Measured light: VIIRS Nighttime Lights V2.1 of the Earth Observation Group, Colorado School of Mines, at 500 m, from Zenodo, https://doi.org/10.5281/zenodo.17294744",
               "Long record: Harmonized Nighttime Lights, 1992-2025, at 1 km, from Zenodo, https://doi.org/10.5281/zenodo.20558766", "People and places: redistricting files of the 2000, 2010 and 2020 censuses, U.S. Census Bureau."]
    also = ["Elvidge CD, Zhizhin M, Ghosh T, Hsu FC, Taneja J. Annual time series of global VIIRS nighttime lights derived from monthly averages: 2012 to 2019. Remote Sens. 2021;13(5):922. https://doi.org/10.3390/rs13050922", "For the long record: Chiovelli G, Michalopoulos S, Papaioannou E, Regan T. Illuminating the Global South. Econ J. 2026. https://doi.org/10.1093/ej/ueaf134"]
    for key, (name, code, what) in {("county", 2020): ("light-counties", "fips", "county"), ("tract", 2020): ("light-tracts-2020", "tract", "census tract of 2020"), ("tract", 2010): ("light-tracts-2010", "tract", "census tract of 2010"), ("tract", 2000): ("light-tracts-2000", "tract", "census tract of 2000"), ("zip", 2020): ("light-zip-codes", "zip", "ZIP code area (ZCTA) of 2020")}.items():
        ids, people = get[key]["ids"].astype(str), get[key]["people"]
        fifth = lambda r: pd.array(np.where(np.isnan(r), 0, np.minimum(5, np.floor(r / 20) + 1)), "Int64")
        tables = {}
        for y in range(first, last + 1):
            d = pd.DataFrame({code: ids})
            if code != "zip":
                d["state"], d["county"] = d[code].str[:2].map(STATES), d[code].str[:5].map(names)
            d["year"], d["people"] = y, people
            if years[0] <= y <= years[-1]:
                i = int(y - years[0])
                r = (rank(measured[key][:, i], light[i]) * 2).round() / 2
                d["light"], d["light_rank"], d["light_quintile"] = measured[key][:, i], r, fifth(r)
            else:
                d["light"], d["light_rank"], d["light_quintile"] = np.nan, np.nan, pd.array([pd.NA] * len(d), "Int64")
            r = ranks[key][:, y - first]
            d["long_rank"], d["long_quintile"] = r, fifth(r)
            d.loc[np.isnan(r), "long_quintile"] = pd.NA
            tables[y] = d
        files = {f"{name}.csv": ("the data", pd.concat(tables.values()))} if key[0] == "county" else {f"{name}-{y}.csv": ("the data", d) for y, d in tables.items()}
        rows = [(code, f"The code of the {what}.", f"text with {len(ids[0])} digits", ""), *([] if code == "zip" else [("state", "The state, in two letters.", "text", "the 50 states and DC"), ("county", "The name of the county in 2020.", "text", "")]), ("year", "The year.", "year", f"{first} to {last}"), ("people", f"People who lived there in the census of {key[1]}.", "people", "1 or more"),
                ("light", "Light at night where the average resident lives, from the measured record.", "nanowatts per square centimeter and steradian", f"0 or more, for {years[0]} to {years[-1]}"), ("light_rank", "Share of all people in the country who lived in a darker census tract in that year, from the measured record.", "percent", "0 to 100"), ("light_quintile", "That rank in fifths.", "fifth of the people of the country", "1 (darkest) to 5 (brightest)"),
                ("long_rank", "The same rank from the long record, which is coarser.", "percent", f"0 to 100, for {first} to {last} without 2009"), ("long_quintile", "That rank in fifths.", "fifth of the people of the country", "1 (darkest) to 5 (brightest)")]
        example = tables[2020][tables[2020][code].str.startswith({"fips": "08031", "tract": "08031", "zip": "80045"}[code])].iloc[0].to_dict()
        sizes[name] = write_zip(out / f"{name}.zip", files, dictionary(rows, example), title=f"Outdoor light at night by U.S. {what} and year, {first} to {last}", about=[f"How much light satellites saw at night where people live, for every {what}. One row is one place in one year."], know=[*know, *(["The county names are those of 2020. A few older tracts lie in counties that no longer exist, and have no name."] if key[1] < 2020 else [])], sources=sources, path="light-at-night/", codes=[code], also=also)
        print(name, f"{sum(len(d) for d in tables.values()):,} rows, {sizes[name] / 1e6:.1f} MB", flush=True)
    (page / "downloads.json").write_text(json.dumps(sizes))


if __name__ == "__main__":
    main(*sys.argv[1:4])
