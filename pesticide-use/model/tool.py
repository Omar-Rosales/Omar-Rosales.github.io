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
# ---- core ----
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
