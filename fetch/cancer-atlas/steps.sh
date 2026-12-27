# The data tables that CDC publishes with its U.S. Cancer Statistics Data Visualizations tool, cut down to what a cancer atlas
# needs: rates by county for every five-year period that CDC has released (all races), rates by state and year, and the
# national rates. CDC says that the tables are in the public domain and may be reproduced or copied without permission,
# for statistical reporting and analysis only, and it asks for a citation.
python - <<'PY'
import csv, gzip, io, pathlib, re, time, urllib.request, zipfile
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
BASE = "https://www.cdc.gov/cancer/uscs/"
COUNTY = ["USCS_1999_2015_ASCII", "USCS-1999-2016-ASCII", "USCS-1999-2017-ASCII", "USCS-1999-2018-ASCII", "USCS-1999-2019-ASCII", "USCS-1999-2020-ASCII",
          "USCS-1999-2021-ASCII", "USCS-1999-2022-ASCII", "USCS-1999-2023-ASCII"]
NEWEST = COUNTY[-1]
look, data = pathlib.Path("look"), pathlib.Path("data")
look.mkdir(exist_ok=True); data.mkdir(exist_ok=True)
def get(url, timeout=900):
    time.sleep(1)
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=timeout) as a:
        return a.read()
def member(z, pattern):
    return next(i for i in z.infolist() if re.fullmatch(pattern, i.filename.rsplit("/", 1)[-1], re.I))
def rows(z, info):
    with z.open(info) as f:
        text = io.TextIOWrapper(f, encoding="latin-1", newline="")
        names = text.readline().rstrip("\r\n").split("|")
        for row in csv.reader(text, delimiter="|"):
            yield dict(zip(names, row))
def sheets(raw):
    """The words of a workbook, sheet by sheet, read from its XML without a spreadsheet library."""
    x = zipfile.ZipFile(io.BytesIO(raw))
    clean = lambda s: re.sub(r"&amp;", "&", re.sub(r"&lt;", "<", re.sub(r"&gt;", ">", re.sub(r"&quot;", '"', s))))
    shared = [clean("".join(re.findall(r"<t[^>]*>([^<]*)</t>", si))) for si in re.findall(r"(?s)<si>(.*?)</si>", x.read("xl/sharedStrings.xml").decode("utf-8"))] if "xl/sharedStrings.xml" in x.namelist() else []
    out = []
    for name in sorted(n for n in x.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml", n)):
        out.append(f"--- {name}")
        for row in re.findall(r"(?s)<row[^>]*>(.*?)</row>", x.read(name).decode("utf-8")):
            cells = []
            for kind, body in re.findall(r'(?s)<c [^>]*?(?:t="(\w+)")?[^>]*?>(.*?)</c>', row):
                v = re.search(r"<v>([^<]*)</v>", body); t = re.findall(r"<t[^>]*>([^<]*)</t>", body)
                cells.append(shared[int(v.group(1))] if kind == "s" and v else clean("".join(t)) if t else v.group(1) if v else "")
            if any(cells): out.append(" | ".join(cells))
    return "\n".join(out)
SEX = {"Female": "F", "Male": "M", "Male and Female": "B"}
log = []
for name in COUNTY:
    z = zipfile.ZipFile(io.BytesIO(get(BASE + name + ".zip")))
    release = re.search(r"1999.(\d{4})", name).group(1)
    for info in z.infolist():
        if re.search(r"dictionary.*\.xlsx$", info.filename, re.I):
            try: (look / f"dictionary-{release}.txt").write_text(sheets(z.read(info)) + "\n")
            except Exception as e: log.append(f"{name}: dictionary not read ({e!r})")
    areas, kept, marks = {}, 0, {}
    with gzip.open(data / f"county-{release}.csv.gz", "wt", newline="") as f:
        w = csv.writer(f); w.writerow(["window", "event", "site", "sex", "fips", "rate", "low", "high", "count", "population"])
        for r in rows(z, member(z, r"BYAREA_COUNTY\.TXT")):
            areas.setdefault(r["AREA"], r["STATE"])
            if r["RACE"] != "All Races": continue
            code = re.search(r"\((\d{5})\)", r["AREA"])
            for v in (r["AGE_ADJUSTED_RATE"], r["COUNT"]):
                if not re.fullmatch(r"[\d.]*\d", v): marks[v] = marks.get(v, 0) + 1
            w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], SEX[r["SEX"]], code.group(1) if code else r["AREA"], r["AGE_ADJUSTED_RATE"], r["AGE_ADJUSTED_CI_LOWER"], r["AGE_ADJUSTED_CI_UPPER"], r["COUNT"], r["POPULATION"]])
            kept += 1
    (look / f"areas-{release}.txt").write_text("\n".join(f"{state}\t{area}" for area, state in sorted(areas.items())) + "\n")
    log.append(f"{name}: {kept:,} rows for all races by county, {len(areas):,} areas, marks in place of numbers {marks}")
    print(log[-1], flush=True)
    if name == NEWEST:
        kept = 0
        with gzip.open(data / "state.csv.gz", "wt", newline="") as f:
            w = csv.writer(f); w.writerow(["year", "event", "site", "sex", "race", "state", "rate", "low", "high", "count", "population"])
            for r in rows(z, member(z, r"BYAREA\.TXT")):
                w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], SEX[r["SEX"]], r["RACE"], r["AREA"], r["AGE_ADJUSTED_RATE"], r["AGE_ADJUSTED_CI_LOWER"], r["AGE_ADJUSTED_CI_UPPER"], r["COUNT"], r["POPULATION"]]); kept += 1
        log.append(f"{name}: {kept:,} rows by state")
        kept = 0
        with gzip.open(data / "nation.csv.gz", "wt", newline="") as f:
            w = csv.writer(f); w.writerow(["year", "event", "site", "sex", "race", "rate", "low", "high", "count", "population"])
            for r in rows(z, member(z, r"BYSITE\.TXT")):
                w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], SEX[r["SEX"]], r["RACE"], r["AGE_ADJUSTED_RATE"], r["AGE_ADJUSTED_CI_LOWER"], r["AGE_ADJUSTED_CI_UPPER"], r["COUNT"], r["POPULATION"]]); kept += 1
        log.append(f"{name}: {kept:,} rows for the nation")
        for info in z.infolist():
            if info.filename.lower().endswith(".sas"): (look / "input-program.sas.txt").write_bytes(z.read(info))
(look / "extract-log.txt").write_text("\n".join(log) + "\n")
print("\n".join(log[-3:]))
PY
