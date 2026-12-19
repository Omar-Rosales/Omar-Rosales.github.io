"""Gets the numbers behind the index from the summary files of the American Community Survey. No key is needed.

`release(2022)` is the release for 2018 to 2022. It gives one table for counties, one for census tracts and one for block
groups, with a row for each area and the columns listed in CELLS. A number that the Census Bureau did not give is missing.

A median that is not larger than its own margin of error is missing too. The Census Bureau hides such medians in its tables,
but the files up to 2013 to 2017 still hold them.
"""
import concurrent.futures as cf
import csv
import io
import re
import threading
import time
import zipfile

import numpy as np
import pandas as pd
import requests

BASE = "https://www2.census.gov/programs-surveys/acs/summary_file/"
LEVELS = {"county": "050", "tract": "140", "block_group": "150"}
STATES = dict(zip(
    "al ak az ar ca co ct de dc fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri "
    "sc sd tn tx ut vt va wa wv wi wy pr".split(),
    "Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware DistrictOfColumbia Florida Georgia Hawaii Idaho "
    "Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts Michigan Minnesota Mississippi Missouri "
    "Montana Nebraska Nevada NewHampshire NewJersey NewMexico NewYork NorthCarolina NorthDakota Ohio Oklahoma Oregon "
    "Pennsylvania RhodeIsland SouthCarolina SouthDakota Tennessee Texas Utah Vermont Virginia Washington WestVirginia "
    "Wisconsin Wyoming PuertoRico".split()))

# Which cells of which table add up to each number. A range like 2-4 holds both ends.
CELLS = {
    "people": "B01003 1",
    "median_income": "B19013 1",
    "income_low": "B19001 2-4", "income_high": "B19001 14-17",              # under $20,000, and $100,000 or more
    "poor_households": "B17017 2", "poverty_households": "B17017 1",
    "poor_people": "C17002 2-5", "poverty_people": "C17002 1",              # below 150% of the poverty line
    "no_diploma": "B15003 2-16", "bachelors": "B15003 22-25", "adults": "B15003 1",
    "white_collar": "C24010 3,27,39,63", "workers": "C24010 1",
    "unemployed": "B23025 5", "labor_force": "B23025 3",
    "median_value": "B25077 1", "median_rent": "B25064 1", "median_mortgage": "B25088 2",
    "owners": "B25003 2", "homes": "B25003 1",
    "single_parents": "B11012 10,15", "households": "B11012 1",
    "no_vehicle": "B25044 3,10", "vehicle_households": "B25044 1",
    "no_connection": "B28002 13", "connection_households": "B28002 1",
    "no_plumbing": "B25049 4,7", "plumbing_homes": "B25049 1",
    "crowded": "B25014 5-7,11-13", "crowding_homes": "B25014 1",
}

# What some of those cells are called, so that a change in the Census Bureau's tables cannot go unnoticed
CALLED = {
    "B19001 4": "$15,000 to $19,999", "B19001 14": "$100,000 to $124,999", "B17017 2": "Income in the past 12 months below poverty",
    "C17002 5": "1.25 to 1.49", "B15003 16": "12th grade, no diploma", "B15003 22": "Bachelor's degree", "B23025 5": "Unemployed",
    "B23025 3": "Civilian labor force", "B25088 2": "with a mortgage", "B25003 2": "Owner occupied", "B25044 3": "No vehicle available",
    "B25044 10": "No vehicle available", "B25049 4": "Lacking plumbing", "B25049 7": "Lacking plumbing",
    "B25014 5": "1.01 to 1.50 occupants", "B25014 11": "1.01 to 1.50 occupants", "B28002 13": "No Internet access",
    "B11012 10": "under 18 years", "B11012 15": "under 18 years", "B11005 6": "Male householder",
    "B11005 7": "Female householder", "B25043 7": "No telephone service", "B25043 16": "No telephone service",
    "B15002 10": "12th grade, no diploma", "B15002 27": "12th grade, no diploma", "B15002 15": "Bachelor's degree",
    "B15002 35": "Doctorate degree", "C24010 3": "Management, ", "C24010 27": "Sales and office", "C24010 63": "Sales and office",
}


