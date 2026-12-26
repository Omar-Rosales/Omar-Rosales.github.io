# Fourth look: the columns of every rurality file and of every edition of the Social Vulnerability Index, in short
pip install --quiet openpyxl xlrd
python - <<'PY'
import csv, io, re, urllib.request, zipfile
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
E = "https://www.ers.usda.gov/media/"
def get(url, n=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=300) as a:
        return a.read(n) if n else a.read()
def show(name, rows, wide=14):
    for r in rows:
        print("   " + " | ".join(str(v)[:22] for v in list(r)[:wide])[:230])
FILES = ["5768/2023-rural-urban-continuum-codes.csv", "5769/2013-rural-urban-continuum-codes.xls", "5770/2003-rural-urban-continuum-codes.xls", "5773/1983-and-1993-rural-urban-continuum-codes.xls",
         "5774/1974-rural-urban-continuum-codes.xls", "6182/2024-urban-influence-codes.csv", "6183/2013-urban-influence-codes.xls", "6184/2003-and-1993-urban-influence-codes-for-us-counties.xls",
         "5443/2020-rural-urban-commuting-area-codes-census-tracts.csv", "5444/2020-rural-urban-commuting-area-codes-zip-codes.csv", "5438/2010-rural-urban-commuting-area-codes-revised-732019.xlsx",
         "5440/2010-rural-urban-commuting-area-codes-zip-code-file.csv", "5437/2000-rural-urban-commuting-area-codes.xls", "5436/1990-rural-urban-commuting-area-codes.xls",
         "7070/2020-far-codes-census-tracts.xlsx", "7072/2020-far-codes-zip-codes.xlsx", "7084/2010-far-codes-census-tracts.xlsx", "5621/2010-far-codes-zip-codes.xlsx", "5618/2000-far-codes-zip-codes.xls"]
for f in FILES + ["https://ftp.cdc.gov/pub/Health_Statistics/NCHS/Datasets/OAE/urbanrural/NCHSUR2023_3156.csv", "https://ftp.cdc.gov/pub/Health_Statistics/NCHS/Datasets/OAE/urbanrural/NCHSURCodes2013-Past-Version.xlsx"]:
    url = f if f.startswith("http") else E + f
    try:
        body = get(url)
    except Exception as problem:
        print(f"\n== {f}: {type(problem).__name__} {problem}"); continue
    print(f"\n== {f}: {len(body):,} bytes")
    try:
        if f.endswith(".csv"):
            rows = list(csv.reader(io.StringIO(body.decode("latin-1"))))
            print(f"   {len(rows)} lines"); show(f, rows[:4])
        elif f.endswith(".xls"):
            import xlrd
            for s in xlrd.open_workbook(file_contents=body).sheets()[:4]:
                print(f"   sheet {s.name}: {s.nrows} rows, {s.ncols} columns"); show(f, [s.row_values(r) for r in range(min(4, s.nrows))])
        else:
            import openpyxl
            for s in openpyxl.load_workbook(io.BytesIO(body), read_only=True).worksheets[:4]:
                rows = []
                for i, r in enumerate(s.iter_rows(values_only=True)):
                    if i >= 4: break
                    rows.append(r)
                print(f"   sheet {s.title}: {s.max_row} rows, {s.max_column} columns"); show(f, rows)
    except Exception as problem:
        print(f"   could not be opened: {type(problem).__name__} {problem}")
S = "https://svi.cdc.gov/Documents/Data"
for year in (2000, 2010, 2014, 2016, 2018, 2020, 2022):
    for kind, path in (("tract", f"{S}/{year}/csv/states/SVI_{year}_US.csv"), ("county", f"{S}/{year}/csv/states_counties/SVI_{year}_US_county.csv")):
        try:
            head = get(path, 60_000).decode("latin-1").splitlines()
            names = next(csv.reader([head[0].lstrip("ï»¿")])); second = next(csv.reader([head[1]]))
            keep = [n for n in names if re.search(r"THEME|^FIPS|STCNTY|STCOFIPS|TOTPOP$|^USTP|^USG\dTP", n)]
            print(f"\n== SVI {year} {kind}: {len(names)} columns. {' '.join(keep)[:400]}")
            if year == 2000: print("   second line: " + " ".join(n for n in second if re.search(r"THEME|FIPS|TOTPOP", n))[:300])
        except Exception as problem:
            print(f"\n== SVI {year} {kind}: {type(problem).__name__} {problem}")
for url in ("https://seer.cancer.gov/popdata/", "https://seer.cancer.gov/popdata/download.html", "https://seer.cancer.gov/data/citation.html"):
    try:
        page = get(url).decode("utf-8", "replace")
    except Exception as problem:
        print(f"\n== {url}: {problem}"); continue
    plain = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"<script.*?</script>|<style.*?</style>|<nav.*?</nav>|<header.*?</header>", " ", page, flags=re.S)))
    print(f"\n== sentences about use on {url}")
    seen = set()
    for word in ("uggested citation", "cite", "Woods", "public", "permission", "agreement", "restrict", "copyright"):
        for m in list(re.finditer(word, plain))[:2]:
            piece = plain[max(0, m.start() - 150):m.start() + 260]
            if piece[:60] not in seen:
                seen.add(piece[:60]); print("   ..." + piece + "...")
PY
