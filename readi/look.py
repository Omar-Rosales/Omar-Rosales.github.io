"""Do the one-file-a-table versions of 2018 to 2020 exist, and which medians do they hide?"""
import io, re, sys, zipfile
sys.path.insert(0, "readi/model")
import numpy as np, pandas as pd
import acs
for y in (2017, 2018, 2019, 2020):
    page = acs.get(f"{acs.BASE}{y}/")
    print(y, re.findall(r'href="([^"?/][^"]*)"', page.decode("utf-8", "replace")) if page else None)
    for sub in ("prototype/", "table-based-SF/"):
        page = acs.get(f"{acs.BASE}{y}/{sub}")
        if page: print("  ", sub, re.findall(r'href="([^"?/][^"]*)"', page.decode("utf-8", "replace"))[:20])
year = 2020
for base in (f"{acs.BASE}{year}/prototype/5YRData/acsdt5y{year}-", f"{acs.BASE}{year}/prototype/data/5YRData/acsdt5y{year}-"):
    raw = acs.get(base + "b25088.dat")
    print(base, None if raw is None else len(raw), None if raw is None else raw[:300])
    if raw: break
if raw:
    d = pd.read_csv(io.BytesIO(raw), sep="|", dtype={"GEO_ID": str}); d = d[d.GEO_ID.str[:9] == "1500000US"]; d.index = d.GEO_ID.str[9:]
    print(len(d), "block groups;", d.iloc[:, 1:].min().to_dict())
    place, names = acs.lookup(year); number = place["B25088", 1][0]; parts = []
    for st, folder in (("tx", "Texas"), ("co", "Colorado"), ("oh", "Ohio")):
        top = f"{acs.BASE}{year}/data/5_year_seq_by_state/{folder}/Tracts_Block_Groups_Only/"
        g = acs.need(f"{top}g{year}5{st}.txt").decode("latin-1"); geo = {x[13:20]: x[178:218].strip().split("US")[1] for x in g.splitlines() if x[8:11] == "150"}
        name = f"{year}5{st}{number:04d}000"; out = pd.DataFrame(index=list(geo.values()))
        with zipfile.ZipFile(io.BytesIO(acs.need(f"{top}{name}.zip"))) as z:
            for kind in "em":
                q = pd.read_csv(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(f"{kind}{name}.txt")))), header=None, dtype=str, encoding="latin-1"); q = q[q[5].isin(geo)]
                for n in (1, 2, 3): out[f"{kind}{n}"] = pd.Series(pd.to_numeric(q[place["B25088", n][1]], errors="coerce").values, index=q[5].map(geo))
        parts.append(out)
    t = pd.concat(parts).join(d)
    for n in (1, 2, 3):
        shown, given = t[f"B25088_E{n:03d}"] >= 0, t[f"e{n}"].notna()
        by_cell = given & ~(t[f"m{n}"] >= t[f"e{n}"]); by_table = given & ~((t.m1 >= t.e1) | (t.m2 >= t.e2) | (t.m3 >= t.e3))
        print(f"line {n}: {len(t):,} areas, given in the state files {int(given.sum()):,}, shown in the table file {int(shown.sum()):,}; the rule by cell agrees {100 * (by_cell == shown).mean():.2f}%, by table {100 * (by_table == shown).mean():.2f}%, no rule {100 * (given == shown).mean():.2f}%; same numbers {bool((t.loc[shown & given, f'e{n}'] == t.loc[shown & given, f'B25088_E{n:03d}']).all())}")