def cells(year):
    """CELLS for one release. The older releases lack some tables and answer the same question with an older one."""
    c = dict(CELLS)
    if year < 2019:                                    # parents were not yet counted apart from their partners
        c |= {"single_parents": "B11005 6,7", "households": "B11005 1"}
    if year < 2017:                                    # five years of internet questions start with 2013 to 2017
        c |= {"no_connection": "B25043 7,16", "connection_households": "B25043 1"}
    if year < 2012:
        c |= {"no_diploma": "B15002 3-10,20-27", "bachelors": "B15002 15-18,32-35", "adults": "B15002 1"}
    if year < 2011:                                    # the same people, counted by sex and age
        worked = [*range(7, 71, 7), 75, 80, 85, *range(93, 157, 7), 161, 166, 171]
        c |= {"unemployed": "B23001 " + ",".join(str(i + 1) for i in worked),
              "labor_force": "B23001 " + ",".join(f"{i}-{i + 1}" for i in worked)}
    if year < 2010:                                    # jobs were still grouped as in the 2000 census
        c["white_collar"] = "C24010 3,26,40,63"
    return c


def lines(spec):
    """'B19001 2-4' becomes ('B19001', [2, 3, 4])."""
    table, parts = spec.split()
    out = []
    for p in parts.split(","):
        a, _, b = p.partition("-")
        out += range(int(a), int(b or a) + 1)
    return table, out


session = requests.Session()
session.headers["User-Agent"] = "Mozilla/5.0 (omar-rosales.github.io, area deprivation index)"


class Pace:
    """Keeps to a few requests a second, and gives the server a rest when it says that it gets too many."""

    def __init__(self, gap):
        self.gap, self.free, self.lock = gap, 0., threading.Lock()

    def wait(self):
        with self.lock:
            now = time.monotonic()
            start = max(now, self.free)
            self.free = start + self.gap
        time.sleep(start - now)

    def rest(self, seconds):
        with self.lock:
            self.free = max(self.free, time.monotonic() + seconds)


pace = Pace(.25)


class Refused(RuntimeError):
    """The firewall in front of the files turns a few of them down every time, whoever asks."""


def get(url, tries=8):
    """The content of a file, or None if there is no such file. A busy server can answer with a page instead of the file."""
    for n in range(tries):
        try:
            pace.wait()
            r = session.get(url, timeout=300)
            if r.status_code == 404:
                return None
            if r.status_code == 429:
                pace.rest(int(r.headers["Retry-After"]) if r.headers.get("Retry-After", "").isdigit() else 60)
            r.raise_for_status()
            if not url.endswith("/") and r.content[:200].lstrip().lower().startswith((b"<!doctype", b"<html")):
                words = re.sub(r"<[^>]+>|\s+", " ", r.text)[:200].strip()
                if "Request Rejected" in words and n:
                    raise Refused(f"{url} was refused")
                raise requests.RequestException(f"a page came instead: {words}")
            return r.content
        except (requests.RequestException, ConnectionError) as e:
            if n == tries - 1:
                raise RuntimeError(f"{url} did not come: {e}") from e
            print(f"   once more: {url.removeprefix(BASE)} {str(e)[:90]}", flush=True)
            time.sleep(5 * (n + 1))


def need(url):
    raw = get(url)
    if raw is None:
        raise RuntimeError(f"There is no {url}")
    return raw


def exists(year):
    """Whether the Census Bureau has put this release online."""
    if year <= 2017:
        return year >= 2009
    r = session.get(table_url(year, "B01003"), stream=True, timeout=120)
    r.close()
    return r.status_code == 200 and "html" not in r.headers.get("content-type", "")


def check_names(names, needed):
    wrong = []
    for cell, words in CALLED.items():
        table, (line,) = lines(cell)
        if (table, line) in needed and words.lower() not in names.get((table, line), "").lower():
            wrong.append(f"{cell} is called {names.get((table, line))!r}, not {words!r}")
    if wrong:
        raise RuntimeError("; ".join(wrong))


