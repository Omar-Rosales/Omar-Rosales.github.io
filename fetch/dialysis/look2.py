"""A second look: in which Provider of Services files the dialysis facilities are, year by year, and what the other public lists hold.
The answers go to look/second.txt, and small extracts to out/."""
import io, json, re, urllib.request, zipfile
import pandas as pd

A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}


def get(url, n=None, timeout=600):
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=timeout) as a:
        return a.status, a.headers.get("Content-Type", ""), a.headers.get("Content-Length"), (a.read(n) if n else a.read())


def attempt(what, run):
    print(f"\n===== {what}", flush=True)
    try:
        return run()
    except Exception as p:
        print(f"   did not work: {type(p).__name__} {str(p)[:300]}", flush=True)


def table(raw):
    if raw[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(raw)); names = z.namelist(); print("   in the zip:", [(n, z.getinfo(n).file_size) for n in names][:12])
        inner = [n for n in names if n.lower().endswith((".csv", ".txt"))]
        raw = z.read(inner[0])
    return raw


def dialysis_rows(url, label, save=None):
    """The rows of dialysis facilities in one Provider of Services file with the newer names of columns"""
    s, kind, size, raw = get(url); raw = table(raw)
    head = pd.read_csv(io.BytesIO(raw), dtype=str, nrows=3, encoding="latin-1")
    up = {c.upper().strip(): c for c in head.columns}
    cat = up.get("PRVDR_CTGRY_CD")
    parts, total, cats = [], 0, {}
    for chunk in pd.read_csv(io.BytesIO(raw), dtype=str, chunksize=40000, encoding="latin-1", keep_default_na=False):
        total += len(chunk)
        if cat:
            for k, v in chunk[cat].str.strip().value_counts().items(): cats[k] = cats.get(k, 0) + int(v)
            parts.append(chunk[chunk[cat].str.strip().str.zfill(2) == "09"])
    t = pd.concat(parts) if parts else head.iloc[:0]
    t.columns = [c.upper().strip() for c in t.columns]
    print(f"   {label}: {len(raw):,} bytes, {total:,} rows, {len(head.columns)} columns, kinds of providers {dict(sorted(cats.items()))}")
    print(f"   dialysis facilities: {len(t):,}")
    if len(t):
        b = pd.to_datetime(t["ORGNL_PRTCPTN_DT"].str.strip(), format="%Y%m%d", errors="coerce")
        e = pd.to_datetime(t["TRMNTN_EXPRTN_DT"].str.strip(), format="%Y%m%d", errors="coerce")
        code = t["PGM_TRMNTN_CD"].str.strip()
        print("   end codes:", code.value_counts().to_dict())
        print("   first certified: missing", int(b.isna().sum()), "| earliest", b.min(), "| latest", b.max(), "| ended with a date", int(e.notna().sum()), "| earliest end", e.min(), "| latest end", e.max())
        print("   ended by decade:", e.dt.year.floordiv(10).mul(10).value_counts().sort_index().to_dict())
        print("   active (code 00):", int((code == "00").sum()), "| active with an end date", int(((code == "00") & e.notna()).sum()), "| ended without a date", int(((code != "00") & e.isna()).sum()))
        print("   open on December 31 by the two dates:", {y: int(((b.dt.year <= y) & (e.isna() | (e > pd.Timestamp(y, 12, 31)))).sum()) for y in range(1975, 2027, 3)})
        for c in ("PRVDR_CTGRY_SBTYP_CD", "HMDLYS_SRVC_SW", "PRTNL_DLYS_SRVC_SW", "ACUTE_RNL_DLYS_SRVC_CD", "GNRL_CNTL_TYPE_CD"):
            if c in t: print(f"   {c}:", t[c].str.strip().value_counts().head(12).to_dict())
        filled = [c for c in t.columns if (t[c].str.strip() != "").mean() > .02]
        print("   columns that are filled:", len(filled), filled)
        if save:
            t[filled].to_csv(f"out/{save}.csv.gz", index=False)
            print(t[filled].head(2).T.to_string()[:5000])
    return t


