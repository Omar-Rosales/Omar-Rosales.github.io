"""Adds the heat of census tracts to a table with places and dates, with the same numbers as the heat wave finder.

    import pandas as pd
    from heat_by_tract import add_heat

    births = pd.read_csv("births.csv", dtype={"tract": str})
    births = add_heat(births, place="tract", start="conception", end="birth")

The heat index comes from a grid of 1 km and covers May to September since 1980. Your table stays on your computer: only the heat
files of the counties in it are downloaded. How it was made: https://omar-rosales.github.io/heat-waves/tracts/
Please cite: Rosales O. Heat wave finder by census tract. 2026. https://omar-rosales.github.io/heat-waves/tracts/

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


COLUMNS = ["tract_2020", "days", "summer_days", "heat_index_mean", "heat_index_max", "night_low_mean", "hot_days", "hot_nights", "heat_waves",
           "heat_wave_days", "longest_heat_wave", "days_90", "days_100", "heat_note"]
PAGE = "heat-waves/tracts/data/"
SUMMER = 153                                          # May 1 to September 30
# The marks that a summer day carries: (hot day, hot night) for each rule and level
MARKS = {"fixed": {5: (1, 4), 10: (2, 8)}, "summer": {5: (16, 64), 10: (32, 128)}}


def _book(source):
    return json.loads(_get(PAGE + "index.json", source))


def _state(state, source):
    """The tracts of a state, and for each one its file of days"""
    s = json.loads(_get(f"{PAGE}tracts/{state}.gz", source))
    ids = pd.Index([state + i for i in s["ids"].split(" ")])
    k = pd.Series(range(len(ids))).groupby(ids.str[:5]).cumcount()
    return ids, pd.Series(ids.str[:5] + "-" + (k // _book(source)["size"]).astype(str).to_numpy(), ids)


def _days(name, source):
    """One file of days: its tracts, and heat index, low and marks as tracts x days"""
    raw = _get(f"{PAGE}days/{name}.gz", source)
    _kept.pop((str(source), f"{PAGE}days/{name}.gz"))  # a long table needs many of these
    cut = raw.index(b"\n")
    head = json.loads(raw[:cut])
    ids, n = [name[:5] + i for i in head["ids"].split(" ")], len(head["order"])
    v = np.frombuffer(raw, "u1", offset=cut + 1).reshape(3, n, -1)
    out = np.zeros_like(v)
    for part in range(3):
        for row, c in zip(v[part], head["order"]):
            p = head["parent"][c]
            if part == 2:
                out[part, c] = row ^ (out[part, p] if p >= 0 else 0)
            else:
                out[part, c] = row + out[part, p] if p >= 0 else np.cumsum(row, dtype="u1")
    return pd.Index(ids), out[0] / 2 + 10, out[1] / 2 - 28, out[2]


def heat_waves(hot, shortest=2):
    """First and last day of every run of at least `shortest` hot days"""
    edge = np.flatnonzero(np.diff(np.r_[0, hot.astype("i1"), 0]))
    first, last = edge[::2], edge[1::2] - 1
    keep = last - first + 1 >= shortest
    return first[keep], last[keep]


def add_heat(df, place, start, end=None, before=0, rule="fixed", level=5, shortest=2, kind=None, census=None, source=SITE):
    """Returns the table with the heat of every row.

    place      the column with the codes: census tracts of 2000, 2010 or 2020, block groups or ZIP codes
    start, end columns with the first and last day. Without `end`, the period is `start` and the `before` days before it
    rule       "fixed": a hot day goes over a limit that stays the same, the hottest days of May to September from 1991 to 2020.
               "summer": the limit is new in each summer, and finds its hottest days from June to August
    level      a hot day is among the hottest 5 or 10 percent of days
    shortest   the fewest hot days in a row that make a heat wave
    kind       "tract", "block_group" or "zip". It is worked out from the codes if you leave it out
    census     2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source     a folder with a copy of the website's files, for computers without internet

    Dates can look like 2015-07-04, 7/4/2015 or 04JUL2015. The month comes first, unless more of the dates make sense the other way around.
    Days outside of May to September have no numbers. The column summer_days says how many days of the period do.
    """
    hot, warm = MARKS[rule][level]
    book = _book(source)
    as_it_came, df = df.index, df.reset_index(drop=True)
    kind, codes, note = _codes(df[place], kind, source)
    if kind == "county":
        raise ValueError("These are county codes. For counties, use heat_exposure.py from the county version")
    ids = _tracts_2020(codes, kind, census, source)
    a, b = _dates(df[start], df[start if end is None else end])
    if end is None:
        a = a - pd.Timedelta(before, "D")
    out = pd.DataFrame(np.nan, df.index, COLUMNS[1:-1])
    free = lambda: note == ""
    note[ids.isna() & free()] = "code not found"
    note[~ids.str[:2].isin(book["states"]) & free()] = "not in the lower 48 states"
    note[(a.isna() | b.isna()) & free()] = "date not found"
    note[(b < a) & free()] = "ends before it starts"
    note[((a < pd.Timestamp(book["first"], 1, 1)) | (b > pd.Timestamp(book["last"], 12, 31))) & free()] = "no data for these years"
    note[((b - a).dt.days > 1830) & free()] = "longer than five years"
    good, file = df.index[free()], pd.Series(None, df.index, dtype=object)
    for state, rows in good.groupby(ids[good].str[:2]).items():
        file[rows] = ids[rows].map(_state(state, source)[1]).to_numpy()
    note[file.isna() & free()] = "code not found"
    may = np.array([np.datetime64(f"{y}-05-01") for y in range(book["first"], book["last"] + 1)]).astype("datetime64[D]").astype(int)
    for name, rows in df.index[free()].groupby(file[free()]).items():
        tracts, heat, low, marks = _days(name, source)
        for tract, mine in rows.groupby(ids[rows]).items():
            k = tracts.get_loc(tract)
            first, last = [], []
            for y in range(len(may)):                # a heat wave ends with its summer
                p, q = heat_waves(marks[k, y * SUMMER:(y + 1) * SUMMER] & hot > 0, shortest)
                first.append(p + y * SUMMER), last.append(q + y * SUMMER)
            first, last = np.concatenate(first), np.concatenate(last)
            # The days of all summers in a row: how many of them come before a date
            count = lambda d: np.clip(d - may[:, None], 0, SUMMER).sum(0)
            s, e = (count((d[mine].to_numpy().astype("datetime64[D]").astype(int) + more)) for d, more in ((a, 0), (b, 1)))
            for i, p, q in zip(mine, s, e):
                h, m = heat[k, p:q], marks[k, p:q]
                inside = np.minimum(last, q - 1) - np.maximum(first, p) + 1
                inside = inside[inside > 0]
                mean = lambda v: v.mean() if len(v) else np.nan
                out.loc[i] = ((b[i] - a[i]).days + 1, q - p, mean(h), h.max() if len(h) else np.nan, mean(low[k, p:q]), (m & hot > 0).sum(), (m & warm > 0).sum(), len(inside), inside.sum(),
                              inside.max() if len(inside) else 0, (h >= 90).sum(), (h >= 100).sum())
    whole = [c for c in out if "mean" not in c and "max" not in c]
    out[whole] = out[whole].astype("Int64")
    out = pd.concat([ids.where(note == "").rename("tract_2020"), out.round(1), note.rename("heat_note")], axis=1)
    return df.join(out.rename(columns=_free(df, COLUMNS))).set_axis(as_it_came)


def daily_heat(tracts, first, last=None, rule="fixed", level=5, source=SITE):
    """A table with one row for each census tract of 2020 and each day from May to September of the years `first` to `last`:
    the highest heat index and the lowest temperature in °F, and whether the day and the night were hot"""
    hot, warm = MARKS[rule][level]
    book, tracts, last = _book(source), pd.Index(tracts).astype(str).str.zfill(11).unique(), last or first
    if not book["first"] <= first <= last <= book["last"]:
        raise ValueError(f"There are numbers for {book['first']} to {book['last']}")
    parts, a, b = [], (first - book["first"]) * SUMMER, (last - book["first"] + 1) * SUMMER
    day = np.concatenate([pd.date_range(f"{y}-05-01", periods=SUMMER).to_numpy() for y in range(first, last + 1)])
    for state, mine in pd.Series(tracts).groupby(tracts.str[:2]):
        file = _state(state, source)[1].reindex(mine)
        if file.isna().any():
            raise ValueError(f"Not a census tract of 2020 with people in the lower 48 states: {file.index[file.isna()][0]}")
        for name, rows in file.groupby(file):
            names, heat, low, marks = _days(name, source)
            for tract in rows.index:
                k = names.get_loc(tract)
                parts.append(pd.DataFrame({"tract": tract, "date": day, "heat_index": heat[k, a:b], "night_low": low[k, a:b], "hot_day": marks[k, a:b] & hot > 0, "hot_night": marks[k, a:b] & warm > 0}))
    return pd.concat(parts, ignore_index=True)
