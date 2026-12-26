"""Writes cases.json: made-up people with gaps in what is known, and what the Python module answers for each of them.

    python lung-screening/tests/make_cases.py

The test of the page then asks the JavaScript version for the same answers.
"""
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
from lung_screening import RULES, complete, judge  # noqa: E402

random.seed(20261225)
people = []
for i in range(1500):
    maybe = lambda value, p=0.12: None if random.random() < p else value
    status = random.choice(["current", "former", "former", "never", None])
    age = maybe(random.choice([random.randint(40, 90), random.randint(48, 82), round(random.uniform(49, 82), 1)]), 0.05)
    started = random.randint(10, 30)
    p = {"age": age, "status": status, "pack_years": None, "per_day": None, "packs_per_day": None, "years": None, "started": None, "quit_age": None, "quit_years": None}
    way = random.choice(["packyears", "cigs", "packs", "ages"])
    if status != "never":
        if way == "packyears":
            p["pack_years"] = maybe(random.choice([0, 5, 19, 19.9, 20, 20.5, 29.9, 30, 31, 45, 80]))
        else:
            if way == "packs":
                p["packs_per_day"] = maybe(random.choice([0.25, 0.5, 0.75, 1, 1.5, 2]))
            else:
                p["per_day"] = maybe(random.choice([2, 5, 10, 15, 20, 30, 40]))
            if way == "ages":
                p["started"] = maybe(started)
            else:
                p["years"] = maybe(random.choice([5, 10, 19, 20, 25, 30, 40, 50]))
        if status != "current":
            if random.random() < 0.5:
                p["quit_years"] = maybe(random.choice([0, 1, 5, 14, 14.5, 15, 15.5, 16, 25, 40]))
            else:
                p["quit_age"] = maybe(random.randint(30, 80))
    for within in (True, False):
        s, py, since = complete(**p)
        answers = {key: judge(p["age"], s, py, since, rule, within) for key, rule in RULES.items()}
        people.append([list(p.values()), within, s, py, since, [" ".join([a, *why]) for a, why in answers.values()]])
counts = {key: sum(1 for c in people if c[5][i].startswith("eligible")) for i, key in enumerate(RULES)}
(HERE / "cases.json").write_text(json.dumps({"fields": list(p), "rules": list(RULES), "people": people, "eligible": counts}, separators=(",", ":")) + "\n")
print(len(people), "cases", counts)
