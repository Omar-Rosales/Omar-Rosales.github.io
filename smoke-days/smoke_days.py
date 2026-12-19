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
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd

SITE = "https://omar-rosales.github.io/"
# Counties that changed, each with the county of 2020 that holds the same people
COUNTIES = {"12025": "12086", "30113": "30031", "46113": "46102", "51515": "51019", "51560": "51005", "51780": "51083", "02261": "02063", "02270": "02158",
            "09110": "09003", "09120": "09001", "09130": "09007", "09140": "09009", "09150": "09015", "09160": "09005", "09170": "09009", "09180": "09011", "09190": "09001"}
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


def _clean(codes, place):
    """Codes as text with their first zeros, also from columns that a spreadsheet or pandas turned into numbers"""
    digits = {"tract": 11, "block_group": 12, "county": 5, "zip": 5}[place]
    text = codes.astype("string").str.strip().str.replace(r"\.0+$", "", regex=True)
    if place == "zip":
        text = text.str.replace(r"-\d{4}$", "", regex=True)
    else:
        text = text.str.replace(r"^.*US(?=\d)", "", regex=True).str.replace(r"[\s.-]", "", regex=True)
        if place in ("tract", "block_group"):
            long = {"tract": (11, 10), "block_group": (12, 11)}[place]
            text = text.where(text.str.len().isin([*long, 15, 14]))
    good = text.str.fullmatch(r"\d+").fillna(False)
    text = text.where(good)
    if place != "zip":
        text = text.where(text.str.len() != 14, "0" + text)
    text = text.str.zfill(digits)
    text = (text.str[:11] if place == "block_group" else text.str[:digits]).where(text.str.len() >= digits)
    return text.replace(COUNTIES) if place == "county" else text


def _census(codes, census, source):
    """The census that knows most of the tracts"""
    if census:
        return int(census)
    seen = pd.Index(codes.dropna().unique())
    return max((2020, 2010, 2000), key=lambda c: (seen.isin(_areas(c, source)).mean() if len(seen) else 0, c))


def _old_connecticut(codes, source):
    """Connecticut has had planning regions instead of counties since 2022. Its tracts kept their last six digits."""
    new = codes.str.startswith("091").fillna(False)
    if new.any():
        now = _areas(2020, source)
        now = now[now.str.startswith("09")]
        codes = codes.where(~new, codes.str[5:].map(dict(zip(now.str[5:], now))).fillna(codes))
    return codes


def _tracts_2020(codes, place, census, source):
    """The tract of the 2020 census for every code: the same one, or the one where most of its people live now"""
    if place == "zip":
        z = json.loads(_get("places/data/zips.gz", source))
        return codes.map(dict(zip((f"{n:05d}" for n in np.cumsum(z["zip"])), z["tract"])))
    codes = _old_connecticut(codes, source)
    census, now = _census(codes, census, source), _areas(2020, source)
    if census == 2020:
        return codes.where(codes.isin(now))
    to = np.array(json.loads(_get(f"places/data/to-2020-from-{census}.gz", source)))
    old = _areas(census, source)
    return codes.map(dict(zip(old[to >= 0], now[to[to >= 0]])))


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
    date     the column with the dates
    window   how many days before the date the window ends and begins. (0, 0) is the day itself, (0, 2) that day and the
             2 days before, and (1, 30) the 30 days before it
    kind     "tract", "block_group", "county" or "zip". It is worked out from the name of the column if you leave it out
    census   2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source   a folder with a copy of the website's files, for computers without internet
    """
    after, before = window
    if not 0 <= after <= before:
        raise ValueError("The window is (days before the date it ends, days before the date it begins), such as (1, 30)")
    kind = kind or ("zip" if re.search("zip|zcta|postal", place, re.I) else "block_group" if re.search("block|bg", place, re.I) else "county" if re.search("county|fips", place, re.I) else "tract")
    book = json.loads(_get(PAGE + "index.json", source))
    first, last = pd.Timestamp(book["first"], 1, 1), pd.Timestamp(book["through"])
    codes, days = _clean(df[place], kind), pd.to_datetime(df[date], errors="coerce").dt.normalize()
    ids = codes if kind == "county" else _tracts_2020(codes, kind, census, source)
    where = pd.Series("counties", ids.index) if kind == "county" else ids.str[:2]
    out = pd.DataFrame({c: pd.Series(pd.NA, df.index, "Int64") for c in COLUMNS[:4] + COLUMNS[6:7]}, columns=COLUMNS)
    out["smoke_from"], out["smoke_to"], out["smoke_note"] = None, None, ""
    start, end = days - pd.Timedelta(before, "D"), days - pd.Timedelta(after, "D")
    out.loc[codes.isna() | ids.isna(), "smoke_note"] = "code not found"
    out.loc[days.isna() & (out.smoke_note == ""), "smoke_note"] = "date not found"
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
    return df.join(out.rename(columns=_free(df, COLUMNS)))
