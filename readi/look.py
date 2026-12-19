"""What is different in the phones and in the few counties of 2011 to 2015?"""
import io, sys, zipfile
sys.path.insert(0, "readi/model")
import numpy as np, pandas as pd
import acs
pd.set_option("display.width", 250); pd.set_option("display.max_columns", 30)
year = 2015
place, names = acs.lookup(year)
for level, short in (("county", "C"), ("tract", "CT"), ("block_group", "CBG")):
    a = pd.read_csv(f"old/{level}-{year}.csv.gz", dtype={"GEOID": str}).set_index("GEOID")
    b = pd.read_csv(io.BytesIO(acs.get(f"https://raw.githubusercontent.com/ngladish/readi/main/2011-2015/ReADI_{short}_{year}.csv")), dtype={"GEOID": str}).set_index("GEOID")
    if level == "county": print(list(b.columns))
    a = a[a.readi_rank.notna()]
    m = a.join(b)
    off = (m.no_connection - m.NOINT).abs() > 2e-3 * m.NOINT.abs().clip(lower=1)
    print(level, int(off.sum()), "differ in the phones"); print(m.loc[off, ["population", "no_connection", "NOINT", "filled", "median_income", "MEDFI"]].head(14).to_string())
    for x, y in (("median_income", "MEDFI"), ("median_home_value", "MEDHV")):
        o = (m[x] - m[y]).abs() > 2e-3 * m[y].abs()
        if level == "county": print(m.loc[o, ["population", x, y]].to_string())
    if level == "tract": which = m.index[off]
# the raw numbers behind some of those tracts
top = f"{acs.BASE}{year}/data/5_year_seq_by_state/"
abbr = dict(zip("06 08 48 39 36 12".split(), "ca co tx oh ny fl".split()))
for f in pd.Series(which.str[:2]).value_counts().index[:4]:
    st = abbr.get(f)
    if not st: continue
    raw = acs.need(f"{top}{acs.STATES[st]}/Tracts_Block_Groups_Only/g{year}5{st}.txt").decode("latin-1")
    geo = {x[13:20]: x[178:218].strip().split("US")[1] for x in raw.splitlines() if x[8:11] == "140"}
    number = place["B25043", 1][0]; name = f"{year}5{st}{number:04d}000"
    with zipfile.ZipFile(io.BytesIO(acs.need(f"{top}{acs.STATES[st]}/Tracts_Block_Groups_Only/{name}.zip"))) as z:
        d = pd.read_csv(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(f"e{name}.txt")))), header=None, dtype=str, encoding="latin-1")
    d = d[d[5].isin(geo)].assign(GEOID=lambda x: x[5].map(geo)).set_index("GEOID")
    cols = {n: place["B25043", n][1] for n in range(1, 18) if ("B25043", n) in place}
    pick = [g for g in which if g[:2] == f][:6]
    print(st, {n: names["B25043", n] for n in cols}); print(d.loc[pick, list(cols.values())].set_axis(list(cols), axis=1).to_string()); print(b.reindex([g + "1" for g in pick]).NOINT.to_dict())
