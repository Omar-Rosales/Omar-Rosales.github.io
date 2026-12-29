"""The dialysis facilities that Medicare has certified: when each was open, where it was, and how sure its place is.

    python facilities.py get <work>       reads Medicare's files and keeps their rows of dialysis facilities (1.5 GB to download)
    python facilities.py reports <work>   the facilities in Medicare's yearly Dialysis Facility Reports, for a check (17 GB to download)
    python facilities.py list <work>      one row for each facility, and its addresses over the years
    python facilities.py geocode <work>   finds the place of every address that geocodes.csv does not have yet
    python facilities.py places <work>    writes facilities.csv, the list that the drive times use, and checks.json

Sources, all public files of the Centers for Medicare & Medicaid Services (CMS) on data.cms.gov:
- Provider of Services File, Hospital & Non-Hospital Facilities, December of 2011 to 2024 and the fourth quarter of 2025. It keeps
  the facilities that have closed, with the day on which their certification ended, so the newest file has the whole history.
- Provider of Services File of the Internet Quality Improvement and Evaluation System, third quarter of 2026, to which the dialysis
  facilities moved in 2026. It adds the facilities that are new and the endings that were recorded late.
- Dialysis Facility - Listing by Facility, the list behind Medicare's Care Compare, of October 2026: what each open facility offers.
Addresses are located with the geocoder of the U.S. Census Bureau, and what it does not find with Nominatim of OpenStreetMap.
The county of a facility comes from the outlines of the census tracts in deprivation-index/data/shapes/2020 of this site.
It needs numpy, pandas and shapely.
"""
import csv, gzip, io, json, os, re, sys, time, urllib.parse, urllib.request, zipfile
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
AGENT = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
CMS = "https://data.cms.gov/sites/default/files/"
POS = {2011: "2021-01/POS_OTHER_DEC11.csv", 2012: "2021-01/POS_OTHER_DEC12_0.csv", 2013: "2021-01/POS_OTHER_DEC13.csv", 2014: "2021-01/POS_OTHER_DEC14.csv", 2015: "2021-01/POS_OTHER_DEC15.csv",
       2016: "2021-01/POS_OTHER_DEC16.csv", 2017: "2019-12/pos_other_dec17.csv", 2018: "2019-12/POS_OTHER_DEC18.csv", 2019: "2020-01/POS_OTHER_DEC19.csv", 2020: "2021-01/pos_other_Dec20.csv",
       2021: "2022-01/7c42638e-cbe1-4b03-ada2-ab8d2879308d/POS_OTHER_DEC21.csv", 2022: "2023-01/77f97345-7163-4c5d-befd-f01935192b6d/POS_OTHER_DEC22.csv", 2023: "2024-01/910b39e6-b254-4c60-821c-03e783764d94/other_data_yr23.csv",
       2024: "2025-01/b5fb8b31-8e6e-41d0-8d73-8da1e2185ee2/PQWB.POSQ.OTHER.DATA.DEC24.csv", 2025: "2026-01/c500f848-83b3-4f29-a677-562243a2f23b/Hospital_and_other.DATA.Q4_2025.csv"}
IQIES = "2026-10/d7e32873-6bf0-4719-9048-376972900d5c/POS_iQIES.DATA.Q3_2026.csv"
LISTING = "https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/23ew-n7w9"
REPORTS = {2009: "2021-07/dfr_data_2009.zip", 2010: "2021-07/dfr_data_2010.zip", 2011: "2021-07/dfr_data_2011.zip", 2012: "2021-07/dfr_data_2012.zip", 2013: "2021-07/dfr_data_2013.zip", 2014: "2021-07/dfr_data_2014.zip",
           2015: "2021-07/dfr_data_2015.zip", 2016: "2021-07/dfr_data_2016.zip", 2017: "2021-07/dfr_data_2017.zip", 2018: "2021-07/dfr_data_2018.zip", 2019: "2021-07/dfr_data_2019.zip", 2020: "2020-12/7q25-ht2t.csv",
           2021: "2021-01/FY_2021_Facility_Level_Dialysis_Facility_Reports.csv", 2022: "2022-02/48802694-7450-47c3-a61f-dad7d392037c/dfr_facility_socrata_fy2022.csv", 2023: "2023-02/2eeb2aa7-05cd-4b7a-a4b2-62e82da03b96/dfr_facility_socrata_fy2023.csv",
           2024: "2024-02/b2c2658d-e19d-48db-8b3b-9d343a4d395f/dfr_facility_socrata_fy2024.csv", 2025: "2025-04/94d61c1e-b20f-47a9-b236-521016b54b0f/dfr_facility_socrata_fy2025_resubmit.csv", 2026: "2026-01/ed154ad0-6a9c-4a7b-9272-c86191971742/dfr_facility_socrata_fy2026.csv"}
ROUTER = "https://github.com/Omar-Rosales/Omar-Rosales.github.io/releases/download/drive/drive-times-router.zip"     # where people live, from the drive time finder
KEEP = ["PRVDR_NUM", "FAC_NAME", "ST_ADR", "CITY_NAME", "STATE_CD", "ZIP_CD", "ORGNL_PRTCPTN_DT", "TRMNTN_EXPRTN_DT", "PGM_TRMNTN_CD", "HMDLYS_SRVC_SW", "FIPS_STATE_CD", "FIPS_CNTY_CD"]
FIRST, LAST = 1985, 2025          # the years of the tool. Addresses are known by year from 2011 on
LISTED, NEWER = 2027, 2026        # how the two sources without a year of their own are numbered among the files
# Facilities for a special purpose, such as summer camps and emergencies, are certified for at most eight months of a year (42 CFR 494.120).
# Their numbers have 29 or 37 as third and fourth digits. They stay in the list but do not count for the drive times.
SPECIAL = ("29", "37")
STATES = set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split())
# What the federal surveys of the time counted, to hold against this list
# Outpatient dialysis units: Rettig and Levinsky (editors), Kidney Failure and the Federal Government, National Academy Press 1991, table 6-1
UNITS = {1980: 1004, 1981: 1124, 1982: 1155, 1983: 1217, 1984: 1307, 1985: 1392, 1986: 1507, 1987: 1618, 1988: 1740}
# All approved providers and, of them, hospitals that only transplant: End Stage Renal Disease Program Highlights of 1996, 2000 and 2003, HCFA and CMS
PROVIDERS = {1990: (2072, 53), 1991: (2202, 60), 1992: (2344, 65), 1993: (2506, 64), 1994: (2640, 68), 1995: (2863, 73), 1996: (3082, 81), 1997: (3423, 84), 1998: (3586, 87), 1999: (3917, 92), 2000: (4153, 96), 2001: (4223, 101), 2002: (4441, 104), 2003: (4584, 104)}


