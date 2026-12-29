"""Adds the drive to the closest dialysis facility to a table with places and years, with the same numbers as the dialysis drive time finder.

    import pandas as pd
    from dialysis_drive_times import add_dialysis_drive_time

    patients = pd.read_csv("patients.csv", dtype={"tract": str})
    patients = add_dialysis_drive_time(patients, place="tract", year="first_dialysis_year")

Only the facilities that were open at the end of the year before count, so that they were there at the time of the first treatment.
How it was made: https://omar-rosales.github.io/dialysis-drive-times/
Please cite: Rosales O. Dialysis drive time finder. 2026. https://omar-rosales.github.io/dialysis-drive-times/

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
# ---- core ----
PAGE = "dialysis-drive-times/data/"


def add_dialysis_drive_time(df, place, year, same_year=False, kind=None, census=None, source=SITE):
    """Returns the table with the columns drive_minutes, drive_miles, closest_facility, facility_ccn, facility_place, facilities_of and drive_note.

    place       the column with the codes: census tracts of 2000, 2010 or 2020, block groups, counties or ZIP codes
    year        the column with the years or dates, such as the first dialysis
    same_year   False counts the facilities that were open at the end of the year before, True those at the end of the same year
    kind        "tract", "block_group", "county" or "zip". It is worked out from the codes if you leave it out
    census      2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source      a folder with a copy of the website's files, for computers without internet
    """
    book = json.loads(_get(PAGE + "index.json", source))
    lists = json.loads(_get(PAGE + "facilities.gz", source))
    names, numbers = np.array(lists["name"], object), np.array(lists["ccn"], object)
    towns = np.array([f"{c}, {s}" for c, s in zip(lists["city"], lists["state"])], object)
    as_it_came, df = df.index, df.reset_index(drop=True)
    kind, codes, note = _codes(df[place], kind, source)
    if kind in ("tract", "block_group"):
        census = _census(codes, census, source)
        codes = _names_of(census, codes, source)
    years = _years(df[year]) - (0 if same_year else 1)
    columns = ["drive_minutes", "drive_miles", "closest_facility", "facility_ccn", "facility_place", "facilities_of", "drive_note"]
    out = pd.DataFrame({c: pd.Series(None, df.index, {"drive_minutes": "float", "drive_miles": "float", "facilities_of": "Int64"}.get(c, "object")) for c in columns})
    out["drive_note"] = note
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
        minutes, miles, facility = (layers[k][1][at, when - book["first"]] for k in ("minutes", "miles", "at"))
        ok = ~np.isnan(minutes)
        out.loc[rows[~ok], "drive_note"] = "no road inside the U.S. to a dialysis facility"
        rows, facility = rows[ok], facility[ok].astype(int)
        out.loc[rows, "drive_minutes"], out.loc[rows, "drive_miles"] = minutes[ok], miles[ok]
        out.loc[rows, "closest_facility"], out.loc[rows, "facility_ccn"], out.loc[rows, "facility_place"] = names[facility], numbers[facility], towns[facility]
        out.loc[rows, "facilities_of"] = when[ok]
    return df.join(out.rename(columns=_free(df, columns))).set_axis(as_it_came)
