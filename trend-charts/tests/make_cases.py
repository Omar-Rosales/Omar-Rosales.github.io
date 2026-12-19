"""Saves answers from trend_charts.py, so that trends.test.mjs can check the page against them.

After changing the Python, run   python trend-charts/tests/make_cases.py
With --check it writes nothing and fails if the saved answers are out of date.

The three nci_ files are the sample data that the National Cancer Institute gives with Joinpoint.
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
from trend_charts import Series, average, choose_by_shuffling, compare_trends, describe, fit_trends, room_for, score, search, usual_most  # noqa: E402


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
            answer["models"].append({"segments": t[["from", "to", "apc", "low", "high", "p"]].to_numpy().tolist(), "averages": [list(a.values()) for a in means]})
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
]


def options():
    made, all_series = [], [q for q in series() if len(q[0]) >= 12]
    for i, (years, rates, errors) in enumerate(all_series[j] for j in range(0, len(all_series), 2)):
        o, n = dict(OPTIONS[i % len(OPTIONS)]), len(years)
        if "jump" in o:  # a share of the way through the years
            o["jump"] = int(years[int(o["jump"] * n)])
        if errors is None:
            o.pop("spread", None)
        o["most"] = min(3, max(0, min(room_for(n, 2, 2), (n - 4) // 3)))
        o["ranges"] = [[int(years[2]), int(years[-2])]]
        t = fit_trends(pd.DataFrame({"year": years, "rate": rates, **({} if errors is None else {"se": errors})}), periods=o["ranges"], ratio_se=o.get("spread", 0.0),
                       **{k: v for k, v in o.items() if k not in ("ranges", "spread")})
        columns = ["from", "to", "apc", "low", "high", "p"]
        answer = {"segments": t.segments[columns].to_numpy().tolist(), "averages": t.averages[["from", "to", "aapc", "low", "high", "p"]].to_numpy().tolist(),
                  "places": t.joinpoints[["year", "low", "high"]].to_numpy().tolist(), "trend": t.yearly.trend.tolist()}
        if o.get("jump") and not o.get("ratio"):
            answer["jump"] = t.jumps[["at", "ratio", "low", "high", "p"]].iloc[0].tolist()
        made.append({"years": years.tolist(), "rates": rates.tolist(), "errors": None if errors is None else errors.tolist(), "options": o, "answer": answer})
    return made


def pairs():
    """Men and women in the sample data from NCI, and whether their trends differ."""
    data, made = pd.read_csv(HERE / "nci_sex_1975_2009.csv"), []
    names = list(data.sex.unique())
    for k, phi in ((0, 0.0), (1, 0.0), (2, 0.1)):
        t = compare_trends(data, "sex", names[0], names[1], k, phi=phi, draws=499)
        made.append({"names": names[:2], "joinpoints": k, "phi": phi, "answer": {"joins": t.joinpoints.tolist(), "f": t.f.tolist(), "p": t.p.tolist()}})
    return made


def tidy(x):
    """Plain numbers with ten digits, so that the saved file stays small."""
    if isinstance(x, dict):
        return {k: tidy(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [tidy(v) for v in x]
    return float(f"{x:.10g}")


def flat(x):
    """Every number in an answer, in one list."""
    if isinstance(x, (dict, list)):
        return [v for part in (x.values() if isinstance(x, dict) else x) for v in flat(part)]
    return [x]


if __name__ == "__main__":
    good = True
    for name, make in (("cases", cases), ("options", options), ("pairs", pairs)):
        file = HERE / f"{name}.json"
        new = json.loads(json.dumps([{**c, "answer": tidy(c["answer"])} for c in make()]))
        if "--check" not in sys.argv:
            file.write_text("[\n" + ",\n".join(json.dumps(c) for c in new) + "\n]\n")
        else:
            old = json.loads(file.read_text())
            good &= len(old) == len(new) and all({**a, "answer": 0} == {**b, "answer": 0} and np.allclose(flat(a["answer"]), flat(b["answer"]), rtol=1e-7, atol=1e-12) for a, b in zip(old, new))
    sys.exit(0 if good else "The saved answers no longer match trend_charts.py. Run make_cases.py and then fix trends.js.")
