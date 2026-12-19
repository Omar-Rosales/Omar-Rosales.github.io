"""Moves numbers between the census tracts of 2000, 2010 and 2020, with the same results as the census tract converter.

    import pandas as pd
    from tract_converter import add_tract, move_numbers

    rates = pd.read_csv("rates_2010.csv", dtype={"tract": str})
    moved = move_numbers(rates, tract="tract", to=2020, counts=["cases", "people"], rates=["poverty_pct"], by=["year"])

Counts are divided among the new tracts by where the people of the old tract lived. Rates become the average of the people of the
new tract. How it was made: https://omar-rosales.github.io/tract-converter/
Please cite: Rosales O. Census tract converter. 2026. https://omar-rosales.github.io/tract-converter/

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


PAGE = "tract-converter/data/"
WHOLE = 0.995                 # a tract that goes to one place with nearly all of its people counts as whole


def crosswalk(frm, to, states=None, source=SITE):
    """Every piece that two tracts share: the old code (tract), the new one (other), the share of the people of tract who live in
    it, and how many people that is. states are the two digits of each state, such as ["08", "48"]. Leave them out for all."""
    frm, to = int(frm), int(to)
    a, b = min(frm, to), max(frm, to)
    if frm == to or not {a, b} <= {2000, 2010, 2020}:
        raise ValueError("The censuses have to be two of 2000, 2010 and 2020")
    parts = []
    for st in sorted(states if states is not None else {c[:2] for c in _areas(2020, source)}):
        d = json.loads(_get(f"{PAGE}{a}-{b}/{st}.gz", source))
        old, new = np.array([st + c for c in d["old"].split(" ")]), np.array([st + c for c in d["new"].split(" ")])
        parts.append(pd.DataFrame({"old": old[np.cumsum(d["i"])], "new": new[np.cumsum(d["j"])], "then": d["then"], "now": d["now"]}))
    d = pd.concat(parts, ignore_index=True)
    mine, other = ("then", "now") if frm < to else ("now", "then")
    d = d.rename(columns={"old": "tract", "new": "other"} if frm < to else {"new": "tract", "old": "other"})
    total, rest = d.groupby("tract")[mine].transform("sum"), d.groupby("tract")[other].transform("sum")
    d["share"] = np.where(total > 0, d[mine] / total.where(total > 0), d[other] / rest.where(rest > 0))
    d["people"] = np.where(total > 0, d[mine], d[other] * 1e-6)          # where nobody lived then, the people of now decide
    return d.loc[d.share > 0, ["tract", "other", "share", "people"]].reset_index(drop=True)


def _prepare(df, tract, to, frm, source):
    codes = _old_connecticut(_clean(df[tract], "tract"), source)
    frm = _census(codes, frm, source)
    if frm == int(to):
        raise ValueError(f"These already are tracts of the {frm} census")
    known = {c[:2] for c in _areas(2020, source)}
    return codes, frm, crosswalk(frm, to, sorted(set(codes.dropna().str[:2]) & known), source)


def _regions(codes, source):
    """Connecticut with the planning regions that replaced its counties in 2022"""
    region = json.loads(_get(PAGE + "connecticut.json", source))
    return codes.where(~codes.str.startswith("09"), "09" + codes.str[5:].map(region).fillna(codes.str[2:5]) + codes.str[5:])


def move_numbers(df, tract, to, counts=(), rates=(), by=(), frm=None, connecticut_regions=False, source=SITE):
    """Returns a new table with one row for each tract of the other census, and for each group in by.

    tract                 the column with the codes
    to                    2000, 2010 or 2020
    counts                columns to divide, such as cases or people
    rates                 columns to average, such as percentages, medians or indexes
    by                    columns that keep rows apart, such as the year or the sex
    frm                   the census of the codes. It is worked out from them if you leave it out
    connecticut_regions   True writes Connecticut with its planning regions, as the American Community Survey does since 2022
    source                a folder with a copy of the website's files, for computers without internet

    Two columns are added. estimated_share says how much of a number was divided between tracts, in percent, and
    people_covered says how many of the people of the new tract come from tracts that are in the table.
    """
    counts, rates, by = [[c] if isinstance(c, str) else list(c) for c in (counts, rates, by)]
    if not counts and not rates:
        raise ValueError("Name at least one column in counts or in rates")
    codes, frm, walk = _prepare(df, tract, to, frm, source)
    everyone = walk.groupby("other").people.sum()
    d = df[[*by, *counts, *rates]].copy()
    for c in (*counts, *rates):
        d[c] = pd.to_numeric(d[c], errors="coerce").astype(float)
    d["_tract"] = codes
    d["_order"] = d.groupby(by, sort=False, dropna=False).ngroup() if by else 0
    d = d.merge(walk.rename(columns={"tract": "_tract", "other": "_to", "share": "_share", "people": "_people"}), on="_tract")
    keys = ["_order", "_to"]
    d["_cut"] = d["_people"].where(d["_share"] < WHOLE, 0)
    g = d.groupby(keys)
    out = g[by].first() if by else pd.DataFrame(index=g.size().index)
    for c in counts:
        d["_x"] = d[c] * d["_share"]
        out[c] = d.groupby(keys)["_x"].sum(min_count=1)
    for c in rates:
        d["_x"], d["_w"] = d[c] * d["_people"], d["_people"].where(d[c].notna())
        s = d.groupby(keys)[["_x", "_w"]].sum(min_count=1)
        out[c] = s["_x"] / s["_w"]
    s = g[["_people", "_cut"]].sum()
    out["estimated_share"] = s["_cut"] / s["_people"] * 100
    out["people_covered"] = (s["_people"] / everyone.reindex(s.index.get_level_values(1)).to_numpy()).clip(upper=1) * 100
    out = out.reset_index(level=1).reset_index(drop=True)
    name = _free(df.drop(columns=[c for c in df.columns if c not in (*by, *counts, *rates)]), [f"tract_{to}"])[f"tract_{to}"]
    out = out.rename(columns={"_to": name})
    if connecticut_regions and int(to) == 2020:
        out[name] = _regions(out[name], source)
    return out[[name, *by, *counts, *rates, "estimated_share", "people_covered"]]


def add_tract(df, tract, to, frm=None, connecticut_regions=False, source=SITE):
    """Returns the table with two new columns: the tract of the other census where most of the people of each tract lived, and how
    many of them did, in percent."""
    codes, frm, walk = _prepare(df, tract, to, frm, source)
    best = walk.sort_values("share", ascending=False, kind="stable").drop_duplicates("tract").set_index("tract")
    new = codes.map(best.other)
    if connecticut_regions and int(to) == 2020:
        new = new.where(new.isna(), _regions(new.fillna(""), source))
    columns = [f"tract_{to}", "tract_share"]
    return df.join(pd.DataFrame({columns[0]: new, columns[1]: codes.map(best.share) * 100}).rename(columns=_free(df, columns)))
