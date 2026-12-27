"""Builds the files of the cancer pattern explorer from the data tables of CDC's U.S. Cancer Statistics.

CDC publishes the tables as ASCII files with its Data Visualizations tool (https://www.cdc.gov/united-states-cancer-statistics/dataviz/data-tables.html).
The county table of a release holds one five-year period, so nine releases (1999-2015 to 1999-2023) give nine periods.

    python make_data.py extracts/ data/

`extracts/` holds what `extract()` below cuts out of CDC's zip files: county-<release>.csv.gz, five-<release>.csv.gz,
us5-<release>.csv.gz for the nine releases, and state.csv.gz and nation.csv.gz from the newest one. Nothing is estimated here.
Every number is CDC's own, and a number that CDC withholds stays out.
"""
import csv, gzip, io, json, re, struct, sys, zipfile
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
RELEASES = list(range(2015, 2024))
WINDOWS = {"I": [f"{y - 4}-{y}" for y in range(2015, 2024)], "M": [f"{y - 4}-{y}" for y in (2015, 2016, 2017, 2018, 2019, 2020, 2022, 2023, 2024)]}
YEARS = (1999, 2024)
EVENTS = {"I": "New cases", "M": "Deaths"}
SEXES = {"B": "Everyone", "F": "Women", "M": "Men"}
# key, name on the page, CDC's name, the sexes that the page offers
CANCERS = [("all", "All cancers", "All Cancer Sites Combined", "BFM"), ("lung", "Lung and bronchus", "Lung and Bronchus", "BFM"), ("colorectal", "Colon and rectum", "Colon and Rectum", "BFM"),
           ("breast", "Female breast", "Female Breast", "F"), ("prostate", "Prostate", "Prostate", "M"), ("pancreas", "Pancreas", "Pancreas", "BFM"),
           ("liver", "Liver and bile duct", "Liver and Intrahepatic Bile Duct", "BFM"), ("melanoma", "Melanoma of the skin", "Melanomas of the Skin", "BFM"),
           ("kidney", "Kidney and renal pelvis", "Kidney and Renal Pelvis", "BFM"), ("bladder", "Urinary bladder", "Urinary Bladder", "BFM"), ("nhl", "Non-Hodgkin lymphoma", "Non-Hodgkin Lymphoma", "BFM"),
           ("leukemia", "Leukemias", "Leukemias", "BFM"), ("uterus", "Uterus", "Corpus and Uterus, NOS", "F"), ("ovary", "Ovary", "Ovary", "F"), ("cervix", "Cervix", "Cervix", "F"),
           ("thyroid", "Thyroid", "Thyroid", "BFM"), ("oral", "Oral cavity and pharynx", "Oral Cavity and Pharynx", "BFM"), ("esophagus", "Esophagus", "Esophagus", "BFM"),
           ("stomach", "Stomach", "Stomach", "BFM"), ("brain", "Brain and nervous system", "Brain and Other Nervous System", "BFM"), ("myeloma", "Myeloma", "Myeloma", "BFM"),
           ("larynx", "Larynx", "Larynx", "BFM"), ("hodgkin", "Hodgkin lymphoma", "Hodgkin Lymphoma", "BFM"), ("testis", "Testis", "Testis", "M"), ("mesothelioma", "Mesothelioma", "Mesothelioma", "BFM")]
LEAST = 300          # a cancer, sex and measure get a file when at least this many counties have a rate in the newest period
STATES = {"Alabama": "01", "Alaska": "02", "Arizona": "04", "Arkansas": "05", "California": "06", "Colorado": "08", "Connecticut": "09", "Delaware": "10", "District of Columbia": "11", "Florida": "12",
          "Georgia": "13", "Hawaii": "15", "Idaho": "16", "Illinois": "17", "Indiana": "18", "Iowa": "19", "Kansas": "20", "Kentucky": "21", "Louisiana": "22", "Maine": "23", "Maryland": "24",
          "Massachusetts": "25", "Michigan": "26", "Minnesota": "27", "Mississippi": "28", "Missouri": "29", "Montana": "30", "Nebraska": "31", "Nevada": "32", "New Hampshire": "33", "New Jersey": "34",
          "New Mexico": "35", "New York": "36", "North Carolina": "37", "North Dakota": "38", "Ohio": "39", "Oklahoma": "40", "Oregon": "41", "Pennsylvania": "42", "Rhode Island": "44",
          "South Carolina": "45", "South Dakota": "46", "Tennessee": "47", "Texas": "48", "Utah": "49", "Vermont": "50", "Virginia": "51", "Washington": "53", "West Virginia": "54", "Wisconsin": "55", "Wyoming": "56"}