def get(url, tries=4, wait=900):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=wait) as a:
                return a.read()
        except Exception as problem:
            if n == tries - 1:
                raise RuntimeError(f"{url}: {problem}")
            time.sleep(10 * 2**n)


def fetch(work):
    work.mkdir(parents=True, exist_ok=True)
    parts = []
    for year, name in POS.items():
        raw = get(CMS + name)
        rows, total = [], 0
        for chunk in pd.read_csv(io.BytesIO(raw), dtype=str, chunksize=40000, encoding="latin-1", keep_default_na=False):
            chunk.columns = [c.upper().strip() for c in chunk.columns]
            total += len(chunk)
            rows.append(chunk[chunk.PRVDR_CTGRY_CD.str.strip().str.zfill(2) == "09"])       # 09 is the category of the dialysis facilities
        t = pd.concat(rows)
        t = t[[c for c in KEEP if c in t]].apply(lambda c: c.str.strip())
        t.insert(0, "file", year)
        parts.append(t)
        print(f"{year}: {total:,} rows, {len(t):,} dialysis facilities, {int((t.PGM_TRMNTN_CD == '00').sum()):,} active", flush=True)
    pd.concat(parts).to_csv(work / "pos.csv.gz", index=False)
    t = pd.read_csv(io.BytesIO(get(CMS + IQIES)), dtype=str, encoding="latin-1", keep_default_na=False)
    t.columns = [c.lower().strip() for c in t.columns]
    r = t[t.prvdr_type_id.str.strip() == "7"]                                                 # 7 is the kind of the dialysis facilities there
    r[["prvdr_num", "fac_name", "st_adr", "city_name", "state_cd", "zip_cd", "fips_state_cd", "fips_cnty_cd", "orgnl_prtcptn_dt", "trmntn_exprtn_dt", "hmdlys_srvc_sw"]].apply(lambda c: c.str.strip()).to_csv(work / "iqies.csv.gz", index=False)
    print(f"newer file: {len(t):,} rows, {len(r):,} dialysis facilities")
    d = json.loads(get(LISTING))
    t = pd.read_csv(io.BytesIO(get(d["distribution"][0]["downloadURL"])), dtype=str, keep_default_na=False)
    t.iloc[:, :26].to_csv(work / "listing.csv.gz", index=False)
    (work / "listing.json").write_text(json.dumps({"modified": d.get("modified"), "rows": len(t)}))
    print(f"today's list: {len(t):,} facilities, modified {d.get('modified')}")


def reports(work):
    """Which facilities each yearly report has. Only the first column of each file is kept."""
    seen = {}
    for year, name in REPORTS.items():
        raw = get(CMS + name, wait=3600)
        if raw[:2] == b"PK":
            z = zipfile.ZipFile(io.BytesIO(raw))
            raw = z.read([n for n in z.namelist() if n.lower().endswith(".csv")][0])
        text = raw.decode("latin-1")
        head = next(csv.reader([text[:20000].splitlines()[0]]))
        k = next(i for i, h in enumerate(head) if h.strip().lower() in ("provfs", "ccn"))
        for row in csv.reader(io.StringIO(text)):
            c = re.sub(r'[="\s]', "", row[k]) if len(row) > k else ""
            if re.fullmatch(r"\d{6}", c):
                seen.setdefault(c, []).append(year)
        print(f"report of {year}: {sum(year in v for v in seen.values()):,} facilities", flush=True)
    with gzip.GzipFile(HERE / "reports.csv.gz", "wb", mtime=0) as f:
        f.write(("ccn,fiscal_years\n" + "".join(f"{c},{' '.join(map(str, v))}\n" for c, v in sorted(seen.items()))).encode())


WORDS = {"STREET": "ST", "AVENUE": "AVE", "AV": "AVE", "ROAD": "RD", "DRIVE": "DR", "BOULEVARD": "BLVD", "HIGHWAY": "HWY", "PARKWAY": "PKWY", "LANE": "LN", "COURT": "CT", "PLACE": "PL", "CIRCLE": "CIR", "TERRACE": "TER",
         "NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W", "NORTHEAST": "NE", "NORTHWEST": "NW", "SOUTHEAST": "SE", "SOUTHWEST": "SW", "SAINT": "ST", "MOUNT": "MT", "FORT": "FT", "FIRST": "1ST", "SECOND": "2ND",
         "THIRD": "3RD", "FOURTH": "4TH", "FIFTH": "5TH", "SIXTH": "6TH", "SEVENTH": "7TH", "EIGHTH": "8TH", "NINTH": "9TH", "TENTH": "10TH", "TRAIL": "TRL", "SQUARE": "SQ", "PLAZA": "PLZ", "CENTER": "CTR", "EXPRESSWAY": "EXPY",
         "FREEWAY": "FWY", "TURNPIKE": "TPKE", "ROUTE": "RTE", "POINT": "PT", "HEIGHTS": "HTS", "JUNCTION": "JCT", "SPRINGS": "SPGS", "RIDGE": "RDG", "VALLEY": "VLY", "CROSSING": "XING"}
UNIT = re.compile(r"\b(SUITES?|STE|UNIT|APT|BLDG|BUILDING|FLOOR|FL|FLR|RM|ROOM|LOT|SPACE|SPC|DEPT|LEVEL|WING|TOWER|PAVILION|BOX|P ?O ?BOX|#)\b.*$")


def plain(street):
    """A street address in one spelling, without its suite or floor, so that the same place written in two ways counts once"""
    s = re.sub(r"[^A-Z0-9# ]", " ", str(street).upper())
    s = UNIT.sub("", " " + s + " ")
    return " ".join(WORDS.get(w, w) for w in s.split())


