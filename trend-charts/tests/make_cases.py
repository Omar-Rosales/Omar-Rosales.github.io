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
from trend_charts import Series, average, choose_by_shuffling, describe, room_for, score, search, usual_most  # noqa: E402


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
        answer = {"scores": scores[["sse", "weight", "bic", "bic3", "wbic"]].to_numpy().tolist(), "models": []}
        for m in models:
            t = describe(s, m)
            means = [average(t), average(t, years[-1] - 4)]
            answer["models"].append({"segments": t[["from", "to", "apc", "low", "high", "p"]].to_numpy().tolist(), "averages": [list(a.values()) for a in means]})
        if i % 5 == 1 and most:
            k, tests = choose_by_shuffling(s, models, ends=least, between=least, draws=999)
            answer["shuffle"] = {"k": k, "tests": [[t["few"], t["many"], t["p"], t["draws"]] for t in tests]}
        made.append({"years": years.tolist(), "rates": rates.tolist(), "errors": None if errors is None else errors.tolist(), "most": most, "least": least, "answer": answer})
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
    file = HERE / "cases.json"
    new = json.loads(json.dumps([{**c, "answer": tidy(c["answer"])} for c in cases()]))
    if "--check" not in sys.argv:
        file.write_text("[\n" + ",\n".join(json.dumps(c) for c in new) + "\n]\n")
    else:
        old = json.loads(file.read_text())
        same = len(old) == len(new) and all({**a, "answer": 0} == {**b, "answer": 0} and np.allclose(flat(a["answer"]), flat(b["answer"]), rtol=1e-7, atol=1e-12) for a, b in zip(old, new))
        sys.exit(0 if same else "The saved answers no longer match trend_charts.py. Run make_cases.py and then fix trends.js.")
