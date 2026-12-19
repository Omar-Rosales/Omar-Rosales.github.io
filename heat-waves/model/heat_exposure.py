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
import re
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
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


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


def _day(text, day_first):
    """One date in any of the usual ways, or nothing. 3/4/2015 is March 4, unless day_first says otherwise."""
    text = re.sub(r"[T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*([ap]m|z)?$", "", str(text).strip(), flags=re.I)
    century = lambda y: int(y) if len(y) == 4 else int(y) + (1900 if int(y) > 50 else 2000)
    if m := re.fullmatch(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|((?:19|20)\d{2})(\d{2})(\d{2})(?:\.0+)?", text):
        y, month, d = (int(v) for v in m.groups() if v)
    elif m := re.fullmatch(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})", text):
        y, month, d = century(m[3]), int(m[2 if day_first else 1]), int(m[1 if day_first else 2])
    elif (m := re.fullmatch(r"(\d{1,2})[- ]?([a-z]{3})[a-z]*\.?,?[- ]?(\d{4}|\d{2})", text, re.I)) and m[2].lower() in MONTHS:
        y, month, d = century(m[3]), MONTHS.index(m[2].lower()) + 1, int(m[1])
    elif (m := re.fullmatch(r"([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})", text, re.I)) and m[1].lower() in MONTHS:
        y, month, d = int(m[3]), MONTHS.index(m[1].lower()) + 1, int(m[2])
    elif re.fullmatch(r"\d{5}(\.0+)?", text) and 28000 < float(text) < 48000:              # the day numbers of Excel
        return pd.Timestamp("1899-12-30") + pd.Timedelta(days=int(float(text)))
    else:
        return pd.NaT
    try:
        return pd.Timestamp(y, month, d)
    except ValueError:
        return pd.NaT


def _dates(*columns):
    """The days of one or more columns. The month comes first, as in 7/4/2015, unless more of the dates make sense the other way around."""
    read, day_first = {}, False
    for k, column in enumerate(columns):
        seen = column.dropna().unique()
        if not pd.api.types.is_datetime64_any_dtype(column) and not all(hasattr(v, "year") for v in seen):
            read[k] = [column.map({v: _day(v, first) for v in seen}) for first in (False, True)]
            lost = [(r.isna() & column.notna()).sum() for r in read[k]]
            day_first |= bool(lost[0] > .02 * column.notna().sum() and lost[1] < lost[0])
    out = [pd.to_datetime(read[k][day_first] if k in read else column) for k, column in enumerate(columns)]
    return [(c.dt.tz_localize(None) if c.dt.tz is not None else c).dt.normalize() for c in out]


def add_heat(table, place, start, end=None, before=0, zip_codes=False, level=5, shortest=2, source=SITE):
    """Gives the table back with the heat of every row.

    place      column with county codes (FIPS), or with ZIP codes when zip_codes=True
    start, end columns with the first and last day. Without `end`, the period is `start` and the `before` days before it.
    level      a hot day is among the hottest 5 or 10 percent of summer days
    shortest   the fewest hot days in a row that make a heat wave

    Dates can look like 2015-07-04, 7/4/2015 or 04JUL2015. The month comes first, unless more of the dates make sense the other
    way around. A new column that your table already has gets a 2 at the end of its name.
    """
    data = source if isinstance(source, HeatData) else HeatData(source)
    as_it_came, table = table.index, table.reset_index(drop=True)
    code = table[place].astype("string").str.strip().str.replace(r"\.0+$|-\d{4}$", "", regex=True).str.zfill(5)
    code = code.map(data.zips()) if zip_codes else code.replace(CHANGED)
    a, b = _dates(table[start], table[start if end is None else end])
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
    new = {"county_fips": code.where(code.isin(data.counties.index)), "county_name": code.map(names), **out.round(1), "heat_note": note}
    for c in new:
        name, k = c, 2
        while name in table:
            name, k = f"{c}_{k}", k + 1
        table[name] = new[c]
    return table.set_axis(as_it_came)
