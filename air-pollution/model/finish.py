"""Turns the fine particles of every place into the files that the page reads, and into the files to download.

    python finish.py <folder with pm-*.npz> <folder for the page> [<folder for the downloads>]

Every number is rounded to a hundredth of a microgram first, so that the ranks on the page can be worked out again from the files.
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "places"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pack import pack, write_gz  # noqa: E402
from share import dictionary, write_zip  # noqa: E402
from check import checks  # noqa: E402

FIRST = 2000                # the record has 1998 and 1999 as well. They are left out: see "What it cannot tell you" on the page
STEPS = 200                 # the concentration below which 0.5%, 1%, 1.5% ... of all people live, for every year
SCALE = 100                 # the files of the page hold hundredths of a microgram
# EPA's limit for the average of a year, by the year in which it began to apply, and the guideline of the World Health Organization (2021)
LIMITS = {"epa": [[1997, 15], [2012, 12], [2024, 9]], "who": 5}
RECORD = "SatPM2.5 V6.GL.03"
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
STATES = {"01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA",
          "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM",
          "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA",
          "54": "WV", "55": "WI", "56": "WY"}
KEYS = {("tract", 2020): ("pm25-tracts-2020", "tract", "census tract of 2020"), ("tract", 2010): ("pm25-tracts-2010", "tract", "census tract of 2010"), ("tract", 2000): ("pm25-tracts-2000", "tract", "census tract of 2000"),
        ("county", 2020): ("pm25-counties", "fips", "county"), ("zip", 2020): ("pm25-zip-codes", "zip", "ZIP code")}


def steps(v, people):
    """The concentration at each step of the people of the country, from the cleanest census tract to the most polluted"""
    ok = ~np.isnan(v)
    v, people = v[ok], people[ok]
    o = np.argsort(v, kind="stable")
    share = (np.cumsum(people[o]) - people[o] / 2) / people.sum()
    return np.interp(np.arange(STEPS + 1) / STEPS, share, v[o])


def rank(v, table):
    """The share of people who live with less of it, from 0 to 100. Where many places have the same value, it is the middle of them."""
    low, high = np.searchsorted(table, v, "left"), np.searchsorted(table, v, "right")
    inside = np.interp(v, np.maximum.accumulate(table + np.arange(len(table)) * 1e-9), np.arange(len(table)))
    return np.where(np.isnan(v), np.nan, np.where(high > low, (low + high - 1) / 2, inside) * 100 / STEPS)


def main(source, page, downloads=None):
    source, page = Path(source), Path(page)
    get = {key: np.load(source / f"pm-{key[0]}-{key[1]}.npz") for key in KEYS}
    z = get["tract", 2020]
    skip = int((z["years"] < FIRST).sum())                       # years of the record that are not used
    years, people = [int(y) for y in z["years"][skip:]], z["people"].astype(float)
    first, last = years[0], years[-1]
    value = {key: np.round(g["year"][:, skip:].astype(float), 2) for key, g in get.items()}
    table = np.stack([steps(value["tract", 2020][:, i], people) for i in range(len(years))]).round(3)
    mean = []
    for i in range(len(years)):
        v = value["tract", 2020][:, i]
        mean.append(round(float(np.average(v[~np.isnan(v)], weights=people[~np.isnan(v)])), 2))
    layer = lambda key, rows=slice(None): {"pm": (first, SCALE, value[key][rows])}
    write_gz(page / "counties.gz", pack([str(i) for i in get["county", 2020]["ids"]], layer(("county", 2020))))
    write_gz(page / "zips.gz", pack([str(i) for i in get["zip", 2020]["ids"]], layer(("zip", 2020)), people=[int(n) for n in get["zip", 2020]["people"]]))
    for census in (2000, 2010, 2020):
        ids = get["tract", census]["ids"].astype(str)
        for st in sorted({i[:2] for i in ids}):
            mine = np.flatnonzero(np.char.startswith(ids, st))
            write_gz(page / f"tracts/{census}/{st}.gz", pack(list(ids[mine]), layer(("tract", census), mine), people=[int(n) for n in get["tract", census]["people"][mine]]))
    months, country = "months" in get["county", 2020].files, None
    if months:                                    # the months of every county, one after the other from January of the first year, in one file for each state
        fips = get["county", 2020]["ids"].astype(str)
        m = np.round(get["county", 2020]["months"][:, skip:].astype(float), 2).reshape(len(fips), -1)
        for st in sorted({i[:2] for i in fips}):
            mine = np.flatnonzero(np.char.startswith(fips, st))
            write_gz(page / f"months/{st}.gz", pack(list(fips[mine]), {"months": (0, SCALE, m[mine])}))
        # the country in every month: its counties, each with its people. A county without a value in a month is left out of that month
        living = get["county", 2020]["people"].astype(float)[:, None] * ~np.isnan(m)
        country = [round(float(v), 2) for v in np.nansum(m * living, 0) / living.sum(0)]
    without = {f"{k[0]}s of {k[1]}" if k[0] == "tract" else k[0]: int(np.isnan(v).all(1).sum()) for k, v in value.items()}
    book = {"first": first, "last": last, "whole": last, "record": RECORD, "months": months, "limits": LIMITS, "national": {"pm": mean, **({"months": country} if months else {})}, "steps": table.tolist(), "without": without,
            "checks": checks(source, first) if (source / "monitors.csv").exists() else json.loads((page / "index.json").read_text())["checks"]}
    (page / "index.json").write_text(json.dumps(book, separators=(",", ":")))
    print("years", first, "to", last, "average of the country", mean)
    print("places without any value", without)
    print({str(p.relative_to(page)): round(sum(f.stat().st_size for f in p.rglob("*.gz")) / 1e6, 2) for p in page.iterdir() if p.is_dir()}, "MB;", {f.name: round(f.stat().st_size / 1e6, 2) for f in page.glob("*.gz")})
    if downloads:
        share(Path(downloads), get, value, table, years, page, months, skip)


def share(out, get, value, table, years, page, months, skip):
    out.mkdir(parents=True, exist_ok=True)
    names = {r["fips"]: r["name"] for r in csv.DictReader(open(ROOT / "places/model/counties.csv", encoding="utf-8"))}
    first, last, sizes = years[0], years[-1], {}
    know = ["The value of a place is the concentration where its average resident lives. Every census block counts with its people and has the value of the square of about 1 km over its center.",
            "pm25 is the average of the year in micrograms of fine particles (PM2.5) per cubic meter of air.",
            "The rank is the share of all people in the country who lived in a census tract with less PM2.5 in the same year, with people where they lived in 2020. The quintile cuts it into fifths, and 5 is the most polluted.",
            "The numbers are estimates from satellites, an atmospheric model and ground monitors, not measurements at each place. They show differences between regions well, and differences inside a city less well.",
            "The people of a place are those of the census that its codes are from, in every year.",
            "Alaska beyond 70 degrees north or 170 degrees west, Puerto Rico and the other territories are not included."]
    sources = [f"Fine particles: {RECORD}, Atmospheric Composition Analysis Group, Washington University in St. Louis, at 0.01 degrees, from the Registry of Open Data on AWS, https://registry.opendata.aws/satpmdata. License CC BY 4.0.",
               "People and places: redistricting files of the 2000, 2010 and 2020 censuses, U.S. Census Bureau."]
    also = ["Shen S, Li C, van Donkelaar A, Jacobs N, Wang C, Martin RV. Enhancing global estimation of fine particulate matter concentrations by including geophysical a priori information in deep learning. ACS ES&T Air. 2024;1(5):332-345. https://doi.org/10.1021/acsestair.3c00054"]
    fifth = lambda r: pd.array(np.where(np.isnan(r), 0, np.minimum(5, np.floor(r / 20) + 1)), "Int64")
    for key, (name, code, what) in KEYS.items():
        ids, people = get[key]["ids"].astype(str), get[key]["people"]
        tables = {}
        for i, y in enumerate(years):
            d = pd.DataFrame({code: ids})
            if code != "zip":
                d["state"], d["county"] = d[code].str[:2].map(STATES), d[code].str[:5].map(names)
            d["year"], d["people"] = y, people
            v = value[key][:, i]
            r = np.round(rank(v, table[i]), 1)
            d["pm25"], d["pm25_rank"], d["pm25_quintile"] = v, r, fifth(r)
            d.loc[np.isnan(r), "pm25_quintile"] = pd.NA
            tables[y] = d
        files = {f"{name}.csv": ("the data", pd.concat(tables.values()))} if key[0] == "county" else {f"{name}-{y}.csv": ("the data", d) for y, d in tables.items()}
        rows = [(code, f"The code of the {what}.", f"text with {len(ids[0])} digits", ""), *([] if code == "zip" else [("state", "The state, in two letters.", "text", "the 50 states and DC"), ("county", "The name of the county in 2020.", "text", "")]),
                ("year", "The year.", "year", f"{first} to {last}"), ("people", "People who lived there in the census that the codes are from.", "people", ""),
                ("pm25", "Fine particles (PM2.5) in the air where the average resident lives, as the average of the year.", "micrograms per cubic meter", "0 or more"),
                ("pm25_rank", "Share of all people in the country who lived in a census tract with less PM2.5 in that year.", "percent", "0 to 100"), ("pm25_quintile", "That rank in fifths.", "fifth of the people of the country", "1 (cleanest) to 5 (most polluted)")]
        example = tables[last][tables[last][code].str.startswith({"fips": "08031", "tract": "08031", "zip": "80045"}[code])].iloc[0].to_dict()
        sizes[name] = write_zip(out / f"{name}.zip", files, dictionary(rows, example), title=f"Fine particles (PM2.5) in the air by U.S. {what} and year, {first} to {last}",
                                about=[f"The yearly average of fine particles in the air where people live, for every {what}. One row is one {what} in one year."], know=know, sources=sources, path="air-pollution/", codes=[code], also=also)
        print(name, f"{sum(len(d) for d in tables.values()):,} rows, {sizes[name] / 1e6:.1f} MB", flush=True)
        if "months" not in get[key].files:
            continue
        # by month: one row for each place and year, with a column for each month
        m = np.round(get[key]["months"][:, skip:].astype(float), 2)
        tables = {}
        for i, y in enumerate(years):
            d = pd.DataFrame({code: ids})
            if code != "zip":
                d["state"], d["county"] = d[code].str[:2].map(STATES), d[code].str[:5].map(names)
            d["year"] = y
            for k, mo in enumerate(MONTHS):
                d[f"pm25_{mo}"] = m[:, i, k]
            tables[y] = d
        files = {f"{name}-by-month.csv": ("the data", pd.concat(tables.values()))} if key[0] == "county" else {f"{name}-by-month-{y}.csv": ("the data", d) for y, d in tables.items()}
        rows = [(code, f"The code of the {what}.", f"text with {len(ids[0])} digits", ""), *([] if code == "zip" else [("state", "The state, in two letters.", "text", "the 50 states and DC"), ("county", "The name of the county in 2020.", "text", "")]),
                ("year", "The year.", "year", f"{first} to {last}"), *[(f"pm25_{mo}", f"Fine particles (PM2.5) where the average resident lives, as the average of {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][k]}.", "micrograms per cubic meter", "0 or more") for k, mo in enumerate(MONTHS)]]
        example = tables[last][tables[last][code].str.startswith({"fips": "08031", "tract": "08031", "zip": "80045"}[code])].iloc[0].to_dict()
        sizes[f"{name}-by-month"] = write_zip(out / f"{name}-by-month.zip", files, dictionary(rows, example), title=f"Fine particles (PM2.5) in the air by U.S. {what} and month, {first} to {last}",
                                              about=[f"The monthly average of fine particles in the air where people live, for every {what}. One row is one {what} in one year, with a column for each month."],
                                              know=[know[0], "Every number is the average of one month in micrograms of fine particles (PM2.5) per cubic meter of air.", "The average of the twelve months of a year is the value of that year in the yearly files, to within 0.02 micrograms.", *know[3:]], sources=sources, path="air-pollution/", codes=[code], also=also)
        print(f"{name}-by-month", f"{sum(len(d) for d in tables.values()):,} rows, {sizes[f'{name}-by-month'] / 1e6:.1f} MB", flush=True)
    (page / "downloads.json").write_text(json.dumps(sizes))


if __name__ == "__main__":
    main(*sys.argv[1:4])
