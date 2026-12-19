"""Adds the area deprivation index to a table of places and years, with the same numbers as omar-rosales.github.io/deprivation-index

    import pandas as pd
    from deprivation import add_deprivation

    cases = pd.read_csv("cases.csv", dtype={"tract": str})
    cases = add_deprivation(cases, place="tract", year="year")

Your table stays on your computer. Only the files of the years in it are downloaded. For a computer without internet,
download the folder deprivation-index/data once and pass its path as `source`.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import json
import re
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import pandas as pd

SITE = "https://omar-rosales.github.io/deprivation-index/data"
DIGITS = {"county": 5, "tract": 11, "block_group": 12}
LEVEL = {4: "county", 5: "county", 10: "tract", 11: "tract", 12: "block_group", 14: "block_group", 15: "block_group"}
STATES = set("01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56 72".split())
NONE, EMPTY = 255, 254                           # not in this release, and without an index because nobody lives there
GROUPS = [f"readi_{where}_{what}" for where in ("us", "state") for what in ("rank", "quartile", "quintile", "decile")]


class DeprivationData:
    def __init__(self, source=SITE):
        self.source = str(source).rstrip("/")
        self.kept = {}
        self.book = json.loads(self.read("index.json"))
        self.census = {int(y): c for y, c in self.book["census"].items()}

    def read(self, name):
        if "://" not in self.source:
            return (Path(self.source) / name).read_bytes()
        with urlopen(f"{self.source}/{name}", timeout=120) as answer:
            return answer.read()

    def areas(self, level, census):
        """Every code of one level in one census, with its place in the files of the releases"""
        name = f"areas/{level}-{census}.gz"
        if name not in self.kept:
            self.kept[name] = pd.Index(gzip.decompress(self.read(name)).decode().split("\n"))
        return self.kept[name]

    def release(self, level, year):
        """The columns of one release, in the order of `areas`"""
        raw = gzip.decompress(self.read(f"ranks/{level}-{year}.gz"))
        n = len(raw) // 6
        out = {"readi_score": np.frombuffer(raw, "<i2", n, 4 * n) / 1000}
        for i, where in enumerate(("us", "state")):
            rank, code = np.frombuffer(raw, "u1", n, 2 * i * n), np.frombuffer(raw, "u1", n, (2 * i + 1) * n)
            out[f"readi_{where}_rank"] = np.where(rank < EMPTY, rank, np.nan)
            # The twentieth of the country or the state, and 20 more for each kind of group that a small state does not have
            for lost, (group, wide) in enumerate((("decile", 2), ("quintile", 4), ("quartile", 5))):
                out[f"readi_{where}_{group}"] = np.where((code < EMPTY) & (code // 20 <= lost), code % 20 // wide + 1, np.nan)
        return np.frombuffer(raw, "u1", n), out


def digits(text):
    """The digits of a Census code. It also reads 1400000US08031004107 and the G0800310004107 of NHGIS."""
    text = re.sub(r"\.0+$", "", str(text).strip())
    if re.fullmatch(r"\d(\.\d+)?[eE]\+?\d+", text):
        return "damaged"
    if m := re.search(r"US(\d+)$", text, re.I):
        return m[1]
    if m := re.fullmatch(r"G(\d{2})0(\d{3})0?(\d{4}|\d{6})?(\d)?", text, re.I):
        return m[1] + m[2] + (m[3].ljust(6, "0") if m[3] else "") + (m[4] or "")
    text = re.sub(r"[\s.-]", "", text)
    return text if text.isdecimal() else ""


def clean(codes):
    """The kind of area that a column holds, and its codes in full. Codes that begin with a zero may have lost it."""
    found = {c: digits(c) for c in codes.dropna().unique()}
    real = [d for d in found.values() if d and d != "damaged"]
    longest = max(map(len, real), default=0)
    level = LEVEL.get(longest)
    if level is None:
        raise ValueError("These are not Census codes. A census tract has 11 digits, a block group 12 and a county 5.")
    if longest == 11 and sum(d[:2] in STATES for d in real) < len(real) / 2:
        level, longest = "block_group", 12
    full = {4: 5, 10: 11, 14: 15}.get(longest, longest)
    whole = lambda d: d.zfill(full)[:DIGITS[level]] if len(d) in (full, full - 1) else ""
    return level, codes.map({c: d if d == "damaged" else whole(d) for c, d in found.items()}).fillna("")


def add_deprivation(table, place, year=None, rule="around", release=None, census=None, source=SITE):
    """Gives the table back with the index of every row: the rank from 0 to 100, the quartile, the quintile and the decile, in
    the country and in the state. A higher number always means more deprived.

    place    column with the codes of census tracts, block groups or counties
    year     column with a year or a date. Without it, every row gets the same release.
    rule     "around" takes the five years around the year of the row, and "ending" the five that end with it. Where the code
             is not in those years, the nearest ones that have it are used, and readi_note says so.
    release  the last year of one release for all rows, such as 2022 for 2018 to 2022
    census   the census that the codes come from: 2000, 2010 or 2020. Without it, the one that has the most of them.
    """
    if (year is None) == (release is None):
        raise ValueError("Give either year, the name of a column, or release, the last year of five")
    if rule not in ("around", "ending"):
        raise ValueError('rule is "around" or "ending"')
    data = source if isinstance(source, DeprivationData) else DeprivationData(source)
    rows_as_they_came, table = table.index, table.reset_index(drop=True)
    level, code = clean(table[place])
    releases = data.book["levels"][level]
    if release is not None:
        if release not in data.book["releases"]:
            raise ValueError(f"There are releases from {releases[0]} to {releases[-1]}. They are named by their last year.")
        wanted = pd.Series(float(release), table.index)
    else:
        when = table[year]
        when = when.dt.year if pd.api.types.is_datetime64_any_dtype(when) else when if pd.api.types.is_numeric_dtype(when) else when.map(year_of)
        when = when.astype("Float64").astype(float).where(lambda y: (y >= 1900) & (y <= 2100))
        wanted = when + (2 if rule == "around" else 0)
    note = pd.Series("", table.index)
    note[wanted.isna()] = "year not found"
    note[code.str.startswith("72")] = "Puerto Rico is not ranked"
    note[code == ""] = "code not found"
    note[code == "damaged"] = "code damaged by a spreadsheet"
    good = note == ""
    if level != "county":                        # the codes of tracts and block groups change with every census
        sets = sorted({data.census[y] for y in releases})
        if census is None:
            seen = code[good].drop_duplicates()
            census = max(sets, key=lambda c: (seen.isin(data.areas(level, c)).mean(), c)) if len(seen) else sets[-1]
        releases = [y for y in releases if data.census[y] == census]
    out = pd.DataFrame({**dict.fromkeys(GROUPS, np.nan), "readi_score": np.nan, "readi_years": ""}, table.index)
    tables = {}
    for want in wanted[good].unique():
        left = table.index[good & (wanted == want)]
        for n, y in enumerate(sorted(releases, key=lambda r: (abs(r - want), r))):
            if not len(left):
                break
            if y not in tables:
                tables[y] = data.release(level, y)
            rank, columns = tables[y]
            at = data.areas(level, data.census[y]).get_indexer(code[left])
            here = (at >= 0) & (rank[at] != NONE)
            rows, at, left = left[here], at[here], left[~here]
            lived = rank[at] != EMPTY
            out.loc[rows, "readi_years"] = f"{y - 4}-{y}"
            note[rows[~lived]] = "nobody lives there"
            rows, at = rows[lived], at[lived]
            for name, values in columns.items():
                out.loc[rows, name] = values[at]
            if n or y != want:
                note[rows] = "nearest years with this code"
        note[left] = "code not found"
    return table.assign(**out.astype({c: "Int64" for c in GROUPS}), readi_note=note).set_axis(rows_as_they_came)


def year_of(text):
    """The year in 2015, 2015-03-01, 3/1/2015, 20150301 or 3/1/15"""
    text = re.sub(r"\.0+$", "", str(text).strip())
    for pattern in (r"^(\d{4})$", r"^(\d{4})[-/.]\d", r"[-/. ,A-Za-z](\d{4})$", r"^(\d{4})\d{4}$", r"\b((?:19|20)\d{2})\b"):
        if m := re.search(pattern, text):
            return float(m[1])
    if m := re.fullmatch(r"\d{1,2}[-/]\d{1,2}[-/](\d{2})", text):
        return int(m[1]) + (1900.0 if int(m[1]) > 50 else 2000.0)
    return np.nan
