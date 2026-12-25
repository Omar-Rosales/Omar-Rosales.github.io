"""Standardized incidence and mortality ratios by indirect standardization.

The expected number of cases is what the study group would have had with the
rates of a reference population, stratum by stratum. The ratio of observed to
expected cases is the SIR (or the SMR for deaths). The functions here give the
ratio, a confidence interval by one of four methods, and a two-sided p-value.

    import pandas as pd
    from sir_calculator import sir

    table = pd.read_csv("counts.csv")   # county, age, observed, population, reference_rate
    sir(table, by="county", reference_rate="reference_rate")

The web page at https://omar-rosales.github.io/sir-calculator/ does the same
arithmetic in the browser.

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
from __future__ import annotations

import math

import pandas as pd
from scipy import optimize, stats

METHODS = ("exact", "midp", "byar", "root")


def _mid(observed: float, mean: float) -> float:
    """Mid-P probability of a count up to the observed one: all smaller counts and half of the observed one."""
    return stats.poisson.cdf(observed - 1, mean) + stats.poisson.pmf(observed, mean) / 2


def count_limits(observed: float, level: float = 0.95, method: str = "exact") -> tuple[float, float]:
    """Confidence limits for the mean of a Poisson count. Divide by the expected count for the limits of the ratio.

    exact  Garwood (1936), from the chi-square distribution. Never narrower than the stated level.
    midp   Mid-P exact limits (Miettinen, 1974). Closer to the stated level on average, slightly narrower.
    byar   Byar's approximation (Breslow and Day, 1987), accurate even for small counts.
    root   Square root approximation (Vandenbroucke, 1982), the one in CDC's guidelines for unusual patterns of cancer.
    """
    tail, o = (1 - level) / 2, observed
    if method == "exact":
        return (stats.chi2.ppf(tail, 2 * o) / 2 if o > 0 else 0.0, stats.chi2.ppf(1 - tail, 2 * o + 2) / 2)
    if method == "midp":
        top = o + 10 * math.sqrt(o + 1) + 40
        lower = optimize.brentq(lambda m: _mid(o, m) - (1 - tail), 1e-300, top, xtol=1e-14, rtol=1e-14) if o > 0 else 0.0
        upper = optimize.brentq(lambda m: _mid(o, m) - tail, 1e-300, top, xtol=1e-14, rtol=1e-14)
        return lower, upper
    z = stats.norm.ppf(1 - tail)
    if method == "byar":
        lower = max(0.0, o * (1 - 1 / (9 * o) - z / (3 * math.sqrt(o))) ** 3) if o > 0 else 0.0
        return lower, (o + 1) * (1 - 1 / (9 * (o + 1)) + z / (3 * math.sqrt(o + 1))) ** 3
    if method == "root":
        return ((math.sqrt(o) - z / 2) ** 2 if math.sqrt(o) > z / 2 else 0.0, (math.sqrt(o) + z / 2) ** 2)
    raise ValueError(f"method must be one of {METHODS}")


def p_value(observed: float, expected: float, method: str = "exact") -> float:
    """Two-sided p-value for the observed count against the expected one: twice the smaller tail.

    With method "midp" each tail counts only half of the probability of the observed count itself.
    The approximate interval methods use the exact p-value.
    """
    if not expected > 0:
        return float("nan")
    if method == "midp":
        low, high = _mid(observed, expected), stats.poisson.sf(observed, expected) + stats.poisson.pmf(observed, expected) / 2
    else:
        low, high = stats.poisson.cdf(observed, expected), stats.poisson.sf(observed - 1, expected)
    return min(1.0, 2 * min(low, high))


def ratio(observed: float, expected: float, level: float = 0.95, method: str = "exact") -> dict:
    """The ratio of observed to expected cases with its interval and p-value."""
    if not expected > 0:
        return dict(observed=observed, expected=expected, sir=math.nan, low=math.nan, high=math.nan, p=math.nan)
    low, high = count_limits(observed, level, method)
    return dict(observed=observed, expected=expected, sir=observed / expected, low=low / expected, high=high / expected,
                p=p_value(observed, expected, method))


def sir(table: pd.DataFrame, by: str | list[str] | None = None, observed: str = "observed", population: str = "population",
        reference_rate: str | None = None, per: float = 1, reference_cases: str | None = None,
        reference_population: str | None = None, expected: str | None = None, level: float = 0.95,
        method: str = "exact") -> pd.DataFrame:
    """One row per group with observed and expected cases, the SIR, its interval and the p-value.

    Give the reference in one of three ways: a column of reference rates (with `per`, such as 100000),
    two columns with the cases and the population of the reference, or a column of expected cases.
    """
    data = table.copy()
    if expected is not None:
        data["_expected"] = data[expected]
    elif reference_rate is not None:
        data["_expected"] = data[population] * data[reference_rate] / per
    elif reference_cases is not None and reference_population is not None:
        rate = (data[reference_cases] / data[reference_population]).where(data[reference_population] > 0, 0.0)
        data["_expected"] = data[population] * rate
    else:
        raise ValueError("Give reference_rate, or reference_cases with reference_population, or expected.")
    keys = [by] if isinstance(by, str) else list(by or [])
    sums = data.groupby(keys, sort=False)[[observed, "_expected"]].sum() if keys else data[[observed, "_expected"]].sum().to_frame().T
    rows = [ratio(o, e, level, method) for o, e in zip(sums[observed], sums["_expected"])]
    out = pd.DataFrame(rows, index=sums.index)
    return out.reset_index() if keys else out.reset_index(drop=True)
