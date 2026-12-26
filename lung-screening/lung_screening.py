"""Eligibility for lung cancer screening under six sets of criteria, from age and smoking history.

    import pandas as pd
    from lung_screening import eligibility, summary

    people = pd.read_csv("people.csv")          # age, smoking_status, cigarettes_per_day, years_smoked, years_since_quit
    result = eligibility(people, age="age", status="smoking_status", cigarettes_per_day="cigarettes_per_day",
                         years_smoked="years_smoked", years_since_quit="years_since_quit")
    summary(result)

The criteria are those of the U.S. Preventive Services Task Force (2013 and 2021), of Medicare's national coverage
determination 210.14 (2015 and 2022) and of the American Cancer Society (2013 and 2023). Each one has an age range in
completed years, a least number of pack-years and, except for the American Cancer Society in 2023, a limit of 15 years
since quitting. The rules look only at age and smoking history. They say nothing about symptoms, health or the
shared decision-making visit, which the sources also require.

This is an independent tool for research and program planning. It is not medical advice.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import math
import re

import pandas as pd

CIGARETTES = 20
RULES = {
    "uspstf_2021": {"name": "USPSTF 2021", "ages": (50, 80), "pack_years": 20, "quit": 15},
    "cms_2022": {"name": "Medicare 2022", "ages": (50, 77), "pack_years": 20, "quit": 15},
    "acs_2023": {"name": "ACS 2023", "ages": (50, 80), "pack_years": 20, "quit": None},
    "uspstf_2013": {"name": "USPSTF 2013", "ages": (55, 80), "pack_years": 30, "quit": 15},
    "cms_2015": {"name": "Medicare 2015", "ages": (55, 77), "pack_years": 30, "quit": 15},
    "acs_2013": {"name": "ACS 2013", "ages": (55, 74), "pack_years": 30, "quit": 15},
}


def status_of(value):
    """Smoking status from a word or from the survey codes 1 to 4 (1 every day, 2 some days, 3 former, 4 never), or None."""
    v = "" if value is None or (isinstance(value, float) and math.isnan(value)) else str(value).strip().lower()
    if isinstance(value, (int, float)) and v.endswith(".0"):
        v = v[:-2]
    if re.match(r"(never|non|no$|n$|4$|not at all)", v):
        return "never"
    if re.match(r"(former|ex\b|ex-|past|quit|previous|stopped|3$)", v):
        return "former"
    if re.match(r"(current|smoker|every|some|daily|now|yes$|y$|1$|2$)", v):
        return "current"
    return None


def _number(value):
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else v


def complete(age=None, status=None, pack_years=None, per_day=None, packs_per_day=None, years=None, started=None, quit_age=None, quit_years=None):
    """Status, pack-years and years since quitting of one person, from what is known. Returns (status, pack_years, quit_years)."""
    whole = None if age is None else math.floor(age)
    if status is None:
        if (quit_years is not None and quit_years > 0) or quit_age is not None:
            status = "former"
        elif quit_years == 0:
            status = "current"
        elif pack_years == 0:
            status = "never"
    since = None
    if status == "current":
        since = 0
    elif status == "former":
        since = quit_years if quit_years is not None else (whole - quit_age if whole is not None and quit_age is not None else None)
    if pack_years is None and status == "never":
        pack_years = 0
    if pack_years is None:
        packs = packs_per_day if packs_per_day is not None else (per_day / CIGARETTES if per_day is not None else None)
        if status == "former":
            until = quit_age if quit_age is not None else (whole - quit_years if whole is not None and quit_years is not None else None)
        else:
            until = whole if status == "current" else None
        smoked = years if years is not None else (until - started if started is not None and until is not None else None)
        if packs is not None and smoked is not None:
            pack_years = packs * smoked
    if since is not None and since < 0:
        since = None
    if pack_years is not None and pack_years < 0:
        pack_years = None
    return status, pack_years, since


def judge(age, status, pack_years, quit_years, rule, within=True):
    """One rule for one person: ('eligible' | 'not eligible' | 'unknown', [reasons or what is missing])."""
    why, missing = [], []
    low, high = rule["ages"]
    if age is None:
        missing.append("age")
    elif math.floor(age) < low:
        why.append("young")
    elif math.floor(age) > high:
        why.append("old")
    if status == "never":
        why.append("never")
    else:
        if pack_years is None:
            missing.append("packyears")
        elif pack_years < rule["pack_years"]:
            why.append("packyears")
        if rule["quit"] is not None:
            if status == "former":
                if quit_years is None:
                    missing.append("quit")
                elif quit_years > rule["quit"] if within else quit_years >= rule["quit"]:
                    why.append("quit")
            elif status is None:
                missing.append("status")
    if why:
        return "not eligible", why
    return ("unknown", [m + "?" for m in missing]) if missing else ("eligible", [])


def eligibility(table, age, status=None, pack_years=None, cigarettes_per_day=None, packs_per_day=None, years_smoked=None,
                age_started=None, age_quit=None, years_since_quit=None, quit_15_counts=True):
    """The table with pack_years, years_since_quit and, for each of the six rules, the answer and the reasons.

    Give the names of the columns that the table has. Pack-years are taken from their column when there is one, and
    otherwise calculated as packs a day times years smoked, with 20 cigarettes to a pack. Years smoked can also come
    from the age at starting and the age at quitting (or the present age of a person who smokes).
    quit_15_counts: whether a person who quit exactly 15 years ago is still within the limit.
    """
    out = table.copy()
    get = lambda row, name: None if name is None else _number(row[name])
    rows = []
    for _, row in table.iterrows():
        a = get(row, age)
        s, py, since = complete(a, status_of(row[status]) if status else None, get(row, pack_years), get(row, cigarettes_per_day),
                                get(row, packs_per_day), get(row, years_smoked), get(row, age_started), get(row, age_quit), get(row, years_since_quit))
        made = {"smoking": s, "pack_years": py, "years_since_quit": since if s == "former" else None}
        for key, rule in RULES.items():
            answer, why = judge(a, s, py, since, rule, quit_15_counts)
            made[key], made[key + "_why"] = answer, " ".join(why)
        rows.append(made)
    made = pd.DataFrame(rows, index=table.index)
    for name in made.columns:
        out[name] = made[name]
    return out


def summary(result, weight=None):
    """People eligible under each rule: the number, and the share of those whose eligibility could be determined."""
    w = result[weight].fillna(0) if weight else pd.Series(1.0, index=result.index)
    lines = []
    for key, rule in RULES.items():
        yes, no = w[result[key] == "eligible"].sum(), w[result[key] == "not eligible"].sum()
        lines.append({"rule": rule["name"], "eligible": int((result[key] == "eligible").sum()), "not_eligible": int((result[key] == "not eligible").sum()),
                      "unknown": int((result[key] == "unknown").sum()), "share_eligible": yes / (yes + no) if yes + no > 0 else None})
    return pd.DataFrame(lines)