def title(text, name=False):
    """Names, streets and cities that the files have in capital letters, as one would write them"""
    text = " ".join(str(text).split())
    if name:
        text = re.sub(r"^\d{6}\s*-?\s*(?=[A-Za-z])", "", text)          # some names begin with the facility's number
    if text != text.upper():
        return text
    keep = {"DCI", "BMA", "FMC", "FMCNA", "FMS", "FKC", "RAI", "USRC", "RCG", "ARA", "NRA", "LLC", "II", "III", "IV", "US", "USA", "UAB", "UCLA", "UCSF", "UCSD", "UNC", "UVA", "VA", "NW", "NE", "SW", "SE", "PD", "ESRD", "RRI", "PO", "FM", "CR", "SR"}
    small = {"OF", "AND", "THE", "AT", "IN", "FOR", "ON"}
    def word(m):
        w = m[0]
        if re.fullmatch(r"\d+(ST|ND|RD|TH)", w):
            return w.lower()
        if w in keep:
            return w
        if w in small and m.start() > 0:
            return w.lower()
        if "'" in w:
            a, b = w.split("'", 1)
            return a.capitalize() + "'" + (b.lower() if len(b) < 2 else b.capitalize() if len(a) == 1 else b.lower())
        return {"DAVITA": "DaVita", "NXSTAGE": "NxStage"}.get(w) or ("Mc" + w[2:].capitalize() if re.fullmatch(r"MC[A-Z]{3,}", w) else w.capitalize())
    return re.sub(r"[A-Z0-9]+(?:'[A-Z]+)?", word, text)


def table(work):
    """One row for each facility, and one for each address that it has had in the files"""
    pos = pd.read_csv(work / "pos.csv.gz", dtype=str, keep_default_na=False)
    pos["file"] = pos.file.astype(int)
    new = pd.read_csv(work / "iqies.csv.gz", dtype=str, keep_default_na=False).set_index("prvdr_num")
    now = pd.read_csv(work / "listing.csv.gz", dtype=str, keep_default_na=False)
    now = now.rename(columns={now.columns[0]: "ccn"}).set_index("ccn")
    day = lambda s, f: pd.to_datetime(s.where(s.str.match(r"^[\d/]+$"), ""), format=f, errors="coerce")
    newest = pos.sort_values("file").groupby("PRVDR_NUM").last()          # a few numbers are missing from the newest file
    f = pd.DataFrame({"name": newest.FAC_NAME, "begin": day(newest.ORGNL_PRTCPTN_DT, "%Y%m%d"), "end": day(newest.TRMNTN_EXPRTN_DT, "%Y%m%d"), "last_file": newest.file, "hemodialysis": newest.HMDLYS_SRVC_SW.map({"Y": "yes", "N": "no"}).fillna("")})
    f.index.name = "ccn"
    # A facility that left the files while it was active: its end is not known. It counts as open through the year of its last file.
    gone = (f.last_file < pos.file.max()) & f.end.isna()
    f.loc[gone, "end"] = pd.to_datetime(f.loc[gone, "last_file"].astype(str) + "-12-31") + pd.Timedelta(days=1)
    # The newer file: endings that were recorded late, and facilities that were certified after the last older file
    nb, ne = day(new.orgnl_prtcptn_dt, "%m/%d/%Y"), day(new.trmntn_exprtn_dt, "%m/%d/%Y")
    both = f.index.intersection(new.index)
    later = both[(f.loc[both, "end"].isna() & ne[both].notna()).values]
    f.loc[later, "end"] = ne[later]
    add = new.index.difference(f.index)
    add = add[nb[add].notna().values]
    f = pd.concat([f, pd.DataFrame({"name": new.fac_name[add], "begin": nb[add], "end": ne[add], "last_file": NEWER, "hemodialysis": new.hmdlys_srvc_sw[add].str.lower().where(new.hmdlys_srvc_sw[add].isin(["Yes", "No"]), "")})])
    print(f"{len(newest):,} facilities in the yearly files, {len(add)} more in the newer file, {len(later)} endings only there, {int(gone.sum())} that left the files while active")
    # What each facility offers: today's list for the open ones, the last file for the others. Not known counts as yes.
    listed = f.index.intersection(now.index)
    f["listed"] = f.index.isin(listed)
    f["in_center"] = f.hemodialysis
    f.loc[listed, "in_center"] = now.loc[listed, "Offers in-center hemodialysis"].str.lower().values
    print("hemodialysis in the facility:", f.in_center.value_counts().to_dict(), "| the files and today's list say the same for", int((f.hemodialysis[listed] == f.in_center[listed]).sum()), "of", len(listed))
    f["in_center"] = f.in_center != "no"
    f.loc[listed, "name"] = now.loc[listed, "Facility Name"].values
    f["name"] = f.name.map(lambda s: title(s, True))
    # Addresses: the one in each file, then the newer file's and today's
    code = lambda s, c: (s.str.zfill(2) + c.str.zfill(3)).where(s.str.fullmatch(r"\d{1,2}") & c.str.fullmatch(r"\d{1,3}"), "")
    a = pos[["PRVDR_NUM", "file", "ST_ADR", "CITY_NAME", "STATE_CD", "ZIP_CD"]].set_axis(["ccn", "file", "street", "city", "state", "zip"], axis=1).assign(fips=code(pos.FIPS_STATE_CD, pos.FIPS_CNTY_CD))
    b = new.reset_index()[["prvdr_num", "st_adr", "city_name", "state_cd", "zip_cd"]].set_axis(["ccn", "street", "city", "state", "zip"], axis=1).assign(file=NEWER, fips=code(new.fips_state_cd, new.fips_cnty_cd).values)
    c = now.reset_index()[["ccn", "Address Line 1", "City/Town", "State", "ZIP Code"]].set_axis(["ccn", "street", "city", "state", "zip"], axis=1).assign(file=LISTED, fips="")
    a = pd.concat([a, b, c], ignore_index=True)
    a = a[a.ccn.isin(f.index)]
    a["street"], a["city"], a["zip"] = a.street.str.split().str.join(" "), a.city.str.split().str.join(" ").str.upper(), a.zip.str[:5]
    f["state"] = a.sort_values("file").groupby("ccn").state.last()
    f.rename_axis("ccn").reset_index().to_csv(work / "all.csv", index=False)
    a.sort_values(["ccn", "file"]).to_csv(work / "addresses.csv", index=False)
    print(f"{len(f):,} facilities, {int(f.state.isin(STATES).sum()):,} of them in the 50 states and Washington, D.C.; {len(a.drop_duplicates(['street', 'city', 'state', 'zip'])):,} different addresses")


