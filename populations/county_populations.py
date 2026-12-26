"""County populations by age, sex, race and Hispanic origin, 1990 to 2024, from the estimates of NCI's SEER Program.

    from county_populations import population

    # Person-years by age group for Denver County, 2018 to 2022
    population(["08031"], 2018, 2022)

    # Hispanic women in three counties, one row for each county, year and age group
    population(["08001", "08005", "08031"], 2010, 2019, sex="female", group="hisp", by=["county", "year"])

The numbers are sums of the lines of the U.S. county population file of the SEER Program of the National Cancer
Institute (https://seer.cancer.gov/popdata/), which has bridged-race estimates with the adjustment for the hurricanes
of 2005. Nothing is estimated here.

The files are read from https://omar-rosales.github.io/populations/data/. To work without the internet, download that
folder and give its path as `source`.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import json
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

SITE = "https://omar-rosales.github.io/populations/data/"
GROUPS = ["all", "nhw", "nhb", "nhaian", "nhapi", "hisp"]
AGES = ["0", "1-4"] + [f"{a}-{a + 4}" for a in range(5, 85, 5)] + ["85+"]
BEFORE = {"08001": "08911", "08013": "08912", "08059": "08913", "08123": "08914"}       # Colorado before Broomfield County, 1990 to 2001
_kept = {}


def _bytes(source, name):
    if str(source).startswith("http"):
        with urllib.request.urlopen(str(source) + name, timeout=120) as answer:
            return answer.read()
    return (Path(source) / name).read_bytes()


def _state(source, group, state):
    """counts[county, sex, age, year] of one state and group, and the place of each county."""
    key = (str(source), group, state)
    if key not in _kept:
        index = _kept.setdefault((str(source), "index"), json.loads(_bytes(source, "index.json")))
        counties, years = index["states"][state]["counties"], index["years"][1] - index["years"][0] + 1
        raw = np.frombuffer(gzip.decompress(_bytes(source, f"{group}/{state}.gz")), dtype=np.uint8).astype(np.int64)
        ends = np.flatnonzero(raw < 128)                                   # the last byte of every number
        starts = np.concatenate(([0], ends[:-1] + 1))
        place = np.arange(len(raw)) - np.repeat(starts, ends - starts + 1)  # which byte of its number each byte is
        zig = np.add.reduceat((raw & 127) << (7 * place), starts)
        steps = (zig >> 1) ^ -(zig & 1)
        counts = np.cumsum(steps.reshape(len(counties), 2, 19, years), axis=3)
        _kept[key] = (counts, {c: i for i, c in enumerate(counties)}, index["years"][0])
    return _kept[key]


def population(counties, first, last, sex="both", group="all", by=(), source=SITE):
    """People by age group, summed over the counties and the years, as a table with the columns of `by`, age and people.

    counties: five-digit codes. first, last: the years, from 1990 to 2024. sex: "both", "male" or "female".
    group: "all", "nhw", "nhb", "nhaian", "nhapi" (not Hispanic, by bridged race) or "hisp" (Hispanic, of any race).
    by: any of "county", "year" and "sex" to keep them apart. A county and year that the file does not have is left out,
    and the attribute `missing` of the table lists them.
    """
    rows, missing = [], []
    for county in counties:
        county = str(county).zfill(5)
        counts, at, start = _state(source, group, county[:2])
        everyone = counts if group == "all" else _state(source, "all", county[:2])[0]
        for year in range(first, last + 1):
            y = year - start
            code = next((c for c in (county, BEFORE.get(county)) if c in at and everyone[at[c], :, :, y].sum() > 0), None)
            if code is None:
                missing.append((county, year))
                continue
            for s, name in enumerate(("male", "female")):
                if sex in ("both", name):
                    rows += [{"county": county, "year": year, "sex": name, "age": AGES[a], "people": int(counts[at[code], s, a, y])} for a in range(19)]
    table = pd.DataFrame(rows, columns=["county", "year", "sex", "age", "people"])
    table["age"] = pd.Categorical(table["age"], AGES, ordered=True)
    out = table.groupby([*by, "age"], observed=False)["people"].sum().reset_index()
    out.attrs["missing"] = missing
    return out
