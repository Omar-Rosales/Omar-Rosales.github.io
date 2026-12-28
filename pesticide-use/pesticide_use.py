"""Adds the estimated agricultural use of pesticides to a table with places and years, with the same numbers as the pesticide use finder.

    import pandas as pd
    from pesticide_use import add_pesticides

    cases = pd.read_csv("cases.csv", dtype={"fips": str})
    cases = add_pesticides(cases, place="fips", year="diagnosis_year", pesticides=["Glyphosate", "Atrazine"], years_before=5)

Every pesticide gets five columns, such as glyphosate_low_kg, glyphosate_high_kg, glyphosate_kg_km2, glyphosate_rank and
glyphosate_years_used. The amounts are kilograms of active ingredient applied to crops in the county in a year, as estimated by
the U.S. Geological Survey. The county is the smallest place that the estimates have, so a census tract or a ZIP code gets the
numbers of its county. How it was made: https://omar-rosales.github.io/pesticide-use/
Please cite: Rosales O. Pesticide use finder. 2026. https://omar-rosales.github.io/pesticide-use/
and the U.S. Geological Survey's Pesticide National Synthesis Project, as the page says.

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


import difflib

PAGE = "pesticide-use/data/"
SAME = 0xFFFFFFFF          # in the files: the low estimate equals the high one


def _slug(name):
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


def _cap(name):
    return re.sub(r"[A-Za-z]", lambda m: m.group(0).upper(), name, count=1)


def _compound(pid, source):
    """The two estimates of one pesticide in kilograms, for the counties that ever had use, and the years that have estimates"""
    raw = _get(f"{PAGE}compounds/{pid}.gz", source)
    cut = raw.index(b"\n")
    head = json.loads(raw[:cut])
    ids = head["ids"].split(" ") if head["ids"] else []
    n = len(ids) * head["count"]
    high = np.frombuffer(raw, "<u4", n, cut + 1).reshape(len(ids), -1).astype(float)
    low = np.frombuffer(raw, "<u4", n, cut + 1 + 4 * n).reshape(len(ids), -1).astype(float)
    return pd.Index(ids), np.where(low == SAME, high, low) / 10, high / 10, np.array([c == "1" for c in head["years"]]), head["first"]


def pesticide_names(source=SITE):
    """The names of all pesticides that have estimates. Capitals and small letters do not matter when you ask for one."""
    return [_cap(p["name"]) for p in json.loads(_get(PAGE + "index.json", source))["pesticides"]]


def add_pesticides(df, place, year, pesticides, years_before=0, kind=None, census=None, source=SITE):
    """Returns the table with new columns.

    place          the column with the codes: counties, census tracts of 2000, 2010 or 2020, block groups or ZIP codes
    year           the column with the years or dates
    pesticides     the names to add, such as ["Glyphosate", "Atrazine"]. pesticide_names() lists them all
    years_before   0 for the year itself, or how many years before it to average, such as 5
    kind           "county", "tract", "block_group" or "zip". It is worked out from the codes if you leave it out
    census         2000, 2010 or 2020, for census tracts. It is worked out from the codes if you leave it out
    source         a folder with a copy of the website's files, for computers without internet
    """
    book = json.loads(_get(PAGE + "index.json", source))
    known = {p["name"].casefold(): p for p in book["pesticides"]}
    picked = []
    for name in [pesticides] if isinstance(pesticides, str) else list(pesticides):
        if name.casefold() not in known:
            near = difflib.get_close_matches(name.casefold(), list(known), 3)
            raise ValueError(f"There is no pesticide called {name}." + (f" Did you mean {', '.join(_cap(known[n]['name']) for n in near)}?" if near else " pesticide_names() lists them all."))
        picked.append(known[name.casefold()])
    if not picked:
        raise ValueError("Name at least one pesticide")
    area = json.loads(_get(PAGE + "land.gz", source))
    land = pd.Series(area["km2"], area["ids"], dtype=float)
    as_it_came, df = df.index, df.reset_index(drop=True)
    kind, codes, note = _codes(df[place], kind, source)
    if kind in ("tract", "block_group"):
        census = _census(codes, census, source)
        codes = _names_of(census, codes, source)
    county = (_tracts_2020(codes, kind, census, source) if kind == "zip" else codes).str[:5].replace(COUNTIES)
    years = _years(df[year])
    out = pd.DataFrame(index=df.index)
    note = note.copy()
    note[(note == "") & years.isna()] = "year not found"
    note[(note == "") & county.isna()] = "code not found"
    there = county.isin(land.index)
    note[(note == "") & ~there & county.str[:2].isin(["02", "15", "60", "66", "69", "72", "78"])] = "not in the lower 48 states"
    note[(note == "") & ~there] = "code not found"
    good = out.index[note == ""]
    to = years[good].astype(int).to_numpy() - (years_before > 0)
    begin = to - max(years_before, 1) + 1
    km2 = land.reindex(county[good]).to_numpy()
    any_used = np.zeros(len(good), bool)
    for p in picked:
        ids, low, high, estimated, first = _compound(p["id"], source)
        step = np.arange(len(estimated)) + first
        at = ids.get_indexer(county[good])
        lows = np.where(at[:, None] >= 0, low[np.maximum(at, 0)] if len(ids) else 0, 0) if len(ids) else np.zeros((len(good), len(step)))
        highs = np.where(at[:, None] >= 0, high[np.maximum(at, 0)] if len(ids) else 0, 0) if len(ids) else np.zeros((len(good), len(step)))
        # the rank of the county among all counties in each year: the share of the other counties with a lower density
        whole = pd.DataFrame(high, ids).reindex(land.index).fillna(0).to_numpy() / land.to_numpy()[:, None] if len(ids) else np.zeros((len(land), len(step)))
        ordered = np.sort(whole, axis=0)
        dens = highs / km2[:, None]
        ranks = np.empty_like(dens)
        for j in range(len(step)):
            ranks[:, j] = np.searchsorted(ordered[:, j], dens[:, j], "left") / (len(land) - 1) * 100
        use = (step >= begin[:, None]) & (step <= to[:, None]) & estimated
        n = use.sum(1)
        with np.errstate(invalid="ignore", divide="ignore"):
            mean = lambda x: np.where(n > 0, np.where(use, x, 0).sum(1) / n, np.nan)
            s = _slug(p["name"])
            new = {f"{s}_low_kg": mean(lows), f"{s}_high_kg": mean(highs), f"{s}_kg_km2": mean(highs) / km2, f"{s}_rank": mean(ranks)}
        for name, values in new.items():
            out.loc[good, name] = values
        out[f"{s}_years_used"] = pd.Series(n, good).reindex(out.index).astype("Int64")
        any_used |= n > 0
    note[good[~any_used]] = "no data for these years"
    blank = note != ""
    for c in out.columns:
        out.loc[blank, c] = pd.NA if str(out[c].dtype) == "Int64" else np.nan
    out["pesticide_county"] = county.where(~blank)
    out["pesticide_years"] = pd.Series([str(a) if a == b else f"{a}-{b}" for a, b in zip(begin, to)], good).reindex(out.index).where(~blank)
    out["pesticide_note"] = note
    return df.join(out.rename(columns=_free(df, list(out.columns)))).set_axis(as_it_came)