AREAS = ["US"] + sorted(STATES.values())
# Counties whose code changed. CDC's tables use the older code in some releases, and the map has the counties of 2020.
# The Valdez-Cordova Census Area of Alaska was split in 2019, and CDC still reports it whole, so both parts show its numbers.
OLDER = {"02158": ["02270"], "46102": ["46113"], "51019": ["51917"], "02063": ["02261"], "02066": ["02261"]}
NONE16, NONE32 = 65535, 4294967295
SOURCE = "U.S. Cancer Statistics Working Group. U.S. Cancer Statistics Data Visualizations Tool. U.S. Department of Health and Human Services, Centers for Disease Control and Prevention and National Cancer Institute; released in June 2026."


def extract(zip_path, out):
    """Cuts the rows for all races out of one of CDC's zip files (USCS-1999-<year>-ASCII.zip). This is how the extracts were made."""
    z = zipfile.ZipFile(zip_path); release = re.search(r"1999.(\d{4})", Path(zip_path).name).group(1); out = Path(out); out.mkdir(parents=True, exist_ok=True)
    sex = {"Female": "F", "Male": "M", "Male and Female": "B"}
    def rows(pattern):
        info = next(i for i in z.infolist() if re.fullmatch(pattern, i.filename.rsplit("/", 1)[-1], re.I))
        with z.open(info) as f:
            text = io.TextIOWrapper(f, encoding="latin-1", newline=""); names = text.readline().rstrip("\r\n").split("|")
            for row in csv.reader(text, delimiter="|"): yield dict(zip(names, row))
    numbers = lambda r: [r["AGE_ADJUSTED_RATE"], r["AGE_ADJUSTED_CI_LOWER"], r["AGE_ADJUSTED_CI_UPPER"], r["COUNT"], r["POPULATION"]]
    with gzip.open(out / f"county-{release}.csv.gz", "wt", newline="") as f:
        w = csv.writer(f); w.writerow(["window", "event", "site", "sex", "fips", "rate", "low", "high", "count", "population"])
        for r in rows(r"BYAREA_COUNTY\.TXT"):
            if r["RACE"] == "All Races":
                code = re.search(r"\((\d{5})\)", r["AREA"]); w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], sex[r["SEX"]], code.group(1) if code else r["AREA"], *numbers(r)])
    with gzip.open(out / f"five-{release}.csv.gz", "wt", newline="") as f:
        w = csv.writer(f); w.writerow(["window", "event", "site", "sex", "area", "rate", "low", "high", "count", "population"])
        for r in rows(r"BYAREA\.TXT"):
            if "-" in r["YEAR"] and r["RACE"] == "All Races": w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], sex[r["SEX"]], r["AREA"], *numbers(r)])
    with gzip.open(out / f"us5-{release}.csv.gz", "wt", newline="") as f:
        w = csv.writer(f); w.writerow(["window", "event", "site", "sex", "rate", "low", "high", "count", "population"])
        for r in rows(r"BYSITE\.TXT"):
            if "-" in r["YEAR"] and r["RACE"] == "All Races": w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], sex[r["SEX"]], *numbers(r)])
    if int(release) == RELEASES[-1]:
        with gzip.open(out / "state.csv.gz", "wt", newline="") as f:
            w = csv.writer(f); w.writerow(["year", "event", "site", "sex", "race", "state", "rate", "low", "high", "count", "population"])
            for r in rows(r"BYAREA\.TXT"): w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], sex[r["SEX"]], r["RACE"], r["AREA"], *numbers(r)])
        with gzip.open(out / "nation.csv.gz", "wt", newline="") as f:
            w = csv.writer(f); w.writerow(["year", "event", "site", "sex", "race", "rate", "low", "high", "count", "population"])
            for r in rows(r"BYSITE\.TXT"): w.writerow([r["YEAR"], r["EVENT_TYPE"][0], r["SITE"], sex[r["SEX"]], r["RACE"], *numbers(r)])


