"""How the numbers compare with two things that were worked out by others.

    python check.py <folder with pm-*.npz, monitors.csv and states-by-the-authors.csv>

1. EPA's regulatory monitors: the average of a year at each site, against the square of the picture that the site lies in.
   The authors used these monitors to train their model, so this shows that the files were read and placed correctly, and how
   close the estimates stay to the measurements. It is not an independent test of the estimates.
2. The authors' own averages for every state, weighted by people on a population grid of their choice, against the averages
   from the census blocks here.

3. Single monitors that the page names, each for a kind of place where the estimates are far from the measurements.

finish.py writes these numbers into the file of the page, and a test makes sure that the page quotes them.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

LEAST = 100          # a year counts for the range of yearly correlations when it has at least this many sites
NAMES = {"Alabama": "01", "Arizona": "04", "Arkansas": "05", "California": "06", "Colorado": "08", "Connecticut": "09", "Delaware": "10", "District of Columbia": "11", "Florida": "12", "Georgia": "13",
         "Idaho": "16", "Illinois": "17", "Indiana": "18", "Iowa": "19", "Kansas": "20", "Kentucky": "21", "Louisiana": "22", "Maine": "23", "Maryland": "24", "Massachusetts": "25", "Michigan": "26",
         "Minnesota": "27", "Mississippi": "28", "Missouri": "29", "Montana": "30", "Nebraska": "31", "Nevada": "32", "New Hampshire": "33", "New Jersey": "34", "New Mexico": "35", "New York": "36",
         "North Carolina": "37", "North Dakota": "38", "Ohio": "39", "Oklahoma": "40", "Oregon": "41", "Pennsylvania": "42", "Rhode Island": "44", "South Carolina": "45", "South Dakota": "46",
         "Tennessee": "47", "Texas": "48", "Utah": "49", "Vermont": "50", "Virginia": "51", "Washington": "53", "West Virginia": "54", "Wisconsin": "55", "Wyoming": "56"}
# Monitors that the page names, by their site numbers in EPA's Air Quality System. The first three stand for local sources that the
# estimates miss: wood smoke under winter inversions, wood smoke in a mountain valley, and volcanic smog. The last two lie near large fires.
LOCAL = {"Fairbanks, Alaska": "020900010", "Oakridge, Oregon": "410392013", "Kona coast of Hawaii": "150011012"}
FIRES = {"Willits, California": ("060452002", 2020), "Mammoth Lakes, California": ("060510001", 2020)}


def monitors(source, first):
    m = pd.read_csv(Path(source) / "monitors.csv", dtype={"site": str})
    early = m[(m.year < first) & m.site.str[:2].isin(set(NAMES.values()) | {"02", "15"})].dropna(subset=["grid"])
    m = m[m.site.str[:2].isin(set(NAMES.values()) | {"02", "15"}) & (m.year >= first)].dropna(subset=["grid"])          # the 50 states and DC
    d = m.grid - m.monitor
    r = lambda g: float(np.corrcoef(g.monitor, g.grid)[0, 1])
    yearly = m.groupby("year").filter(lambda g: len(g) >= LEAST).groupby("year").apply(r)
    late = m[m.year >= m.year.max() - 9]
    part = lambda rows: {"rows": int(rows.sum()), "difference": round(float(d[rows].mean()), 2)}
    return {"rows": len(m), "sites": int(m.site.nunique()), "first": int(m.year.min()), "last": int(m.year.max()), "r": round(r(m), 2), "difference": round(float(d.mean()), 2), "typical": round(float(d.abs().median()), 2),
            "within1": round(float((d.abs() <= 1).mean() * 100)), "within2": round(float((d.abs() <= 2).mean() * 100)), "slope": round(float(np.polyfit(m.monitor, m.grid, 1)[0]), 2),
            "r_lowest": round(float(yearly.min()), 2), "r_highest": round(float(yearly.max()), 2), "r_late": round(r(late), 2), "late": int(late.year.min()),
            "clean": {"below": 5, **part(m.monitor < 5)}, "dirty": {"from": 15, **part(m.monitor >= 15)},
            "years": {int(y): [int(len(g)), round(float((g.grid - g.monitor).mean()), 2)] for y, g in pd.concat([early, m]).groupby("year")}}


def states(source, first):
    source = Path(source)
    a = pd.read_csv(source / "states-by-the-authors.csv")
    a = pd.DataFrame({"fips": a["Region"].map(NAMES), "year": a["Year"], "theirs": a["Population-Weighted PM2.5 [ug/m3]"]}).dropna()
    # how the first year of the record stands beside the three years after it, in the state where it differs most
    w = a.pivot(index="fips", columns="year", values="theirs")
    odd = (w[w.columns.min()] / w[[w.columns.min() + k for k in (1, 2, 3)]].mean(axis=1) - 1) * 100
    before = {"year": int(w.columns.min()), "state": next(k for k, v in NAMES.items() if v == odd.abs().idxmax()), "percent": round(float(odd[odd.abs().idxmax()]))}
    a = a[a.year >= first]
    rows = []
    for census in (2000, 2010, 2020):
        z = np.load(source / f"pm-state-{census}.npz")
        for j, y in enumerate(z["years"]):
            if census == (2000 if y < 2005 else 2010 if y < 2015 else 2020):          # the census closest to the year
                rows += [(str(s), int(y), float(z["year"][i, j])) for i, s in enumerate(z["ids"])]
    d = a.merge(pd.DataFrame(rows, columns=["fips", "year", "mine"]), on=["fips", "year"])
    gap = (d.mine - d.theirs).abs()
    return {"rows": len(d), "states": int(d.fips.nunique()), "typical": round(float(gap.mean()), 2), "largest": round(float(gap.max()), 2), "r": round(float(np.corrcoef(d.mine, d.theirs)[0, 1]), 4), "before": before}


def named(source, first):
    m = pd.read_csv(Path(source) / "monitors.csv", dtype={"site": str})
    m = m[m.year >= first].dropna(subset=["grid"])
    one = lambda v: round(float(v), 1)
    local = {name: {"years": int(len(g)), "monitor": one(g.monitor.mean()), "estimate": one(g.grid.mean())} for name, site in LOCAL.items() for g in [m[m.site == site]]}
    fires = {name: {"year": year, "monitor": one(g.monitor.iloc[0]), "estimate": one(g.grid.iloc[0])} for name, (site, year) in FIRES.items() for g in [m[(m.site == site) & (m.year == year)]]}
    return {"local": local, "fires": fires}


def checks(source, first=2000):
    return {"monitors": monitors(source, first), "states": states(source, first), "sites": named(source, first)}


if __name__ == "__main__":
    print(json.dumps(checks(sys.argv[1], *(int(a) for a in sys.argv[2:3]))))
