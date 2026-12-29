"""Tries the router's rules for islands on a made-up map, before the real streets are routed.

    python islands.py <the compiled roads program> <folder for the work>

The map has a mainland, an island with a clinic, an island without one, a loose piece of streets near the mainland and one with a
clinic. It stops with an error if a rule does not hold. roads.cpp says in its first lines what the rules are.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

roads, work = Path(sys.argv[1]).resolve(), Path(sys.argv[2])
work.mkdir(parents=True, exist_ok=True)
rng, nodes, ways = np.random.default_rng(21), {}, []


def grid(lat, lon, k):
    """A k x k grid of residential streets with a node about every 440 m. Returns the numbers of its nodes."""
    ids = np.arange(k * k).reshape(k, k) + len(nodes) + 1
    for i in range(k):
        for j in range(k):
            nodes[int(ids[i, j])] = (round(lat + .004 * i + rng.normal(0, .0003), 7), round(lon + .004 * j + rng.normal(0, .0003), 7))
    for i in range(k):
        for line in (ids[i], ids[:, i]):
            ways.append(f"w{len(ways) + 1} v1 dV c1 t2026-01-01T00:00:00Z i1 ua Thighway=residential N{','.join(f'n{int(n)}x{nodes[int(n)][1]:.7f}y{nodes[int(n)][0]:.7f}' for n in line)}\n")
    return [int(x) for x in ids.ravel()]


main = grid(39.00, -105.00, 60)      # the mainland: 3,600 points
A = grid(39.40, -105.00, 10)         # an island with a clinic, 18 km north of the mainland
B = grid(39.40, -104.50, 8)          # an island without one
C = grid(39.00, -105.06, 8)          # a loose piece of streets 2.8 km west of the mainland, without a clinic
D = grid(38.94, -104.90, 8)          # a loose piece 3.5 km south of the mainland, with a clinic
(work / "map.opl").write_text("".join(ways))
clinics = [int(x) for x in rng.choice(main, 10, replace=False)]
origins = [nodes[int(n)] for part, k in ((main, 100), (A, 20), (B, 10), (C, 10), (D, 10)) for n in rng.choice(part, k)] + [(39.0, -105.6), (39.12, -105.15)]
places = [nodes[n] for n in clinics] + [nodes[A[37]], nodes[D[20]]]
FA, FD, E1, E2, mains = 10, 11, 150, 151, list(range(10))
of = {"main": slice(0, 100), "A": slice(100, 120), "B": slice(120, 130), "C": slice(130, 140), "D": slice(140, 150)}
(work / "from.csv").write_text("id,lat,lon\n" + "".join(f"{i},{a},{b}\n" for i, (a, b) in enumerate(origins)))
(work / "to.csv").write_text("name,lat,lon\n" + "".join(f"{i},{a},{b}\n" for i, (a, b) in enumerate(places)))
N, M = len(origins), len(places)
sets = [list(range(M)), mains, [FA], [FD], [0, 3, FA], []]
(work / "sets.txt").write_text("".join(" ".join(map(str, s)) + "\n" for s in sets))
for out, more in (("old.bin", []), ("new.bin", ["-"]), ("near.bin", ["sets.txt"])):
    subprocess.run([str(roads), "map.opl", "from.csv", "to.csv", out, "2", *more], cwd=work, check=True, capture_output=True)
old, new = (np.fromfile(work / f, np.float32).reshape(2, N, M) for f in ("old.bin", "new.bin"))
raw = np.fromfile(work / "near.bin", np.uint8)
S = len(sets)
seconds, meters, which = raw[:S * N * 4].view(np.float32).reshape(S, N), raw[S * N * 4:S * N * 8].view(np.float32).reshape(S, N), raw[S * N * 8:].view(np.int32).reshape(S, N)
checks = {
    "the people of the island with a clinic reach it within 15 minutes": ((new[0][of["A"], FA] >= 0) & (new[0][of["A"], FA] < 900)).all(),
    "and no clinic of the mainland": (new[0][of["A"]][:, mains] == -1).all(),
    "without the rules they cross the water in a straight line": (old[0][of["A"]][:, mains] > 1800).all(),
    "the people of the island without a clinic have no road": (new[0][of["B"]] == -1).all(),
    "the people on a loose piece near the mainland drive as before": np.array_equal(new[:, of["C"]][:, :, mains], old[:, of["C"]][:, :, mains]),
    "the mainland drives as before to its own clinics": np.array_equal(new[:, of["main"]][:, :, mains], old[:, of["main"]][:, :, mains]),
    "and to the clinic on the loose piece": np.array_equal(new[:, of["main"], FD], old[:, of["main"], FD]),
    "the mainland does not reach the clinic of the island": (new[0][of["main"], FA] == -1).all(),
    "the people on the loose piece with a clinic reach it over its own streets": (new[0][of["D"], FD] >= 0).all() and (new[0][of["D"], FD] <= old[0][of["D"], FD]).all() and (new[0][of["D"], FD] < old[0][of["D"], FD]).any(),
    "a place 50 km from every street has no road": (new[0][E1] == -1).all(),
    "a place 13 km from the mainland without streets of its own drives as before": np.array_equal(new[:, E2][:, mains], old[:, E2][:, mains]) and (new[0][E2, mains] > 0).all(),
    "the island has a road in the years of its clinic and none in the others": (seconds[0][of["A"]] >= 0).all() and (seconds[1][of["A"]] == -1).all() and (seconds[2][of["A"]] >= 0).all() and (seconds[3][of["A"]] == -1).all(),
    "an empty set gives no place": (seconds[-1] == -1).all() and (which[-1] == -1).all(),
}
for s, members in enumerate(sets[:-1]):      # the closest of a set is the smallest of the table that the same rules give
    t = np.where(new[0][:, members] < 0, np.inf, new[0][:, members])
    best = t.min(1)
    road, chosen = np.isfinite(best), np.where(which[s] < 0, 0, which[s])
    checks[f"set {s}: the closest place is the smallest of the table"] = (np.array_equal(seconds[s][road], best[road].astype(np.float32)) and (seconds[s][~road] == -1).all() and np.isin(which[s][road], members).all()
                                                                         and np.array_equal(new[0][np.arange(N), chosen][road], best[road].astype(np.float32)) and np.allclose(new[1][np.arange(N), chosen][road], meters[s][road], rtol=1e-6))
failed = [k for k, v in checks.items() if not v]
print(f"the rules for islands on a made-up map: {len(checks) - len(failed)} of {len(checks)} hold")
assert not failed, failed
