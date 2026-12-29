"""The dialysis facilities that Medicare has certified, when each was open, and where it was.

    python facilities.py get        reads Medicare's files and keeps their rows of dialysis facilities
    python facilities.py list       one row for each facility, and its addresses over the years
    python facilities.py geocode    finds the place of every address with the geocoder of the Census Bureau
    python facilities.py places     where each facility was in each year, for the router

Sources, all public files of the Centers for Medicare & Medicaid Services (CMS) on data.cms.gov:
- Provider of Services File, Hospital & Non-Hospital Facilities, December of 2011 to 2024 and the fourth quarter of 2025. It keeps
  facilities that have closed, with the day on which their certification ended, so the newest file has the whole history.
- Provider of Services File of the Internet Quality Improvement and Evaluation System, third quarter of 2026, to which the dialysis
  facilities moved in 2026.
- Dialysis Facility - Listing by Facility, the list behind Medicare's Care Compare, of October 2026.
"""
import csv, gzip, io, json, re, sys, time, urllib.request, zipfile
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "out"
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
KEEP = ["PRVDR_NUM", "FAC_NAME", "ST_ADR", "CITY_NAME", "STATE_CD", "ZIP_CD", "ORGNL_PRTCPTN_DT", "TRMNTN_EXPRTN_DT", "PGM_TRMNTN_CD", "HMDLYS_SRVC_SW", "SP_HOME_TRNG_SPRT_PD_SW", "SP_HOME_TRNG_SPRT_HD_SW",
        "HOME_TRNG_SPRT_ONLY_SRVC_SW", "FIPS_STATE_CD", "FIPS_CNTY_CD", "GNRL_CNTL_TYPE_CD", "MLT_FAC_ORG_NAME"]
FIRST, LAST = 1985, 2025


def get(url, tries=4):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=900) as a:
                return a.read()
        except Exception as problem:
            if n == tries - 1:
                raise RuntimeError(f"{url}: {problem}")
            time.sleep(10 * 2**n)


