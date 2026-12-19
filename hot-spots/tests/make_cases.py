"""Writes cases.json: tables and what the Python version finds in them. The page has to find the same."""
import json
import sys
from pathlib import Path

import numpy as np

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
(HERE / "cases.json").write_text(json.dumps({"tables": out, "smooth": {"counts": [number(v) for v in counts.ravel()], "people": people.ravel().tolist(), "rates": [number(v) for v in h.smooth_rates(counts, people).ravel()]}}, separators=(",", ":")))
