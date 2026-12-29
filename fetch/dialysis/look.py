"""A first look at the public files that say which dialysis facilities Medicare had certified, and when.
Nothing here is the tool yet. The answers go to look/first.txt, and the dialysis rows of the Provider of Services file to out/."""
import csv, gzip, io, json, re, sys, urllib.request, zipfile
from pathlib import Path
import pandas as pd

A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}


def get(url, n=None, timeout=180):
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=timeout) as a:
        return a.status, a.headers.get("Content-Type", ""), a.headers.get("Content-Length"), (a.read(n) if n else a.read())


def attempt(what, run):
    print(f"\n===== {what}", flush=True)
    try:
        return run()
    except Exception as p:
        print(f"   did not work: {type(p).__name__} {str(p)[:300]}", flush=True)


# 1. The archives of the list of dialysis facilities on data.cms.gov
def archives():
    s, kind, size, body = get("https://data.cms.gov/provider-data/api/1/pdc/topics/archive")
    d = json.loads(body)
    print("   topics:", list(d)[:20])
    for topic, years in d.items():
        if "ialysis" in topic:
            for year, files in sorted(years.items()):
                print(f"   {topic} {year}: {len(files)} files", [(f.get('url', '')[-60:], f.get('size')) for f in files][:14])
    return d
found = attempt("archives of the provider data", archives)

# 2. The catalog of data.cms.gov: every data set about dialysis or the Provider of Services file, with its files
def catalog():
    s, kind, size, body = get("https://data.cms.gov/data.json", timeout=300)
    d = json.loads(body)
    sets = d.get("dataset", [])
    print("   data sets in the catalog:", len(sets))
    keep = {}
    for x in sets:
        title = x.get("title", "")
        if re.search(r"provider of services|dialysis|ESRD|end.stage renal", title, re.I):
            files = x.get("distribution", [])
            print(f"\n   -- {title} | modified {x.get('modified')} | license {x.get('license')} | {len(files)} files")
            print("      ", (x.get("description") or "")[:400].replace("\n", " "))
            for f in files:
                url = f.get("downloadURL") or f.get("accessURL") or ""
                if f.get("mediaType") in ("text/csv", "application/zip") or url.endswith((".csv", ".zip")):
                    print(f"       {f.get('title')} | {f.get('mediaType')} | {url}")
            keep[title] = files
    return keep
sets = attempt("catalog of data.cms.gov", catalog) or {}

# 3. NBER's copies of the Provider of Services file, which go back further
for url in ("https://data.nber.org/pos/", "https://data.nber.org/pos/2010/", "https://data.nber.org/pos/1995/", "https://www.nber.org/research/data/provider-services-files"):
    def nber(url=url):
        s, kind, size, body = get(url, timeout=120)
        text = body.decode("utf-8", "replace")
        links = sorted(set(re.findall(r'href="([^"]+)"', text)))
        print(f"   {s}, {len(body):,} bytes, {len(links)} links")
        for l in [l for l in links if re.search(r"pos|\.csv|\.zip|\.dta|\d{4}", l)][:120]:
            print("     ", l[:160])
    attempt(f"NBER {url}", nber)

# 4. CMS's own page of files about the ESRD program
def esrd_page():
    s, kind, size, body = get("https://www.cms.gov/medicare/end-stage-renal-disease/esrdgeneralinformation/data")
    text = body.decode("utf-8", "replace")
    links = sorted(set(re.findall(r'href="([^"]+)"', text)))
    print(f"   {s}, {len(body):,} bytes")
    for l in [l for l in links if re.search(r"\.zip|\.csv|\.pdf|\.xlsx?|puf|PUF|provider", l)][:80]:
        print("     ", l[:200])
attempt("CMS page of ESRD files", esrd_page)

# 5. Today's list of dialysis facilities
def listing():
    s, kind, size, body = get("https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/23ew-n7w9")
    d = json.loads(body)
    url = d["distribution"][0]["downloadURL"]
    print("   ", d.get("title"), "| modified", d.get("modified"), "| released", d.get("released"), "| license", d.get("license"), "|", url)
    s, kind, size, body = get(url)
    t = pd.read_csv(io.BytesIO(body), dtype=str, keep_default_na=False)
    print("   rows", len(t), "columns", len(t.columns))
    print("   first columns:", list(t.columns[:26]))
    cert = pd.to_datetime(t["Certification or Recertification Date"], errors="coerce")
    print("   certification dates: missing", int(cert.isna().sum()), "| earliest", cert.min(), "| latest", cert.max())
    print("   by decade:", cert.dt.year.floordiv(10).mul(10).value_counts().sort_index().to_dict())
    for c in ("Offers in-center hemodialysis", "Offers peritoneal dialysis", "Offers home hemodialysis training", "Profit or Non-Profit", "Chain Owned"):
        if c in t: print(f"   {c}:", t[c].value_counts().to_dict())
    print("   states:", t["State"].nunique(), "| CCN lengths", t.iloc[:, 0].str.len().value_counts().to_dict(), "| digits 3 to 4 of the CCN", t.iloc[:, 0].str[2:4].value_counts().sort_index().to_dict())
    t.iloc[:, :26].to_csv("out/listing-today.csv.gz", index=False)
    return t
today = attempt("today's list of dialysis facilities", listing)

