"""Opens every download and compares it with its own dictionary: data_check.py <folder with the zip files>"""
import io, sys, zipfile
from pathlib import Path
import numpy as np, pandas as pd
for z in sorted(Path(sys.argv[1]).rglob("*.zip")):
    with zipfile.ZipFile(z) as f:
        names = f.namelist(); csvs = [n for n in names if n.endswith(".csv") and n not in ("data-dictionary.csv", "diccionario-de-datos.csv", "diccionario.csv")]; books = [n for n in names if "diction" in n or "diccion" in n]
        book = pd.read_csv(io.BytesIO(f.read(books[0])), dtype=str, keep_default_na=False) if books else None; words = [n for n in names if n.endswith(".txt")]
        print(f"\n## {z.name}: {len(csvs)} data files, {books}, {words}")
        if book is None: continue
        for n in (csvs if len(csvs) <= 3 else [csvs[0], csvs[len(csvs) // 2], csvs[-1]]):
            d = pd.read_csv(f.open(n), dtype=str, keep_default_na=False, encoding="utf-8-sig"); first = book.iloc[:, 0].tolist(); cols = list(d.columns)
            say = f"{n}: {len(d):,} rows, {len(cols)} columns, dictionary " + ("same" if cols == first else f"DIFFERENT missing {[c for c in cols if c not in first][:8]} extra {[c for c in first if c not in cols][:8]}") + f", rows twice {int(d.duplicated().sum())}"
            print(say)
            parts = []
            for c in cols:
                v = pd.to_numeric(d[c].where(d[c] != ""), errors="coerce"); empty = (d[c] == "").mean()
                if v.notna().sum() > .98 * (d[c] != "").sum() and v.notna().any(): parts.append(f"{c} {v.min():g}..{v.max():g} mid {v.median():g}" + (f" empty {empty:.1%}" if empty else ""))
                else: parts.append(f"{c} '{d[c].iloc[0][:24]}' {d[c].nunique()} kinds" + (f" empty {empty:.1%}" if empty else ""))
            print("   " + "; ".join(parts)[:1500])
        if len(csvs) > 3: print("   files:", csvs[0], "...", csvs[-1])
