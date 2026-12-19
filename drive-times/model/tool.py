"""Adds the drive to the closest NCI-designated cancer center to a table with places and years, with the same numbers as the drive time finder.

    import pandas as pd
    from drive_times import add_drive_time

    cases = pd.read_csv("cases.csv", dtype={"tract": str})
    cases = add_drive_time(cases, place="tract", year="diagnosis_year")

Only the centers that were designated by the end of the year before count, so that they were there at the time of the diagnosis.
How it was made: https://omar-rosales.github.io/drive-times/
Please cite: Rosales O. Drive time finder. 2026. https://omar-rosales.github.io/drive-times/

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
# ---- core ----
PAGE = "drive-times/data/"


def add_drive_time(df, place, year, same_year=False, kind=None, census=None, source=SITE):
    """Returns the table with the columns drive_minutes, drive_miles, closest_center, center_place, centers_of and drive_note.

    place       the column with the codes: census tracts of 2000, 2010 or 2020, block groups, counties or ZIP codes
    year        the column with the years or dates, such as the diagnosis
    same_year   False counts the centers that were designated by the end of the year before, True those by the end of the same year
    kind        "tract", "block_group", "county" or "zip". It is worked out from the name of the column if you leave it out
    census      2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source      a folder with a copy of the website's files, for computers without internet
    """
    kind = kind or ("zip" if re.search("zip|zcta|postal", place, re.I) else "block_group" if re.search("block|bg", place, re.I) else "county" if re.search("county|fips", place, re.I) else "tract")
    book = json.loads(_get(PAGE + "index.json", source))
    names = np.array([p["name"] for p in book["places"]], object)
    towns = np.array([f'{p["city"]}, {p["state"]}' for p in book["places"]], object)
    codes = _clean(df[place], kind)
    if kind in ("tract", "block_group"):
        codes = _old_connecticut(codes, source)
        census = _census(codes, census, source)
    text = df[year].astype("string").str.extract(r"\b((?:19|20)\d{2})(?!\d)")[0]
    years = pd.to_numeric(text, errors="coerce") - (0 if same_year else 1)
    columns = ["drive_minutes", "drive_miles", "closest_center", "center_place", "centers_of", "drive_note"]
    out = pd.DataFrame({c: pd.Series(None, df.index, {"drive_minutes": "float", "drive_miles": "float", "centers_of": "Int64"}.get(c, "object")) for c in columns})
    out["drive_note"] = ""
    out.loc[codes.isna(), "drive_note"] = "code not found"
    out.loc[years.isna() & (out.drive_note == ""), "drive_note"] = "year not found"
    good = out.index[out.drive_note == ""]
    area = pd.Series("counties.gz" if kind == "county" else "zips.gz", good) if kind in ("county", "zip") else "tracts/" + str(census) + "/" + codes[good].str[:2] + ".gz"
    for name, rows in area.groupby(area).groups.items():
        try:
            ids, layers, _ = _pack(PAGE + name, source)
        except (HTTPError, FileNotFoundError):
            out.loc[rows, "drive_note"] = "code not found"
            continue
        at = ids.get_indexer(codes[rows])
        out.loc[rows[at < 0], "drive_note"] = "code not found"
        rows, at = rows[at >= 0], at[at >= 0]
        when = years[rows].astype(int).to_numpy()
        ok = (when >= book["first"]) & (when <= book["last"])
        out.loc[rows[~ok], "drive_note"] = "no data for these years"
        rows, at, when = rows[ok], at[ok], when[ok]
        minutes, miles, center = (layers[k][1][at, when - book["first"]] for k in ("minutes", "miles", "at"))
        ok = ~np.isnan(minutes)
        out.loc[rows[~ok], "drive_note"] = "no road to a cancer center"
        rows, center = rows[ok], center[ok].astype(int)
        out.loc[rows, "drive_minutes"], out.loc[rows, "drive_miles"] = minutes[ok], miles[ok]
        out.loc[rows, "closest_center"], out.loc[rows, "center_place"] = names[center], towns[center]
        out.loc[rows, "centers_of"] = when[ok]
    return df.join(out.rename(columns=_free(df, columns)))