def fetch():
    OUT.mkdir(exist_ok=True)
    parts = []
    for year, name in POS.items():
        raw = get(CMS + name)
        rows, total = [], 0
        for chunk in pd.read_csv(io.BytesIO(raw), dtype=str, chunksize=40000, encoding="latin-1", keep_default_na=False):
            chunk.columns = [c.upper().strip() for c in chunk.columns]
            total += len(chunk)
            rows.append(chunk[chunk.PRVDR_CTGRY_CD.str.strip().str.zfill(2) == "09"])
        t = pd.concat(rows)
        t = t[[c for c in KEEP if c in t]].apply(lambda c: c.str.strip())
        t.insert(0, "file", year)
        parts.append(t)
        print(f"{year}: {len(raw):,} bytes, {total:,} rows, {len(t):,} dialysis facilities, {int((t.PGM_TRMNTN_CD == '00').sum()):,} active, columns missing: {[c for c in KEEP if c not in t]}", flush=True)
    pd.concat(parts).to_csv(OUT / "pos.csv.gz", index=False)
    # The newer file. Its kinds of providers have other numbers, so the dialysis facilities are found by their provider numbers:
    # the third and fourth digits are 23 to 29 or 35 to 37.
    raw = get(CMS + IQIES)
    t = pd.read_csv(io.BytesIO(raw), dtype=str, encoding="latin-1", keep_default_na=False)
    t.columns = [c.lower().strip() for c in t.columns]
    kind = t.prvdr_num.str.strip().str[2:4]
    renal = kind.isin(["23", "24", "25", "26", "27", "28", "29", "35", "36", "37"])
    print(f"newer file: {len(raw):,} bytes, {len(t):,} rows; kinds of the rows with renal provider numbers: {t.prvdr_type_id[renal].value_counts().to_dict()}; rows of kind 7 without such a number: {int(((t.prvdr_type_id.str.strip() == '7') & ~renal).sum())}")
    r = t[t.prvdr_type_id.str.strip() == "7"]
    filled = [c for c in r.columns if ((r[c].str.strip() != "") & (r[c].str.strip() != "Not Available") & (r[c].str.strip() != "Not Applicable")).mean() > .02]
    print("columns filled for dialysis facilities in the newer file:", filled)
    r[filled].apply(lambda c: c.str.strip()).to_csv(OUT / "iqies.csv.gz", index=False)
    for c in filled:
        if re.search(r"dlys|esrd|trng|srvc|stn|type|sw$", c) and r[c].nunique() <= 12:
            print(f"   {c}: {r[c].str.strip().value_counts().head(8).to_dict()}")
    # Today's list
    d = json.loads(get(LISTING))
    raw = get(d["distribution"][0]["downloadURL"])
    t = pd.read_csv(io.BytesIO(raw), dtype=str, keep_default_na=False)
    t.iloc[:, :26].to_csv(OUT / "listing.csv.gz", index=False)
    (OUT / "listing.json").write_text(json.dumps({"modified": d.get("modified"), "released": d.get("released"), "rows": len(t), "file": d["distribution"][0]["downloadURL"]}))
    print(f"today's list: {len(t):,} facilities, modified {d.get('modified')}")
    # The yearly reports about every facility, for a count from a second source: only their provider numbers
    reports = {}
    for year, name in REPORTS.items():
        try:
            raw = get(CMS + name)
            if raw[:2] == b"PK":
                z = zipfile.ZipFile(io.BytesIO(raw)); raw = z.read([n for n in z.namelist() if n.lower().endswith(".csv")][0])
            first = raw[:20000].decode("latin-1").splitlines()[0]
            head = next(csv.reader([first]))
            k = next(i for i, h in enumerate(head) if h.strip().lower() in ("provfs", "ccn", "provider number", "cms certification number (ccn)"))
            ccns = sorted({re.sub(r'[="\s]', "", row[k]) for row in csv.reader(io.StringIO(raw.decode("latin-1"))) if len(row) > k} - {head[k], ""})
            reports[year] = ccns
            print(f"report of {year}: {len(raw):,} bytes, column {head[k]!r}, {len(ccns):,} facilities, first {ccns[:3]}", flush=True)
        except Exception as problem:
            print(f"report of {year}: {type(problem).__name__} {str(problem)[:200]}", flush=True)
    (OUT / "reports.json").write_text(json.dumps(reports, separators=(",", ":")))


WORDS = {"STREET": "ST", "AVENUE": "AVE", "ROAD": "RD", "DRIVE": "DR", "BOULEVARD": "BLVD", "HIGHWAY": "HWY", "PARKWAY": "PKWY", "LANE": "LN", "COURT": "CT", "PLACE": "PL", "CIRCLE": "CIR", "TERRACE": "TER",
         "NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W", "NORTHEAST": "NE", "NORTHWEST": "NW", "SOUTHEAST": "SE", "SOUTHWEST": "SW", "SAINT": "ST", "MOUNT": "MT", "FORT": "FT", "FIRST": "1ST", "SECOND": "2ND",
         "THIRD": "3RD", "FOURTH": "4TH", "FIFTH": "5TH", "SIXTH": "6TH", "SEVENTH": "7TH", "EIGHTH": "8TH", "NINTH": "9TH", "TENTH": "10TH", "TRAIL": "TRL", "SQUARE": "SQ", "PLAZA": "PLZ", "CENTER": "CTR", "EXPRESSWAY": "EXPY",
         "FREEWAY": "FWY", "TURNPIKE": "TPKE", "ROUTE": "RTE", "POINT": "PT", "HEIGHTS": "HTS", "JUNCTION": "JCT", "SPRINGS": "SPGS", "RIDGE": "RDG", "VALLEY": "VLY", "CROSSING": "XING", "PIKE": "PIKE", "WAY": "WAY"}
UNIT = re.compile(r"\b(SUITE|STE|UNIT|APT|BLDG|BUILDING|FLOOR|FL|RM|ROOM|LOT|SPACE|SPC|DEPT|LEVEL|WING|TOWER|PAVILION|#)\b.*$")


def plain(street):
    """A street address in one spelling, without its suite or floor, so that the same place written in two ways counts once"""
    s = re.sub(r"[^A-Z0-9# ]", " ", str(street).upper())
    s = UNIT.sub("", " " + s + " ")
    return " ".join(WORDS.get(w, w) for w in s.split())


