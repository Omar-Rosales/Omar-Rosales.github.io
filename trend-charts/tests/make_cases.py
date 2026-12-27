"""Saves answers from trend_charts.py, so that trends.test.mjs can check the page against them.

After changing the Python, run   python trend-charts/tests/make_cases.py
With --check it writes nothing and fails if the saved answers are out of date.

The three nci_ files are the sample data that the National Cancer Institute gives with Joinpoint.
"""

import json
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
from trend_charts import SEER_AGES, Series, average, choose_by_shuffling, cluster, cluster_ages, compare_averages, compare_groups, compare_trends, describe, estimates, fit_trends, place_intervals, rates_from_counts, room_for, score, search, time_name, to_time, usual_most  # noqa: E402

# The numbers of the model estimates, in the order in which the page is checked against them
JUMP = ["at", "ratio", "low", "high", "p", "value_se", "ratio_se", "ratio_low", "ratio_high", "ratio_p"]
ESTIMATES = [f"{a}{b}" for a in ("intercept", "slope", "change") for b in ("", "_se", "_t", "_p")] + ["covariance"]


def series():
    """The sample data from NCI, and made-up rates with known changes."""
    for file, by in (("nci_sex_2000_2021", "group"), ("nci_race_sex_2000_2021", ["race", "sex"]), ("nci_sex_1975_2009", "sex")):
        for _, rows in pd.read_csv(HERE / f"{file}.csv").groupby(by, sort=False):
            yield rows.year.to_numpy(), rows.rate.to_numpy(), rows.se.to_numpy()
    rng = np.random.default_rng(2026)
    for i in range(60):
        n = int(rng.integers(6, 34))
        years = 1990 + np.arange(n)
        if i % 4 == 0:
            years = np.delete(years, n // 2)  # a missing year
        turn = rng.uniform(0.2, 0.8, 2) * n + 1990
        level = rng.uniform(0, 5) + rng.normal(0, 0.04) * (years - 1990) + sum(rng.normal(0, 0.06) * np.clip(years - t, 0, None) for t in turn)
        rates = np.exp(level + rng.normal(0, rng.uniform(0.005, 0.08), len(years)))
        errors = None if i % 3 == 0 else rates * rng.uniform(0.01, 0.06, len(years))
        yield years, rates.round(6), None if errors is None else errors.round(6)


def cases():
    made = []
    for i, (years, rates, errors) in enumerate(series()):
        n, least = len(years), [2, 2, 3, 4][i % 4]
        room = max(0, min(room_for(n, least, least), (n - 3) // 3))
        most = min(room, usual_most(n), 4)
        s = Series(years, rates, errors)
        models = search(s, most, least, least)
        scores = score(s, models)
        answer = {"scores": scores[["sse", "weight", "bic", "bic3", "wbic", "mbic"]].to_numpy().tolist(), "models": []}
        for m in models:
            t = describe(s, m)[0]
            means = [average(t), average(t, years[-1] - 4)]
            answer["models"].append({"segments": t[["from", "to", "apc", "low", "high", "p"]].to_numpy().tolist(), "averages": [[a[c] for c in ("from", "to", "aapc", "low", "high", "p")] for a in means],
                                     "estimates": estimates(s, m)[ESTIMATES].to_numpy().tolist()})
        if i % 5 == 1 and most:
            k, tests = choose_by_shuffling(s, models, ends=least, between=least, draws=999)
            answer["shuffle"] = {"k": k, "tests": [[t["few"], t["many"], t["p"], t["draws"]] for t in tests]}
        made.append({"years": years.tolist(), "rates": rates.tolist(), "errors": None if errors is None else errors.tolist(), "most": most, "least": least, "answer": answer})
    return made


# Every option on a few series. The names of the options are those of the page.
OPTIONS = [
    {"scale": "linear"}, {"phi": 0.2}, {"phi": "estimate"}, {"jump": 0.5}, {"jump": 0.6, "ratio": 0.97, "spread": 0.004}, {"finer": 1}, {"finer": 3, "phi": 0.1},
    {"choose": "mbic"}, {"choose": "data"}, {"choose": "bic3", "jump": 0.4, "phi": 0.15}, {"intervals": "resampled", "draws": 501}, {"intervals": "resampled", "draws": 301, "jump": 0.5},
    {"scale": "linear", "intervals": "resampled", "draws": 301, "choose": 2}, {"choose": "shuffle", "jump": 0.5, "draws": 499}, {"finer": 1, "jump": 0.5, "choose": 1}, {"choose": "bic", "worth": 3.0},
    {"level": 0.9}, {"level": 0.99, "intervals": "resampled", "resamples": 301}, {"fewest": 1}, {"fewest": 1, "choose": "shuffle", "draws": 499}, {"ends": 3, "between": 2}, {"ends": 2, "between": 4, "choose": "bic"},
    {"choose": "shuffle", "alpha": 0.2, "seed": 99, "draws": 499}, {"level": 0.8, "jump": 0.5}, {"fewest": 2, "choose": "data"}, {"level": 0.9, "scale": "linear", "phi": 0.2},
    {"intervals": "resampled", "resamples": 301, "reseed": 4321}, {"intervals": "resampled", "resamples": 201, "reseed": 77, "choose": 1, "level": 0.9},
    {"choose": "shuffle", "draws": 999, "early": True}, {"choose": "shuffle", "draws": 499, "early": True, "fewest": 1, "alpha": 0.1},
]


def options():
    made, all_series = [], [q for q in series() if len(q[0]) >= 12]

    def add(years, rates, errors, o):
        n = len(years)
        if "jump" in o:  # a share of the way through the years
            o["jump"] = int(years[int(o["jump"] * n)])
        if errors is None:
            o.pop("spread", None)
        o["most"] = min(3, max(0, min(room_for(n, 2, 2), (n - 4) // 3)))
        o["ranges"] = [[int(years[2]), int(years[-2])]]
        t = fit_trends(pd.DataFrame({"year": years, "rate": rates, **({} if errors is None else {"se": errors})}), periods=o["ranges"], ratio_se=o.get("spread", 0.0),
                       resample_seed=o.get("reseed", 10000), stop_early=o.get("early", False), joinpoint_level=o.get("levels", {}).get("places"), average_level=o.get("levels", {}).get("means"),
                       jump_level=o.get("levels", {}).get("jump"), jump_as=o.get("jumpAs"), covariance=o.get("cov"), errors_as=o.get("errorsAs"), design_df=o.get("designDf"),
                       **{k: v for k, v in o.items() if k not in ("ranges", "spread", "reseed", "early", "levels", "jumpAs", "cov", "errorsAs", "designDf")})
        columns = ["from", "to", "apc", "low", "high", "p"]
        answer = {"segments": t.segments[columns].to_numpy().tolist(), "averages": t.averages[["from", "to", "aapc", "low", "high", "p"]].to_numpy().tolist(),
                  "places": t.joinpoints[["year", "low", "high"]].to_numpy().tolist(), "trend": t.yearly.trend.tolist(),
                  "estimates": t.estimates[ESTIMATES].to_numpy().tolist(), "check": t.checks[["lag1", "limit", "flagged", "joinpoints_if_correlated"]].iloc[0].astype(float).tolist(),
                  "choices": [] if t.choices.empty else t.choices.joinpoints.tolist(), "chosen": int(t.models.joinpoints[t.models.chosen].iloc[0]),
                  "tests": [] if t.tests is None or t.tests.empty else t.tests[["few", "many", "p", "level", "draws"]].to_numpy(float).tolist()}
        if o.get("jump") and not o.get("ratio"):
            answer["jump"] = t.jumps[JUMP].iloc[0].tolist()
        if "cov" in o:
            # How the scatter compares with the matrix, and one over the degrees of freedom of the intervals, which is 0 for the normal distribution
            answer["matrix"] = [*t.checks[["scatter", "scatter_df", "scatter_p"]].iloc[0].astype(float), 1 / t.estimates.df.iloc[0]]
        made.append({"years": years.tolist(), "rates": rates.tolist(), "errors": None if errors is None else errors.tolist(), "options": o, "answer": answer})

    for i, (years, rates, errors) in enumerate(all_series[j] for j in range(0, len(all_series), 2)):
        add(years, rates, errors, dict(OPTIONS[i % len(OPTIONS)]))
    # Rates whose chance errors carry over from one year to the next, which the check has to notice
    rng, years = np.random.default_rng(7), np.arange(1985, 2020)
    for o in ({}, {"choose": "bic3"}, {"choose": "data", "fewest": 1}):
        error = np.zeros(len(years))
        for i in range(1, len(error)):
            error[i] = 0.85 * error[i - 1] + rng.normal(0, 0.03)
        add(years, np.exp(3 - 0.01 * (years - 1985) + error).round(6), None, dict(o))
    # A level of its own for the joinpoints, the averages and the jump, and permutation tests that stop by the B-value rule
    for o, j in (({"level": 0.9, "levels": {"places": 0.99, "means": 0.95}}, 1), ({"intervals": "resampled", "resamples": 301, "levels": {"places": 0.8, "means": 0.99}}, 3),
                 ({"jump": 0.5, "levels": {"jump": 0.9, "means": 0.99}}, 5), ({"choose": "shuffle", "draws": 999, "early": "bvalue"}, 7), ({"choose": "shuffle", "early": "bvalue", "alpha": 0.1}, 9)):
        add(*all_series[j], dict(o))
    # A jump with everything around it computed as NCI's program does, by every rule and with a joinpoint right beside the jump
    for o, j in (({"jump": 0.5, "jumpAs": "program"}, 1), ({"jump": 0.5, "jumpAs": "program", "choose": "shuffle", "draws": 499}, 3), ({"jump": 0.4, "jumpAs": "program", "choose": "data"}, 5),
                 ({"jump": 0.6, "jumpAs": "program", "choose": "mbic", "level": 0.9}, 7), ({"jump": 0.5, "jumpAs": "program", "intervals": "resampled", "resamples": 301}, 9), ({"jump": 0.5, "jumpAs": "program", "phi": 0.2, "choose": "bic"}, 11)):
        add(*all_series[j], dict(o))
    bent = np.exp(1 + 0.02 * (years - 1985) - 0.05 * np.clip(years - 2001, 0, None) - 0.2 * (years >= 2002) + rng.normal(0, 0.01, len(years))).round(6)
    for o in ({"jump": 2002, "jumpAs": "program", "choose": 1}, {"jump": 2002, "choose": 1}, {"jump": 2002, "jumpAs": "program", "choose": 2}):
        add(years, bent, None, dict(o, jump=(2002 - 1985) / len(years) + 1e-9))
    # A straight line with noise, where the B-value rule stops each test early as not significant
    add(years, np.exp(3 + 0.01 * (years - 1985) + rng.normal(0, 0.02, len(years))).round(6), None, {"choose": "shuffle", "early": "bvalue"})
    # Estimates from a survey whose years share sampled clusters, with their variance-covariance matrix: every year has an error of
    # its own, neighboring years share part of it, all years share a little, and two random directions make the matrix a general one
    rng = np.random.default_rng(11)
    for i, o in enumerate(({}, {"errorsAs": "matrix"}, {"errorsAs": "matrix", "designDf": 28}, {"scale": "linear", "choose": "shuffle", "draws": 499}, {"jump": 0.5, "choose": "data"},
                           {"jump": 0.45, "jumpAs": "program", "choose": 1}, {"jump": 0.6, "ratio": 0.95, "spread": 0.01}, {"intervals": "resampled", "resamples": 301}, {"finer": 1},
                           {"ends": 2, "between": 1, "choose": 2}, {"errorsAs": "matrix", "jump": 0.5, "level": 0.9, "choose": 1}, {"choose": "bic3", "errorsAs": "matrix", "designDf": 40, "levels": {"means": 0.9}})):
        n = 14 + i % 3
        years, lag = 2005 + np.arange(n), abs(np.arange(n)[:, None] - np.arange(n))
        level = np.exp(3 + 0.03 * np.arange(n) - 0.07 * np.clip(np.arange(n) - n // 2, 0, None) + (0.12 * (np.arange(n) >= n // 2) if "jump" in o else 0))
        extra = rng.normal(0, 0.25, (n, 2))
        together = 0.15 + 0.45 * 0.6 ** lag + 0.4 * (lag == 0) + extra @ extra.T
        spread = level * rng.uniform(0.02, 0.05, n) / np.sqrt(np.diag(together))
        cov = np.array([[float(f"{v:.10g}") for v in row] for row in np.outer(spread, spread) * together])
        cov = np.triu(cov) + np.triu(cov, 1).T
        rates = (level + np.linalg.cholesky(cov) @ rng.normal(0, 1, n)).round(5)
        add(years, rates, np.sqrt(np.diag(cov)).round(6) if i % 2 else None, dict(o, cov=cov.tolist()))
    return made


def pairs():
    """Men and women in the sample data from NCI, and whether their trends differ."""
    data, made = pd.read_csv(HERE / "nci_sex_1975_2009.csv"), []
    names = list(data.sex.unique())
    for k, phi in ((0, 0.0), (1, 0.0), (2, 0.1)):
        t = compare_trends(data, "sex", names[0], names[1], k, phi=phi, draws=499)
        made.append({"names": names[:2], "joinpoints": k, "phi": phi, "answer": {"joins": t.joinpoints.tolist(), "f": t.f.tolist(), "p": t.p.tolist()}})
    # Both groups with a matrix: a quarter of every year's error is shared by all years of the group
    shared, matrices = 0.25, {}
    for name in names[:2]:
        se = data.se[data.sex == name].to_numpy()
        matrices[name] = np.outer(se, se) * (shared + (1 - shared) * np.eye(len(se)))
    t = compare_trends(data, "sex", names[0], names[1], 1, draws=499, covariance=matrices)
    made.append({"names": names[:2], "joinpoints": 1, "phi": 0.0, "shared": shared, "answer": {"joins": t.joinpoints.tolist(), "f": t.f.tolist(), "p": t.p.tolist()}})
    return made


def groups():
    """Every pair of the groups in the sample data from NCI: the tests with their numbers of joinpoints, and whether the average changes differ."""
    data, made = pd.read_csv(HERE / "nci_sex_1975_2009.csv"), []
    for o in ({"choose": "wbic"}, {"choose": "bic3", "most": 3, "least": 3}, {"choose": "shuffle", "most": 2, "alpha": 0.1}, {"choose": 1}, {"choose": "data", "fewest": 1, "most": 4},
              {"choose": "shuffle", "most": 2, "alpha": 0.01, "selectAlpha": 0.2, "selectDraws": 199}):
        # selectAlpha and selectDraws belong to the permutation tests that choose the joinpoints, alpha and draws to the comparison
        mine = {k: v for k, v in o.items() if not k.startswith("select")}
        t = compare_groups(data, "sex", draws=299, select_alpha=o.get("selectAlpha"), select_draws=o.get("selectDraws"), **mine)
        fitted = fit_trends(data, by="sex", recent=10, level=0.9, **{**mine, "draws": o.get("selectDraws", 299), **({"alpha": o["selectAlpha"]} if "selectAlpha" in o else {})})
        apart = compare_averages(fitted)
        made.append({"options": o, "answer": {"tests": [[r.alone_first, r.alone_second, r.together, r.k, *r.joinpoints, r.f, r.p, float(r.different)] for r in t.itertuples()],
                                               "averages": apart[["from", "to", "first_change", "second_change", "difference", "low", "high", "z", "p"]].to_numpy().tolist()}})
    return made


def counts():
    """Rates, proportions, percents and counts worked out from counts: the table as text, the choices, and the answer."""
    sys.path.insert(0, str(HERE.parent.parent / "rate-calculator"))
    from age_adjusted_rates import parse_age, standard_population
    nci, made = json.loads((HERE / "nci_calculated.json").read_text()), []

    def add(table, options, **how):
        answer = rates_from_counts(table, **how)
        names = answer[how["by"]].astype(str) if how.get("by") else pd.Series("", answer.index)
        year = how.get("year", "year")
        made.append({"text": table.to_csv(sep="\t", index=False), "options": options,
                     "answer": [{"name": name, "points": [[int(r[year]), float(r.rate), float(r.se) if r.se > 0 else None] for _, r in part.sort_values(year).iterrows()]}
                                for name, part in answer.groupby(names.to_numpy(), sort=False)]})
        return answer

    # NCI's two samples: the Python function has to give what NCI's program gave
    age = pd.read_csv(HERE / "nci_age_counts.txt", sep="\t")
    age.columns = ["Sex", "Year", "Age recode", "Count", "Population", "Std Pop"]
    found = rates_from_counts(age, by="Sex", year="Year", count="Count", population="Population", age="Age recode", standard="Std Pop")
    for g in nci["age"]:
        mine = found[found.Sex == int(g["name"])]
        assert np.allclose(mine.rate, g["rates"], rtol=1e-9, atol=0) and np.allclose(mine.se, g["errors"], rtol=1e-9, atol=0), "age-adjusted rates are not those of NCI's program"
    crude = pd.read_csv(HERE / "nci_crude_counts.txt", sep="\t")
    crude.columns = ["Sex", "Year", "Count", "Population"]
    found = rates_from_counts(crude, by="Sex", year="Year", count="Count", population="Population")
    for g in nci["crude"]:
        assert np.allclose(found[found.Sex == int(g["name"])].rate, g["rates"], rtol=1e-9, atol=0), "crude rates are not those of NCI's program"

    # Made-up tables for the other kinds
    rng, years = np.random.default_rng(11), np.arange(2004, 2016)
    plain = pd.DataFrame({"Area": np.repeat(["North", "South"], len(years)), "Year": np.tile(years, 2), "Cases": rng.poisson(40, 2 * len(years)), "Population": rng.integers(90_000, 140_000, 2 * len(years))})
    plain.loc[3, "Cases"] = 0
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        add(plain, {}, by="Area", year="Year", count="Cases", population="Population")
        add(plain, {"per": 1000}, by="Area", year="Year", count="Cases", population="Population", per=1000)
        add(plain[["Area", "Year", "Cases"]], {}, by="Area", year="Year", count="Cases", kind="count")
        add(plain, {"kind": "count"}, by="Area", year="Year", count="Cases", kind="count")
    survey = pd.DataFrame({"Year": years, "Yes": rng.integers(200, 900, len(years)), "Respondents": rng.integers(1500, 2500, len(years))})
    add(survey, {"kind": "proportion"}, year="Year", count="Yes", population="Respondents", kind="proportion")
    add(survey, {"kind": "percent"}, year="Year", count="Yes", population="Respondents", kind="percent")
    # Counts by age group, with the table's own standard population, with delay factors, and with a standard that the page brings
    labels = ["0-14", "15-44", "45-64", "65-74", "75-84", "85+"]
    groups = [parse_age(a) for a in labels]
    rows = [{"Sex": sex, "Year": int(y), "Age group": a, "Cases": int(rng.poisson(m * (1 + .3 * k))), "Population": int(rng.integers(20_000, 90_000)), "Standard population": w,
             "Delay factor": round(1 + max(0, y - 2012) * .03 * (1 + i / 10), 4)}
            for k, sex in enumerate(["Women", "Men"]) for y in years for i, (a, m, w) in enumerate(zip(labels, [1, 6, 30, 45, 50, 25], [22, 40, 24, 8, 4, 2]))]
    by_age = pd.DataFrame(rows)
    by_age.loc[5, ["Cases", "Population"]] = [0, 0]
    how = dict(by="Sex", year="Year", count="Cases", population="Population", age="Age group")
    add(by_age.drop(columns="Delay factor"), {}, standard="Standard population", **how)
    add(by_age.drop(columns="Delay factor"), {"per": 10000}, standard="Standard population", per=10000, **how)
    add(by_age, {}, standard="Standard population", delay="Delay factor", **how)
    for key in ("us2000", "who", "segi"):
        people = dict(zip(labels, standard_population(groups, key)))
        answer = rates_from_counts(by_age.assign(own=by_age["Age group"].map(people)), standard="own", **how)
        table = by_age.drop(columns=["Delay factor", "Standard population"])
        made.append({"text": table.to_csv(sep="\t", index=False), "options": {"standard": key},
                     "answer": [{"name": name, "points": [[int(r.Year), float(r.rate), float(r.se)] for _, r in part.iterrows()]} for name, part in answer.groupby("Sex", sort=False)]})
    return made


def times():
    """Points in time that are not whole years: the numbers that to_time gives them, what they are called, and the trends through them.

    The numbers are saved with every digit, because the page has to arrive at the very same ones.
    """
    made, rng = [], np.random.default_rng(11)

    def add(values, fit=None, span=False, **o):
        x = to_time(values, **{k: v for k, v in o.items() if k != "table"})
        a = x.attrs
        said = lambda **how: [None if v != v else time_name(v, a["step"], a["per"], a["shift"], a["weeks"], **how) for v in x]
        case = {"values": list(values), "options": o, "exact": [repr(float(v)) for v in x], "attrs": a, "names": None if span else said(),
                "long": None if span else said(long=True), "spanish": None if span else said(language="es", long=True), "answer": {}}
        if fit is not None:
            fit = dict(fit)
            # A trend that turns once, with chance errors, through the points that have a number
            keep = x.notna().to_numpy()
            n, turn = int(keep.sum()), int(keep.sum() * fit.pop("turn", 0.55))
            steps = np.arange(n)
            rates = (40 * np.exp(-0.02 * np.minimum(steps, turn) + 0.03 * np.maximum(steps - turn, 0) + rng.normal(0, 0.012, n))).round(5)
            errors = None if fit.pop("plain", False) else (rates * 0.012).round(5)
            data = pd.DataFrame({"time": x[keep].to_numpy(), "rate": rates, **({} if errors is None else {"se": errors})})
            # As in the code that the page writes: the step is named, and so is the kind of week numbers
            kw = {k: v for k, v in o.items() if k in ("step", "per", "shift", "weeks")} | ({"step": a["step"]} if a["dated"] else {}) | ({"weeks": a["weeks"]} if a["weeks"] != "date" else {})
            when = lambda names: list(to_time(names, **kw))
            how = {"most": 2} | fit      # a long series can have many joinpoints, and trying them all takes long
            for key in ("leave_out",):
                if key in how:
                    how[key] = when(how[key])
            if "jump" in how:
                how["jump"] = when([how["jump"]])[0]
            if "periods" in how:
                how["periods"] = [when(pair) for pair in how["periods"]]
            t = fit_trends(data, year="time", **how)
            case["fit"] = {"most": 2} | fit | {"rates": rates.tolist(), "errors": None if errors is None else errors.tolist()}
            case["answer"] = {"segments": t.segments[["from", "to", "apc", "low", "high", "p"]].to_numpy().tolist(), "averages": t.averages[["from", "to", "aapc", "low", "high", "p"]].to_numpy().tolist(),
                              "places": t.joinpoints[["year", "low", "high"]].to_numpy().tolist(), "trend": t.yearly.trend.tolist(), "chosen": int(t.models.joinpoints[t.models.chosen].iloc[0])}
            if "jump" in how:
                case["answer"]["jump"] = t.jumps[JUMP].iloc[0].tolist()
        made.append(case)

    months = [f"{2012 + i // 12}-{i % 12 + 1:02d}" for i in range(42)]
    weeks = [str(d.date()) for d in pd.date_range("2022-10-01", periods=40, freq="7D")]
    days = [str(d.date()) for d in pd.date_range("2023-02-10", periods=45, freq="D")]
    quarters = [f"{2010 + i // 4} Q{i % 4 + 1}" for i in range(36)]
    # ---- how points in time are written ----
    add(months)
    add(months, per="year")
    add(months, per="year", shift=0.5)
    add(["Jan 2012", "Feb 2012", "mar 2012", "abr 2012", "May-12", "Jun., 2012", "julio de 2012", "2012 Aug", "2012M09", "10/2012", "2012/11", "DICIEMBRE 2012", "sept 2013", "setiembre 2014"])
    add(["2012 Q1", "2012-Q2", "Q3 2012", "2012T4", "1T 2013", "T2 2013", "2013:Q3", "2013q4", "3Q2014"])
    add(quarters, per="year")
    add([f"{y}-W{w:02d}" for y, last in ((2019, 52), (2020, 53), (2021, 52)) for w in (1, 2, 26, last)])            # ISO weeks: 2020 has 53
    add([f"{y}-W{w:02d}" for y, last in ((2013, 52), (2014, 53), (2015, 52)) for w in (1, 2, 26, last)])            # CDC's MMWR weeks: 2014 has 53
    add([f"{y}-W{w:02d}" for y, last in ((2013, 52), (2014, 53), (2015, 52)) for w in (1, 2, 26, last)], per="year")
    add(["2016-W01", "2016-W53", "2016-W54", "2016 SE 10", "2016w11"])                                              # week 53 exists in neither year, and week 54 never
    add(weeks)
    add(weeks, per="year", shift=0.5)
    add(days)
    add(days, per="year")
    add([f"{2012 + i // 12}-{i % 12 + 1:02d}-01" for i in range(20)])                                               # the first of every month means months
    add(["2012-03-31", "2012-06-30", "2012-09-30", "2012-12-31", "2013-03-31", "2013-06-30"])                       # the last day of every quarter
    add(["12/31/2010", "12/31/2011", "12/31/2012", "12/31/2014"])                                                   # one date a year means years
    add(["3/13/2023", "3/14/2023", "3/20/2023", "4/1/2023"])                                                        # a 13 in second place: the month comes first
    add(["13/3/2023", "14/3/2023", "20/3/2023", "1/4/2023"])                                                        # a 13 in first place: the day comes first
    add(["1/2/2023", "2/2/2023", "3/2/2023", "5/2/2023"])                                                           # nothing settles it: the month comes first here
    add(["1/2/2023", "2/2/2023", "3/2/2023", "5/2/2023"], day_first=True)                                           # and the day comes first when asked
    add(["15 Mar 2012", "16-Mar-2012", "March 17, 2012", "18 de marzo de 2012", "2012-03-19T08:30:00Z", "2012/03/20", "21.03.2012", "2012-02-30"])
    add(["1999-2000", "2001-2002", "2003-2004", "2005-2006", "1999-2006", "2007"], span=True)                       # periods, a total over them, and a single year
    add(["2005-06", "2006-07", "2007-08", "2008-09", "2009-10"], span=True)                                         # school years
    add(["2011-12", "2012-01", "2012-02", "2012-13", "Total", "2012"])                                              # months with a wrong one, a word and a year
    add([1, 2, 3, 4.5], step="month")
    add([2000, 2001, 2002.5], shift=0.5)
    add([0.5, 1.0, 1.5], step="other", shift=1)
    # ---- trends through them ----
    add(months, fit={})
    add(months, per="year", fit={"leave_out": ["2013-02", "2013-03"], "periods": [["2012-06", "2014-12"]], "recent": 12, "spacing": 1 / 12})
    add(months, per="year", shift=0.5, fit={"jump": "2013-10", "choose": "bic", "turn": 0.3})
    add(months, per="year", fit={"phi": 0.3, "spacing": 1 / 12})
    add(months, fit={"phi": 0.3})
    add(quarters, fit={"recent": [5, 10], "choose": 1})
    add(quarters, per="year", fit={"recent": [5, 10], "spacing": 0.25, "choose": 1, "intervals": "resampled", "resamples": 501})
    add(weeks, fit={"leave_out": ["2022-12-24", "2022-12-31"], "periods": [["2022-10-08", "2023-03-04"]]})
    add(weeks, per="year", fit={"plain": True, "finer": 1, "most": 1})
    add(days, fit={"choose": "shuffle", "draws": 499, "most": 2})
    add([f"{y}-W{w:02d}" for y in (2014, 2015) for w in range(1, 54 if y == 2014 else 31)], fit={"turn": 0.4, "periods": [["2014-W40", "2015-W10"]]})
    add(["1999-2000", "2001-2002", "2003-2004", "2005-2006", "2007-2008", "2009-2010", "2011-2012", "2013-2014", "2015-2016", "2017-March 2020", "2021-2023"], span=True, fit={"plain": True})
    add([1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 15, 16, 18], step="month", shift=0.25, fit={"recent": 5})
    return made


def tidy(x):
    """Plain numbers with ten digits, so that the saved file stays small."""
    if isinstance(x, dict):
        return {k: tidy(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [tidy(v) for v in x]
    if x is None or isinstance(x, str):
        return x
    return None if x != x else float(f"{x:.10g}")


def longs():
    """Series that are too long for trying every set of joinpoints. They are built knot by knot, which finds the same sets."""
    rng, made = np.random.default_rng(5), []
    for n, o in ((60, {}), (96, {"most": 7, "level": 0.9}), (150, {"choose": "bic", "phi": 0.3}), (120, {"choose": "bic3", "ends": 3, "between": 3}), (200, {"choose": 6}), (130, {"choose": "data"})):
        years, cuts, slopes = 2000 + np.arange(n), [int(f * n) for f in (0.15, 0.3, 0.5, 0.7, 0.85)], rng.normal(0, 2.4 / n, 6)
        rates = np.exp(3 + np.cumsum([slopes[sum(i > c for c in cuts)] for i in range(n)]) + rng.normal(0, 0.012, n)).round(6)
        errors = None if n % 20 else (rates * rng.uniform(0.01, 0.03, n)).round(6)
        t = fit_trends(pd.DataFrame({"year": years, "rate": rates, **({} if errors is None else {"se": errors})}), **o)
        answer = {"segments": t.segments[["from", "to", "apc", "low", "high", "p"]].to_numpy().tolist(), "averages": t.averages[["from", "to", "aapc", "low", "high", "p"]].to_numpy().tolist(),
                  "places": t.joinpoints[["year", "low", "high"]].to_numpy().tolist(), "models": t.models[["joinpoints", "sse"]].to_numpy(float).tolist(),
                  "chosen": int(t.models.joinpoints[t.models.chosen].iloc[0]), "estimates": t.estimates[ESTIMATES].to_numpy().tolist()}
        made.append({"years": years.tolist(), "rates": rates.tolist(), "errors": None if errors is None else errors.tolist(), "options": o, "answer": answer})
    # The builder against trying every set, on series short enough for both
    for run in range(40):
        n = int(rng.integers(14, 36))
        s = Series(2000.0 + np.arange(n), np.exp(3 + np.cumsum(rng.normal(0, 0.04, n))), None, "log", 0.3 if run % 4 == 0 else 0.0)
        every, built = search(s, 5, 2 + run % 2, 1 + run % 3), search(s, 5, 2 + run % 2, 1 + run % 3, quick="always")
        assert [m.joins for m in every] == [m.joins for m in built], "building a long series knot by knot does not find the sets that trying every set finds"
        for m in every[1:]:
            assert place_intervals(s, m, 2 + run % 2, 1 + run % 3) == place_intervals(s, m, 2 + run % 2, 1 + run % 3, quick="always"), "the intervals of the joinpoints of a long series are not those of trying every set"
    return made


def clusters():
    """Age groups clustered by their trends: groups of rates, a simulated table of cases by age group, and NCI's sample of counts
    by age. The options carry the names of the page, and the answers the tables that the page shows."""
    rng, made = np.random.default_rng(31), []
    shapes = [lambda i: 0.03 * np.minimum(i, 12) - 0.04 * np.clip(i - 12, 0, None), lambda i: -0.01 * i, lambda i: 0.02 * i,
              lambda i: 0.05 * np.minimum(i, 6) - 0.02 * np.clip(i - 6, 0, None) - 0.03 * np.clip(i - 15, 0, None)]
    # Groups of rates in a fixed order, each with one of the shapes above. Neighbors with the same shape belong together.
    for n, which, o, weighted in ((25, [0, 0, 0, 1, 1, 2, 2, 2], {}, True), (22, [1, 1, 3, 3, 3], {"choose": "bic"}, True), (30, [0, 0, 1, 1, 1, 1, 2], {"worth": 2.5}, True),
                                  (24, [2, 2, 2, 2], {"choose": "bic3", "clusters": 3}, False), (28, [0, 3, 3, 1, 1, 2], {"choose": "data", "ends": 3, "between": 3, "most": 3}, True),
                                  (20, [1, 1, 1, 0, 0], {"choose": "shuffle", "draws": 199, "most": 2}, True), (26, [0, 0, 2, 2, 1, 1], {"scale": "linear", "worth": 0.5}, True),
                                  (25, [3, 3, 0, 0, 0], {"choose": 1}, False), (23, [0, 1, 2], {"fewest": 1, "worth": 1.0}, True), (21, [1, 1, 0, 0, 0], {"choose": "shuffle", "draws": 299, "early": True, "alpha": 0.1, "seed": 11}, True),
                                  (24, [0, 0, 1, 1, 2, 2], {"own": True}, True), (22, [3, 3, 3, 1, 1], {"own": True, "choose": "bic", "worth": 1.0}, False)):
        i, size = np.arange(n), 3 + 0.5 * np.arange(len(which)) + 0.3 * rng.random(len(which))
        counts = [np.maximum(1, rng.poisson(np.exp(size[g] + shapes[c](i)))).astype(float) for g, c in enumerate(which)]
        found = cluster([Series(1995.0 + i, c, np.sqrt(c) if weighted else None, o.get("scale", "log")) for c in counts], o.get("choose", "wbic"), o.get("most"), o.get("fewest", 0), o.get("ends", 2),
                        o.get("between", 2), o.get("clusters"), o.get("worth", 0.0), o.get("alpha", 0.05), o.get("seed", 7160), o.get("draws", 4499), o.get("early", False), o.get("own", False))
        made.append({"kind": "rates", "years": (1995 + i).tolist(), "rates": [c.tolist() for c in counts], "weighted": weighted, "options": o,
                     "answer": {"alone": found["alone"], "scatter": found["scatter"], "best": found["best"], "final": found["final"], "rows": [[r["clusters"], r["parameters"], r["q"], r["bic"]] for r in found["rows"]],
                                "parts": [[list(part) for part in r["parts"]] for r in found["rows"]], "joinpoints": [list(r["joinpoints"]) for r in found["rows"]],
                                "steps": [[s["clusters"], float(s["passed"]), *s["gaps"]] for s in found["steps"]]}})

    def shown(c):
        """The tables of a clustering as numbers and names, group after group"""
        return {"before": c.ages[["least", "mean", "most", "scatter"]].to_numpy(float).tolist(), "beforeNames": c.ages.ages.tolist(), "rows": c.selection[["clusters", "parameters", "q", "bic"]].to_numpy(float).tolist(),
                "names": c.selection.ages.tolist(), "joinpoints": c.selection.joinpoints.astype(str).tolist(), "best": c.summary.best.tolist(), "final": c.summary.final.tolist(),
                "steps": c.steps[["clusters", "smallest_gap", "passed"]].to_numpy(float).tolist(), "clusters": c.rates.cluster.tolist(), "rates": c.rates[["year", "rate", "se"]].to_numpy(float).tolist()}
    # The names of the page's settings, and what the Python version calls them
    python = lambda o: {{"least": "min_count", "out": "leave_out", "clusters": "max_clusters", "early": "stop_early", "own": "own_scatter"}.get(k, k): v for k, v in o.items()}

    # Cases by age group and year. Ages under 35 rise slowly, ages 35 to 64 rise and then fall, and ages 65 and over fall.
    ages = ["00 years", "01-04 years"] + [f"{a:02d}-{a + 4:02d} years" for a in range(5, 85, 5)] + ["85+ years"]
    standard = [13818, 55317, 72533, 73032, 72169, 66478, 64529, 71044, 80762, 81851, 72118, 62716, 48454, 38793, 34264, 31773, 26999, 17842, 15508]
    years = np.arange(1995, 2020); i = np.arange(len(years))
    shape = lambda a: 0.01 * i if a < 8 else 0.03 * np.minimum(i, 12) - 0.04 * np.clip(i - 12, 0, None) if a < 14 else -0.02 * i
    base = np.array([0.02, 0.01, 0.01, 0.02, 0.2, 0.6, 1.5, 4, 9, 20, 45, 90, 160, 260, 380, 520, 680, 820, 900])
    people = np.round(np.array([s * 2700 * (1 + 0.01 * i) for s in standard]))
    count = rng.poisson(np.array([base[a] * np.exp(shape(a)) for a in range(19)]) * people / 1e5)
    delay = np.round(1 + 0.002 * i[None, :] + 0.001 * (np.arange(19)[:, None] % 4), 4)
    table = pd.DataFrame([{"year": int(y), "age": ages[a], "count": int(count[a, t]), "population": float(people[a, t]), "standard": standard[a], "delay": float(delay[a, t])} for a in range(19) for t, y in enumerate(years)])
    for o, late in (({}, False), ({"least": 5, "backward": True}, False), ({"least": 20, "choose": "bic", "worth": 1.0}, False), ({"least": 10, "clusters": 3, "out": [2010], "weighted": False}, False),
                    ({"least": 15, "scale": "linear", "most": 2, "worth": 0.05}, False), ({"least": 8, "per": 1000}, True), ({"least": 6000, "choose": "shuffle", "draws": 199, "clusters": 4, "ends": 3, "between": 3}, True), ({"least": 10, "own": True}, False)):
        c = cluster_ages(table, standard="standard", delay="delay" if late else None, **python(o))
        made.append({"kind": "ages", "ages": ages, "years": years.tolist(), "count": count.tolist(), "people": people.tolist(), "standard": standard, "delay": delay.tolist() if late else None, "options": o, "answer": shown(c)})

    # NCI's sample of counts by age: three groups, with the 19 age groups of SEER*Stat numbered 0 to 18
    nci = pd.read_csv(HERE / "nci_age_counts.txt", sep="\t")
    nci.columns = ["group", "year", "age", "count", "population", "standard"]
    for o in ({}, {"least": 100, "worth": 1.0}, {"least": 100, "backward": True, "clusters": 4, "choose": "bic"}, {"least": 100, "out": [2020]}, {"least": 100, "own": True, "worth": 1.0}):
        made.append({"kind": "file", "file": "nci_age_counts.txt", "options": o, "answer": shown(cluster_ages(nci, by="group", standard="standard", names=SEER_AGES, **python(o)))})
    return made


def flat(x):
    """Every number in an answer, in one list."""
    if isinstance(x, (dict, list)):
        return [v for part in (x.values() if isinstance(x, dict) else x) for v in flat(part)]
    return [] if isinstance(x, str) else [float("nan") if x is None else x]


def words(x):
    """Every name in an answer, in one list."""
    if isinstance(x, (dict, list)):
        return [v for part in (x.values() if isinstance(x, dict) else x) for v in words(part)]
    return [x] if isinstance(x, str) else []


if __name__ == "__main__":
    good = True
    for name, make in (("cases", cases), ("options", options), ("pairs", pairs), ("groups", groups), ("counts", counts), ("times", times), ("long", longs), ("clusters", clusters)):
        file = HERE / f"{name}.json"
        new = json.loads(json.dumps([{**c, "answer": tidy(c["answer"])} for c in make()]))
        if "--check" not in sys.argv:
            file.write_text("[\n" + ",\n".join(json.dumps(c) for c in new) + "\n]\n")
        else:
            old = json.loads(file.read_text()) if file.exists() else []
            good &= len(old) == len(new) and all({**a, "answer": 0} == {**b, "answer": 0} and len(flat(a["answer"])) == len(flat(b["answer"])) and words(a["answer"]) == words(b["answer"])
                                                 and np.allclose(flat(a["answer"]), flat(b["answer"]), rtol=1e-7, atol=1e-12, equal_nan=True) for a, b in zip(old, new))
    sys.exit(0 if good else "The saved answers no longer match trend_charts.py. Run make_cases.py and then fix trends.js.")
