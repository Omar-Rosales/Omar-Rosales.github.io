"""Writes cases.json: tables and what the Python version finds in them. The page has to find the same."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import hot_spots as h  # noqa: E402

rng, out = np.random.default_rng(11), []
number = lambda v: None if v != v else float(f"{v:.12g}")
for k, (side, years, gaps, lag, all_years, alpha, correct) in enumerate([(12, 15, 0, 1, True, .05, True), (9, 8, .06, 0, False, .1, True), (10, 20, .02, 2, False, .05, False), (14, 10, 0, 1, True, .01, True)]):
    n = side * side
    near = [[j for j in range(n) if j != i and abs(i // side - j // side) < 2 and abs(i % side - j % side) < 2] for i in range(n)]
    bump = np.array([np.exp(-((i // side - 3) ** 2 + (i % side - 3) ** 2) / 4) for i in range(n)])
    dip = np.array([np.exp(-((i // side - side + 3) ** 2 + (i % side - side + 3) ** 2) / 5) for i in range(n)])
    x = 20 + 14 * bump[:, None] * np.linspace(.2 if k else 1, 1.4, years) - 11 * dip[:, None] * np.linspace(1.3, .3, years) + rng.normal(0, 2.2, (n, years))
    x[rng.random(x.shape) < gaps] = np.nan
    z = h.gi_star(x, near, lag, all_years)
    p = np.vectorize(h.p_of, otypes=[float])(z)
    cut = h.cut_off(p.ravel(), alpha) if correct else alpha
    spot = np.where(np.isnan(z), np.nan, np.where(p <= cut, np.sign(z), 0))
    places = []
    for i in range(n):
        ok = ~np.isnan(z[i])
        t = h.mann_kendall(z[i])
        places.append([h.pattern(spot[i, ok].astype(int), t[0], t[1], alpha) if ok[-1] else "not tested", *map(number, t)])
    out.append({"near": near, "years": years, "lag": lag, "all": all_years, "alpha": alpha, "correct": correct, "x": [number(v) for v in x.ravel()], "z": [number(v) for v in z.ravel()], "cut": number(cut), "places": places})
    print({p: sum(q[0] == p for q in places) for p in sorted({q[0] for q in places})})
people = rng.integers(200, 60000, (40, 6)).astype(float)
counts = rng.poisson(people * rng.gamma(40, 1 / 40, (40, 1)) * 4e-4).astype(float)
counts[3, 2], people[5, 1] = np.nan, 0

# A table as people bring it: women and men on rows of their own, gaps, and the codes of Connecticut's planning regions
ROOT = HERE.parents[1]
near = h.county_neighbors(ROOT)
some = sorted(c for c in near if c.startswith(("09", "25", "36")))
new = {"09001": "09120", "09003": "09110"}
rows = []
for c in some:
    level = 4e-3 if c.startswith("36") else 2e-3
    for year in range(2010, 2018):
        for sex in ("F", "M"):
            living = int(rng.integers(300, 30000))
            rows.append((new.get(c, c), year, sex, "" if rng.random() < .03 else int(rng.poisson(living * level * 1.02 ** (year - 2010))), living))
d = pd.DataFrame(rows, columns=["fips", "year", "sex", "deaths", "population"])
numbers = d.assign(deaths=pd.to_numeric(d.deaths, errors="coerce"))
numbers["rate"] = (numbers.deaths / numbers.population * 1e5).round(6)
table = {"csv": numbers.assign(deaths=d.deaths).to_csv(index=False)}
for key, how in (("counts", dict(count="deaths", population="population")), ("values", dict(value="rate"))):
    places, years = h.find_hot_spots(numbers, "fips", "year", source=ROOT, **how)
    table[key] = {"places": places[["fips", "pattern"]].to_numpy().tolist(), "value": [number(v) for v in years.value], "z": [number(v) for v in years.gi_z]}
    print(key, places.pattern.value_counts().to_dict())
(HERE / "cases.json").write_text(json.dumps({"tables": out, "brought": table, "smooth": {"counts": [number(v) for v in counts.ravel()], "people": people.ravel().tolist(), "rates": [number(v) for v in h.smooth_rates(counts, people).ravel()]}}, separators=(",", ":")))
