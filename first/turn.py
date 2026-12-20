"""Once: turns the first daily files (Parquet alone) into zip files with a data dictionary and a read-me"""
import sys, numpy as np, pyarrow as pa, pyarrow.parquet as pq
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
sys.path.insert(0, "heat-waves/tracts/model")
import days
def one(p):
    t = pq.read_table(p); code = t["tract"].cast(pa.string()).to_numpy(); n = len(code) // days.SUMMER; tracts = code[::days.SUMMER]; assert (code.reshape(n, days.SUMMER) == tracts[:, None]).all()
    v = {a: t[b].to_numpy().reshape(n, days.SUMMER).T for a, b in (("heat", "heat_index_f"), ("high", "high_f"), ("low", "low_f"), ("humidity", "humidity_pct"))}
    q = p.with_suffix(".zip"); days.write(q, int(p.stem[-4:]), tracts, v); names, w = days.read(q)
    assert list(names) == list(tracts) and all((w[k] == np.rint(v[k] * (1 if k == "humidity" else 10))).all() for k in v); size = p.stat().st_size; p.unlink()
    return f"{p.name} {size / 1e6:.0f} MB, {q.name} {q.stat().st_size / 1e6:.0f} MB"
if __name__ == "__main__":
    with ProcessPoolExecutor(3) as pool:
        for line in pool.map(one, sorted(Path(sys.argv[1]).glob("*.parquet"))): print(line, flush=True)
