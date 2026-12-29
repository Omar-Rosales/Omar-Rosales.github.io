"""Adds cold to a table of places and dates, with the same numbers as omar-rosales.github.io/cold-waves

    import pandas as pd
    from cold_exposure import add_cold

    births = pd.read_csv("births.csv", dtype={"county": str})
    births = add_cold(births, place="county", start="conception", end="birth")

Your table stays on your computer. Only the files of the states and winters in it are downloaded. For a computer
without internet, download the folder cold-waves/data once and pass its path as `source`.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import json
import re
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import pandas as pd

SITE = "https://omar-rosales.github.io/cold-waves/data"
# The marks that each winter day carries. A winter runs from November 1 to March 31 and has the number of the year in which it ends.
COLD, NIGHT, FROST, ICE, ZERO = {5: 1, 10: 2}, {5: 4, 10: 8}, 16, 32, 64
# Codes that changed, each with the county of 2020 that holds the same people. The last nine are Connecticut's planning
# regions, which get the old county where most of their people live.
CHANGED = {"12025": "12086", "30113": "30031", "46113": "46102", "51515": "51019", "51560": "51005", "51780": "51083", "09110": "09003", "09120": "09001",
           "09130": "09007", "09140": "09009", "09150": "09015", "09160": "09005", "09170": "09009", "09180": "09011", "09190": "09001"}
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


def winter_of(day):
    """The winter that a day is in. From April to October it is the one that ended before the day."""
    return day.year + (day.month >= 11)


class ColdData:
    def __init__(self, source=SITE):
        self.source = str(source).rstrip("/")
        book, now = json.loads(self.read("index.json")), json.loads(self.read("now.json"))
        self.states, self.first, self.floor = book["states"], book["first"], book["floor"]
        open_winter = now["winter"] > book["last"]
        self.last = now["winter"] if open_winter else book["last"]
        # The last day that a period may end on: the last day with numbers while a winter runs, and otherwise the day before the next one starts
        self.until = pd.Timestamp(now["through"]) if open_winter else pd.Timestamp(book["last"], 10, 31)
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

    def days(self, state, winter):
        """Low and high in °F for every day of a winter so far, and the marks of each day. One row for each county."""
        chain = self.states[state]
        raw = np.frombuffer(gzip.decompress(self.read(f"days/{winter}/{state}.gz")), "u1")
        n = len(chain["order"])
        d = len(raw) // (3 * n)
        out = np.zeros((2, n, d), "u1")
        for part in range(2):
            rows = raw[part * n * d:(part + 1) * n * d].reshape(n, d)
            for row, c, p in zip(rows, chain["order"], (chain["parent"][c] for c in chain["order"])):
                out[part, c] = np.cumsum(row, dtype="u1") if p < 0 else row + out[part, p]
        return out[0].astype(int) + self.floor, out[1].astype(int) + self.floor, raw[2 * n * d:].reshape(n, d)


def cold_waves(cold, shortest=2):
    """First and last day of every run of at least `shortest` cold days"""
    edge = np.flatnonzero(np.diff(np.r_[0, cold.astype("i1"), 0]))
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
    """The days of one or more columns. The month comes first, as in 1/4/2015, unless more of the dates make sense the other way around."""
    read, day_first = {}, False
    for k, column in enumerate(columns):
        seen = column.dropna().unique()
        if not pd.api.types.is_datetime64_any_dtype(column) and not all(hasattr(v, "year") for v in seen):
            read[k] = [column.map({v: _day(v, first) for v in seen}) for first in (False, True)]
            lost = [(r.isna() & column.notna()).sum() for r in read[k]]
            day_first |= bool(lost[0] > .02 * column.notna().sum() and lost[1] < lost[0])
    out = [pd.to_datetime(read[k][day_first] if k in read else column) for k, column in enumerate(columns)]
    return [(c.dt.tz_localize(None) if c.dt.tz is not None else c).dt.normalize() for c in out]


def _county(code):
    """The county of a code: five digits are a county, and the code of a census tract or a block group starts with its county"""
    code = code.astype("string").str.strip().str.replace(r"\.0+$", "", regex=True)
    long = code.str.fullmatch(r"\d{10,12}").fillna(False)
    code = code.where(~long, code.str.zfill(11).where(code.str.len() < 12, code).str[:5])
    return code.str.replace(r"-\d{4}$", "", regex=True).str.zfill(5)


def add_cold(table, place, start, end=None, before=0, zip_codes=False, level=5, shortest=2, source=SITE):
    """Gives the table back with the cold of every row.

    place      column with the codes of counties, census tracts or block groups (FIPS), or with ZIP codes when zip_codes=True
    start, end columns with the first and last day. Without `end`, the period is `start` and the `before` days before it.
    level      a cold day is among the coldest 5 or 10 percent of winter days
    shortest   the fewest cold days in a row that make a cold wave

    Only the days from November to March count. Dates can look like 2015-01-04, 1/4/2015 or 04JAN2015. The month comes first,
    unless more of the dates make sense the other way around. A new column that your table already has gets a 2 at the end of its name.
    """
    data = source if isinstance(source, ColdData) else ColdData(source)
    as_it_came, table = table.index, table.reset_index(drop=True)
    code = _county(table[place])
    code = code.map(data.zips()) if zip_codes else code.replace(CHANGED)
    a, b = _dates(table[start], table[start if end is None else end])
    if end is None:
        a = a - pd.Timedelta(days=before)
    note = pd.Series("", table.index)
    note[(b - a).dt.days > 1830] = "longer than five years"
    note[(a < pd.Timestamp(data.first - 1, 11, 1)) | (b > data.until)] = "outside the years with data"
    note[b < a] = "ends before it starts"
    note[a.isna() | b.isna()] = "date not found"
    note[~code.isin(data.counties.index)] = "county not found"
    names = ["days", "winter_days", "temp_mean", "low_mean", "low_min", "cold_days", "cold_nights", "cold_waves", "cold_wave_days", "longest_cold_wave", "nights_32", "days_32", "nights_0"]
    out = pd.DataFrame(index=table.index, columns=names, dtype=float)
    rows = pd.DataFrame({"code": code, "a": a, "b": b})[note == ""]
    for state, group in rows.groupby(rows.code.map(data.counties.state)):
        wanted = set()
        for s, e in zip(group.a, group.b):
            wanted |= {w for w in range(winter_of(s), winter_of(e) + 1) if pd.Timestamp(w - 1, 11, 1) <= e and pd.Timestamp(w, 3, 31) >= s}
        files = {w: data.days(state, w) for w in sorted(wanted)}
        for fips, mine in group.groupby("code"):
            k = data.number[fips] - data.states[state]["first"]
            for i, s, e in zip(mine.index, mine.a, mine.b):
                found, lows, means = dict.fromkeys(names, 0), [], []
                found["days"] = (e - s).days + 1
                for w in range(winter_of(s), winter_of(e) + 1):
                    zero, last = pd.Timestamp(w - 1, 11, 1), pd.Timestamp(w, 3, 31)
                    first, final = max(0, (s - zero).days), min((last - zero).days, (e - zero).days)
                    if final < first:
                        continue
                    found["winter_days"] += final - first + 1
                    low, high, marks = (v[k] for v in files[w])
                    final = min(final, len(low) - 1)
                    part = slice(first, final + 1)
                    lows.append(low[part]); means.append((low[part] + high[part]) / 2)
                    m = marks[part]
                    for key, bit in (("cold_days", COLD[level]), ("cold_nights", NIGHT[level]), ("nights_32", FROST), ("days_32", ICE), ("nights_0", ZERO)):
                        found[key] += int((m & bit > 0).sum())
                    # A cold wave counts when any of its days falls in the period, and only those days are added up
                    p, q = cold_waves(marks & COLD[level] > 0, shortest)
                    inside = np.minimum(q, final) - np.maximum(p, first) + 1
                    inside = inside[inside > 0]
                    found["cold_waves"] += len(inside); found["cold_wave_days"] += int(inside.sum())
                    found["longest_cold_wave"] = max(found["longest_cold_wave"], int(inside.max()) if len(inside) else 0)
                known = sum(len(v) for v in lows)
                if known != found["winter_days"]:
                    note[i] = "outside the years with data"
                    continue
                if known:
                    lows, means = np.concatenate(lows), np.concatenate(means)
                    found |= {"temp_mean": means.mean(), "low_mean": lows.mean(), "low_min": lows.min()}
                else:
                    found |= {"temp_mean": np.nan, "low_mean": np.nan, "low_min": np.nan}
                    note[i] = "no days from November to March"
                out.loc[i] = found
    whole = [c for c in out if c not in ("temp_mean", "low_mean", "low_min")]
    out[whole] = out[whole].astype("Int64")
    full = data.counties.name + ", " + data.counties.state
    new = {"county_fips": code.where(code.isin(data.counties.index)), "county_name": code.map(full), **out.round(1), "cold_note": note}
    for c in new:
        name, k = c, 2
        while name in table:
            name, k = f"{c}_{k}", k + 1
        table[name] = new[c]
    return table.set_axis(as_it_came)