def table():
    """One row for each facility, and one for each address that it has had in the files"""
    pos = pd.read_csv(OUT / "pos.csv.gz", dtype=str, keep_default_na=False)
    pos["file"] = pos.file.astype(int)
    new = pd.read_csv(OUT / "iqies.csv.gz", dtype=str, keep_default_na=False)
    now = pd.read_csv(OUT / "listing.csv.gz", dtype=str, keep_default_na=False)
    now = now.rename(columns={now.columns[0]: "ccn"})
    day = lambda s, f: pd.to_datetime(s.where(s.str.match(r"^[\d/]+$"), ""), format=f, errors="coerce")
    last = pos[pos.file == pos.file.max()].set_index("PRVDR_NUM")
    newest = pos.sort_values("file").groupby("PRVDR_NUM").last()          # a few numbers are missing from the newest file
    lost = sorted(set(newest.index) - set(last.index))
    print(f"{len(newest):,} facilities in all files, {len(last):,} in the newest one; in an older file only: {len(lost)}, of them active there: {int((newest.loc[lost].PGM_TRMNTN_CD == '00').sum())}, by last file {newest.loc[lost].file.value_counts().sort_index().to_dict()}")
    f = pd.DataFrame({"name": newest.FAC_NAME, "begin": day(newest.ORGNL_PRTCPTN_DT, "%Y%m%d"), "end": day(newest.TRMNTN_EXPRTN_DT, "%Y%m%d"), "code": newest.PGM_TRMNTN_CD, "last_file": newest.file,
                      "hemodialysis": newest.HMDLYS_SRVC_SW, "home_pd": newest.SP_HOME_TRNG_SPRT_PD_SW, "home_hd": newest.SP_HOME_TRNG_SPRT_HD_SW, "state": newest.STATE_CD})
    f.index.name = "ccn"
    # A facility that is missing from the newest file but was active in its last one: its end is not known. It counts as open
    # through the year of its last file.
    gone = f.index.isin(lost) & f.end.isna()
    f.loc[gone, "end"] = pd.to_datetime(f.loc[gone, "last_file"].astype(str) + "-12-31") + pd.Timedelta(days=1)
    f["end_known"] = ~gone
    # The newer file: later ends, and facilities that were certified after the last older file
    new = new.set_index("prvdr_num")
    nb, ne = day(new.orgnl_prtcptn_dt, "%m/%d/%Y"), day(new.trmntn_exprtn_dt, "%m/%d/%Y")
    both = f.index.intersection(new.index)
    later = both[(f.loc[both, "end"].isna() & ne[both].notna()).values]
    earlier = both[(f.loc[both, "end"].notna() & ne[both].isna() & f.loc[both, "end_known"]).values]
    differ = both[(f.loc[both, "end"].notna() & ne[both].notna() & (f.loc[both, "end"] != ne[both])).values]
    begin_differs = both[(f.loc[both, "begin"] != nb[both]).values]
    print(f"newer file: {len(new):,} dialysis facilities, {len(both):,} also in the older files, {len(new.index.difference(f.index)):,} new. Ended only in the newer file: {len(later)}. Ended in the older files but open in the newer: {len(earlier)}. Another day of ending: {len(differ)}. Another first day: {len(begin_differs)}")
    print("   ends that only the newer file has, by year:", ne[later].dt.year.value_counts().sort_index().to_dict())
    f.loc[later, "end"] = ne[later]
    add = new.index.difference(f.index)
    extra = pd.DataFrame({"name": new.fac_name[add], "begin": nb[add], "end": ne[add], "code": "", "last_file": 2026, "hemodialysis": "", "home_pd": "", "home_hd": "", "state": new.state_cd[add], "end_known": True})
    print("   new in the newer file, by first year:", nb[add].dt.year.value_counts().sort_index().to_dict(), "| without a first day:", int(nb[add].isna().sum()))
    f = pd.concat([f, extra[extra.begin.notna()]])
    # Today's list says what each open facility offers. For the others the last file says it.
    now = now.set_index("ccn")
    listed = f.index.intersection(now.index)
    f["listed"] = f.index.isin(listed)
    f["in_center"] = f.hemodialysis.map({"Y": True, "N": False})
    f.loc[listed, "in_center"] = (now.loc[listed, "Offers in-center hemodialysis"] == "Yes").values
    f["peritoneal_today"] = ""; f.loc[listed, "peritoneal_today"] = now.loc[listed, "Offers peritoneal dialysis"].values
    f["home_hemodialysis_today"] = ""; f.loc[listed, "home_hemodialysis_today"] = now.loc[listed, "Offers home hemodialysis training"].values
    f["chain"] = ""; f.loc[listed, "chain"] = now.loc[listed, "Chain Organization"].values
    f.loc[listed, "name"] = now.loc[listed, "Facility Name"].values
    print(f"today's list: {len(now):,} facilities, {len(listed):,} of them in the files; not in the files: {sorted(now.index.difference(f.index))[:10]} ({len(now.index.difference(f.index))}), by state {now.loc[now.index.difference(f.index), 'State'].value_counts().head(8).to_dict()}")
    unknown = f.in_center.isna()
    print(f"in-center hemodialysis: yes {int((f.in_center == True).sum()):,}, no {int((f.in_center == False).sum()):,}, not known {int(unknown.sum())} (counted as yes)")
    f["in_center"] = f.in_center.fillna(True).astype(bool)
    listed_open = f.listed & f.end.isna()
    print(f"open by the files and on today's list: {int(listed_open.sum()):,}. Open by the files but not on the list: {int((f.end.isna() & ~f.listed).sum()):,}. On the list but ended by the files: {int((f.listed & f.end.notna()).sum()):,}")

    # Addresses: the one in each file, then today's
    a = pos[["PRVDR_NUM", "file", "ST_ADR", "CITY_NAME", "STATE_CD", "ZIP_CD"]].rename(columns={"PRVDR_NUM": "ccn", "ST_ADR": "street", "CITY_NAME": "city", "STATE_CD": "state", "ZIP_CD": "zip"})
    b = new.reset_index().rename(columns={"prvdr_num": "ccn", "st_adr": "street", "city_name": "city", "state_cd": "state", "zip_cd": "zip"})[["ccn", "street", "city", "state", "zip"]].assign(file=2026)
    c = now.reset_index().rename(columns={"Address Line 1": "street", "City/Town": "city", "State": "state", "ZIP Code": "zip"})[["ccn", "street", "city", "state", "zip"]].assign(file=2027)
    a = pd.concat([a, b, c], ignore_index=True)
    a = a[a.ccn.isin(f.index)]
    a["zip"] = a.zip.str[:5]
    a["key"] = a.street.map(plain) + "|" + a.zip
    a = a.sort_values(["ccn", "file"])
    spans = a.groupby(["ccn", "key"], sort=False).agg(first=("file", "min"), last=("file", "max"), street=("street", "last"), city=("city", "last"), state=("state", "last"), zip=("zip", "last")).reset_index()
    spans.insert(0, "id", np.arange(len(spans)))
    print(f"{len(spans):,} addresses of {spans.ccn.nunique():,} facilities; addresses for each facility: {spans.groupby('ccn').size().value_counts().sort_index().to_dict()}")
    # How often a facility that was open at the end of 2011 and of 2025 has another ZIP code in the two files
    y1, y2 = (pos[pos.file == y].set_index("PRVDR_NUM") for y in (2011, 2025))
    stay = y1.index[(y1.PGM_TRMNTN_CD == "00")].intersection(y2.index[y2.PGM_TRMNTN_CD == "00"])
    print(f"open in the files of 2011 and of 2025: {len(stay):,}; another ZIP code: {int((y1.ZIP_CD[stay].str[:5] != y2.ZIP_CD[stay].str[:5]).sum())}; another street after cleaning: {int((y1.ST_ADR[stay].map(plain) != y2.ST_ADR[stay].map(plain)).sum())}; another city: {int((y1.CITY_NAME[stay] != y2.CITY_NAME[stay]).sum())}")
    f.reset_index().rename(columns={"index": "ccn"}).to_csv(OUT / "facilities.csv", index=False)
    spans.drop(columns="key").to_csv(OUT / "addresses.csv", index=False)
    # How many were open at the end of each year, all of them and those with hemodialysis in the facility
    f = pd.read_csv(OUT / "facilities.csv", dtype={"ccn": str}, parse_dates=["begin", "end"])
    count = {}
    for y in range(1976, 2027):
        last_day = pd.Timestamp(y, 12, 31)
        is_open = (f.begin <= last_day) & (f.end.isna() | (f.end > last_day))
        count[y] = [int(is_open.sum()), int((is_open & f.in_center).sum())]
    print("open on December 31 (all, with hemodialysis in the facility):", count)
    reports = json.loads((OUT / "reports.json").read_text())
    print("the yearly reports and the files: facilities in a report, of them open at the end of the year before by the files, at the end of two years before, three years before; and open then by the files but not in the report")
    for y, ccns in sorted(reports.items(), key=lambda kv: int(kv[0])):
        y, ccns = int(y), set(ccns)
        line = [len(ccns)]
        for back in (0, 1, 2, 3):
            d = pd.Timestamp(y - back, 12, 31)
            is_open = set(f.ccn[(f.begin <= d) & (f.end.isna() | (f.end > d))])
            line.append((y - back, len(ccns & is_open), len(is_open - ccns)))
        print(f"   {y}: {line} | in the report but never in the files: {len(ccns - set(f.ccn))}")
    (OUT / "counts.json").write_text(json.dumps(count))


