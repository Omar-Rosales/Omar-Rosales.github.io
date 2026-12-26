"""Writes cases.json: random selections of counties, years, sex and group, and the people by age that the Python module returns.

    python populations/tests/make_cases.py

The test of the page then asks the JavaScript version for the same selections, from the same files.
"""
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
from county_populations import GROUPS, population  # noqa: E402

DATA = HERE.parent / "data"
random.seed(20261226)
index = json.loads((DATA / "index.json").read_text())
codes = [c for s, v in index["states"].items() if s != "99" for c in v["counties"] if c[2:] not in ("911", "912", "913", "914")]
cases = []
for i in range(600):
    state = random.choice([c[:2] for c in codes])
    pool = [c for c in codes if c[:2] == state]
    counties = random.sample(pool, min(len(pool), random.choice([1, 1, 2, 5])))
    if i % 40 == 0:
        counties = random.sample(["08001", "08013", "08014", "08059", "08123", "15003", "04012", "02270"], 3)
    first = random.randint(1990, 2024)
    last = min(2024, first + random.choice([0, 0, 4, 9, 34]))
    sex, group = random.choice(["both", "male", "female"]), random.choice(GROUPS)
    table = population(counties, first, last, sex=sex, group=group, source=DATA)
    cases.append([counties, first, last, sex, group, table["people"].tolist(), len(table.attrs["missing"])])
(HERE / "cases.json").write_text(json.dumps(cases, separators=(",", ":")) + "\n")
print(len(cases), "selections,", sum(sum(c[5]) for c in cases), "person-years,", sum(1 for c in cases if c[6]), "with a county and year that the file does not have")
