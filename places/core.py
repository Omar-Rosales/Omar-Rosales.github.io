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
