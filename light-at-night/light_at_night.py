"""Adds outdoor light at night to a table with places and years, with the same numbers as the light at night finder.

    import pandas as pd
    from light_at_night import add_light

    cases = pd.read_csv("cases.csv", dtype={"tract": str})
    cases = add_light(cases, place="tract", year="diagnosis_year", years_before=5)

light is in nanowatts per square centimeter and steradian, light_rank is the share of Americans who lived in a darker place, and
light_quintile cuts that rank into fifths. How it was made: https://omar-rosales.github.io/light-at-night/
Please cite: Rosales O. Light at night finder. 2026. https://omar-rosales.github.io/light-at-night/
and Elvidge CD and others. Remote Sens. 2021;13(5):922. https://doi.org/10.3390/rs13050922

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


PAGE = "light-at-night/data/"


def _rank(v, steps):
    """The share of people who live in a darker place. Where many places have the same light, it is the middle of them."""
    n = len(steps)
    low, high = np.searchsorted(steps, v, "left"), np.searchsorted(steps, v, "right")
    a, b = np.clip(low - 1, 0, n - 2), np.clip(low, 1, n - 1)
    with np.errstate(invalid="ignore", divide="ignore"):
        between = np.where(low == 0, 0, np.where(low == n, n - 1, a + (v - steps[a]) / (steps[b] - steps[a])))
    return np.where(high > low, (low + high - 1) / 2, between) * 100 / (n - 1)


def add_light(df, place, year, years_before=0, record="light", kind=None, census=None, source=SITE):
    """Returns the table with new columns.

    place          the column with the codes: census tracts of 2000, 2010 or 2020, block groups, counties or ZIP codes
    year           the column with the years or dates
    years_before   0 for the year itself, or how many years before it to average, such as 5
    record         "light" for the measured record (2012 to 2024), "long" for the coarser one (1992 to 2025), which gives ranks only
    kind           "tract", "block_group", "county" or "zip". It is worked out from the name of the column if you leave it out
    census         2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source         a folder with a copy of the website's files, for computers without internet
    """
    kind = kind or ("zip" if re.search("zip|zcta|postal", place, re.I) else "block_group" if re.search("block|bg", place, re.I) else "county" if re.search("county|fips", place, re.I) else "tract")
    book = json.loads(_get(PAGE + "index.json", source))
    codes = _clean(df[place], kind)
    if kind in ("tract", "block_group"):
        codes = _old_connecticut(codes, source)
        census = _census(codes, census, source)
    text = df[year].astype("string").str.extract(r"\b((?:19|20)\d{2})(?!\d)")[0]
    years = pd.to_numeric(text, errors="coerce")
    columns = ["light"] * (record == "light") + ["light_rank", "light_quintile", "light_years", "light_years_used", "light_note"]
    out = pd.DataFrame({c: pd.Series(None, df.index, {"light": "float", "light_rank": "float", "light_quintile": "Int64", "light_years_used": "Int64"}.get(c, "object")) for c in columns})
    out["light_note"] = ""
    out.loc[codes.isna(), "light_note"] = "code not found"
    out.loc[years.isna() & (out.light_note == ""), "light_note"] = "year not found"
    good = out.index[out.light_note == ""]
    area = pd.Series("counties.gz" if kind == "county" else "zips.gz", good) if kind in ("county", "zip") else "tracts/" + str(census) + "/" + codes[good].str[:2] + ".gz"
    for name, rows in area.groupby(area).groups.items():
        try:
            ids, layers, _ = _pack(PAGE + name, source)
        except (HTTPError, FileNotFoundError):
            out.loc[rows, "light_note"] = "code not found"
            continue
        at = ids.get_indexer(codes[rows])
        out.loc[rows[at < 0], "light_note"] = "code not found"
        rows, at = rows[at >= 0], at[at >= 0]
        first, v = layers[record]
        r = np.stack([_rank(v[:, i], np.array(book["steps"][i])) for i in range(v.shape[1])], 1) if record == "light" else v
        to = years[rows].astype(int).to_numpy() - (years_before > 0)
        begin = to - max(years_before, 1) + 1
        step = np.arange(v.shape[1]) + first
        use = (step >= begin[:, None]) & (step <= to[:, None]) & ~np.isnan(v[at])
        n = use.sum(1)
        with np.errstate(invalid="ignore"):
            mean = lambda x: np.where(use, np.nan_to_num(x[at]), 0).sum(1) / n
            light, rank = mean(v), mean(r)
        ok = n > 0
        out.loc[rows[~ok], "light_note"] = "no data for these years"
        rows, rank = rows[ok], rank[ok]
        if record == "light":
            out.loc[rows, "light"] = light[ok]
        out.loc[rows, "light_rank"] = rank
        out.loc[rows, "light_quintile"] = np.minimum(5, np.floor(rank / 20) + 1).astype(int)
        out.loc[rows, "light_years_used"] = n[ok]
        out.loc[rows, "light_years"] = [str(a) if a == b else f"{a}-{b}" for a, b in zip(begin[ok], to[ok])]
    return df.join(out.rename(columns=_free(df, columns)))
