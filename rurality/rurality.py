"""Rural and urban codes for a table of counties, census tracts or ZIP codes, by the year of each row.

    import pandas as pd
    from rurality import add_rurality

    patients = pd.read_csv("patients.csv", dtype={"county": str})      # county, diagnosis_year
    add_rurality(patients, code="county", year="diagnosis_year", kind="county")

The codes are the Rural-Urban Continuum Codes, the Urban Influence Codes, the Rural-Urban Commuting Area codes and the
Frontier and Remote Area codes of USDA's Economic Research Service, and the Urban-Rural Classification Scheme for
Counties of the National Center for Health Statistics. Nothing is estimated: every number is the one in the source
file of the edition that the row receives.

The files are read from https://omar-rosales.github.io/rurality/data/. To work without the internet, download that
folder and give its path as `source`.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import io
import json
import math
import urllib.request
from pathlib import Path

import pandas as pd

SITE = "https://omar-rosales.github.io/rurality/data/"
EDITIONS = {"rucc": [1974, 1983, 1993, 2003, 2013, 2023], "uic": [1993, 2003, 2013, 2024], "nchs": [1990, 2006, 2013, 2023],
            "zipRuca": [2010, 2020], "zipFar": [2000, 2010, 2020]}
FORWARD = {"12025": "12086", "46113": "46102", "02270": "02158", "51515": "51019", "51560": "51005", "51780": "51083", "30113": "30031", "02201": "02198"}
BACK = {"12086": "12025", "46102": "46113", "02158": "02270", "02063": "02261", "02066": "02261", "02275": "02280", "02195": "02280",
        "02230": "02232", "02105": "02232", "02198": "02201"}
_COUNTY = ["rucc", "rucc_edition", "metro", "uic", "uic_edition", "nchs", "nchs_edition"]
_RUCA = ["ruca", "ruca_secondary", "ruca_group", "ruca_edition"]
COLUMNS = {"county": _COUNTY + ["rural_note"], "tract": _RUCA + ["far_level"] + _COUNTY + ["rural_note"], "zip": _RUCA + ["far_level", "far_edition", "rural_note"]}
_files = {}


def _read(source, name):
    """One file of the tool, from the site or from a folder, kept after the first time."""
    key = (str(source), name)
    if key not in _files:
        if str(source).startswith("http"):
            with urllib.request.urlopen(str(source) + name, timeout=120) as answer:
                body = answer.read()
        else:
            body = (Path(source) / name).read_bytes()
        data = json.load(gzip.open(io.BytesIO(body)))
        data["at"] = {code: i for i, code in enumerate(data["ids"])}
        _files[key] = data
    return _files[key]


def edition_of(kind, year=None, choice="year"):
    """The edition for a year: the one made from the census at the start of the decade of that year."""
    editions = EDITIONS[kind]
    if choice == "newest" or year is None or (isinstance(year, float) and math.isnan(year)):
        return editions[-1]
    decade = int(year) // 10 * 10
    for e in editions:
        if e // 10 * 10 == decade:
            return e
    return editions[0] if decade < editions[0] else editions[-1]


def group_of(code):
    """metropolitan, micropolitan, small town or rural, from the primary commuting area code."""
    if code is None:
        return ""
    return "metropolitan" if 1 <= code <= 3 else "micropolitan" if 4 <= code <= 6 else "small town" if 7 <= code <= 9 else "rural" if code == 10 else ""


def _county(counties, code, year, choice):
    tries = [counties["at"][c] for c in (code, FORWARD.get(code), BACK.get(code)) if c in counties["at"]]
    out, missing = {}, []
    for kind, label in (("rucc", "Continuum Code"), ("uic", "Urban Influence Code"), ("nchs", "NCHS code")):
        edition = edition_of(kind, year, choice)
        values = counties[f"{kind}{edition}"]
        value = next((values[i] for i in tries if values[i] is not None), None)
        out[kind], out[kind + "_edition"] = value, edition
        if value is None:
            missing.append(f"{label} of {edition}")
    out["metro"] = "" if out["rucc"] is None else "metro" if out["rucc"] <= 3 else "nonmetro"
    return bool(tries), out, ("no " + ", ".join(missing) + " for this county") if missing else ""


def add_rurality(table, code, year=None, kind="county", census=2020, choice="year", source=SITE):
    """The table with the rural and urban codes of every row.

    code: the column with the county code (5 digits), the tract code (11 digits) or the ZIP code.
    year: the column with the year of each row, or one year for all rows. Without it every row gets the newest edition.
    kind: "county", "tract" or "zip". census: the census of the tract codes, 2000, 2010 or 2020.
    choice: "year" for the edition of the decade of each row, or "newest".
    """
    counties = _read(source, "counties.gz")
    zips = _read(source, "zips.gz") if kind == "zip" else None
    rows = []
    for _, row in table.iterrows():
        text = "".join(ch for ch in str(row[code]) if ch.isdigit())
        when = row[year] if isinstance(year, str) and year in table.columns else year
        when = None if when is None or pd.isna(when) else int(when)
        if kind == "county":
            found, out, note = _county(counties, text.zfill(5), when, choice)
            rows.append({k: out[k] for k in ("rucc", "rucc_edition", "metro", "uic", "uic_edition", "nchs", "nchs_edition")} | {"rural_note": note} if found else {"rural_note": "code not found"})
        elif kind == "zip":
            i = zips["at"].get(text.zfill(5))
            if i is None:
                rows.append({"rural_note": "code not found"})
                continue
            e, f = edition_of("zipRuca", when, choice), edition_of("zipFar", when, choice)
            ruca, far = zips[f"ruca{e}"][i], zips[f"far{f}"][i]
            note = ", ".join(t for t in (ruca is None and f"no commuting area code of {e}", far is None and f"no Frontier and Remote code of {f}") if t)
            rows.append({"ruca": ruca and ruca[0], "ruca_secondary": ruca and ruca[1] / 10, "ruca_group": group_of(ruca and ruca[0]), "ruca_edition": e,
                         "far_level": far, "far_edition": f, "rural_note": note})
        else:
            tract = text.zfill(11)[:11]
            try:
                file = _read(source, f"tracts/{census}/{tract[:2]}.gz")
            except (OSError, KeyError):
                file = None
            i = file["at"].get(tract) if file else None
            for other in (FORWARD.get(tract[:5]), BACK.get(tract[:5])):          # a county that got another code
                if i is None and other and file:
                    i = file["at"].get(other + tract[5:])
            if i is None and tract.startswith("091") and file:                 # Connecticut's planning regions: the same six digits
                i = next((k for k, c in enumerate(file["ids"]) if c[5:] == tract[5:]), None)
            if i is None:
                rows.append({"rural_note": "code not found"})
                continue
            _, out, note = _county(counties, file["ids"][i][:5], when, choice)
            second = file["second"][i]
            rows.append({"ruca": file["ruca"][i], "ruca_secondary": None if second is None else second / 10, "ruca_group": group_of(file["ruca"][i]),
                         "ruca_edition": census, "far_level": file["far"][i]} | {k: out[k] for k in ("rucc", "rucc_edition", "metro", "uic", "uic_edition", "nchs", "nchs_edition")} | {"rural_note": note})
    made = pd.DataFrame(rows, index=table.index, columns=COLUMNS["county" if kind == "county" else "zip" if kind == "zip" else "tract"])
    out = table.copy()
    for name in made.columns:
        out[name] = made[name]
    for name in ("rucc", "uic", "nchs", "ruca", "far_level", "rucc_edition", "uic_edition", "nchs_edition", "ruca_edition", "far_edition"):
        if name in out:
            out[name] = out[name].astype("Int64")
    return out