# 1. The files of the Quality Improvement and Evaluation System, in December of some years and in the newest quarters
FILES = {"2011-12": "https://data.cms.gov/sites/default/files/2021-01/POS_OTHER_DEC11.csv", "2015-12": "https://data.cms.gov/sites/default/files/2021-01/POS_OTHER_DEC15.csv",
         "2019-12": "https://data.cms.gov/sites/default/files/2020-01/POS_OTHER_DEC19.csv", "2022-12": "https://data.cms.gov/sites/default/files/2023-01/77f97345-7163-4c5d-befd-f01935192b6d/POS_OTHER_DEC22.csv",
         "2023-12": "https://data.cms.gov/sites/default/files/2024-01/910b39e6-b254-4c60-821c-03e783764d94/other_data_yr23.csv", "2024-12": "https://data.cms.gov/sites/default/files/2025-01/b5fb8b31-8e6e-41d0-8d73-8da1e2185ee2/PQWB.POSQ.OTHER.DATA.DEC24.csv",
         "2025-04": "https://data.cms.gov/sites/default/files/2025-08/ab6b6f06-c7e6-49f1-a93d-c4564dfa394f/Hospital_and_Other_data_Q2_2025.csv", "2025-10": "https://data.cms.gov/sites/default/files/2026-01/c500f848-83b3-4f29-a677-562243a2f23b/Hospital_and_other.DATA.Q4_2025.csv"}
kept = {}
for label, url in FILES.items():
    kept[label] = attempt(f"Provider of Services file of {label}", lambda: dialysis_rows(url, label, save=f"pos-{label}" if label in ("2024-12", "2019-12") else None))

# 2. The newer file of the Internet Quality Improvement and Evaluation System: does it have the dialysis facilities now?
def iqies():
    url = "https://data.cms.gov/sites/default/files/2026-10/d7e32873-6bf0-4719-9048-376972900d5c/POS_iQIES.DATA.Q3_2026.csv"
    s, kind, size, raw = get(url)
    t = pd.read_csv(io.BytesIO(raw), dtype=str, encoding="latin-1", keep_default_na=False)
    print(f"   {len(raw):,} bytes, {len(t):,} rows, columns {len(t.columns)}:", list(t.columns)[:80])
    for c in t.columns:
        if re.search(r"CTGRY|TYPE|PRVDR_TYPE|CATEGORY", c.upper()): print(f"   {c}:", t[c].str.strip().value_counts().head(25).to_dict())
    num = next((c for c in t.columns if c.upper() in ("PRVDR_NUM", "CCN", "PROVIDER_NUMBER")), None)
    if num:
        kind = t[num].str.strip().str[2:4]
        print("   digits 3 to 4 of the provider numbers:", kind.value_counts().sort_index().to_dict())
    print(t.head(2).T.to_string()[:3000])
attempt("the file of the Internet Quality Improvement and Evaluation System, third quarter of 2026", iqies)

# 3. Today's list
def listing():
    s, kind, size, body = get("https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/23ew-n7w9")
    d = json.loads(body); url = d["distribution"][0]["downloadURL"]
    s, kind, size, body = get(url)
    t = pd.read_csv(io.BytesIO(body), dtype=str, keep_default_na=False)
    cert = pd.to_datetime(t["Certification Date"], errors="coerce")
    print("   rows", len(t), "| certification dates: missing", int(cert.isna().sum()), "| earliest", cert.min(), "| latest", cert.max())
    print("   certified by decade:", cert.dt.year.floordiv(10).mul(10).value_counts().sort_index().to_dict())
    for c in ("Offers in-center hemodialysis", "Offers peritoneal dialysis", "Offers home hemodialysis training", "Profit or Non-Profit", "Chain Owned", "State"):
        print(f"   {c}:", t[c].value_counts().head(60).to_dict())
    print("   digits 3 to 4 of the numbers:", t.iloc[:, 0].str[2:4].value_counts().sort_index().to_dict())
    t.iloc[:, :26].to_csv("out/listing-today.csv.gz", index=False)
    print(t.iloc[:3, :26].T.to_string())
    return t
today = attempt("today's list of dialysis facilities", listing)
if today is not None:
    for label, t in kept.items():
        if t is not None and len(t):
            mine, theirs = set(t["PRVDR_NUM"].str.strip()), set(today.iloc[:, 0].str.strip())
            act = set(t["PRVDR_NUM"][t["PGM_TRMNTN_CD"].str.strip() == "00"].str.strip())
            print(f"   file of {label}: of today's {len(theirs)} facilities {len(theirs & mine)} are in it, {len(theirs & act)} as active. Active in it and not on today's list: {len(act - theirs)}")

