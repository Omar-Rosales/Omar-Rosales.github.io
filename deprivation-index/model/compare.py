"""Compares a release with the files that Stanford posts for 2011 to 2015 and 2018 to 2022: python compare.py results"""
import io
import sys
from pathlib import Path

import pandas as pd

import acs
from build import NAMES

THEIRS = "https://raw.githubusercontent.com/ngladish/readi/main/"
for folder, year, ours in (("2011-2015", 2015, ""), ("2018-2022", 2022, "_with_pr")):
    for level, short in (("county", "C"), ("tract", "CT"), ("block_group", "CBG")):
        path = Path(sys.argv[1]) / f"{level}-{year}.csv.gz"
        if not path.exists():
            continue
        a = pd.read_csv(path, dtype={"GEOID": str})
        b = pd.read_csv(io.BytesIO(acs.get(f"{THEIRS}{folder}/ReADI_{short}_{year}.csv")), dtype={"GEOID": str})
        a = a[a["readi_rank" + ours].notna()]
        m = a.merge(b, on="GEOID")
        rank = (m["readi_rank" + ours] - m[f"ReADI_{short}_NR"]).abs()
        print(year, level, f"ours {len(a):,} theirs {len(b):,} both {len(m):,}; same rank {100 * (rank == 0).mean():.2f}%, within one {100 * (rank <= 1).mean():.2f}%, "
              f"most apart {rank.max():.0f}; r of the scores {m['readi_score' + ours].corr(m[f'ReADI_{short}_Raw']):.6f}")
        off = {n: round(100 * float(((m[n] - m[t]).abs() > 2e-3 * m[t].abs().clip(lower=1)).mean()), 2) for t, n in NAMES.items()}
        print("   share of areas with another value (%):", {k: v for k, v in off.items() if v})
        print("   only ours:", sorted(set(a.GEOID) - set(b.GEOID))[:8], "only theirs:", sorted(set(b.GEOID) - set(a.GEOID))[:8])