def add_up(get_cell, spec):
    table, ls = lines(spec)
    return sum(get_cell(table, n) for n in ls[1:]) + get_cell(table, ls[0]) if len(ls) > 1 else get_cell(table, ls[0])


# From 2018 on there is one file for each table
def table_url(year, table):
    return f"{BASE}{year}/{'table-based-SF/data' if year > 2020 else 'prototype'}/5YRData/acsdt5y{year}-{table.lower()}.dat"


def labels(year):
    """What the cells are called: {(table, line): words}."""
    if year <= 2020:
        return lookup(year)[1]
    page = need(f"{BASE}{year}/table-based-SF/documentation/").decode("utf-8", "replace")
    shells = next(f for f in re.findall(r'href="([^"?/][^"]*)"', page) if re.search(r"5.?YR.*shells.*\.txt$", f, re.I))
    names = {}
    for row in csv.DictReader(io.StringIO(need(f"{BASE}{year}/table-based-SF/documentation/{shells}").decode("utf-8-sig")), delimiter="|"):
        row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        if row["line"].replace(".0", "").isdigit():
            names[row["table id"], int(float(row["line"]))] = row["label"]
    return names


def from_tables(year, spec):
    needed = {(t, n) for s in spec.values() for t, ns in [lines(s)] for n in ns}
    check_names(labels(year), needed)
    wanted = {code + "0000US": level for level, code in LEVELS.items()}

    def one(table):
        want = [f"{table}_E{n:03d}" for t, n in sorted(needed) if t == table]
        raw = need(table_url(year, table))
        head, body = raw.split(b"\n", 1)
        head = re.sub(rb"_(\d{3})([EM])\b", rb"_\2\1", head.lstrip(b"#"))            # 2014 to 2018 has other names for the columns
        keep = b"\n".join(x for x in body.split(b"\n") if x[:9].decode("ascii", "replace") in wanted)
        d = pd.read_csv(io.BytesIO(head + b"\n" + keep), sep="|", usecols=["GEO_ID", *want], dtype={"GEO_ID": str})
        return d.set_index("GEO_ID")[want].apply(pd.to_numeric, errors="coerce").where(lambda x: x >= 0)

    with cf.ThreadPoolExecutor(4) as pool:
        d = pd.concat(pool.map(one, sorted({t for t, _ in needed})), axis=1)
    t = pd.DataFrame({k: add_up(lambda table, n: d[f"{table}_E{n:03d}"], s) for k, s in spec.items()})
    t.insert(0, "GEOID", t.index.str[9:])
    return {level: t[t.index.str[:9] == key].reset_index(drop=True) for key, level in wanted.items()}


# Up to 2017 there is only a file for each state and group of tables
MEDIANS = {"B19013": [1], "B25077": [1], "B25064": [1], "B25088": [1, 2, 3]}          # all lines of the four tables with medians


def lookup(year):
    """Where each cell is: {(table, line): (file number, column)}, and what the cells are called."""
    folder = f"{BASE}{year}/documentation/" + ("5_year/user_tools/" if year < 2013 else "user_tools/")
    name = "Sequence_Number_and_Table_Number_Lookup.txt" if year < 2013 else "ACS_5yr_Seq_Table_Number_Lookup.txt"
    place, names, start = {}, {}, {}
    for row in csv.reader(need(folder + name).decode("latin-1").splitlines()[1:]):
        row = [x.strip() for x in row] + [""] * 9
        if row[4].isdigit():
            start[row[1]] = int(row[2]), int(row[4])
        if re.fullmatch(r"\d+(\.0)?", row[3]) and row[1] in start:
            n = int(float(row[3]))
            place[row[1], n] = start[row[1]][0], start[row[1]][1] + n - 2            # columns count from zero here
            names[row[1], n] = row[7]
    return place, names


