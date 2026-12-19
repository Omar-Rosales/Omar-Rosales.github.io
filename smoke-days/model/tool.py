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
# ---- core ----
COLUMNS = ["smoke_level", "smoke_days", "heavy_smoke_days", "any_smoke_days", "smoke_from", "smoke_to", "smoke_days_known", "smoke_note"]
PAGE = "smoke-days/data/"


def add_smoke(df, place, date, window=(0, 0), kind=None, census=None, source=SITE):
    """Returns the table with eight new columns.

    place    the column with the codes: census tracts of 2000, 2010 or 2020, block groups, counties or ZIP codes
    date     the column with the dates, such as 2015-07-04, 7/4/2015 or 04JUL2015. The month comes first, unless more of the dates
             make sense the other way around
    window   how many days before the date the window ends and begins. (0, 0) is the day itself, (0, 2) that day and the
             2 days before, and (1, 30) the 30 days before it
    kind     "tract", "block_group", "county" or "zip". It is worked out from the codes if you leave it out
    census   2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source   a folder with a copy of the website's files, for computers without internet
    """
    after, before = window
    if not 0 <= after <= before:
        raise ValueError("The window is (days before the date it ends, days before the date it begins), such as (1, 30)")
    book = json.loads(_get(PAGE + "index.json", source))
    first, last = pd.Timestamp(book["first"], 1, 1), pd.Timestamp(book["through"])
    as_it_came, df = df.index, df.reset_index(drop=True)
    kind, codes, note = _codes(df[place], kind, source)
    days = _dates(df[date])[0]
    ids = codes if kind == "county" else _tracts_2020(codes, kind, census, source)
    where = pd.Series("counties", ids.index) if kind == "county" else ids.str[:2]
    out = pd.DataFrame({c: pd.Series(pd.NA, df.index, "Int64") for c in COLUMNS[:4] + COLUMNS[6:7]}, columns=COLUMNS)
    out["smoke_from"], out["smoke_to"], out["smoke_note"] = None, None, note
    start, end = days - pd.Timedelta(before, "D"), days - pd.Timedelta(after, "D")
    out.loc[days.isna() & (out.smoke_note == ""), "smoke_note"] = "date not found"
    out.loc[ids.isna() & (out.smoke_note == ""), "smoke_note"] = "code not found"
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
    return df.join(out.rename(columns=_free(df, COLUMNS))).set_axis(as_it_came)
