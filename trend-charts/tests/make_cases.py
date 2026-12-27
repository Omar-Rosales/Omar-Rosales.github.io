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
from trend_charts import Series, average, choose_by_shuffling, compare_averages, compare_groups, compare_trends, describe, estimates, fit_trends, rates_from_counts, room_for, score, search, usual_most  # noqa: E402

# The numbers of the model estimates, in the order in which the page is checked against them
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
                       resample_seed=o.get("reseed", 10000), stop_early=o.get("early", False), **{k: v for k, v in o.items() if k not in ("ranges", "spread", "reseed", "early")})
        columns = ["from", "to", "apc", "low", "high", "p"]
        answer = {"segments": t.segments[columns].to_numpy().tolist(), "averages": t.averages[["from", "to", "aapc", "low", "high", "p"]].to_numpy().tolist(),
                  "places": t.joinpoints[["year", "low", "high"]].to_numpy().tolist(), "trend": t.yearly.trend.tolist(),
                  "estimates": t.estimates[ESTIMATES].to_numpy().tolist(), "check": t.checks[["lag1", "limit", "flagged", "joinpoints_if_correlated"]].iloc[0].astype(float).tolist(),
                  "choices": [] if t.choices.empty else t.choices.joinpoints.tolist(), "chosen": int(t.models.joinpoints[t.models.chosen].iloc[0]),
                  "tests": [] if t.tests is None or t.tests.empty else t.tests[["few", "many", "p", "level", "draws"]].to_numpy(float).tolist()}
        if o.get("jump") and not o.get("ratio"):
            answer["jump"] = t.jumps[["at", "ratio", "low", "high", "p"]].iloc[0].tolist()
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
    return made


def pairs():
    """Men and women in the sample data from NCI, and whether their trends differ."""
    data, made = pd.read_csv(HERE / "nci_sex_1975_2009.csv"), []
    names = list(data.sex.unique())
    for k, phi in ((0, 0.0), (1, 0.0), (2, 0.1)):
        t = compare_trends(data, "sex", names[0], names[1], k, phi=phi, draws=499)
        made.append({"names": names[:2], "joinpoints": k, "phi": phi, "answer": {"joins": t.joinpoints.tolist(), "f": t.f.tolist(), "p": t.p.tolist()}})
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


def tidy(x):
    """Plain numbers with ten digits, so that the saved file stays small."""
    if isinstance(x, dict):
        return {k: tidy(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [tidy(v) for v in x]
    if x is None or isinstance(x, str):
        return x
    return None if x != x else float(f"{x:.10g}")


def flat(x):
    """Every number in an answer, in one list."""
    if isinstance(x, (dict, list)):
        return [v for part in (x.values() if isinstance(x, dict) else x) for v in flat(part)]
    return [] if isinstance(x, str) else [float("nan") if x is None else x]


if __name__ == "__main__":
    good = True
    for name, make in (("cases", cases), ("options", options), ("pairs", pairs), ("groups", groups), ("counts", counts)):
        file = HERE / f"{name}.json"
        new = json.loads(json.dumps([{**c, "answer": tidy(c["answer"])} for c in make()]))
        if "--check" not in sys.argv:
            file.write_text("[\n" + ",\n".join(json.dumps(c) for c in new) + "\n]\n")
        else:
            old = json.loads(file.read_text()) if file.exists() else []
            good &= len(old) == len(new) and all({**a, "answer": 0} == {**b, "answer": 0} and len(flat(a["answer"])) == len(flat(b["answer"]))
                                                 and np.allclose(flat(a["answer"]), flat(b["answer"]), rtol=1e-7, atol=1e-12, equal_nan=True) for a, b in zip(old, new))
    sys.exit(0 if good else "The saved answers no longer match trend_charts.py. Run make_cases.py and then fix trends.js.")
