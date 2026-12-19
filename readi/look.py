"""Why do some medians of 2011 to 2015 differ from Stanford's? Holds them against the margins of error in the same files."""
import io, sys, zipfile
sys.path.insert(0, "readi/model")
import numpy as np, pandas as pd
import acs

year = int(sys.argv[1]) if len(sys.argv) > 1 else 2015
place, names = acs.lookup(year)
cells = {"MEDFI": ("B19013", 1), "MEDHV": ("B25077", 1), "MEDRNT": ("B25064", 1), "MEDMORT": ("B25088", 2)}
theirs = pd.read_csv(io.BytesIO(acs.get("https://raw.githubusercontent.com/ngladish/readi/main/2011-2015/ReADI_CBG_2015.csv")), dtype={"GEOID": str}).set_index("GEOID") if year == 2015 else None
top = f"{acs.BASE}{year}/data/5_year_seq_by_state/"
rows = []
for st, folder in (("tx", "Texas"), ("co", "Colorado"), ("oh", "Ohio")):
    raw = acs.need(f"{top}{folder}/Tracts_Block_Groups_Only/g{year}5{st}.txt").decode("latin-1")
    geo = {x[13:20]: x[178:218].strip().split("US")[1] for x in raw.splitlines() if x[8:11] == "150"}
    out = pd.DataFrame(index=pd.Index(geo.values(), name="GEOID"))
    for m, c in cells.items():
        number, col = place[c]
        name = f"{year}5{st}{number:04d}000"
        with zipfile.ZipFile(io.BytesIO(acs.need(f"{top}{folder}/Tracts_Block_Groups_Only/{name}.zip"))) as z:
            print(st, m, [n for n in z.namelist()])
            for kind in "em":
                d = pd.read_csv(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(f"{kind}{name}.txt")))), header=None, usecols=[5, col], dtype=str, encoding="latin-1")
                d = d[d[5].isin(geo)]
                out[f"{m}_{kind}"] = pd.Series(d[col].values, index=d[5].map(geo))
    rows.append(out)
t = pd.concat(rows)
for m in cells:
    e, moe = (pd.to_numeric(t[f"{m}_{k}"], errors="coerce") for k in "em")
    print(f"\n{m}: {len(t):,} block groups; estimate missing {e.isna().sum():,}; kinds of missing {t.loc[e.isna(), f'{m}_e'].fillna('empty').value_counts().head(4).to_dict()}; margin missing {moe.isna().sum():,} {t.loc[moe.isna(), f'{m}_m'].fillna('empty').value_counts().head(4).to_dict()}")
    print("   estimates of zero or less", int((e <= 0).sum()), "margins of zero or less", int((moe <= 0).sum()), moe[moe <= 0].value_counts().head(3).to_dict())
    if theirs is not None:
        s = theirs[m].reindex(t.index)
        other = e.notna() & s.notna() & ((e - s).abs() > 2e-3 * e.abs())
        r = moe / e
        print(f"   ours given, theirs different: {int(other.sum()):,}")
        print("   margin / estimate where different:", r[other].describe(percentiles=[.01, .05, .5, .95, .99]).round(3).to_dict())
        same = e.notna() & s.notna() & ~other
        print("   margin / estimate where the same: ", r[same].describe(percentiles=[.5, .95, .99, .999]).round(3).to_dict())
        for rule, hit in {"margin > estimate": r > 1, "margin >= estimate": r >= 1, "margin missing": e.notna() & moe.isna(), "margin <= 0": moe <= 0}.items():
            print(f"   {rule}: {int((hit & other).sum()):,} of the different ones and {int((hit & same).sum()):,} of the same ones")
        print(pd.DataFrame({"ours": e, "margin": moe, "theirs": s})[other].head(6).to_string())
