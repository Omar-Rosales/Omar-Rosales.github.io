"""Saves answers from the Python version (scipy) for the page's own arithmetic to be compared with.

    python tests/make_cases.py           writes tests/cases.json
    python tests/make_cases.py --check   fails if the saved answers no longer match
"""
import json
import pathlib
import random
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import pandas as pd  # noqa: E402
from sir_calculator import METHODS, count_limits, p_value, sir  # noqa: E402

here = pathlib.Path(__file__).parent
rng = random.Random(1936)
counts = [0, 1, 2, 3, 4, 5, 7, 10, 14, 15, 16, 20, 30, 50, 75, 100, 172, 250, 650, 1000, 5000]
limits = [dict(observed=o, level=level, method=m, limits=list(count_limits(o, level, m)))
          for o in counts for level in (0.9, 0.95, 0.99) for m in METHODS]
tests = []
for o in counts:
    for factor in (0.2, 0.5, 0.8, 0.99, 1.0, 1.25, 2.0, 5.0):
        e = max(o, 1) * factor + rng.random()
        tests.append(dict(observed=o, expected=e, exact=p_value(o, e), midp=p_value(o, e, "midp")))
tables = []
for n in range(24):
    groups, strata = rng.randint(1, 6), rng.randint(1, 18)
    rates = [10 ** rng.uniform(-5.5, -2) for _ in range(strata)]
    rows = []
    for g in range(groups):
        size = 10 ** rng.uniform(2, 5.5)
        for s in range(strata):
            people = round(size * rng.uniform(0.2, 1.8))
            rows.append(dict(group=f"G{g}", stratum=s, observed=max(0, round(people * rates[s] * rng.uniform(0.3, 2.2))),
                             population=people, rate=rates[s]))
    frame, method, level = pd.DataFrame(rows), METHODS[n % 4], (0.9, 0.95, 0.99)[n // 4 % 3]
    answer = sir(frame, by="group", reference_rate="rate", level=level, method=method)
    tables.append(dict(rows=rows, method=method, level=level, answer=answer.to_dict("records")))
text = json.dumps(dict(limits=limits, tests=tests, tables=tables), indent=0)
if "--check" in sys.argv:
    saved = json.loads((here / "cases.json").read_text())
    fresh = json.loads(text)

    def close(a, b):
        if isinstance(a, dict):
            return all(close(a[k], b[k]) for k in a)
        if isinstance(a, list):
            return len(a) == len(b) and all(close(x, y) for x, y in zip(a, b))
        if isinstance(a, float):
            return a == b or abs(a - b) <= 1e-9 * max(abs(a), abs(b), 1e-300) or (a != a and b != b)
        return a == b
    sys.exit(0 if close(saved, fresh) else "The saved cases no longer match the Python version.")
(here / "cases.json").write_text(text)
print(len(limits), "limits,", len(tests), "p-values,", len(tables), "tables")
