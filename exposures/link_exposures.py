"""Adds six area-level exposures to a table of places and dates in one step, with the same numbers as the exposure linker.

    import pandas as pd
    from link_exposures import add_exposures

    cases = pd.read_csv("cases.csv", dtype={"tract": str})
    cases = add_exposures(cases, place="tract", date="diagnosis_date")

Every row gets heat, wildfire smoke, fine particles (PM2.5), light at night, the deprivation index and the drive to the closest
cancer center. Each measure is worked out by the Python file of its own tool, so save these six files in the same folder as this one:
heat_by_tract.py, smoke_days.py, air_pollution.py, light_at_night.py, deprivation.py and drive_times.py. They are on
https://omar-rosales.github.io/tools.html#code. How it was made: https://omar-rosales.github.io/exposures/
Please cite: Rosales O. Exposure linker. 2026. https://omar-rosales.github.io/exposures/

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import pandas as pd

SITE = "https://omar-rosales.github.io/"
PARTS = ("heat", "smoke", "air", "light", "readi", "drive")
# Two columns of the heat tool have names that would be unclear beside the columns of the other tools
RENAME = {"days": "heat_days", "summer_days": "heat_summer_days"}


def add_exposures(df, place, date, days=365, annual="before", light_record="long", parts=PARTS, kind=None, census=None, source=SITE):
    """Returns the table with the columns of every measure that was asked for.

    place         the column with the codes: census tracts of 2000, 2010 or 2020, block groups or ZIP codes
    date          the column with the dates, such as 2015-07-04, 7/4/2015 or 04JUL2015
    days          how many days before the date the daily measures (heat and smoke) cover. The period ends on the day before the date
    annual        "before" takes the yearly measures (fine particles, light, deprivation, cancer centers) from the year before the date, "same" from its year
    light_record  "long" for the record from 1992 to 2025, which gives ranks only, or "light" for the measured record from 2012 to 2024
    parts         the measures to add, any of "heat", "smoke", "air", "light", "readi" and "drive"
    kind          "tract", "block_group" or "zip". It is worked out from the codes if you leave it out
    census        2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source        a folder with a copy of the website's files, for computers without internet

    The deprivation index is the one of the census tract, also for block groups, and for a ZIP code it is the one of the
    tract where most of its people live. It covers the five years that end with the year that `annual` gives.
    """
    import heat_by_tract as heat_tool
    unknown = set(parts) - set(PARTS)
    if unknown or not parts:
        raise ValueError(f"parts can hold {', '.join(PARTS)}")
    if annual not in ("before", "same"):
        raise ValueError('annual is "before" or "same"')
    as_it_came, work = df.index, df.reset_index(drop=True)
    kind, codes, _ = heat_tool._codes(work[place], kind, source)
    if kind == "county":
        raise ValueError("These are county codes. For counties, download the county file from the page of the exposure linker")
    (day,) = heat_tool._dates(work[date])
    helper = work.assign(_x_from=day - pd.Timedelta(days, "D"), _x_to=day - pd.Timedelta(1, "D"), _x_day=day, _x_year=day.dt.year - (annual == "before"))
    out, base = work.copy(), str(source).rstrip("/")
    same = dict(kind=kind, census=census, source=source)
    for part in [p for p in PARTS if p in parts]:
        if part == "heat":
            got = heat_tool.add_heat(helper, place, "_x_from", "_x_to", **same).rename(columns=RENAME)
        elif part == "smoke":
            import smoke_days
            got = smoke_days.add_smoke(helper, place, "_x_day", window=(1, days), **same)
        elif part == "air":
            import air_pollution
            got = air_pollution.add_pm25(helper, place, "_x_day", years_before=0 if annual == "same" else 1, **same)
        elif part == "light":
            import light_at_night
            got = light_at_night.add_light(helper, place, "_x_day", years_before=0 if annual == "same" else 1, record=light_record, **same)
        elif part == "drive":
            import drive_times
            got = drive_times.add_drive_time(helper, place, "_x_day", same_year=annual == "same", **same)
        else:
            import deprivation
            # The index of the tract: a block group is cut to its tract, and a ZIP code takes the tract where most of its people live
            tract = heat_tool._tracts_2020(codes, kind, census, source) if kind == "zip" else codes.str.slice(0, 11)
            found = tract.notna() & (tract != "")
            asked = helper.assign(_x_tract=tract.where(found, "0")[found], _x_release=helper["_x_year"])[found]
            where = base + "/deprivation-index/data" if base.startswith("http") else str(pd.io.common.stringify_path(source)) + "/deprivation-index/data"
            got = deprivation.add_deprivation(asked, "_x_tract", year="_x_release", rule="ending", census=2020 if kind == "zip" else census, source=where).reindex(helper.index)
            got.loc[~found, "readi_note"] = "code not found"
        new = [c for c in got.columns if c not in helper.columns and c not in out.columns and not c.startswith("_x_")]
        out[new] = got[new].to_numpy()
    out.index = as_it_came
    return out
