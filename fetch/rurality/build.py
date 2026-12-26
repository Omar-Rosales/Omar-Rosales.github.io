"""Reads the rurality codes of USDA's Economic Research Service and of CDC's NCHS, and writes them as small files for the rurality finder.

    python build.py            writes out/counties.gz, out/zips.gz, out/tracts/<census>/<state>.gz and out/summary.json

Sources: https://www.ers.usda.gov/data-products (Rural-Urban Continuum Codes, Urban Influence Codes, Rural-Urban Commuting Area Codes,
Frontier and Remote Area Codes) and https://www.cdc.gov/nchs/data-analysis-tools/urban-rural.html. Nothing is changed: a code that the
source does not have stays empty.
"""
import csv
import gzip
import hashlib
import io
import json
import re
import urllib.request
from collections import Counter
from pathlib import Path

import openpyxl
import xlrd

AGENT = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
ERS = "https://www.ers.usda.gov/media/"
NCHS = "https://ftp.cdc.gov/pub/Health_Statistics/NCHS/Datasets/OAE/urbanrural/"
OUT = Path(__file__).parent / "out"
sources = {}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=300) as answer:
        body = answer.read()
    sources[url] = {"bytes": len(body), "sha256": hashlib.sha256(body).hexdigest()}
    return body


def table(url, sheet=None, skip=0):
    """The rows of a file as lists of text, whatever its kind. Numbers such as 2.0 become 2."""
    body = get(url)
    def text(v):
        if v is None:
            return ""
        if isinstance(v, float) and v == int(v):
            return str(int(v))
        return str(v).strip()
    if url.endswith(".csv"):
        rows = list(csv.reader(io.StringIO(body.decode("latin-1").lstrip("ï»¿"))))
    elif url.endswith(".xls"):
        book = xlrd.open_workbook(file_contents=body)
        s = book.sheet_by_name(sheet) if sheet else book.sheet_by_index(0)
        rows = [s.row_values(r) for r in range(s.nrows)]
    else:
        book = openpyxl.load_workbook(io.BytesIO(body), read_only=True, data_only=True)
        rows = [list(r) for r in (book[sheet] if sheet else book.worksheets[0]).iter_rows(values_only=True)]
    return [[text(v) for v in r] for r in rows[skip:]]


def column(head, pattern):
    found = [i for i, name in enumerate(head) if re.search(pattern, name, re.I)]
    if not found:
        raise KeyError(f"no column like {pattern} in {head}")
    return found[0]


def fips(v, n=5):
    v = re.sub(r"\D", "", v)
    return v.zfill(n) if v else ""


# ---- counties ----
county = {}                                           # edition name -> { fips: code }
texts = {}


def wide(name, url, code, sheet=None, skip=0, text=None, key=r"^fips"):
    rows = table(url, sheet, skip)
    head, body = rows[0], rows[1:]
    k, c = column(head, key), column(head, code)
    county[name] = {fips(r[k]): int(r[c]) for r in body if fips(r[k]) and re.fullmatch(r"\d+", r[c])}
    if text:
        t = column(head, text)
        texts[name] = {r[c]: r[t] for r in body if r[c] and r[t]}


def long(name, url, attribute):
    rows = table(url)
    k = 0
    county[name] = {fips(r[k]): int(r[4]) for r in rows[1:] if r[3] == attribute and re.fullmatch(r"\d+", r[4])}
    code = {fips(r[k]): r[4] for r in rows[1:] if r[3] == attribute}
    texts[name] = {code[fips(r[k])]: r[4] for r in rows[1:] if r[3] == "Description" and fips(r[k]) in code}