# ---- where the addresses are ----
def km(a, b, c, d):
    p = np.pi / 180
    x = np.sin((np.asarray(c, float) - a) * p / 2) ** 2 + np.cos(np.asarray(a, float) * p) * np.cos(np.asarray(c, float) * p) * np.sin((np.asarray(d, float) - b) * p / 2) ** 2
    return 2 * 6371.0088 * np.arcsin(np.sqrt(x))


def within_tracts(lat, lon, states, reach=0.003):
    """The census tract of 2020 that holds each point, and the counties that have a tract within reach degrees of it (about 300 m), from the
    outlines in deprivation-index/data/shapes/2020 of the site, which are simplified to about 30 m. The tract is "" where no tract of the given
    state holds the point or the outlines are not there. states: the two digits of the state to look in."""
    import shapely
    folder = HERE.parents[1] / "deprivation-index/data/shapes/2020"
    out, close = np.full(len(lat), "", object), [set() for _ in range(len(lat))]
    for st in sorted(set(states)):
        file = folder / f"{st}.gz"
        if not file.exists():
            continue
        s = json.loads(gzip.decompress(file.read_bytes()))
        (sx, sy), (tx, ty) = s["k"]["scale"], s["k"]["translate"]
        lines = []
        for a in s["arcs"]:
            xy = np.cumsum(np.asarray(a, float).reshape(-1, 2), 0) * (sx, sy) + (tx, ty)
            xy[:, 0] = np.where(xy[:, 0] > 0, xy[:, 0] - 360, xy[:, 0])
            lines.append(xy)
        rings, owner = [], []
        for k, shape in enumerate(s["shapes"]):
            for ring in ([r for part in shape["a"] for r in part] if shape.get("t") else shape["a"]):
                xy = np.concatenate([lines[~r][::-1] if r < 0 else lines[r] for r in ring])
                if len(xy) >= 4:
                    rings.append(shapely.Polygon(xy))
                    owner.append(k)
        tree, owner = shapely.STRtree(rings), np.array(owner)
        mine = np.flatnonzero(np.asarray(states) == st)
        points = shapely.points(np.asarray(lon, float)[mine], np.asarray(lat, float)[mine])
        pts, hit = tree.query(points, predicate="within")
        # A point is inside a tract if an odd number of its rings hold it, which leaves the holes out
        for i in np.unique(pts):
            tract, times = np.unique(owner[hit[pts == i]], return_counts=True)
            odd = tract[times % 2 == 1]
            if len(odd):
                out[mine[i]] = st + s["shapes"][odd[0]]["i"]
        pts, hit = tree.query(points, predicate="dwithin", distance=reach)
        for i, k in zip(pts, owner[hit]):
            close[mine[i]].add(st + s["shapes"][k]["i"][:3])
    return pd.Series(out), close


def zip_centers(work, kind="zip"):
    """The middle of the people of every ZIP code area, or of every census tract of 2020, from the drive time finder"""
    file = work / "origins.csv.gz"
    if not file.exists():
        z = zipfile.ZipFile(io.BytesIO(get(ROUTER)))
        file.write_bytes(z.read("origins.csv.gz"))
    o = pd.read_csv(file, dtype={"id": str})
    return o[o.kind == kind].set_index("id")[["lat", "lon", "people"]]


def clean(street):
    """An address as the geocoder wants it: without its suite, floor or post office box"""
    s = str(street).upper()
    if re.match(r"^\s*\d+[A-Z]?\s+\S+\s+\S+.*?,", s):             # what follows the comma after a whole address is a suite or a floor
        s = s.split(",")[0]
    s = re.sub(r"\s#.*$", "", re.sub(r"[^A-Z0-9#/\- ]", " ", s))
    return " ".join(UNIT.sub("", " " + s + " ").split()).strip(" -") or " ".join(s.split())


def spellings(street):
    """Other ways to write an address that the geocoder did not find: without what follows the street, without a name in front of the number, and with the highway named in full"""
    s = re.sub(r"\(.*?\)", " ", str(street).upper())
    s = re.split(r",|;| - |\bP\.? ?O\.? ?BOX\b", s)[0] if re.match(r"^\s*\d", s) else s
    s = " ".join(re.sub(r"[^A-Z0-9#/ ]", " ", s).split())
    s = re.sub(r"^(ONE|TWO|THREE|FOUR|FIVE)\b", lambda m: {"ONE": "1", "TWO": "2", "THREE": "3", "FOUR": "4", "FIVE": "5"}[m[1]], s)
    if not re.match(r"^\d", s):                                   # a name in front: the address begins at the first number that words follow
        m = re.search(r"\b\d+[A-Z]? (?:[NSEW] )?[A-Z]{2,}.*", s)
        s = m[0] if m else ""
    s = " ".join(UNIT.sub("", " " + re.sub(r"\s#.*$", "", s) + " ").split())
    if not re.match(r"^\d+[A-Z]? \S+ \S", s):
        return []
    out = [s]
    road = re.search(r"\b(US|STATE|ST|S|COUNTY|CO)? ?(HIGHWAY|HWY|HIWAY|ROUTE|RTE|RT|ROAD|RD|SR|CR|FM|LOOP) (\d+[A-Z]?)\b", s)
    if road:
        before, after, kind = s[:road.start()].strip(), s[road.end():].strip(), road[2]
        names = (["US HIGHWAY", "STATE HIGHWAY", "HIGHWAY", "STATE ROUTE"] if kind in ("HIGHWAY", "HWY", "HIWAY") else ["STATE ROUTE", "US ROUTE", "ROUTE", "STATE HIGHWAY"] if kind in ("ROUTE", "RTE", "RT", "SR") else
                 ["COUNTY ROAD"] if kind == "CR" or (kind in ("ROAD", "RD") and road[1] in ("COUNTY", "CO")) else ["FM", "FARM TO MARKET ROAD"] if kind == "FM" else ["LOOP", "STATE LOOP"] if kind == "LOOP" else [])
        out += [" ".join(f"{before} {n} {road[3]} {after}".split()) for n in names]
    return [v for v in dict.fromkeys(out) if v != clean(street)][:5]


