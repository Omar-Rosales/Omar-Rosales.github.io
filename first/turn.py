"""Once: puts the rows of the first files into the order of days.py, tract by tract"""
import sys, numpy as np, pyarrow as pa, pyarrow.parquet as pq
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
sys.path.insert(0, "heat-waves/tracts/model")
import days
def one(p):
    t = pq.read_table(p); code = t["tract"].cast(pa.string()).to_numpy(); n = len(code) // days.SUMMER
    if code[0] == code[1]: return f"{p.name} is fine"
    tracts = code[:n]; assert (code.reshape(days.SUMMER, n) == tracts).all()
    v = {a: t[b].to_numpy().reshape(days.SUMMER, n) for a, b in (("heat", "heat_index_f"), ("high", "high_f"), ("low", "low_f"), ("humidity", "humidity_pct"))}
    before = p.stat().st_size; days.write(p, int(p.stem[-4:]), tracts, v); names, w = days.read(p)
    assert list(names) == list(tracts) and all((w[k] == np.rint(v[k] * (1 if k == "humidity" else 10))).all() for k in v)
    return f"{p.name} {before / 1e6:.0f} MB to {p.stat().st_size / 1e6:.0f} MB"
if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        for line in pool.map(one, sorted(Path(sys.argv[1]).glob("*.parquet"))): print(line, flush=True)