# 4. The archives of the list: which addresses exist
def archive_addresses():
    for year, month in ((2015, 1), (2016, 1), (2018, 1), (2019, 10), (2020, 1), (2021, 1), (2021, 10), (2022, 1), (2023, 1), (2024, 1), (2025, 1), (2026, 1), (2026, 7)):
        for pattern in ("https://data.cms.gov/provider-data/sites/default/files/archive/Dialysis%20facilities/{y}/dialysis_facilities_{m:02d}_{y}.zip", "https://data.cms.gov/provider-data/sites/default/files/archive/Dialysis%20facilities/{y}/dialysis_facilities_archive_{m:02d}_{y}.zip"):
            url = pattern.format(y=year, m=month)
            try:
                s, kind, size, body = get(url, 400)
                print(f"   {year}-{month:02d}: {s} {kind} {size} {url[-60:]}"); break
            except Exception as p:
                print(f"   {year}-{month:02d}: {type(p).__name__} {str(p)[:60]} {url[-60:]}")
    for url in ("https://data.cms.gov/provider-data/api/1/pdc/topics/archive", "https://data.cms.gov/provider-data/api/1/archive/topics", "https://data.cms.gov/provider-data/api/1/pdc/archive/topics", "https://data.cms.gov/provider-data/archived-data/dialysis-facilities"):
        try:
            s, kind, size, body = get(url, 3000); print("  ", url, s, kind, body[:600])
        except Exception as p:
            print("  ", url, type(p).__name__, str(p)[:80])
attempt("the archives of the list", archive_addresses)

# 5. One of CMS's monthly files of ESRD providers, and the yearly reports about every facility
def puf():
    s, kind, size, raw = get("https://www.cms.gov/files/zip/esrd-provider-puf-01feb2020.zip")
    z = zipfile.ZipFile(io.BytesIO(raw)); print("   in the zip:", [(n, z.getinfo(n).file_size) for n in z.namelist()])
    for n in z.namelist():
        body = z.read(n)
        print(f"   {n}: first lines"); print("\n".join("      " + l[:330] for l in body[:3000].decode("latin-1").splitlines()[:5]))
        print("      lines:", body.count(b"\n"))
attempt("CMS's file of ESRD providers of February 2020", puf)

def reports():
    for year, url in ((2009, "https://data.cms.gov/sites/default/files/2021-07/dfr_data_2009.zip"), (2015, "https://data.cms.gov/sites/default/files/2021-07/dfr_data_2015.zip"), (2019, "https://data.cms.gov/sites/default/files/2021-07/dfr_data_2019.zip")):
        try:
            s, kind, size, raw = get(url)
            z = zipfile.ZipFile(io.BytesIO(raw)); print(f"   {year}: {len(raw):,} bytes, in the zip:", [(n, z.getinfo(n).file_size) for n in z.namelist()][:10])
            first = [n for n in z.namelist() if n.lower().endswith(".csv")]
            if first:
                with z.open(first[0]) as f:
                    t = pd.read_csv(f, dtype=str, encoding="latin-1", keep_default_na=False, usecols=lambda c: True, nrows=None, low_memory=False)
                cols = list(t.columns); print(f"      {first[0]}: {len(t):,} rows, {len(cols)} columns, first:", cols[:30])
                for c in cols[:60]:
                    if re.search(r"prov|ccn|state|city|zip|addr|cert|date", c, re.I): print(f"      {c}:", t[c].head(3).tolist(), "distinct", t[c].nunique())
        except Exception as p:
            print(f"   {year}: {type(p).__name__} {str(p)[:200]}")
attempt("the yearly reports about every dialysis facility", reports)

# 6. NBER's older copies: how they name the columns, and how many dialysis facilities they have
def nber():
    for url in ("https://data.nber.org/pos/1995/desc_pos1995.txt", "https://data.nber.org/pos/pos-prov-to-2011-suggested-crosswalk.txt"):
        try:
            s, kind, size, body = get(url); text = body.decode("latin-1")
            print(f"   {url}: {len(text):,} characters"); print("\n".join("      " + l[:200] for l in text.splitlines()[:150]))
        except Exception as p:
            print("  ", url, type(p).__name__, str(p)[:100])
    for year in (1985, 1995, 2005):
        try:
            s, kind, size, raw = get(f"https://data.nber.org/pos/{year}/pos{year}.csv.zip"); raw = table(raw)
            t = pd.read_csv(io.BytesIO(raw), dtype=str, encoding="latin-1", keep_default_na=False, low_memory=False)
            print(f"   {year}: {len(raw):,} bytes, {len(t):,} rows, {len(t.columns)} columns, first:", list(t.columns)[:40])
            for c in t.columns[:400]:
                v = t[c].str.strip()
                if v.nunique() <= 30 and re.search(r"categ|ctgry|prov0075|type", c, re.I): print(f"      {c}:", v.value_counts().head(30).to_dict())
        except Exception as p:
            print(f"   {year}: {type(p).__name__} {str(p)[:200]}")
attempt("NBER's older copies", nber)