def county_ids():
    return json.loads(gzip.decompress((HERE.parent / "hot-spots/data/neighbors.gz").read_bytes()))["ids"]


def number(text):
    """CDC's rate, limit or count as a number, or None for a mark: ~ fewer than 16 cases, - withheld at a state's request, + and . not given"""
    return float(text) if re.fullmatch(r"\d+(\.\d+)?", text or "") else None


def pack(head, layers):
    """One line of JSON, then every layer as unsigned integers with the low byte first, all gzipped. data.js and cancer_patterns.py read it."""
    head = {**head, "layers": [{"key": k, "bytes": a.dtype.itemsize, "count": int(a.size)} for k, a in layers]}
    raw = json.dumps(head, separators=(",", ":")).encode() + b"\n" + b"".join(a.astype(a.dtype.newbyteorder("<")).tobytes() for _, a in layers)
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb", mtime=0, compresslevel=9) as g: g.write(raw)
    return out.getvalue()


def build(extracts, out):
    extracts, out = Path(extracts), Path(out); out.mkdir(parents=True, exist_ok=True); ids = county_ids(); n = len(ids)
    read = lambda name: pd.read_csv(extracts / name, dtype=str, keep_default_na=False)
    county = pd.concat([read(f"county-{r}.csv.gz") for r in RELEASES], ignore_index=True)
    five = pd.concat([read(f"five-{r}.csv.gz") for r in RELEASES], ignore_index=True); five = five[five.area.isin(STATES)].assign(area=lambda d: d.area.map(STATES))
    us5 = pd.concat([read(f"us5-{r}.csv.gz") for r in RELEASES], ignore_index=True).assign(area="US")
    state = read("state.csv.gz"); state = state[(state.race == "All Races") & state.state.isin(STATES)].assign(area=lambda d: d.state.map(STATES))
    nation = read("nation.csv.gz"); nation = nation[nation.race == "All Races"].assign(area="US")
    annual = pd.concat([state, nation], ignore_index=True); annual = annual[annual.year.str.fullmatch(r"\d{4}")]
    fives = pd.concat([five, us5], ignore_index=True)
    place = {a: i for i, a in enumerate(AREAS)}; where = {}
    for i, c in enumerate(ids):
        for code in [c, *OLDER.get(c, [])]: where.setdefault(code, []).append(i)
    index = {"made": pd.Timestamp.now(tz="UTC").strftime("%Y-%m-%d"), "source": SOURCE, "counties": n, "least": LEAST, "years": list(YEARS), "areas": AREAS, "events": {e: {"name": EVENTS[e], "windows": WINDOWS[e]} for e in EVENTS},
             "sexes": SEXES, "cancers": []}
    sample, total = [], 0
    groups = {k: g for k, g in county.groupby(["event", "site", "sex"])}; five_groups = {k: g for k, g in fives.groupby(["event", "site", "sex"])}; annual_groups = {k: g for k, g in annual.groupby(["event", "site", "sex"])}
    for key, name, cdc, sexes in CANCERS:
        entry = {"key": key, "name": name, "cdc": cdc, "files": {}}
        for event in EVENTS:
            windows = WINDOWS[event]; T = len(windows)
            for sex in sexes:
                g = groups.get((event, cdc, sex))
                if g is None: continue
                rate = np.full((n, T), NONE16, np.uint16); low = rate.copy(); high = rate.copy(); count = np.full((n, T), NONE32, np.uint32); why = np.full((n, T), 2, np.uint8)
                # A county's own code comes before an older one, so rows are sorted to let the own code win
                for r in g.itertuples(index=False):
                    if r.window not in windows or r.fips not in where: continue
                    t = windows.index(r.window); v = number(r.rate)
                    for i in where[r.fips]:
                        own = ids[i] == r.fips
                        if v is not None and (own or rate[i, t] == NONE16):
                            rate[i, t] = round(v * 10); low[i, t] = round(number(r.low) * 10); high[i, t] = round(number(r.high) * 10); c = number(r.count); count[i, t] = NONE32 if c is None else int(c); why[i, t] = 0
                        elif v is None and r.rate == "~" and why[i, t] == 2: why[i, t] = 1
                shown = int((rate[:, -1] != NONE16).sum())
                if shown < LEAST: continue
                Y = YEARS[1] - YEARS[0] + 1; A = len(AREAS)
                srate = np.full((A, Y), NONE16, np.uint16); slow = srate.copy(); shigh = srate.copy(); scount = np.full((A, Y), NONE32, np.uint32)
                for r in annual_groups.get((event, cdc, sex), pd.DataFrame()).itertuples(index=False):
                    v = number(r.rate)
                    if v is None: continue
                    a, y = place[r.area], int(r.year) - YEARS[0]; srate[a, y] = round(v * 10); slow[a, y] = round(number(r.low) * 10); shigh[a, y] = round(number(r.high) * 10); c = number(r.count); scount[a, y] = NONE32 if c is None else int(c)
                frate = np.full((A, T), NONE16, np.uint16); flow = frate.copy(); fhigh = frate.copy(); fcount = np.full((A, T), NONE32, np.uint32)
                for r in five_groups.get((event, cdc, sex), pd.DataFrame()).itertuples(index=False):
                    v = number(r.rate)
                    if v is None or r.window not in windows: continue
                    a, t = place[r.area], windows.index(r.window); frate[a, t] = round(v * 10); flow[a, t] = round(number(r.low) * 10); fhigh[a, t] = round(number(r.high) * 10); c = number(r.count); fcount[a, t] = NONE32 if c is None else int(c)
                head = {"v": 1, "event": event, "cancer": key, "name": name, "cdc": cdc, "sex": sex, "windows": windows, "years": list(YEARS), "counties": n, "areas": AREAS, "scale": 10, "source": SOURCE}
                blob = pack(head, [("rate", rate), ("low", low), ("high", high), ("count", count), ("why", why), ("srate", srate), ("slow", slow), ("shigh", shigh), ("scount", scount), ("frate", frate), ("flow", flow), ("fhigh", fhigh), ("fcount", fcount)])
                (out / f"{event.lower()}-{key}-{sex.lower()}.gz").write_bytes(blob); total += len(blob)
                entry["files"].setdefault(event, {})[sex] = {"last": shown, "all": [int((rate[:, t] != NONE16).sum()) for t in range(T)], "kb": round(len(blob) / 1024)}
                # A few of CDC's own rows for the test that reads the files back
                rng = np.random.default_rng(len(sample) + 7); pick = g[g.window.isin(windows) & g.fips.isin(where)]; pick = pick.iloc[rng.choice(len(pick), 6, replace=False)]
                sample += [["county", event, cdc, sex, r.window, r.fips, r.rate, r.low, r.high, r.count] for r in pick.itertuples(index=False)]
                a = annual_groups.get((event, cdc, sex)); a = a.iloc[rng.choice(len(a), 3, replace=False)]; sample += [["year", event, cdc, sex, r.year, r.area, r.rate, r.low, r.high, r.count] for r in a.itertuples(index=False)]
                f5 = five_groups.get((event, cdc, sex)); f5 = f5[f5.window.isin(windows)]; f5 = f5.iloc[rng.choice(len(f5), 3, replace=False)]; sample += [["five", event, cdc, sex, r.window, r.area, r.rate, r.low, r.high, r.count] for r in f5.itertuples(index=False)]
        if entry["files"]: index["cancers"].append(entry)
    (out / "index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
    with open(HERE / "tests/cdc_sample.csv", "w", newline="") as f:
        w = csv.writer(f, lineterminator="\n"); w.writerow(["table", "event", "site", "sex", "period", "place", "rate", "low", "high", "count"]); w.writerows(sample)
    files = sum(len(e["files"].get(ev, {})) for e in index["cancers"] for ev in EVENTS)
    print(f"{files} files, {total / 1e6:.1f} MB in all, {len(sample)} of CDC's rows kept for the test")
    return index


if __name__ == "__main__":
    build(*sys.argv[1:3])