def census_batch(rows, size=2000):
    """rows: [(id, street, city, state, zip)]. Gives {id: (match, kind, found, lat, lon)} from the batch geocoder of the Census Bureau."""
    import requests
    out = {}
    for start in range(0, len(rows), size):
        part = rows[start:start + size]
        text = io.StringIO()
        csv.writer(text).writerows(part)
        answer = None
        for n in range(4):
            try:
                answer = requests.post("https://geocoding.geo.census.gov/geocoder/locations/addressbatch", files={"addressFile": ("addresses.csv", text.getvalue(), "text/csv")}, data={"benchmark": "Public_AR_Current"}, headers=AGENT, timeout=1200)
                if answer.status_code == 200 and answer.text.count("\n") >= len(part) * .9:
                    break
                print(f"   answer {answer.status_code}: {answer.text[:120]!r}", flush=True)
            except Exception as problem:
                print(f"   {type(problem).__name__} {str(problem)[:160]}", flush=True)
            answer = None
            time.sleep(30 * (n + 1))
        if answer is None:
            continue
        for row in csv.reader(io.StringIO(answer.text)):
            if len(row) >= 3:
                lon, lat = (row[5].split(",") + [""])[:2] if len(row) > 5 and row[5] else ("", "")
                out[row[0]] = (row[2], row[3] if len(row) > 3 else "", row[4] if len(row) > 4 else "", lat, lon)
        print(f"   {min(start + size, len(rows)):,} of {len(rows):,} asked", flush=True)
    return out


def census_one(street, city, state, zipcode):
    """Every place that the geocoder of the Census Bureau offers for one address: [(found, zip, lat, lon)]"""
    q = urllib.parse.urlencode({"street": street, "city": city, "state": state, "zip": zipcode, "benchmark": "Public_AR_Current", "format": "json"})
    try:
        d = json.loads(get("https://geocoding.geo.census.gov/geocoder/locations/address?" + q, tries=2, wait=60))
        return [(m["matchedAddress"], m["addressComponents"].get("zip", ""), m["coordinates"]["y"], m["coordinates"]["x"]) for m in d["result"]["addressMatches"]]
    except Exception as problem:
        print("   ", str(problem)[:120], flush=True)
        return []


class Osm:
    """Nominatim, the geocoder of OpenStreetMap: at most one request every 1.2 seconds, within the one per second that its rules allow, and no more after it refuses"""
    def __init__(self):
        self.last, self.failed, self.asked = 0, 0, 0

    def find(self, street, city, state, zipcode):
        if self.failed >= 5:
            return None
        time.sleep(max(0, 1.2 - (time.time() - self.last)))
        q = urllib.parse.urlencode({"q": f"{street}, {city}, {state} {zipcode}", "format": "jsonv2", "countrycodes": "us", "limit": 1, "addressdetails": 1})
        try:
            self.asked += 1
            with urllib.request.urlopen(urllib.request.Request("https://nominatim.openstreetmap.org/search?" + q, headers=AGENT), timeout=60) as a:
                d = json.loads(a.read())
            self.last, self.failed = time.time(), 0
        except Exception as problem:
            self.last, self.failed = time.time(), self.failed + 1
            print("    Nominatim:", str(problem)[:120], flush=True)
            return None
        if not d:
            return ()
        r = d[0]
        return (r.get("display_name", ""), r.get("address", {}).get("postcode", "")[:5], float(r["lat"]), float(r["lon"]), int(r.get("place_rank", 0)), f'{r.get("category", "")}/{r.get("type", "")}')


