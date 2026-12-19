"""Age-adjusted rates with confidence intervals and a check for small counts.

    import pandas as pd
    from age_adjusted_rates import adjusted_rates

    counts = pd.read_csv("example.csv")      # columns: county, age, cases, population
    print(adjusted_rates(counts, by="county"))

The formulas are the ones SEER*Stat documents:
https://seer.cancer.gov/help/seerstat/equations-and-algorithms/rate-algorithms

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""

from __future__ import annotations

import re
import unicodedata
import warnings
from collections.abc import Sequence
from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd
from scipy.stats import gamma

# Standard populations, as published at https://seer.cancer.gov/stdpopulations/
# Each one is a pair: the first age of every group, and the people in that group.
# The last group is open-ended. Single years let any age groups be put together.
STANDARDS = {
    "us2000": (
        range(91),
        [
            3794901, 3758562, 3773025, 3791001, 3869031, 3896081, 3917855, 3978143, 3903983, 4223778,
            4230322, 4027959, 3941299, 3923270, 3933929, 3952423, 3853629, 4012263, 3936904, 4064299,
            4037599, 3764802, 3555718, 3489233, 3409873, 3421099, 3328203, 3434987, 3450602, 4087176,
            3999004, 3810183, 3774385, 3840938, 4086860, 4288078, 4349620, 4469476, 4290207, 4782575,
            4666685, 4493582, 4487560, 4424004, 4407398, 4268017, 4033859, 3958468, 3681489, 3863960,
            3720935, 3504329, 3475657, 3754218, 2769220, 2749739, 2786795, 2947472, 2404462, 2418766,
            2259141, 2179759, 2132873, 2030730, 2051769, 2033933, 1862107, 1849893, 1788769, 1875238,
            1843087, 1784744, 1802080, 1674285, 1621378, 1610943, 1530137, 1450062, 1456186, 1367231,
            1172978, 1065672, 963587, 890893, 807104, 693158, 607940, 536762, 452814, 387893,
            1580606,
        ],
    ),
    "who": (
        range(91),
        [
            17917, 17802, 17701, 17613, 17536, 17470, 17414, 17366, 17327, 17293,
            17263, 17233, 17199, 17160, 17115, 17069, 17018, 16952, 16866, 16765,
            16656, 16546, 16434, 16323, 16212, 16094, 15971, 15851, 15735, 15621,
            15504, 15376, 15233, 15070, 14890, 14702, 14510, 14307, 14091, 13865,
            13629, 13391, 13163, 12949, 12745, 12538, 12320, 12091, 11845, 11585,
            11320, 11048, 10757, 10443, 10113, 9774, 9435, 9095, 8757, 8423,
            8087, 7750, 7425, 7113, 6812, 6517, 6221, 5923, 5618, 5311,
            5005, 4706, 4412, 4125, 3844, 3569, 3300, 3035, 2773, 2518,
            2271, 2033, 1807, 1594, 1392, 1203, 1025, 863, 718, 589,
            1950,
        ],
    ),
    "segi": (
        [0, 1, *range(5, 90, 5)],
        [
            24000, 96000, 100000, 90000, 90000, 80000, 80000, 60000, 60000, 60000,
            60000, 50000, 40000, 40000, 30000, 20000, 10000, 5000, 5000,
        ],
    ),
}

OPEN = 999  # the last age of an open-ended group such as 85+
# What Excel makes of 1-4, 5-9 and 10-14, also in Spanish and where people write the day first
EXCEL_DATES = {
    ("jan", 4): (1, 4), ("ene", 4): (1, 4), ("apr", 1): (1, 4), ("abr", 1): (1, 4),
    ("may", 9): (5, 9), ("sep", 5): (5, 9), ("oct", 14): (10, 14),
}


@dataclass(frozen=True)
class Rate:
    """The result for one population. Everything after `population` is per 100,000, unless you asked otherwise."""

    cases: float
    population: float
    crude: float
    adjusted: float
    low: float
    high: float
    standard_error: float


def parse_age(label: object) -> tuple[int, int]:
    """Read a label such as "45-49 years", "<1" or "85+" as (first age, last age).

    Labels in Spanish work too, such as "45 a 49 años", "Menores de 1 año" or "85 y más".
    Excel turns 1-4, 5-9 and 10-14 into dates (4-Jan, 9-May and 14-Oct). Those are read back as ages.
    """
    text = str(label).strip().lower()
    if day := re.fullmatch(r"(?:(\d{1,2})-([a-z]{3})|([a-z]{3})-(\d{1,2}))", text):
        ages = EXCEL_DATES.get((day[2] or day[3], int(day[1] or day[4])))
        if ages:
            return ages
    text = "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))  # no accents
    text = re.sub(r"\bun (?=ano)", "1 ", text)
    text = re.sub(r"\b(a partir de|desde)\b", "\u2265", text)
    text = re.sub(r"\ben adelante\b", "+", text)
    text = re.sub(r"\b(years?|yrs?|yo|old|of|ages?|aged|and|or|anos?|edad|de|y|o)\b", "", text)
    text = re.sub(r"[\u2010-\u2015\u2212]|\b(to|through|a)\b", "-", text)
    text = "" if re.search(r"\d\s+\d", text) else re.sub(r"\s+", "", text)  # "1 and 4" is not 14

    if m := re.fullmatch(r"(\d{1,3})-(\d{1,3})", text):
        first, last = int(m[1]), int(m[2])
        if first <= last:
            return first, last
    elif m := re.fullmatch(r"(\d{1,3})(\+|plus|over|older|up|above|more|mas|mayor(?:es)?)", text):
        return int(m[1]), OPEN
    elif m := re.fullmatch(r"(>=|\u2265|>|over|mas|mayor(?:es)?)(\d{1,3})", text):
        return int(m[2]) + (m[1] not in (">=", "\u2265")), OPEN
    elif m := re.fullmatch(r"(<=|\u2264|upto|hasta|<|under|lessthan|below|menos|menor(?:es)?)(\d{1,3})", text):
        last = int(m[2]) - (m[1] not in ("<=", "\u2264", "upto", "hasta"))
        if last >= 0:
            return 0, last
    elif re.fullmatch(r"\d{1,3}", text):
        return int(text), int(text)
    raise ValueError(f"Could not read {label!r} as an age group. Use labels such as 45-49 or 85+.")


def age_name(ages: tuple[int, int]) -> str:
    first, last = ages
    return f"{first}+" if last == OPEN else str(first) if first == last else f"{first}-{last}"


def check_ages(groups: list[tuple[int, int]]) -> None:
    """Make sure that the age groups, in order, neither overlap nor leave a gap."""
    for before, after in zip(groups, groups[1:]):
        if after[0] <= before[1]:
            raise ValueError(f"Age groups {age_name(before)} and {age_name(after)} overlap.")
        if after[0] > before[1] + 1:
            raise ValueError(f"There is no age group between {age_name(before)} and {age_name(after)}.")


def standard_population(groups: list[tuple[int, int]], standard: str = "us2000") -> list[int]:
    """Count the people that the standard population has in each age group."""
    starts, people = STANDARDS[standard]
    starts = [*starts, OPEN + 1]
    totals = []
    for first, last in groups:
        if first not in starts or last + 1 not in starts:
            raise ValueError(f"The {standard} standard population cannot be split into ages {age_name((first, last))}.")
        totals.append(sum(n for start, n in zip(starts, people) if first <= start <= last))
    return totals


def age_adjust(cases, population, standard, *, per: float = 100_000, level: float = 0.95, method: str = "tiwari") -> Rate:
    """Adjust one population's rate for age. Give three lists with one number for each age group.

    `method` picks the confidence interval. "tiwari" is the 2006 modification by Tiwari, Clegg and Zou.
    "fay-feuer" is the original gamma method from 1997, which is wider when a small age group weighs a lot.
    """
    cases, population, standard = (np.asarray(x, dtype=float) for x in (cases, population, standard))
    if (cases < 0).any() or (population < 0).any():
        raise ValueError("Cases and populations cannot be negative.")
    if (cases[population == 0] > 0).any():
        raise ValueError("An age group has cases but no population.")
    if population.sum() == 0:
        raise ValueError("The population is zero in every age group.")

    # What one case in each age group adds to the rate
    lived_in = population > 0
    weight = np.zeros_like(population)
    weight[lived_in] = standard[lived_in] / standard.sum() / population[lived_in]

    rate = weight @ cases
    variance = weight**2 @ cases

    # The upper limit allows for one more case. The two methods differ in how much that case weighs.
    w = weight[lived_in]
    if method == "tiwari":
        extra, extra_variance = w.mean(), (w**2).mean()
    elif method == "fay-feuer":
        extra, extra_variance = w.max(), w.max() ** 2
    else:
        raise ValueError('The method is "tiwari" or "fay-feuer".')

    def quantile(p: float, mean: float, var: float) -> float:
        return gamma.ppf(p, mean**2 / var, scale=var / mean)

    tail = (1 - level) / 2
    return Rate(
        cases=float(cases.sum()),
        population=float(population.sum()),
        crude=float(cases.sum() / population.sum() * per),
        adjusted=float(rate * per),
        low=float(quantile(tail, rate, variance) * per) if rate > 0 else 0.0,
        high=float(quantile(1 - tail, rate + extra, variance + extra_variance) * per),
        standard_error=float(np.sqrt(variance) * per),
    )


def adjusted_rates(
    data: pd.DataFrame,
    by: str | Sequence[str] = (),
    *,
    age: str = "age",
    cases: str = "cases",
    population: str = "population",
    standard: str = "us2000",
    per: float = 100_000,
    level: float = 0.95,
    method: str = "tiwari",
    flag_below: int = 16,
    flag_zero: bool = True,
) -> pd.DataFrame:
    """Work out an age-adjusted rate for each group in a table with one row per age group.

    Rows for the same group and age are added together, which is how to combine several years or both sexes.
    A missing count or population stops the calculation, because a hidden count is not the same as 0 cases.
    `too_few` marks counts under 16, the limit in U.S. Cancer Statistics. For Medicare data, where 1 to 10
    cannot be shown, use `flag_below=11, flag_zero=False`.
    """
    by = [by] if isinstance(by, str) else list(by)
    data = data.reset_index(drop=True)
    ages = {label: parse_age(label) for label in data[age].unique()}
    groups = sorted(set(ages.values()))
    check_ages(groups)
    people = standard_population(groups, standard)

    first_age = data[age].map(lambda label: ages[label][0])
    unnamed = int(data[by].isna().any(axis=1).sum()) if by else 0
    if unnamed:
        raise ValueError(f"The {' or '.join(map(str, by))} is empty on {unnamed} of the rows. "
                         "Fill it in, for example with ffill() if the cells were merged.")
    parts = data.groupby(by, sort=False) if by else [((), data)]
    rows = []
    for key, part in parts:
        name = ", ".join(map(str, key)) or "The table"
        blank = set(first_age[part.index[part[[cases, population]].isna().any(axis=1)]])
        if blank:
            listed = ", ".join(age_name(g) for g in groups if g[0] in blank)
            raise ValueError(f"{name} is missing a number for ages {listed}. Write 0 if there were no cases. "
                             "If the count is hidden, combine years, places or ages until none is.")
        sums = part[[cases, population]].groupby(first_age).sum()
        missing = [age_name(g) for g in groups if g[0] not in sums.index]
        if missing:
            raise ValueError(f"{name} has no row for ages {', '.join(missing)}. Add one, with 0 cases if there were none.")
        empty = [age_name(g) for g in groups if sums.loc[g[0], population] == 0]
        if empty and len(empty) < len(groups):
            warnings.warn(f"{name} has nobody at ages {', '.join(empty)}. The rate at those ages counts as 0, which lowers the age-adjusted rate.", stacklevel=2)
        rate = age_adjust(sums[cases], sums[population], people, per=per, level=level, method=method)
        too_few = rate.cases < flag_below and (rate.cases > 0 or flag_zero)
        rows.append({**dict(zip(by, key)), **asdict(rate), "too_few": too_few})
    return pd.DataFrame(rows)


def hide_small_counts(rates: pd.DataFrame) -> pd.DataFrame:
    """Blank the numbers of every row marked `too_few`, so that the table is ready to share."""
    private = ["cases", "crude", "adjusted", "low", "high", "standard_error"]
    shared = rates.copy()
    shared.loc[shared["too_few"], private] = np.nan
    return shared
