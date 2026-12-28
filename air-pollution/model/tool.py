"""Adds fine particles in the air (PM2.5) to a table with places and years, with the same numbers as the air pollution finder.

    import pandas as pd
    from air_pollution import add_pm25

    cases = pd.read_csv("cases.csv", dtype={"tract": str})
    cases = add_pm25(cases, place="tract", year="diagnosis_year", years_before=5)

pm25 is in micrograms per cubic meter, pm25_rank is the share of Americans who lived with less of it, and pm25_quintile cuts
that rank into fifths. How it was made: https://omar-rosales.github.io/air-pollution/
Please cite: Rosales O. Air pollution finder. 2026. https://omar-rosales.github.io/air-pollution/
and Shen S and others. ACS ES&T Air. 2024;1(5):332-345. https://doi.org/10.1021/acsestair.3c00054

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
# ---- core ----
PAGE = "air-pollution/data/"


def _rank(v, steps):
    """The share of people who live with less of it. Where many places have the same value, it is the middle of them."""
    n = len(steps)
    low, high = np.searchsorted(steps, v, "left"), np.searchsorted(steps, v, "right")
    a, b = np.clip(low - 1, 0, n - 2), np.clip(low, 1, n - 1)
    with np.errstate(invalid="ignore", divide="ignore"):
        between = np.where(low == 0, 0, np.where(low == n, n - 1, a + (v - steps[a]) / (steps[b] - steps[a])))
    return np.where(high > low, (low + high - 1) / 2, between) * 100 / (n - 1)


def add_pm25(df, place, year, years_before=0, kind=None, census=None, source=SITE):
    """Returns the table with new columns.

    place          the column with the codes: census tracts of 2000, 2010 or 2020, block groups, counties or ZIP codes
    year           the column with the years or dates
    years_before   0 for the year itself, or how many years before it to average, such as 5
    kind           "tract", "block_group", "county" or "zip". It is worked out from the codes if you leave it out
    census         2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source         a folder with a copy of the website's files, for computers without internet
    """
    book = json.loads(_get(PAGE + "index.json", source))
    as_it_came, df = df.index, df.reset_index(drop=True)
    kind, codes, note = _codes(df[place], kind, source)
    if kind in ("tract", "block_group"):
        census = _census(codes, census, source)
        codes = _names_of(census, codes, source)
    years = _years(df[year])
    columns = ["pm25", "pm25_rank", "pm25_quintile", "pm25_years", "pm25_years_used", "pm25_note"]
    out = pd.DataFrame({c: pd.Series(None, df.index, {"pm25": "float", "pm25_rank": "float", "pm25_quintile": "Int64", "pm25_years_used": "Int64"}.get(c, "object")) for c in columns})
    out["pm25_note"] = note
    out.loc[years.isna() & (out.pm25_note == ""), "pm25_note"] = "year not found"
    good = out.index[out.pm25_note == ""]
    area = pd.Series("counties.gz" if kind == "county" else "zips.gz", good) if kind in ("county", "zip") else "tracts/" + str(census) + "/" + codes[good].str[:2] + ".gz"
    for name, rows in area.groupby(area).groups.items():
        try:
            ids, layers, _ = _pack(PAGE + name, source)
        except (HTTPError, FileNotFoundError):
            out.loc[rows, "pm25_note"] = "code not found"
            continue
        at = ids.get_indexer(codes[rows])
        out.loc[rows[at < 0], "pm25_note"] = "code not found"
        rows, at = rows[at >= 0], at[at >= 0]
        first, v = layers["pm"]
        r = np.stack([_rank(v[:, i], np.array(book["steps"][i])) for i in range(v.shape[1])], 1)
        to = years[rows].astype(int).to_numpy() - (years_before > 0)
        begin = to - max(years_before, 1) + 1
        step = np.arange(v.shape[1]) + first
        use = (step >= begin[:, None]) & (step <= to[:, None]) & ~np.isnan(v[at])
        n = use.sum(1)
        with np.errstate(invalid="ignore"):
            mean = lambda x: np.where(use, np.nan_to_num(x[at]), 0).sum(1) / n
            particles, rank = mean(v), mean(r)
        ok = n > 0
        out.loc[rows[~ok], "pm25_note"] = "no data for these years"
        rows, rank = rows[ok], rank[ok]
        out.loc[rows, "pm25"] = particles[ok]
        out.loc[rows, "pm25_rank"] = rank
        out.loc[rows, "pm25_quintile"] = np.minimum(5, np.floor(rank / 20) + 1).astype(int)
        out.loc[rows, "pm25_years_used"] = n[ok]
        out.loc[rows, "pm25_years"] = [str(a) if a == b else f"{a}-{b}" for a, b in zip(begin[ok], to[ok])]
    return df.join(out.rename(columns=_free(df, columns))).set_axis(as_it_came)