# 6. The newest Provider of Services file with hospitals and other facilities: its dialysis rows
def pos():
    names = [n for n in sets if re.search(r"provider of services", n, re.I)]
    print("   sets:", names)
    best = None
    for n in names:
        for f in sets[n]:
            url = f.get("downloadURL") or ""
            if url.endswith(".csv") and re.search(r"hospital|non-hospital|other|QIES|iQIES|Internet Quality", n + (f.get("title") or ""), re.I):
                date = re.search(r"(\d{4}-\d{2}-\d{2})", f.get("title") or "")
                key = (date[1] if date else "", n)
                print("      candidate:", n[:70], "|", f.get("title"), "|", url[-90:])
    return names
attempt("which Provider of Services files there are", pos)


def read_pos(url, name):
    """The rows of dialysis facilities of one Provider of Services file, read in pieces because the file is large"""
    print(f"   reading {url}", flush=True)
    request = urllib.request.Request(url, headers=A)
    with urllib.request.urlopen(request, timeout=600) as a:
        size = a.headers.get("Content-Length")
        raw = a.read()
    print(f"   {len(raw):,} bytes (said {size})", flush=True)
    if raw[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(raw)); inner = [n for n in z.namelist() if n.lower().endswith(".csv")]
        print("   in the zip:", z.namelist()[:10]); raw = z.read(inner[0])
    head = pd.read_csv(io.BytesIO(raw), dtype=str, nrows=5, encoding="latin-1")
    cols = list(head.columns)
    print("   columns:", len(cols))
    cat = next((c for c in cols if c.upper() in ("PRVDR_CTGRY_CD", "PROV0075")), None)
    print("   category column:", cat, "| columns about places, dates and dialysis:", [c for c in cols if re.search(r"ADR|ADDR|CITY|STATE|ZIP|FIPS|NAME|PRTCPTN|TRMNTN|CRTFCTN|DT$|DLYS|ESRD|STN|PRVDR_NUM|CTGRY|RELATED|CROSS", c.upper())][:120])
    parts, total = [], 0
    for chunk in pd.read_csv(io.BytesIO(raw), dtype=str, chunksize=50000, encoding="latin-1", keep_default_na=False):
        total += len(chunk)
        if cat:
            parts.append(chunk[chunk[cat].str.strip().isin(["09", "9"])])
    t = pd.concat(parts) if parts else head
    print(f"   {total:,} rows in the file, {len(t):,} of dialysis facilities")
    nonempty = [c for c in t.columns if (t[c].str.strip() != "").mean() > .02]
    print("   columns that are filled for dialysis facilities:", len(nonempty), nonempty)
    t[nonempty].to_csv(f"out/{name}.csv.gz", index=False)
    return t


def newest_pos():
    cands = []
    for n, files in sets.items():
        if not re.search(r"provider of services", n, re.I): continue
        for f in files:
            url = f.get("downloadURL") or ""
            date = re.search(r"(\d{4}-\d{2}-\d{2})", f.get("title") or "")
            if url.endswith(".csv") and date: cands.append((date[1], n, url))
    cands.sort()
    for c in cands[-12:]: print("     ", c)
    # the file with hospitals and other facilities, which is where dialysis facilities are
    pick = [c for c in cands if re.search(r"hospital", c[1], re.I) and not re.search(r"clia|laborator", c[1], re.I)] or cands
    date, n, url = pick[-1]
    print("   taking:", date, n)
    t = read_pos(url, "pos-newest")
    return t, cands
got = attempt("the newest Provider of Services file", newest_pos)
if got:
    t, cands = got
    up = {c.upper(): c for c in t.columns}
    def col(*names):
        return next((up[n] for n in names if n in up), None)
    begin, end, code = col("ORGNL_PRTCPTN_DT"), col("TRMNTN_EXPRTN_DT"), col("PGM_TRMNTN_CD")
    print("\n===== what the dialysis rows say")
    for c in (begin, end, code, col("PRVDR_CTGRY_SBTYP_CD"), col("STATE_CD"), col("GNRL_CNTL_TYPE_CD")):
        if c: print(f"   {c}:", t[c].str.strip().value_counts().head(14).to_dict())
    if begin and end:
        b, e = pd.to_datetime(t[begin].str.strip(), format="%Y%m%d", errors="coerce"), pd.to_datetime(t[end].str.strip(), format="%Y%m%d", errors="coerce")
        print("   first certified: missing", int(b.isna().sum()), "| earliest", b.min(), "| latest", b.max())
        print("   ended: with a date", int(e.notna().sum()), "| earliest", e.min(), "| latest", e.max())
        print("   ended by decade:", e.dt.year.floordiv(10).mul(10).value_counts().sort_index().to_dict())
        active = t[code].str.strip().eq("00") if code else e.isna()
        print("   active by its code:", int(active.sum()), "| without an end date:", int(e.isna().sum()), "| active with an end date:", int((active & e.notna()).sum()), "| ended without a date:", int((~active & e.isna()).sum()))
        open_in = {y: int(((b.dt.year <= y) & (e.isna() | (e > pd.Timestamp(y, 12, 31)))).sum()) for y in range(1975, 2027)}
        print("   open on December 31, by the two dates:", open_in)
    if today is not None:
        ccn = col("PRVDR_NUM")
        mine, theirs = set(t[ccn].str.strip()), set(today.iloc[:, 0].str.strip())
        act = set(t[ccn][t[code].str.strip().eq("00")].str.strip()) if code else mine
        print(f"   today's list has {len(theirs)} facilities: {len(theirs & mine)} are in the Provider of Services file, {len(theirs & act)} as active. Active there and not on the list: {len(act - theirs)}")
        print("   on the list but not in the file, first ones:", sorted(theirs - mine)[:12])
        print("   active in the file but not on the list, first ones:", sorted(act - theirs)[:12])
    print(t.head(3).T.to_string()[:6000])
