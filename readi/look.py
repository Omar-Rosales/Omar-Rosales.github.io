"""Which rule hides the median cost with a mortgage (B25088, second line) in the numbers that Stanford used for 2011 to 2015?"""
import io, sys, zipfile
sys.path.insert(0, "readi/model")
import numpy as np, pandas as pd
import acs

year = 2015
place, names = acs.lookup(year)
for n in (1, 2, 3): print(n, names["B25088", n], place["B25088", n])
theirs = pd.read_csv(io.BytesIO(acs.get("https://raw.githubusercontent.com/ngladish/readi/main/2011-2015/ReADI_CBG_2015.csv")), dtype={"GEOID": str}).set_index("GEOID")["MEDMORT"]
top = f"{acs.BASE}{year}/data/5_year_seq_by_state/"
rows = []
for st, folder in (("tx", "Texas"), ("co", "Colorado"), ("oh", "Ohio")):
    raw = acs.need(f"{top}{folder}/Tracts_Block_Groups_Only/g{year}5{st}.txt").decode("latin-1")
    geo = {x[13:20]: x[178:218].strip().split("US")[1] for x in raw.splitlines() if x[8:11] == "150"}
    out = pd.DataFrame(index=pd.Index(geo.values(), name="GEOID"))
    name = f"{year}5{st}{place['B25088', 1][0]:04d}000"
    with zipfile.ZipFile(io.BytesIO(acs.need(f"{top}{folder}/Tracts_Block_Groups_Only/{name}.zip"))) as z:
        for kind in "em":
            cols = [place["B25088", n][1] for n in (1, 2, 3)]
            d = pd.read_csv(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(f"{kind}{name}.txt")))), header=None, usecols=[5, *cols], dtype=str, encoding="latin-1")
            d = d[d[5].isin(geo)]
            for n, c in zip((1, 2, 3), cols):
                out[f"{kind}{n}"] = pd.Series(pd.to_numeric(d[c], errors="coerce").values, index=d[5].map(geo))
    rows.append(out)
t = pd.concat(rows)
t["theirs"] = theirs.reindex(t.index)
e = t.e2
other = e.notna() & t.theirs.notna() & ((e - t.theirs).abs() > 2e-3 * e.abs())
same = e.notna() & t.theirs.notna() & ~other
hit = {f"line {n} margin > estimate": t[f"m{n}"] > t[f"e{n}"] for n in (1, 2, 3)} | {f"line {n} missing": t[f"e{n}"].isna() for n in (1, 2, 3)} | {f"line {n} margin missing": t[f"m{n}"].isna() for n in (1, 2, 3)}
hit["any margin > estimate"] = hit["line 1 margin > estimate"] | hit["line 2 margin > estimate"] | hit["line 3 margin > estimate"]
hit["any missing"] = hit["line 1 missing"] | hit["line 2 missing"] | hit["line 3 missing"]
hit["either of the two"] = hit["any margin > estimate"] | hit["any missing"]
print(f"{int(other.sum()):,} different, {int(same.sum()):,} the same, {int(e.isna().sum()):,} missing in the file")
for rule, h in hit.items(): print(f"   {rule}: {int((h & other).sum()):,} of the different ones and {int((h & same).sum()):,} of the same ones")
print(t[other & ~hit["line 2 margin > estimate"]].head(12).to_string())
rest = other & ~hit["either of the two"]
print("not explained:", int(rest.sum())); print(t[rest].head(12).to_string())
