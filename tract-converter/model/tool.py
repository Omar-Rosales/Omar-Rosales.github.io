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
# ---- core ----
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
    codes = _codes(df[tract], "tract", source)[1]
    frm = _census(codes, frm, source)
    codes = _names_of(frm, codes, source)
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
    people_covered says how many of the people of the new tract come from tracts with a number in the table. Where the
    columns have different gaps, it is the lowest share of them. Text such as 1,234 is read as a number, and anything
    else, such as <16, is a gap.
    """
    counts, rates, by = [[c] if isinstance(c, str) else list(c) for c in (counts, rates, by)]
    if not counts and not rates:
        raise ValueError("Name at least one column in counts or in rates")
    df = df.reset_index(drop=True)
    codes, frm, walk = _prepare(df, tract, to, frm, source)
    lost = ~codes.isin(walk.tract)
    if lost.any():
        warnings.warn(f"{lost.sum():,} of {len(df):,} rows have no tract of the {frm} census with people in it, such as {df[tract][lost].iloc[0]}. Their numbers are left out.", stacklevel=2)
    everyone = walk.groupby("other").people.sum()
    d = df[[*by, *counts, *rates]].copy()
    for c in (*counts, *rates):
        d[c] = _numbers(d[c])
        odd = d[c].isna() & df[c].notna()
        if odd.any():
            warnings.warn(f"{odd.sum():,} cells of {c} are not numbers, such as {df[c][odd].iloc[0]}. They count as missing.", stacklevel=2)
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
    known = [d[d[c].notna()].drop_duplicates([*keys, "_tract"]).groupby(keys)["_people"].sum() for c in (*counts, *rates)]
    known = pd.concat([k.reindex(out.index) for k in known], axis=1).min(axis=1).fillna(0)
    out["people_covered"] = (known / everyone.reindex(known.index.get_level_values(1)).to_numpy()).clip(upper=1) * 100
    out = out.reset_index(level=1).reset_index(drop=True)
    name = _free(df.drop(columns=[c for c in df.columns if c not in (*by, *counts, *rates)]), [f"tract_{to}"])[f"tract_{to}"]
    out = out.rename(columns={"_to": name})
    if connecticut_regions and int(to) == 2020:
        out[name] = _regions(out[name], source)
    return out[[name, *by, *counts, *rates, "estimated_share", "people_covered"]]


def add_tract(df, tract, to, frm=None, connecticut_regions=False, source=SITE):
    """Returns the table with two new columns: the tract of the other census where most of the people of each tract lived, and how
    many of them did, in percent."""
    as_it_came, df = df.index, df.reset_index(drop=True)
    codes, frm, walk = _prepare(df, tract, to, frm, source)
    best = walk.sort_values("share", ascending=False, kind="stable").drop_duplicates("tract").set_index("tract")
    new = codes.map(best.other)
    if connecticut_regions and int(to) == 2020:
        new = new.where(new.isna(), _regions(new.fillna(""), source))
    columns = [f"tract_{to}", "tract_share"]
    return df.join(pd.DataFrame({columns[0]: new, columns[1]: codes.map(best.share) * 100}).rename(columns=_free(df, columns))).set_axis(as_it_came)
