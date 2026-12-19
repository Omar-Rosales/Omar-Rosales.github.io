"""Adds wildfire smoke to a table with places and dates, with the same numbers as the smoke day finder.

    import pandas as pd
    from smoke_days import add_smoke

    visits = pd.read_csv("visits.csv", dtype={"tract": str})
    visits = add_smoke(visits, place="tract", date="admission_date", window=(0, 2))

Every row gets the densest smoke on its date (0 none, 1 light, 2 medium, 3 heavy) and the number of smoke days in the window.
The smoke comes from NOAA's Hazard Mapping System. How it was made: https://omar-rosales.github.io/smoke-days/
Please cite: Rosales O. Smoke day finder. 2026. https://omar-rosales.github.io/smoke-days/

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import json
import re
import time
import warnings
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd

SITE = "https://omar-rosales.github.io/"
# Counties that changed, each with the county of 2020 that holds the same people
COUNTIES = {"12025": "12086", "30113": "30031", "46113": "46102", "51515": "51019", "51560": "51005", "51780": "51083", "02261": "02063", "02270": "02158",
            "09110": "09003", "09120": "09001", "09130": "09007", "09140": "09009", "09150": "09015", "09160": "09005", "09170": "09009", "09180": "09011", "09190": "09001"}
# Tracts that got another code after 2010, each with the one that it had in that census. The American Community Survey uses the new ones.
RENAMED = {"02158000100": "02270000100", "04019002704": "04019002701", "04019002906": "04019002903", "04019004118": "04019410501", "04019004121": "04019410502",
           "04019004125": "04019410503", "04019005200": "04019470400", "04019005300": "04019470500", "06037137000": "06037930401", "36053030101": "36053940101",
           "36053030102": "36053940102", "36053030103": "36053940103", "36053030200": "36053940200", "36053030300": "36053940300", "36053030401": "36053940401",
           "36053030402": "36053940700", "36053030403": "36053940403", "36053030600": "36053940600", "36065024700": "36065940100", "36065024800": "36065940000",
           "36065024900": "36065940200", "46102940500": "46113940500", "46102940800": "46113940800", "46102940900": "46113940900", "51019050100": "51515050100"}
LEVEL = {4: "county", 5: "county", 10: "tract", 11: "tract", 12: "block_group", 14: "block_group", 15: "block_group"}
STATES = set("01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56 72".split())
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
_kept = {}


def _get(name, source=SITE):
    """One file of the website, or of a copy of it in a folder, unpacked"""
    key = str(source), name
    if key not in _kept:
        if str(source).startswith("http"):
            for k in range(4):
                try:
                    with urlopen(Request(str(source).rstrip("/") + "/" + name, headers={"User-Agent": "Python, omar-rosales.github.io"}), timeout=120) as answer:
                        raw = answer.read()
                    break
                except (HTTPError, URLError, TimeoutError) as error:
                    if isinstance(error, HTTPError) and error.code == 404 or k == 3:
                        raise
                    time.sleep(2 ** k)
        else:
            raw = (Path(source) / name).read_bytes()
        _kept[key] = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
    return _kept[key]


def _pack(name, source):
    """A table of places and years: its codes and {layer: (first year, places x years)}"""
    raw = _get(name, source)
    cut = raw.index(b"\n")
    head, at, layers = json.loads(raw[:cut]), cut + 1, {}
    ids = [head["start"] + i for i in head["ids"].split(" ")]
    for layer in head["layers"]:
        kind, none = ("<u2", 65535) if layer["bytes"] == 2 else ("u1", 255)
        n = len(ids) * layer["count"]
        v = np.frombuffer(raw, kind, n, at).reshape(len(ids), -1).astype(float)
        at += n * layer["bytes"]
        v[v == none] = np.nan
        layers[layer["key"]] = layer["first"], v / layer["scale"]
    return pd.Index(ids), layers, head


def _areas(census, source):
    return pd.Index(_get(f"deprivation-index/data/areas/tract-{census}.gz", source).decode().split("\n"))


def _digits(text):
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


def _five(text):
    """The five digits of a county or a ZIP code. It also reads 80045-1234, 0500000US08031, 860Z200US80045 and the G0800310 of NHGIS."""
    text = re.sub(r"^\w*US(?=\d{5}$)", "", str(text).strip(), flags=re.I)
    text = re.sub(r"^G(\d\d)0(\d{3})0$", r"\1\2", text, flags=re.I)
    m = re.fullmatch(r"(\d{3,5})(\.0+)?|(\d{5})-\d{4}", text)
    return (m[1] or m[3]).zfill(5) if m else ""


def _codes(column, kind, source):
    """The kind of area that a column holds, its codes in full, and why some of them cannot be used. A block group gets the code of its
    tract. The digits say what the codes are, and the title only tells a county from a ZIP code. Codes that begin with a zero may
    have lost it in a spreadsheet, so the longest ones decide."""
    if kind not in (None, "tract", "block_group", "county", "zip"):
        raise ValueError('kind is "tract", "block_group", "county" or "zip"')
    found = {c: _digits(c) for c in column.dropna().unique()}
    real = [d for d in found.values() if d and d != "damaged"]
    longest = max(map(len, real), default=0)
    level = LEVEL.get(longest)
    if longest == 11 and sum(d[:2] in STATES for d in real) < len(real) / 2:
        level, longest = "block_group", 12           # eleven digits that only make sense as block groups without their zero
    if kind is None and len(found):
        five = [z for z in map(_five, found) if z]
        starts = lambda pattern: any(re.match(pattern, str(c).strip(), re.I) for c in found)
        if level in ("tract", "block_group"):
            kind = level
        elif len(five) < .6 * len(found):
            raise ValueError(f"The column {column.name} does not hold codes of census tracts, block groups, counties or ZIP codes")
        elif starts(r"86\w*US"):
            kind = "zip"
        elif starts(r"050\w*US|G\d{7}$"):
            kind = "county"
        elif re.search(r"zip|zcta|postal", str(column.name), re.I):
            kind = "zip"
        elif re.search(r"fips|county|cnty|geo_? ?id", str(column.name), re.I):
            kind = "county"
        else:                                        # without a title that says it, nearly every one has to be a county
            known = {*json.loads(_get("places/data/counties.gz", source))["ids"], *COUNTIES}
            kind = "county" if sum(z in known for z in five) >= .97 * len(found) else "zip"
    kind = kind or "tract"
    if kind == "zip":
        codes = column.map({c: _five(c) for c in found})
    else:
        full = 5 if kind == "county" else 15 if longest > 12 else 12 if kind == "block_group" else 11
        whole = lambda d: d.zfill(full)[:11] if len(d) in (full, full - 1) else ""
        codes = column.map({c: d if d == "damaged" else whole(d) for c, d in found.items()})
    codes = codes.astype("string").fillna("")
    note = pd.Series("", column.index)
    note[codes == ""] = "code not found"
    note[codes == "damaged"] = "code damaged by a spreadsheet"
    if kind != "zip":
        note[codes.str.startswith("72")] = "Puerto Rico is not included"
    codes = codes.where(note == "")
    return kind, codes.replace(COUNTIES) if kind == "county" else codes, note


def _census(codes, census, source):
    """The census that knows most of the tracts"""
    if census:
        return int(census)
    seen = pd.Index(codes.dropna().unique())
    return max((2020, 2010, 2000), key=lambda c: (seen.isin(_areas(c, source)).mean() if len(seen) else 0, c))


def _names_of(census, codes, source):
    """Codes that came after their census, as the census had them. Connecticut has had planning regions instead of counties since
    2022, and its tracts kept their last six digits."""
    if census == 2010:
        return codes.replace(RENAMED)
    new = codes.str.startswith("091").fillna(False)
    if census == 2020 and new.any():
        now = _areas(2020, source)
        now = now[now.str.startswith("090")]
        codes = codes.where(~new, codes.str[5:].map(dict(zip(now.str[5:], now))).fillna(codes))
    return codes


def _year(text):
    """The year in 2015, 2015-03-01, 3/1/2015, 20150301 or 3/1/15"""
    text = re.sub(r"\.0+$", "", str(text).strip())
    for pattern in (r"^(\d{4})$", r"^(\d{4})[-/.]\d", r"[-/. ,A-Za-z](\d{4})$", r"^(\d{4})\d{4}$", r"\b((?:19|20)\d{2})\b"):
        if m := re.search(pattern, text):
            return float(m[1]) if 1900 <= int(m[1]) <= 2100 else np.nan
    if m := re.fullmatch(r"\d{1,2}[-/]\d{1,2}[-/](\d{2})", text):
        return int(m[1]) + (1900.0 if int(m[1]) > 50 else 2000.0)
    return np.nan


def _years(column):
    if pd.api.types.is_datetime64_any_dtype(column):
        return column.dt.year.astype(float)
    return column.map({v: _year(v) for v in column.dropna().unique()}).astype(float)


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


def _tracts_2020(codes, kind, census, source):
    """The tract of the 2020 census for every code: the same one, or the one where most of its people live now"""
    if kind == "zip":
        z = json.loads(_get("places/data/zips.gz", source))
        return codes.map(dict(zip((f"{n:05d}" for n in np.cumsum(z["zip"])), z["tract"])))
    census, now = _census(codes, census, source), _areas(2020, source)
    codes = _names_of(census, codes, source)
    if census == 2020:
        return codes.where(codes.isin(now))
    to = np.array(json.loads(_get(f"places/data/to-2020-from-{census}.gz", source)))
    old = _areas(census, source)
    return codes.map(dict(zip(old[to >= 0], now[to[to >= 0]])))


def _numbers(column):
    """The numbers of a column, also from text such as 1,234. Anything else, such as <16 or *, is missing."""
    if pd.api.types.is_numeric_dtype(column):
        return column.astype(float)
    text = column.astype("string").str.strip().str.replace(r"^\$|%$", "", regex=True).str.replace(r",(?=\d{3}(\D|$))", "", regex=True).str.strip()
    good = text.str.fullmatch(r"[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?").fillna(False)
    return pd.to_numeric(text.where(good), errors="coerce").astype(float)


def _free(df, names):
    """The new column names, with a number where the table already has one like it"""
    out = {}
    for n in names:
        name, k = n, 2
        while name in df.columns or name in out.values():
            name, k = f"{n}_{k}", k + 1
        out[n] = name
    return out


COLUMNS = ["smoke_level", "smoke_days", "heavy_smoke_days", "any_smoke_days", "smoke_from", "smoke_to", "smoke_days_known", "smoke_note"]
PAGE = "smoke-days/data/"


def add_smoke(df, place, date, window=(0, 0), kind=None, census=None, source=SITE):
    """Returns the table with eight new columns.

    place    the column with the codes: census tracts of 2000, 2010 or 2020, block groups, counties or ZIP codes
    date     the column with the dates, such as 2015-07-04, 7/4/2015 or 04JUL2015. The month comes first, unless more of the dates
             make sense the other way around
    window   how many days before the date the window ends and begins. (0, 0) is the day itself, (0, 2) that day and the
             2 days before, and (1, 30) the 30 days before it
    kind     "tract", "block_group", "county" or "zip". It is worked out from the codes if you leave it out
    census   2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source   a folder with a copy of the website's files, for computers without internet
    """
    after, before = window
    if not 0 <= after <= before:
        raise ValueError("The window is (days before the date it ends, days before the date it begins), such as (1, 30)")
    book = json.loads(_get(PAGE + "index.json", source))
    first, last = pd.Timestamp(book["first"], 1, 1), pd.Timestamp(book["through"])
    as_it_came, df = df.index, df.reset_index(drop=True)
    kind, codes, note = _codes(df[place], kind, source)
    days = _dates(df[date])[0]
    ids = codes if kind == "county" else _tracts_2020(codes, kind, census, source)
    where = pd.Series("counties", ids.index) if kind == "county" else ids.str[:2]
    out = pd.DataFrame({c: pd.Series(pd.NA, df.index, "Int64") for c in COLUMNS[:4] + COLUMNS[6:7]}, columns=COLUMNS)
    out["smoke_from"], out["smoke_to"], out["smoke_note"] = None, None, note
    start, end = days - pd.Timedelta(before, "D"), days - pd.Timedelta(after, "D")
    out.loc[days.isna() & (out.smoke_note == ""), "smoke_note"] = "date not found"
    out.loc[ids.isna() & (out.smoke_note == ""), "smoke_note"] = "code not found"
    out.loc[((start < first) | (days > last)) & (out.smoke_note == ""), "smoke_note"] = "no data for these years"
    for area, rows in out.index[out.smoke_note == ""].groupby(where[out.smoke_note == ""]).items():
        names = _pack(PAGE + ("counties.gz" if kind == "county" else f"tracts/2020/{area}.gz"), source)[0]
        at = names.get_indexer(ids[rows])
        out.loc[rows[at < 0], "smoke_note"] = "code not found"
        rows, at = rows[at >= 0], at[at >= 0]
        if not len(rows):
            continue
        years = range(start[rows].min().year, max(end[rows].max(), days[rows].max()).year + 1)
        smoke = np.concatenate([np.frombuffer(_get(f"{PAGE}days/{area}/{y}.gz", source), np.uint8).reshape(len(names), -1) for y in years], 1)
        zero = pd.Timestamp(years[0], 1, 1)
        place_of = lambda d: (d[rows] - zero).dt.days.to_numpy()
        a, b, now = place_of(start), place_of(end), place_of(days)
        total = {"smoke_days": (smoke == 2) | (smoke == 3), "heavy_smoke_days": smoke == 3, "any_smoke_days": (smoke > 0) & (smoke < 5), "smoke_days_known": smoke < 5}
        for name, yes in total.items():
            run = np.zeros((smoke.shape[0], smoke.shape[1] + 1), np.int32)
            np.cumsum(yes, 1, out=run[:, 1:])
            out.loc[rows, name] = run[at, np.minimum(b + 1, smoke.shape[1])] - run[at, a]
        level = smoke[at, np.minimum(now, smoke.shape[1] - 1)]
        out.loc[rows, "smoke_level"] = pd.array(np.where(level < 4, level, 0), "Int64").astype("Int64")
        out.loc[rows[level > 3], "smoke_level"] = pd.NA
        out.loc[rows, "smoke_from"], out.loc[rows, "smoke_to"] = start[rows].dt.strftime("%Y-%m-%d"), end[rows].dt.strftime("%Y-%m-%d")
    return df.join(out.rename(columns=_free(df, COLUMNS))).set_axis(as_it_came)
