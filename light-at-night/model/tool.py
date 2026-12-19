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
# ---- core ----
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