def geocode(work):
    """Fills geocodes.csv: street, city, state, zip, how, lat, lon, found. Nothing is asked twice."""
    a = pd.read_csv(work / "addresses.csv", dtype=str, keep_default_na=False)
    a = a[a.state.isin(STATES)].drop_duplicates(["street", "city", "state", "zip"])
    names = ["street", "city", "state", "zip", "how", "lat", "lon", "found"]
    file = HERE / "geocodes.csv"
    have = pd.read_csv(file, dtype=str, keep_default_na=False) if file.exists() else pd.DataFrame(columns=names)
    key = lambda t: t.street + "|" + t.city + "|" + t.state + "|" + t.zip
    todo = a[~key(a).isin(set(key(have)))].reset_index(drop=True)
    print(f"{len(a):,} addresses, {len(have):,} known, {len(todo):,} to find", flush=True)
    if not len(todo):
        return
    centers = zip_centers(work)
    def fits(r, lat, lon, zipcode, found):
        """A found place counts if its ZIP code is the address's, or it is in the same city, or within 15 km of the middle of that ZIP code area"""
        if not (17 < lat < 72 and -180 < lon < -64):
            return False
        town = found.upper().split(",")[-3].strip() if found.count(",") >= 3 else ""
        return zipcode == r.zip or f" {r.city}," in f" {found.upper()}" or (len(town) > 3 and (town in r.city or r.city in town)) or (r.zip in centers.index and km(lat, lon, centers.lat[r.zip], centers.lon[r.zip]) <= 15)
    found = {}
    # 1. As written
    first = census_batch([(i, clean(r.street), r.city, r.state, r.zip) for i, r in todo.iterrows()])
    ties = []
    for i, r in todo.iterrows():
        m = first.get(str(i))
        if m and m[0] == "Match" and fits(r, float(m[3]), float(m[4]), m[2].rsplit(",", 1)[-1].strip(), m[2]):
            found[i] = ("census" if m[1] == "Exact" else "census-near", m[3], m[4], m[2])
        elif m and m[0] == "Tie":
            ties.append(i)
    print(f"as written: {len(found):,} found, {len(ties)} with several places", flush=True)
    # 2. Several places for one address: the one in the right ZIP code, else the one closest to the middle of that ZIP code area
    for i in ties:
        r = todo.loc[i]
        options = [o for o in census_one(clean(r.street), r.city, r.state, r.zip) if fits(r, o[2], o[3], o[1], o[0])]
        if options:
            same = [o for o in options if o[1] == r.zip] or options
            best = min(same, key=lambda o: km(o[2], o[3], centers.lat[r.zip], centers.lon[r.zip])) if r.zip in centers.index else same[0]
            found[i] = ("census-tie", str(best[2]), str(best[3]), best[0])
        time.sleep(.3)
    print(f"after the addresses with several places: {len(found):,} found", flush=True)
    # 3. Other spellings
    rows, of = [], {}
    for i, r in todo.iterrows():
        if i not in found:
            for k, s in enumerate(spellings(r.street)):
                rows.append((f"{i}-{k}", s, r.city, r.state, r.zip))
    again = census_batch(rows) if rows else {}
    for name, m in sorted(again.items(), key=lambda kv: [int(v) for v in kv[0].split("-")]):
        i = int(name.split("-")[0])
        if i not in found and m[0] == "Match" and fits(todo.loc[i], float(m[3]), float(m[4]), m[2].rsplit(",", 1)[-1].strip(), m[2]):
            found[i] = ("census-spelling", m[3], m[4], m[2])
    print(f"after {len(rows):,} other spellings: {len(found):,} found", flush=True)
    # 4. OpenStreetMap for the rest. A result at the level of a house or a named place counts as an address, one at the level of a street as a street.
    house = lambda s: (re.match(r"^\s*(\d+)", s) or [0, ""])[1]
    whole = pd.read_csv(work / "addresses.csv", dtype=str, keep_default_na=False)
    whole["house"], whole["k"] = whole.street.map(house), key(whole)
    known = set(key(have[have.how != "none"])) | {key(todo.loc[[i]]).iloc[0] for i in found}
    twins = set(whole[whole.k.isin(known) & (whole.house != "")].pipe(lambda t: t.ccn + "|" + t.zip + "|" + t.house))
    owners = whole.groupby("k").apply(lambda t: set(t.ccn + "|" + t.zip + "|" + t.house), include_groups=False)
    most = int(os.environ.get("OSM_REQUESTS", 2000))               # how many requests OpenStreetMap gets in one run
    osm, later, twin, asked = Osm(), set(), 0, set()
    def keep(rows):
        """Saves what is known so far, so that a run that is cut off loses little"""
        new = pd.DataFrame([{**{k: todo.loc[i, k] for k in names[:4]}, "how": found[i][0] if i in found else "none", "lat": found[i][1] if i in found else "", "lon": found[i][2] if i in found else "", "found": found[i][3] if i in found else ""} for i in rows], columns=names)
        pd.concat([have, new], ignore_index=True).sort_values(names[:4]).to_csv(file, index=False)
        return new
    keep(list(found))
    for i, r in todo.iterrows():
        if i in found:
            continue
        if house(r.street) and owners[key(todo.loc[[i]]).iloc[0]] & twins:
            twin += 1
            asked.add(i)
            continue
        if osm.asked >= most or osm.failed >= 5:
            later.add(i)
            continue
        asked.add(i)
        if osm.asked and osm.asked % 200 < 2:
            keep([*found, *(asked - later)])
        for s in ([clean(r.street)] + spellings(r.street))[:2]:
            o = osm.find(s, r.city, r.state, r.zip)
            if o and o[4] >= 26 and fits(r, o[2], o[3], o[1], o[0]):
                found[i] = ("osm" if o[4] >= 28 else "osm-street", str(o[2]), str(o[3]), f"{o[0]} [{o[5]}]")
                break
            if o is None:
                later.add(i)
                break
    print(f"after OpenStreetMap ({osm.asked:,} requests{', which then refused' if osm.failed >= 5 else ''}): {len(found):,} found of {len(todo):,}; {twin:,} not asked because the same facility has the same house number found; {len(later):,} left for the next run", flush=True)
    new = keep([i for i in todo.index if i not in later])
    print(new.how.value_counts().to_dict())
    # A second opinion on the first geocoder: 300 of its exact matches, asked of OpenStreetMap
    every = pd.concat([have, new], ignore_index=True)
    sample = every[every.how == "census"].sample(min(300, int((every.how == "census").sum())), random_state=11) if osm.failed < 5 and most and not (HERE / "second-geocoder.csv").exists() else every.iloc[:0]
    rows = []
    for r in sample.itertuples():
        o = osm.find(r.street, r.city, r.state, r.zip)
        if o:
            rows.append({"street": r.street, "city": r.city, "state": r.state, "zip": r.zip, "lat": r.lat, "lon": r.lon, "osm_lat": o[2], "osm_lon": o[3], "osm_level": o[4], "osm_kind": o[5], "km": round(float(km(float(r.lat), float(r.lon), o[2], o[3])), 3)})
    if rows:
        pd.DataFrame(rows).to_csv(HERE / "second-geocoder.csv", index=False)
        d = pd.DataFrame(rows)
        print(f"second opinion: {len(d)} of {len(sample)} found; km apart, all: {d.km.describe(percentiles=[.5, .9]).round(3).to_dict()}; at the level of a house ({int((d.osm_level >= 28).sum())}): {d.km[d.osm_level >= 28].describe(percentiles=[.5, .9]).round(3).to_dict()}; of a street ({int((d.osm_level < 28).sum())}): {d.km[d.osm_level < 28].describe(percentiles=[.5, .9]).round(3).to_dict()}")


