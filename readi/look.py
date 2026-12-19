"""Which tables have no numbers for block groups in 2013 to 2017, and in the releases around it?"""
import io, sys, zipfile
sys.path.insert(0, "readi/model")
import pandas as pd
import acs
for year in (2009, 2010, 2016, 2017):
    place, names = acs.lookup(year); spec = acs.cells(year); st, folder = "co", "Colorado"
    top = f"{acs.BASE}{year}/data/5_year_seq_by_state/{folder}/Tracts_Block_Groups_Only/"
    raw = acs.need(f"{top}g{year}5{st}.txt").decode("latin-1")
    kinds = {x[13:20]: x[8:11] for x in raw.splitlines() if x[8:11] in ("140", "150")}
    print(year, pd.Series(kinds).value_counts().to_dict())
    for key, s in spec.items():
        table, ns = acs.lines(s); number, col = place[table, ns[0]]; name = f"{year}5{st}{number:04d}000"
        with zipfile.ZipFile(io.BytesIO(acs.need(f"{top}{name}.zip"))) as z:
            text = z.read(next(n for n in z.namelist() if n.endswith(f"e{name}.txt")))
        if not text.strip(): print("  ", key, table, "no rows at all"); continue
        d = pd.read_csv(io.BytesIO(text), header=None, usecols=[5, col], dtype=str, encoding="latin-1"); v = pd.to_numeric(d[col], errors="coerce").notna().groupby(d[5].map(kinds)).agg(["sum", "size"])
        got = {k: f"{int(r['sum'])} of {int(r['size'])}" for k, r in v.iterrows()}
        if "150" not in v.index or v.loc["150", "sum"] < .3 * v.loc["150", "size"]: print("  ", key, table, got)
