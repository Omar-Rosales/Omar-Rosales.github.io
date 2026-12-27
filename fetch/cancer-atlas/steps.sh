# The five-year rates by state and for the whole country that belong to each release's county table, from CDC's U.S. Cancer
# Statistics data tables (all races). The county tables were extracted by an earlier version of these steps (see look/extract-log.txt).
python - <<'PY'
import csv, gzip, io, pathlib, re, time, urllib.request, zipfile
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
BASE = "https://www.cdc.gov/cancer/uscs/"
NAMES = ["USCS_1999_2015_ASCII", "USCS-1999-2016-ASCII", "USCS-1999-2017-ASCII", "USCS-1999-2018-ASCII", "USCS-1999-2019-ASCII", "USCS-1999-2020-ASCII",
         "USCS-1999-2021-ASCII", "USCS-1999-2022-ASCII", "USCS-1999-2023-ASCII"]
look, data = pathlib.Path("look"), pathlib.Path("data")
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
SEX = {"Female": "F", "Male": "M", "Male and Female": "B"}
log = []
for name in NAMES:
    z = zipfile.ZipFile(io.BytesIO(get(BASE + name + ".zip")))
    release = re.search(r"1999.(\d{4})", name).group(1)
    kept, areas, windows = 0, set(), set()
    with gzip.open(data / f"five-{release}.csv.gz", "wt", newline="") as f:
        w = csv.writer(f); w.writerow(["window", "event", "site", "sex", "area", "rate", "low", "high", "count", "population"])
        for r in rows(z, member(z, r"BYAREA\.TXT")):
            if "-" not in r["YEAR"] or r["RACE"] != "All Races": continue
            areas.add(r["AREA"]); windows.add((r["EVENT_TYPE"][0], r["YEAR"]))
            w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], SEX[r["SEX"]], r["AREA"], r["AGE_ADJUSTED_RATE"], r["AGE_ADJUSTED_CI_LOWER"], r["AGE_ADJUSTED_CI_UPPER"], r["COUNT"], r["POPULATION"]]); kept += 1
    log.append(f"{name}: {kept:,} five-year rows by state and region for all races, {len(areas)} areas, periods {sorted(windows)}")
    print(log[-1], flush=True)
    if name == NAMES[-1]: (look / "five-areas.txt").write_text("\n".join(sorted(areas)) + "\n")
(look / "five-log.txt").write_text("\n".join(log) + "\n")
PY
