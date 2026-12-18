"""Saves answers from age_adjusted_rates.py, so that rates.test.mjs can check the page against them.

After changing the Python, run   python rate-calculator/tests/make_cases.py
With --check it writes nothing and fails if the saved answers are out of date.
"""

import json
import sys
from dataclasses import astuple
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
from age_adjusted_rates import OPEN, age_adjust, standard_population  # noqa: E402

FIVE_YEAR = [(0, 0), (1, 4), *((a, a + 4) for a in range(5, 85, 5)), (85, OPEN)]
TEN_YEAR = [(0, 0), (1, 4), *((a, a + 9) for a in range(5, 85, 10)), (85, OPEN)]
LAYOUTS = [FIVE_YEAR, TEN_YEAR, [(0, 17), (18, 49), (50, 64), (65, OPEN)], [(50, 74)], [(a, a) for a in range(20)]]


def cases() -> list[dict]:
    rng = np.random.default_rng(2026)
    made = []
    for i in range(120):
        ages = LAYOUTS[i % len(LAYOUTS)]
        standard = ["us2000", "who", "segi"][i % 3] if ages in (FIVE_YEAR, TEN_YEAR) else ["us2000", "who"][i % 2]
        people = np.round(10 ** rng.uniform(1.5, 6.5, len(ages)))
        count = np.minimum(rng.poisson(people * 10 ** rng.uniform(-6, -2, len(ages))), people)
        if i % 10 == 0:
            count[:] = 0
        options = {"per": 10 ** int(rng.integers(3, 7)), "level": [0.9, 0.95, 0.99][i % 3], "method": ["tiwari", "fay-feuer"][i % 2]}
        rate = age_adjust(count, people, standard_population(ages, standard), **options)
        answer = [float(f"{x:.12g}") for x in astuple(rate)]
        made.append({"ages": ages, "standard": standard, "cases": count.astype(int).tolist(), "population": people.astype(int).tolist(), "options": options, "answer": answer})
    return made


if __name__ == "__main__":
    file = HERE / "cases.json"
    new = json.loads(json.dumps(cases()))
    if "--check" not in sys.argv:
        file.write_text("[\n" + ",\n".join(json.dumps(c) for c in new) + "\n]\n")
    else:
        old = json.loads(file.read_text())
        same = len(old) == len(new) and all(a | {"answer": 0} == b | {"answer": 0} and np.allclose(a["answer"], b["answer"], rtol=1e-9) for a, b in zip(old, new))
        sys.exit(0 if same else "The saved answers no longer match age_adjusted_rates.py. Run make_cases.py and then fix rates.js.")
