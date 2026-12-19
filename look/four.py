"""Do Medicare's certification files agree with the hospitals' own yearly cost reports on who has radiation therapy?
Cost report: worksheet A, line 55 (form 2552-10) or 41 (form 2552-96), Radiology-Therapeutic, total cost in column 7 (or 3)."""
import io, re, zipfile, requests, pandas as pd
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io drive times to cancer care"
def get(urls):
    for u in urls:
        try:
            a = web.get(u, timeout=900); print("  ", a.status_code, len(a.content), u, flush=True)
            if a.ok and a.content[:2] == b"PK": return zipfile.ZipFile(io.BytesIO(a.content))
        except Exception as e: print("  ", type(e).__name__, str(e)[:150], u, flush=True)
out = []
for y in (1998, 2002, 2006, 2009, 2012, 2015, 2018, 2021, 2023):
    new = y >= 2011; n = f"hosp10fy{y}" if new else f"hospfy{y}"
    z = get([f"https://downloads.cms.gov/files/hcris/{n}.zip", f"https://downloads.cms.gov/files/hcris/{n.upper()}.ZIP", f"https://downloads.cms.gov/files/hcris/{n.upper()}.zip", f"https://downloads.cms.gov/Files/hcris/{n.upper()}.zip"])
    if z is None: continue
    names = z.namelist(); print(y, names)
    rpt = next(f for f in names if "rpt" in f.lower() and "rollup" not in f.lower()); num = next(f for f in names if "nmrc" in f.lower() and "rollup" not in f.lower())
    r = pd.read_csv(z.open(rpt), header=None, dtype=str, low_memory=False, usecols=[0, 2, 4, 5, 6], names=None); r.columns = ["report", "number", "status", "begin", "end"]
    keep = []
    for c in pd.read_csv(z.open(num), header=None, dtype={0: str, 1: str, 2: str, 3: str, 4: float}, chunksize=4_000_000):
        c.columns = ["report", "sheet", "line", "column", "value"]; keep.append(c[c.sheet.str.startswith("A000") & c.line.str.startswith(("055", "041", "042", "043", "054") if new else ("041", "042", "043"))])
    k = pd.concat(keep); print(y, "reports", len(r), "hospitals", r.number.nunique(), "lines", k.groupby(k.line.str[:3]).report.nunique().to_dict(), k.column.value_counts().head(8).to_dict(), flush=True)
    for line in (("055", "054") if new else ("041", "042", "043")):
        s = k[k.line.str.startswith(line)].groupby(["report", "column"]).value.sum().unstack(); col = "0700" if "0700" in s else ("00700" if "00700" in s else s.columns[-1])
        s = s[[col]].rename(columns={col: "cost"}).reset_index(); d = r.merge(s, on="report", how="left"); d["cost"] = d.cost.fillna(0); out.append(d.groupby("number").cost.max().reset_index().assign(year=y, line=line))
d = pd.concat(out); d.to_csv("look/costs.csv.gz", index=False)
pos = pd.concat([pd.read_csv("look/hospitals-old.csv.gz", dtype=str), pd.read_csv("look/hospitals.csv.gz", dtype=str)]); pos = pos[pos.active == "True"]; pos["number"] = pos.number.str.strip().str.zfill(6); pos["own"] = pos.radiation.str.replace(".0", "", regex=False).isin(["1", "3"])
for (y, line), g in d.groupby(["year", "line"]):
    g = g.assign(number=g.number.str.strip().str.zfill(6)); m = pos[pos.year == str(y)].merge(g, on="number"); m = m[m.subtype.isin(["01", "1"]) | m.number.str[2].isin(["0"])]
    c = m.cost > 100000; print(y, "line", line, f"hospitals in both {len(m):,}; certification {m.own.sum():,}, costs {c.sum():,}, both {(c & m.own).sum():,}, only certification {(~c & m.own).sum():,}, only costs {(c & ~m.own).sum():,}; agree {(c == m.own).mean():.1%}")