def geocode(size=2000):
    """The place of every address, from the geocoder of the Census Bureau. What it has found is kept, so a second run only asks for the rest."""
    import requests
    a = pd.read_csv(OUT / "addresses.csv", dtype=str, keep_default_na=False)
    done = OUT / "geocodes.csv"
    have = pd.read_csv(done, dtype=str, keep_default_na=False) if done.exists() else pd.DataFrame(columns=["id", "match", "kind", "found", "lon", "lat"])
    todo = a[~a.id.isin(have.id)]
    print(f"{len(a):,} addresses, {len(have):,} already asked, {len(todo):,} to ask", flush=True)
    url = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch"
    for start in range(0, len(todo), size):
        part = todo.iloc[start:start + size]
        text = io.StringIO(); w = csv.writer(text)
        for r in part.itertuples():
            w.writerow([r.id, UNIT.sub("", " " + re.sub(r"[^A-Za-z0-9#/\- ]", " ", r.street) + " ").strip() or r.street, r.city, r.state, r.zip])
        answer = None
        for n in range(4):
            try:
                answer = requests.post(url, files={"addressFile": ("addresses.csv", text.getvalue(), "text/csv")}, data={"benchmark": "Public_AR_Current"}, headers=AGENT, timeout=1200)
                if answer.status_code == 200 and answer.text.count("\n") >= len(part) * .9:
                    break
                print(f"   answer {answer.status_code} with {answer.text.count(chr(10))} lines: {answer.text[:200]!r}", flush=True)
            except Exception as problem:
                print(f"   {type(problem).__name__} {str(problem)[:200]}", flush=True)
            time.sleep(30 * (n + 1))
        if answer is None or answer.status_code != 200:
            print("   this part is left for the next run", flush=True)
            continue
        rows = []
        for row in csv.reader(io.StringIO(answer.text)):
            if len(row) >= 3:
                lon, lat = (row[5].split(",") + [""])[:2] if len(row) > 5 and row[5] else ("", "")
                rows.append({"id": row[0], "match": row[2], "kind": row[3] if len(row) > 3 else "", "found": row[4] if len(row) > 4 else "", "lon": lon, "lat": lat})
        have = pd.concat([have, pd.DataFrame(rows)], ignore_index=True).drop_duplicates("id", keep="last")
        have.to_csv(done, index=False)
        got = pd.DataFrame(rows)
        print(f"   {start + len(part):,} of {len(todo):,}: {got.match.value_counts().to_dict() if len(got) else 'no rows'}", flush=True)
    print("all addresses:", have.match.value_counts().to_dict(), "| kinds of matches:", have.kind.value_counts().to_dict())


if __name__ == "__main__":
    {"get": fetch, "list": table, "geocode": geocode}[sys.argv[1]]()