# ---- the list that the drive times use ----
def places(work):
    f = pd.read_csv(work / "all.csv", dtype={"ccn": str}, parse_dates=["begin", "end"], keep_default_na=False, na_values=[""]).set_index("ccn")
    a = pd.read_csv(work / "addresses.csv", dtype=str, keep_default_na=False)
    a["file"] = a.file.astype(int)
    g = pd.read_csv(HERE / "geocodes.csv", dtype=str, keep_default_na=False)
    centers = zip_centers(work)
    years = np.arange(FIRST, LAST + 1)
    ends = pd.to_datetime([f"{y}-12-31" for y in years])
    is_open = (f.begin.values[:, None] <= ends.values[None]) & (f.end.isna().values[:, None] | (f.end.values[:, None] > ends.values[None]))
    f["years"] = is_open.sum(1)
    counts = {int(y): [int(is_open[:, j].sum()), int((is_open[:, j] & f.in_center.values).sum())] for j, y in enumerate(years)}
    early = {y: [int(((f.begin <= f"{y}-12-31") & (f.end.isna() | (f.end > f"{y}-12-31"))).sum()), int(((f.begin <= f"{y}-12-31") & (f.end.isna() | (f.end > f"{y}-12-31")) & f.in_center).sum())] for y in range(1977, FIRST)}
    use = f[(f.years > 0) & f.state.isin(STATES)]
    print(f"{len(f):,} facilities; open at the end of a year from {FIRST} to {LAST}: {int((f.years > 0).sum()):,}; of them in the 50 states and Washington, D.C.: {len(use):,}; of them with hemodialysis in the facility: {int(use.in_center.sum()):,}")
    a = a[a.ccn.isin(use.index)].merge(g, on=["street", "city", "state", "zip"], how="left")
    a["how"] = a.how.fillna("none")
    a["lat"], a["lon"] = pd.to_numeric(a.lat, errors="coerce"), pd.to_numeric(a.lon, errors="coerce")
    a["house"] = a.street.str.extract(r"^\s*(\d+)")[0].fillna("")
    rank = {"census": 0, "census-near": 1, "census-tie": 2, "census-spelling": 2, "osm": 3, "osm-street": 4, "none": 9}
    rows, moved, located = [], [], {}
    for ccn, mine in a.groupby("ccn", sort=True):
        # The addresses of one facility that are one place: the same ZIP code and house number, or found within 250 m of each other
        spots = []
        for r in mine.drop_duplicates(["street", "city", "zip"]).itertuples():
            for s in spots:
                if any((r.zip == q.zip and r.house and r.house == q.house) or (r.how != "none" and q.how != "none" and km(r.lat, r.lon, q.lat, q.lon) < .25) for q in s):
                    s.append(r)
                    break
            else:
                spots.append([r])
        spot_of = {(r.street, r.city, r.zip): k for k, s in enumerate(spots) for r in s}
        by_file = {r.file: spot_of[r.street, r.city, r.zip] for r in mine.itertuples()}
        files = sorted(by_file)
        p = f.loc[ccn]
        mine_years = years[is_open[f.index.get_loc(ccn)]]
        # The address of a year is the one in the file of that year, else in the next later file, else in the last one before
        pick = lambda y: by_file[next((v for v in files if v >= y), files[-1])]
        runs = []
        for y in mine_years:
            k = pick(int(y))
            if runs and runs[-1][0] == k and runs[-1][2] == y - 1:
                runs[-1][2] = int(y)
            else:
                runs.append([k, int(y), int(y)])
        for k, first, last in runs:
            best = min(spots[k], key=lambda r: (rank[r.how], -r.file))
            newest = max(spots[k], key=lambda r: r.file)
            if best.how == "none":
                same = a[(a.city == newest.city) & (a.state == newest.state) & (a.how != "none")]
                lat, lon, how = (centers.lat[newest.zip], centers.lon[newest.zip], "ZIP code area") if newest.zip in centers.index else (same.lat.median(), same.lon.median(), "city") if len(same) else (np.nan, np.nan, "")
            else:
                lat, lon, how = best.lat, best.lon, "street" if best.how == "osm-street" else "address"
            located[best.how if best.how != "none" else how or "nowhere"] = located.get(best.how if best.how != "none" else how or "nowhere", 0) + 1
            codes = [r.fips for r in sorted(spots[k], key=lambda r: -r.file) if r.fips]
            rows.append({"ccn": ccn, "name": p["name"], "street": title(newest.street), "city": title(newest.city), "state": newest.state, "zip": newest.zip, "filed": codes[0] if codes else "", "certified": p.begin.date().isoformat(), "ended": "" if pd.isna(p.end) else p.end.date().isoformat(),
                         "in_center_hemodialysis": "yes" if p.in_center else "no", "special_purpose": "yes" if ccn[2:4] in SPECIAL else "no", "from_year": first, "to_year": last, "latitude": round(float(lat), 5) if lat == lat else "", "longitude": round(float(lon), 5) if lon == lon else "", "located_by": how})
        if len(runs) > 1 or True:
            at = {y: k for k, first, last in runs for y in range(first, last + 1)}
            if 2011 in at and LAST in at:
                r1, r2 = (min(spots[at[y]], key=lambda r: (rank[r.how], -r.file)) for y in (2011, LAST))
                exact = lambda r: r.how not in ("none", "osm-street")          # a move is only measured between two addresses that were both found as addresses
                moved.append((ccn, at[2011] != at[LAST], float(km(r1.lat, r1.lon, r2.lat, r2.lon)) if at[2011] != at[LAST] and exact(r1) and exact(r2) else 0 if at[2011] == at[LAST] else np.nan))
    d = pd.DataFrame(rows)
    lost = d[d.located_by == ""]
    d = d[d.located_by != ""].reset_index(drop=True)
    # The county. A place that was found by its address is in the county whose census tract of 2020 holds it, by the outlines that the site's
    # maps use. An address is found on the middle line of its street and the outlines are simplified to about 30 m, so where Medicare's newest
    # record of the address names another county that begins within about 300 m of the place, Medicare's county counts. A place that stands
    # at the middle of a ZIP code area or a city gets the county of Medicare's newest record if that county is within 60 km. Whatever is
    # left gets the county of the closest census tract.
    tracts = zip_centers(work, "tract-2020")
    lat, lon = d.latitude.to_numpy(float), d.longitude.to_numpy(float)
    nearest = np.concatenate([np.argmin((tracts.lat.to_numpy()[None] - lat[k:k + 500, None]) ** 2 + ((tracts.lon.to_numpy()[None] - lon[k:k + 500, None]) * np.cos(np.radians(lat[k:k + 500, None]))) ** 2, 1) for k in range(0, len(d), 500)])
    by_map = pd.Series(tracts.index.str[:5].to_numpy()[nearest], d.index)
    middle = tracts.assign(c=tracts.index.str[:5]).groupby("c").apply(lambda t: pd.Series({"lat": np.average(t.lat, weights=t.people), "lon": np.average(t.lon, weights=t.people)}), include_groups=False)
    filed = d.filed.where(d.filed.isin(middle.index), "")
    near = pd.Series([c != "" and km(la, lo, middle.lat[c], middle.lon[c]) <= 60 for c, la, lo in zip(filed, lat, lon)], d.index)
    inside, close = within_tracts(lat, lon, np.where(filed != "", filed.str[:2], by_map.str[:2]))
    again = np.flatnonzero((inside == "") & (filed.str[:2] != by_map.str[:2]).to_numpy())
    if len(again):
        more, more_close = within_tracts(lat[again], lon[again], by_map.str[:2].to_numpy()[again])
        for k, tract, c in zip(again, more, more_close):
            inside[k], close[k] = tract, close[k] | c
    inside.index = d.index
    exact = d.located_by.isin(["address", "street"]) & (inside != "")
    border = exact & (filed != "") & (filed != inside.str[:5]) & pd.Series([f in c for f, c in zip(filed, close)], d.index)
    d["county"] = np.where(border, filed, np.where(exact, inside.str[:5], np.where(near, filed, np.where(inside != "", inside.str[:5], by_map))))
    print(f"county: from the outlines of the census tracts for {int((exact & ~border).sum()):,} rows, of which Medicare's files have the same county for {int((exact & ~border & (filed == d.county)).sum()):,} "
          f"and no usable county for {int((exact & (filed == '')).sum()):,}; from Medicare's files at a border for {int(border.sum()):,}; from Medicare's files for a place at the middle of an area for {int((~exact & near).sum()):,}; "
          f"from the closest census tract for {int((~exact & ~near).sum()):,}")
    d = d.drop(columns="filed")[["ccn", "name", "street", "city", "state", "zip", "county", "certified", "ended", "in_center_hemodialysis", "special_purpose", "from_year", "to_year", "latitude", "longitude", "located_by"]]
    d.to_csv(HERE / "facilities.csv", index=False)
    m = pd.DataFrame(moved, columns=["ccn", "other", "km"])
    use_rows = d[(d.in_center_hemodialysis == "yes") & (d.special_purpose == "no")]         # the facilities that the drive times use
    print(f"{len(d):,} rows for {d.ccn.nunique():,} facilities; without a place and left out: {len(lost)}; rows by how they were located: {d.located_by.value_counts().to_dict()}; in detail {located}")
    print(f"open at the ends of 2011 and of {LAST}: {len(m):,}; another address by then: {int(m.other.sum()):,}; more than 1 km away: {int((m.km > 1).sum()):,}; more than 5 km: {int((m.km > 5).sum()):,}; not measured: {int(m.km.isna().sum())}")
    # ---- how the list holds against other sources ----
    check = {"first": FIRST, "last": LAST, "facilities": int(d.ccn.nunique()), "rows": len(d), "in_center": int(use_rows.ccn.nunique()), "special_purpose": int(d[d.special_purpose == "yes"].ccn.nunique()), "home_only": int(d[d.in_center_hemodialysis == "no"].ccn.nunique()),
             "closed": int((use_rows.drop_duplicates("ccn", keep="last").ended != "").sum()), "located": {k: int(v) for k, v in use_rows.located_by.value_counts().items()},
             "open": {int(y): int(((use_rows.from_year <= y) & (use_rows.to_year >= y)).sum()) for y in years}, "all_open": counts,
             "moved": {"both": len(m), "measured": int(m.km.notna().sum()), "other_address": int(m.other.sum()), "over_1_km": int((m.km > 1).sum()), "over_5_km": int((m.km > 5).sum())}}
    check["units"] = {y: [n, {**early, **counts}[y][1]] for y, n in UNITS.items()}
    check["providers"] = {y: [n - t, {**early, **counts}[y][0]] for y, (n, t) in PROVIDERS.items()}
    # How far the addresses that were found are from the middle of their ZIP code area, which is where the others stand
    found = d[(d.located_by == "address") & d.zip.isin(centers.index)]
    apart = km(found.latitude.to_numpy(float), found.longitude.to_numpy(float), centers.lat[found.zip].to_numpy(), centers.lon[found.zip].to_numpy())
    check["zip_center_km"] = {"addresses": len(found), "middle": round(float(np.median(apart)), 1), "nine_in_ten_within": round(float(np.quantile(apart, .9)), 1)}
    print("addresses and the middle of their ZIP code area:", check["zip_center_km"])
    print("outpatient dialysis units in the federal survey, and facilities with hemodialysis here:", check["units"])
    print("approved providers without the hospitals that only transplant, and all facilities here:", check["providers"], "| largest difference", max(abs(b / a - 1) for a, b in check["providers"].values()))
    file = HERE / "reports.csv.gz"
    if file.exists():
        r = pd.read_csv(file, dtype=str)
        seen = {c: set(map(int, v.split())) for c, v in zip(r.ccn, r.fiscal_years)}
        own = lambda c: c[2:4] in ("25", "26", "27", "28", "29")          # facilities that are not part of a hospital have their own numbers in every report
        out = {}
        for y in sorted({v for s in seen.values() for v in s}):
            if y - 2 < FIRST or y - 2 > LAST:
                continue
            j = y - 2 - FIRST
            mine = set(f.index[is_open[:, j]])
            theirs = {c for c, s in seen.items() if y in s}
            ever = set(f.index[(f.begin <= f"{y - 1}-12-31") & (f.end.isna() | (f.end > f"{y - 5}-01-01"))])
            a_, b_ = {c for c in mine if own(c)}, {c for c in theirs if own(c)}
            out[y] = {"report": len(theirs), "own_number": len(b_), "open_here": len(a_), "both": len(a_ & b_), "report_known_here": len(b_ & ever)}
            print(f"report of fiscal year {y}: {len(theirs):,} facilities, {len(b_):,} with a number of their own; open here at the end of {y - 2} with such a number: {len(a_):,}, of them in the report {len(a_ & b_):,} ({len(a_ & b_) / len(a_):.1%}); of the report's, open here at some time from {y - 5} to {y - 1}: {len(b_ & ever):,} ({len(b_ & ever) / len(b_):.1%})")
        check["reports"] = out
    now = pd.read_csv(work / "listing.csv.gz", dtype=str, keep_default_na=False)
    today = pd.Timestamp(json.loads((work / "listing.json").read_text())["modified"])
    listed, open_now = set(now.iloc[:, 0]), set(f.index[(f.begin <= today) & (f.end.isna() | (f.end > today))])
    check["listing"] = {"day": today.date().isoformat(), "listed": len(listed), "open_here": len(open_now), "both": len(listed & open_now)}
    print("today's list:", check["listing"])
    second = HERE / "second-geocoder.csv"
    if second.exists():
        s = pd.read_csv(second)
        house = s[s.osm_level >= 28]
        check["second_geocoder"] = {"asked": 300, "found": len(s), "at_a_house": len(house), "median_m": round(float(house.km.median() * 1000)), "within_250_m": round(float((house.km <= .25).mean() * 100), 1), "within_1_km": round(float((house.km <= 1).mean() * 100), 1)}
        print("second geocoder:", check["second_geocoder"])
    (HERE / "checks.json").write_text(json.dumps(check, indent=1))


if __name__ == "__main__":
    {"get": fetch, "reports": reports, "list": table, "geocode": geocode, "places": places}[sys.argv[1]](Path(sys.argv[2]))