long("rucc2023", ERS + "5768/2023-rural-urban-continuum-codes.csv", "RUCC_2023")
wide("rucc2013", ERS + "5769/2013-rural-urban-continuum-codes.xls", r"RUCC_2013", text=r"^description")
wide("rucc2003", ERS + "5770/2003-rural-urban-continuum-codes.xls", r"^2003 rural", text=r"description for 2003")
wide("rucc1993", ERS + "5773/1983-and-1993-rural-urban-continuum-codes.xls", r"^1993 rural")
wide("rucc1983", ERS + "5773/1983-and-1993-rural-urban-continuum-codes.xls", r"^1983 rural")
wide("rucc1974", ERS + "5774/1974-rural-urban-continuum-codes.xls", r"^1974 rural")
long("uic2024", ERS + "6182/2024-urban-influence-codes.csv", "UIC_2024")
wide("uic2013", ERS + "6183/2013-urban-influence-codes.xls", r"UIC_2013", text=r"^description")
U = ERS + "6184/2003-and-1993-urban-influence-codes-for-us-counties.xls"
rows = table(U, "Urban Influence Codes")
head = rows[0]
codes = [i for i, n in enumerate(head) if re.search(r"urban influence c", n, re.I)]
print("UIC 2003 and 1993 columns:", [head[i][:60] for i in codes])
for name, year in (("uic2003", "2003"), ("uic1993", "1993")):
    mine = [i for i in codes if head[i].startswith(year)]
    county[name] = {fips(r[0]): int(r[mine[0]]) for r in rows[1:] if fips(r[0]) and re.fullmatch(r"\d+", r[mine[0]])}
    texts[name] = {r[mine[0]]: r[mine[1]] for r in rows[1:] if r[mine[0]] and len(mine) > 1 and r[mine[1]]}
rows = table(NCHS + "NCHSUR2023_3156.csv")
county["nchs2023"] = {r[0].zfill(2) + r[1].zfill(3): int(r[7]) for r in rows[1:] if r[7].isdigit()}
rows = table(NCHS + "NCHSURCodes2013-Past-Version.xlsx")
for name, pattern in (("nchs2013", r"^2013 code"), ("nchs2006", r"^2006 code"), ("nchs1990", r"^1990")):
    c = column(rows[0], pattern)
    county[name] = {fips(r[0]): int(r[c]) for r in rows[1:] if fips(r[0]) and r[c].isdigit()}

ids = sorted(set().union(*county.values()))
OUT.mkdir(exist_ok=True)


def save(name, data):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(json.dumps(data, separators=(",", ":")).encode(), 9, mtime=0))


save("counties.gz", {"ids": ids, **{name: [codes.get(i) for i in ids] for name, codes in county.items()}})

# ---- census tracts ----
tract = {"2000": {}, "2010": {}, "2020": {}}          # census -> { fips: [primary, secondary x 10, far] }


def ruca(census, url, sheet=None, skip=0, key=None):
    rows = table(url, sheet, skip)
    head = rows[0]
    k = column(head, key)
    p, s = column(head, r"primary"), column(head, r"secondary")
    print(f"RUCA {census} tracts: columns {head[k][:30]!r}, {head[p][:30]!r}, {head[s][:30]!r}")
    for r in rows[1:]:
        code = fips(r[k], 11)
        if len(code) == 11 and re.fullmatch(r"\d+", r[p]):
            tract[census][code] = [int(r[p]), round(float(r[s]) * 10) if re.fullmatch(r"[\d.]+", r[s]) else None, None]


ruca("2020", ERS + "5443/2020-rural-urban-commuting-area-codes-census-tracts.csv", key=r"^TractFIPS20$")
ruca("2010", ERS + "5438/2010-rural-urban-commuting-area-codes-revised-732019.xlsx", "Data", 1, key=r"state-county-tract")
ruca("2000", ERS + "5437/2000-rural-urban-commuting-area-codes.xls", "Data", key=r"state county tract")
odd = Counter()


def level(bits):
    """Frontier and remote levels 1 to 4 as one number: the highest level that applies, 0 for none."""
    flags = [b == "1" for b in bits]
    top = max((i + 1 for i, f in enumerate(flags) if f), default=0)
    if any(not f for f in flags[:top]):
        odd["a higher level without the lower one"] += 1
    return top


def far_tracts(census, url, sheet, key):
    rows = table(url, sheet, 1)
    head = rows[0]
    k, f = column(head, key), column(head, r"^far1$")
    n = 0
    for r in rows[1:]:
        code = fips(r[k], 11)
        if len(code) == 11 and r[f] in "01" and r[f] != "":
            tract[census].setdefault(code, [None, None, None])[2] = level(r[f:f + 4])
            n += 1
    print(f"FAR {census} tracts: {n:,}")