def from_states(year, spec, workers=8):
    place, names = lookup(year)
    needed = {(t, n) for s in spec.values() for t, ns in [lines(s)] for n in ns}
    check_names(names, needed)
    if year < 2011 and any(names["B23001", n].rstrip(":") not in ("Employed", "Unemployed") for n in lines(spec["labor_force"])[1]):
        raise RuntimeError("The table of workers by age is not laid out as expected")
    files = {}
    for cell in needed:
        files.setdefault(place[cell][0], []).append(cell)
    top = f"{BASE}{year}/data/5_year_seq_by_state/"
    folders = {x.lower(): x for x in re.findall(r'href="(\w+)/"', need(top).decode("utf-8", "replace"))}     # not spelled alike in every release

    packages, opening = {}, threading.Lock()

    def package(st, group):
        """The same numbers also come in one large file for each state, which takes over where a small one is refused."""
        with opening:
            if (st, group) not in packages:
                print(f"   taking {STATES[st]} {group} from the large file", flush=True)
                packages[st, group] = need(f"{BASE}{year}/data/5_year_by_state/{folders[STATES[st].lower()]}_{group}.zip")
            return packages[st, group]

    def one(job):
        st, group, number = job
        name = f"{year}5{st}{number:04d}000"
        try:
            raw = need(f"{top}{folders[STATES[st].lower()]}/{group}/{name}.zip")
        except Refused:
            raw = package(st, group)
        medians = {t: ns for t, ns in MEDIANS.items() if place[t, 1][0] == number}
        columns = {place[c][1]: f"{c[0]} {c[1]}" for c in [*files[number], *((t, n) for t, ns in medians.items() for n in ns)]}

        def read(z, kind):
            text = z.read(next(n for n in z.namelist() if n.endswith(f"{kind}{name}.txt")))
            if not text.strip():
                return None
            d = pd.read_csv(io.BytesIO(text), header=None, usecols=[5, *columns], dtype=str, encoding="latin-1").rename(columns=columns | {5: "record"})
            return d.assign(record=st + d.record).set_index("record").apply(pd.to_numeric, errors="coerce").where(lambda x: x >= 0)

        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            d = read(z, "e")
            if d is None or not medians:
                return d
            margin = read(z, "m").reindex(d.index)
        for t, ns in medians.items():
            cols = [f"{t} {n}" for n in ns]
            d.loc[(margin[cols] >= d[cols]).any(axis=1), cols] = np.nan
        return d

    def geography(st):
        raw = need(f"{top}{folders[STATES[st].lower()]}/Tracts_Block_Groups_Only/g{year}5{st}.txt").decode("latin-1")
        return [(st + x[13:20], x[8:11], x[178:218].strip().split("US")[1]) for x in raw.splitlines()
                if x[8:11] in LEVELS.values() and x[11:13] == "00"]

    groups = "All_Geographies_Not_Tracts_Block_Groups", "Tracts_Block_Groups_Only"
    with cf.ThreadPoolExecutor(workers) as pool:
        where = pd.DataFrame([x for rows in pool.map(geography, STATES) for x in rows], columns=["record", "kind", "GEOID"]).set_index("record")
        jobs = [(st, g, n) for n in sorted(files) for st in STATES for g in groups]
        parts = {}
        for job, d in zip(jobs, pool.map(one, jobs)):
            if d is not None:
                parts.setdefault(job[2], []).append(d[d.index.isin(where.index)])
    d = where.join([pd.concat(p) for p in parts.values()], how="left")
    t = pd.DataFrame({k: add_up(lambda table, n: d[f"{table} {n}"], s) for k, s in spec.items()})
    t.insert(0, "GEOID", d.GEOID)
    return {level: t[d.kind == code].sort_values("GEOID").reset_index(drop=True) for level, code in LEVELS.items()}


def release(year):
    spec = cells(year)
    out = from_tables(year, spec) if year > 2017 else from_states(year, spec)
    # Some counties were asked about phones in a wrong way in 2015 and 2016. The Census Bureau took back their numbers, but not
    # everywhere those of their tracts.
    if "B25043" in spec["no_connection"]:
        c = out["county"]
        wrong = set(c.loc[c.no_connection.isna() & (c.people > 0), "GEOID"])
        for level in ("tract", "block_group"):
            if level in out:
                out[level].loc[out[level].GEOID.str[:5].isin(wrong), ["no_connection", "connection_households"]] = np.nan
    # Not every table covers the block groups of the older releases
    return {level: t for level, t in out.items() if len(t) and t.drop(columns="GEOID").notna().any().all()}
