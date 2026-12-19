"""Adds heat to a table of places and dates, with the same numbers as omar-rosales.github.io/heat-waves

    import pandas as pd
    from heat_exposure import add_heat

    births = pd.read_csv("births.csv", dtype={"county": str})
    births = add_heat(births, place="county", start="conception", end="birth")

Your table stays on your computer. Only the heat files of the states and years in it are downloaded. For a computer
without internet, download the folder heat-waves/data once and pass its path as `source`.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import json
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import pandas as pd

SITE = "https://omar-rosales.github.io/heat-waves/data"
SUMMER = 153                                     # May 1 to September 30
HOT, NIGHT = {5: 1, 10: 2}, {5: 4, 10: 8}        # the marks that each summer day carries
# Codes that changed, each with the county of 2020 that holds the same people. The last nine are Connecticut's planning
# regions, which get the old county where most of their people live.
CHANGED = {"12025": "12086", "30113": "30031", "46113": "46102", "51515": "51019", "51560": "51005", "51780": "51083", "09110": "09003", "09120": "09001",
           "09130": "09007", "09140": "09009", "09150": "09015", "09160": "09005", "09170": "09009", "09180": "09011", "09190": "09001"}


class HeatData:
    def __init__(self, source=SITE):
        self.source = str(source).rstrip("/")
        book, now = json.loads(self.read("index.json")), json.loads(self.read("now.json"))
        self.states, self.first = book["states"], book["first"]
        self.through = pd.Timestamp(now["through"]) if now["year"] > book["last"] else pd.Timestamp(book["last"], 12, 31)
        self.counties = pd.DataFrame([c[:4] for c in book["counties"]], columns=["fips", "name", "state", "people"]).set_index("fips")
        self.number = {f: i for i, f in enumerate(self.counties.index)}

    def read(self, name):
        if "://" not in self.source:
            return (Path(self.source) / name).read_bytes()
        with urlopen(f"{self.source}/{name}", timeout=120) as answer:
            return answer.read()

    def zips(self):
        """The county where most people of each ZIP code live"""
        z = json.loads(self.read("zips.json"))
        return dict(zip((f"{v:05d}" for v in np.cumsum(z["zip"])), self.counties.index[np.cumsum(z["county"])]))

    def days(self, state, year):
        """Heat index and nightly low in °F for every day of a year, and the marks of its summer days. One row for each county."""
        chain = self.states[state]
        raw = np.frombuffer(gzip.decompress(self.read(f"days/{year}/{state}.gz")), "u1")
        n = len(chain["order"])
        d = (len(raw) // n - SUMMER) // 2
        out = np.zeros((2, n, d), "u1")
        for part in range(2):
            rows = raw[part * n * d:(part + 1) * n * d].reshape(n, d)
            for row, c, p in zip(rows, chain["order"], (chain["parent"][c] for c in chain["order"])):
                out[part, c] = np.cumsum(row, dtype="u1") if p < 0 else row + out[part, p]
        return out[0] / 2 + 10, out[1] / 2 - 28, raw[2 * n * d:].reshape(n, SUMMER)


def heat_waves(hot, shortest=2):
    """First and last day of every run of at least `shortest` hot days"""
    edge = np.flatnonzero(np.diff(np.r_[0, hot.astype("i1"), 0]))
    first, last = edge[::2], edge[1::2] - 1
    keep = last - first + 1 >= shortest
    return first[keep], last[keep]


def add_heat(table, place, start, end=None, before=0, zip_codes=False, level=5, shortest=2, source=SITE):
    """Gives the table back with the heat of every row.

    place      column with county codes (FIPS), or with ZIP codes when zip_codes=True
    start, end columns with the first and last day. Without `end`, the period is `start` and the `before` days before it.
    level      a hot day is among the hottest 5 or 10 percent of summer days
    shortest   the fewest hot days in a row that make a heat wave
    """
    data = source if isinstance(source, HeatData) else HeatData(source)
    code = table[place].astype("string").str.strip().str.replace(r"\.0+$|-\d{4}$", "", regex=True).str.zfill(5)
    code = code.map(data.zips()) if zip_codes else code.replace(CHANGED)
    a = pd.to_datetime(table[start]).dt.normalize()
    b = a if end is None else pd.to_datetime(table[end]).dt.normalize()
    if end is None:
        a = a - pd.Timedelta(days=before)
    note = pd.Series("", table.index)
    note[(a < pd.Timestamp(data.first, 1, 1)) | (b > data.through)] = "outside the years with data"
    note[b < a] = "ends before it starts"
    note[a.isna() | b.isna()] = "date not found"
    note[~code.isin(data.counties.index)] = "county not found"
    out = pd.DataFrame(index=table.index, columns=["days", "heat_index_mean", "heat_index_max", "night_low_mean", "hot_days", "hot_nights", "heat_waves",
                                                   "heat_wave_days", "longest_heat_wave", "days_90", "days_100"], dtype=float)
    rows = pd.DataFrame({"code": code, "a": a, "b": b})[note == ""]
    for state, group in rows.groupby(rows.code.map(data.counties.state)):
        y0, y1 = group.a.dt.year.min(), group.b.dt.year.max()
        wanted = {y for s, e in zip(group.a.dt.year, group.b.dt.year) for y in range(s, e + 1)}
        files = {y: data.days(state, y) for y in sorted(wanted)}
        zero = pd.Timestamp(y0, 1, 1)
        size = (pd.Timestamp(y1, 12, 31) - zero).days + 1
        for fips, mine in group.groupby("code"):
            k = data.number[fips] - data.states[state]["first"]
            heat, low, marks = np.full(size, np.nan), np.full(size, np.nan), np.zeros(size, "u1")
            for y, (h, l, m) in files.items():
                at, may = (pd.Timestamp(y, 1, 1) - zero).days, (pd.Timestamp(y, 5, 1) - zero).days
                heat[at:at + h.shape[1]], low[at:at + h.shape[1]], marks[may:may + SUMMER] = h[k], l[k], m[k]
            first, last = heat_waves(marks & HOT[level] > 0, shortest)
            for i, s, e in zip(mine.index, (mine.a - zero).dt.days, (mine.b - zero).dt.days + 1):
                h, m = heat[s:e], marks[s:e]
                inside = np.minimum(last, e - 1) - np.maximum(first, s) + 1
                inside = inside[inside > 0]
                out.loc[i] = (e - s, h.mean(), h.max(), low[s:e].mean(), (m & HOT[level] > 0).sum(), (m & NIGHT[level] > 0).sum(), len(inside),
                              inside.sum(), inside.max() if len(inside) else 0, (h >= 90).sum(), (h >= 100).sum())
    whole = [c for c in out if "mean" not in c and "max" not in c]
    out[whole] = out[whole].astype("Int64")
    names = data.counties.name + ", " + data.counties.state
    return table.assign(county_fips=code.where(code.isin(data.counties.index)), county_name=code.map(names), **out.round(1), heat_note=note)