far_tracts("2020", ERS + "7070/2020-far-codes-census-tracts.xlsx", "FAR2020 Tract Data", r"^TractFIPS20$")
far_tracts("2010", ERS + "7084/2010-far-codes-census-tracts.xlsx", "FAR Tract Data", r"^TractFIPS$")
for census, codes in tract.items():
    states = sorted({c[:2] for c in codes})
    for state in states:
        mine = sorted(c for c in codes if c[:2] == state)
        save(f"tracts/{census}/{state}.gz", {"ids": mine, "ruca": [codes[c][0] for c in mine], "second": [codes[c][1] for c in mine], "far": [codes[c][2] for c in mine]})

# ---- ZIP codes ----
zips = {}


def zip_ruca(name, url):
    rows = table(url)
    head = [h.strip("'") for h in rows[0]]
    k, p = column(head, r"^zip"), column(head, r"primary|^ruca1$")
    s = column(head, r"secondary|^ruca2$")
    zips[name] = {fips(r[k]): [int(r[p]), round(float(r[s]) * 10)] for r in rows[1:] if fips(r[k]) and re.fullmatch(r"\d+", r[p]) and re.fullmatch(r"[\d.]+", r[s])}


def zip_far(name, url, sheet, skip):
    rows = table(url, sheet, skip)
    head = rows[0]
    k, f = column(head, r"^zip"), column(head, r"^far1$")
    zips[name] = {fips(r[k]): level(r[f:f + 4]) for r in rows[1:] if fips(r[k]) and r[f] in ("0", "1")}


zip_ruca("ruca2020", ERS + "5444/2020-rural-urban-commuting-area-codes-zip-codes.csv")
zip_ruca("ruca2010", ERS + "5440/2010-rural-urban-commuting-area-codes-zip-code-file.csv")
zip_far("far2020", ERS + "7072/2020-far-codes-zip-codes.xlsx", "FAR2020 ZIP Code Data", 1)
zip_far("far2010", ERS + "5621/2010-far-codes-zip-codes.xlsx", "FAR ZIP Code Data", 1)
zip_far("far2000", ERS + "5618/2000-far-codes-zip-codes.xls", "FAR ZIP Code Data", 0)
all_zips = sorted(set().union(*zips.values()))
save("zips.gz", {"ids": all_zips, **{name: [codes.get(z) for z in all_zips] for name, codes in zips.items()}})

# ---- what was read, for the tests and the page ----
summary = {
    "counties": {name: dict(sorted(Counter(codes.values()).items())) for name, codes in county.items()},
    "tracts": {census: {"n": len(codes), "ruca": dict(sorted(Counter(v[0] for v in codes.values() if v[0] is not None).items())),
                         "far": dict(sorted(Counter(v[2] for v in codes.values() if v[2] is not None).items()))} for census, codes in tract.items()},
    "zips": {name: {"n": len(codes), "codes": dict(sorted(Counter(v[0] if isinstance(v, list) else v for v in codes.values()).items()))} for name, codes in zips.items()},
    "texts": texts, "odd": dict(odd), "sources": sources,
    "examples": {"08031": {name: codes.get("08031") for name, codes in county.items()}, "08031001701": tract["2020"].get("08031001701"), "80045": {name: codes.get("80045") for name, codes in zips.items()}},
}
(OUT / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")
print(json.dumps({k: summary[k] for k in ("counties", "odd", "examples")})[:3000])
print({c: (v["n"], v["ruca"], v["far"]) for c, v in summary["tracts"].items()})
print({n: (v["n"], v["codes"]) for n, v in summary["zips"].items()})
print("descriptions:", {name: len(t) for name, t in texts.items()})
print(f"{sum(f.stat().st_size for f in OUT.rglob('*') if f.is_file()):,} bytes in {sum(1 for f in OUT.rglob('*') if f.is_file())} files")
