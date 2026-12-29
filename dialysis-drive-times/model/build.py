"""Turns the drives to the closest dialysis facility into the files that the page reads, and into the files to download.

    python build.py <folder with origins.csv.gz and near.npz> <folder for the page> [<folder for the downloads>]

streets.sh makes near.npz: for every place where people live and every year, the drive to the closest facility that was open on December 31
of that year. Today's streets count for every year.
"""
import csv
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "places"))
sys.path.insert(0, str(HERE))
from pack import pack, write_gz  # noqa: E402
from route import FIRST, LAST, places  # noqa: E402
from share import dictionary, write_zip  # noqa: E402

YEARS = np.arange(FIRST, LAST + 1)
BANDS = [10, 20, 30, 45, 60]         # minutes. The band after the last one is for longer drives, and the one after it for places without a road
FAR = 30                             # minutes: the drive that the page calls far
STATES = {"01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY"}


def month(source):
    """The month in which the streets were downloaded: the routing step writes it to streets.txt, and without that file it is this month"""
    file = Path(source) / "streets.txt"
    return file.read_text().strip() if file.exists() else f"{date.today():%B %Y}"


def main(source, page, downloads=None):
    source, page = Path(source), Path(page)
    o = pd.read_csv(source / "origins.csv.gz", dtype={"id": str})
    z = np.load(source / "near.npz")
    none = (z["minutes"] == 65535).T                                           # places where people live x years
    best, far, at = (np.where(none, np.nan, z[k].T / s).astype(np.float32) for k, s in (("minutes", 10), ("miles", 10), ("place", 1)))
    f = places()
    assert best.shape == (len(o), len(YEARS)) and np.nanmax(at) < len(f)
    there = np.stack([((f.from_year <= y) & (f.to_year >= y)).to_numpy() for y in YEARS], 1)        # facilities x years
    # The closest facility of a year was open in that year
    for j in range(len(YEARS)):
        assert there[at[~none[:, j], j].astype(int), j].all(), YEARS[j]
    print(f"{len(f):,} places of {f.ccn.nunique():,} facilities; open at the end of the year:", {int(y): int(there[:, i].sum()) for i, y in enumerate(YEARS) if y % 5 == 0})
    of = {k: np.flatnonzero(o.kind == k) for k in ("tract-2000", "tract-2010", "tract-2020", "zip")}
    layers = lambda rows: {"minutes": (FIRST, 10, best[rows]), "miles": (FIRST, 10, far[rows]), "at": (FIRST, 1, at[rows])}
    for census in (2000, 2010, 2020):
        rows = of[f"tract-{census}"]
        ids = o.id.to_numpy()[rows].astype(str)
        for st in sorted({i[:2] for i in ids}):
            mine = np.char.startswith(ids, st)
            write_gz(page / f"tracts/{census}/{st}.gz", pack(list(ids[mine]), layers(rows[mine]), people=[int(n) for n in o.people.to_numpy()[rows[mine]]]))
    rows = of["zip"]
    write_gz(page / "zips.gz", pack(list(o.id.to_numpy()[rows]), layers(rows), people=[int(n) for n in o.people.to_numpy()[rows]]))
    # Counties: the average over their people, who are where the tracts of 2020 are
    rows = of["tract-2020"]
    ids, w = o.id.to_numpy()[rows].astype(str), o.people.to_numpy()[rows].astype(float)
    code, fips = pd.factorize(pd.Series(ids).str[:5], sort=True)
    road = ~none[rows]
    people = np.bincount(code, w)
    by = lambda v: np.stack([np.bincount(code, w * v[:, j], len(fips)) for j in range(len(YEARS))], 1)
    total = by(road.astype(float))
    mean = lambda v: by(np.nan_to_num(v[rows])) / np.where(total > 0, total, np.nan)
    m = np.where(road, best[rows], np.inf)
    most = np.full(total.shape, np.nan)
    for j in range(len(YEARS)):                                                # the facility that is the closest for the most people of the county
        ok = road[:, j]
        key = code[ok].astype(np.int64) * len(f) + at[rows, j][ok].astype(np.int64)
        both, back = np.unique(key, return_inverse=True)
        sums = np.bincount(back, w[ok])
        order = np.lexsort((-sums, both // len(f)))
        c = (both // len(f))[order]
        top = np.r_[True, c[1:] != c[:-1]]
        most[c[top], j] = (both % len(f))[order][top]
    home = pd.Index(fips).get_indexer(f.county)                               # the county of each facility, as its row among the counties
    here = np.stack([np.bincount(home[there[:, j] & (home >= 0)], minlength=len(fips)) for j in range(len(YEARS))], 1)
    county = {"minutes": mean(best), "miles": mean(far), "at": most, "road": total / people[:, None] * 100, "far": by((m > FAR).astype(float)) / people[:, None] * 100, "facilities": here}
    write_gz(page / "counties.gz", pack(list(fips), {"minutes": (FIRST, 10, county["minutes"]), "miles": (FIRST, 10, county["miles"]), "at": (FIRST, 1, most), "facilities": (FIRST, 1, here.astype(float))}))
    # The whole country
    share = lambda test: (w[:, None] * test).sum(0) / w.sum() * 100
    edges = [-1, *BANDS, 1e9]
    bands = np.stack([*(share((m > a) & (m <= b)) for a, b in zip(edges, edges[1:])), share(~road)], 1)
    order = np.argsort(m, axis=0, kind="stable")
    middle = [float(m[order[:, j], j][np.searchsorted(np.cumsum(w[order[:, j]]), w.sum() / 2)]) for j in range(len(YEARS))]
    national = {k: [round(float((w[road[:, j]] * v[rows, j][road[:, j]]).sum() / w[road[:, j]].sum()), 2) for j in range(len(YEARS))] for k, v in (("minutes", best), ("miles", far))}
    book = {"first": FIRST, "last": LAST, "whole": LAST, "edges": BANDS, "far": FAR, "national": national, "middle": [round(v, 1) for v in middle], "bands": bands.round(2).tolist(), "open": there.sum(0).tolist(),
            "over": share(m > FAR).round(2).tolist(), "streets": month(source), "located": {k: int(v) for k, v in f.located_by.value_counts().items()}}
    if (source / "check.json").exists():                                       # the second routing of Colorado, one facility at a time
        book["again"] = json.loads((source / "check.json").read_text())
    (page / "index.json").write_text(json.dumps(book, separators=(",", ":"), ensure_ascii=False))
    # The facilities, for the names on the page: one list for each column
    write_gz(page / "facilities.gz", {"ccn": f.ccn.tolist(), "name": f.name.tolist(), "city": f.city.tolist(), "state": f.state.tolist(), "county": f.county.tolist(), "certified": f.certified.tolist(), "ended": f.ended.tolist(),
                                      "from": f.from_year.tolist(), "to": f.to_year.tolist(), "lat": f.latitude.round(4).tolist(), "lon": f.longitude.round(4).tolist()})
    for y in (1985, 1995, 2005, 2011, 2015, 2020, LAST):
        j = y - FIRST
        print(y, "facilities", there[:, j].sum(), "average", national["minutes"][j], "min,", national["miles"][j], "miles; middle", round(middle[j], 1), "; within 10 min", round(bands[j, 0], 1), "% ; more than", FAR, "min", round(float(share(m > FAR)[j]), 2), "% ; more than an hour", round(bands[j, 5], 2), "% ; no road", round(bands[j, 6], 2), "%")
    print({str(p.relative_to(page)): round(sum(x.stat().st_size for x in p.rglob("*.gz")) / 1e6, 2) for p in page.iterdir() if p.is_dir()}, "MB;", {p.name: p.stat().st_size for p in page.glob("*.*")})
    if downloads:
        share_files(Path(downloads), page, o, of, best, far, at, f, county, fips, people)


def share_files(out, page, o, of, best, far, at, f, county, fips, people):
    out.mkdir(parents=True, exist_ok=True)
    streets = json.loads((page / "index.json").read_text())["streets"]
    names = {r["fips"]: r["name"] for r in csv.DictReader(open(ROOT / "places/model/counties.csv", encoding="utf-8"))}
    title, number, town = (np.array([*v, ""], object) for v in (f.name, f.ccn, f.city + ", " + f.state))
    sizes = {}
    know = ["The year says which facilities count: those that Medicare had certified by December 31 of it and whose certification had not ended by then. For people who began dialysis in 2018, use the rows of 2017 if a facility has to be there before the first treatment.",
            "The facilities are the dialysis facilities that Medicare certified and that offer hemodialysis in the facility. Programs for home dialysis only, facilities for a special purpose such as summer camps, and the hospitals that only transplant do not count.",
            "From 2011 on, a facility is where Medicare's file of that year has it. Before 2011 it is where it was in 2011, or at its last address if it closed earlier, because the older addresses are not in the files.",
            "The drive is the fastest one by car over today's streets, without traffic jams. It begins where the average resident of the area lives and ends at the address of the facility.",
            "Most addresses were found by a geocoder. The others stand at the population center of their ZIP code area. The list of facilities says which one it was for each facility.",
            "The drives follow roads and car ferries inside the United States only. A place from which none of them leads to a facility has no number, as in Alaska outside of its road network and on islands far from the shore that have neither a facility nor a car ferry. A trip of more than eight hours counts as no road as well. Puerto Rico and the other territories are not in the files."]
    sources = ["Facilities: Provider of Services files, Dialysis Facility - Listing by Facility and Dialysis Facility Reports, Centers for Medicare & Medicaid Services, data.cms.gov", f"Streets: OpenStreetMap contributors, {streets}, under the Open Database License, https://www.openstreetmap.org/copyright",
               "People and places: redistricting files of the 2000, 2010 and 2020 censuses, U.S. Census Bureau. Addresses were located with the Census Geocoder and with Nominatim of OpenStreetMap."]
    row = lambda v: np.where(np.isnan(v), -1, v).astype(int)
    drives = lambda r, j: {"minutes": best[r, j].round(1), "miles": far[r, j].round(1), "closest_facility": title[row(at[r, j])], "facility_ccn": number[row(at[r, j])], "facility_place": town[row(at[r, j])]}
    meaning = [("minutes", "Minutes by car to the closest dialysis facility that was open at the end of the year.", "minutes", "0 or more, empty where no road inside the United States leads to a facility"), ("miles", "Miles on the road of that drive.", "miles", "0 or more"),
               ("closest_facility", "The name of that facility, as Medicare lists it.", "text", ""), ("facility_ccn", "Its CMS Certification Number, the number that Medicare's files use for it.", "text with 6 digits", ""), ("facility_place", "The city and state of the facility.", "text", "")]
    for key, name, column, what in (("tract-2020", "dialysis-drive-times-tracts-2020", "tract", "census tract of 2020"), ("tract-2010", "dialysis-drive-times-tracts-2010", "tract", "census tract of 2010"), ("tract-2000", "dialysis-drive-times-tracts-2000", "tract", "census tract of 2000"), ("zip", "dialysis-drive-times-zip-codes", "zip", "ZIP code area (ZCTA) of 2020")):
        r = of[key]
        ids, lived = o.id.to_numpy()[r].astype(str), o.people.to_numpy()[r]
        tables = {}
        for j, y in enumerate(YEARS):
            d = pd.DataFrame({column: ids})
            if column == "tract":
                d["state"], d["county"] = d.tract.str[:2].map(STATES), d.tract.str[:5].map(names)
            d["year"], d["people"] = y, lived
            for c, v in drives(r, j).items():
                d[c] = v
            tables[y] = d
        rows = [(column, f"The code of the {what}.", f"text with {len(ids[0])} digits", ""), *([] if column == "zip" else [("state", "The state, in two letters.", "text", "the 50 states and DC"), ("county", "The name of the county in 2020.", "text", "")]), ("year", "The facilities that were open on December 31 of this year count.", "year", f"{FIRST} to {LAST}"), ("people", "People who lived there in the census that the codes are from.", "people", "1 or more"), *meaning]
        example = tables[2017][tables[2017][column].str.startswith("08123" if column == "tract" else "80631")].iloc[0].to_dict()
        sizes[name] = write_zip(out / f"{name}.zip", {f"{name}-{y}.csv": ("the data", d) for y, d in tables.items()}, dictionary(rows, example), license="ODbL", title=f"Drive time to the closest dialysis facility by U.S. {what} and year, {FIRST} to {LAST}", about=[f"How long people drive to the closest dialysis facility that was open at the end of each year, for every {what}. One row is one place in one year."], know=know, sources=sources, path="dialysis-drive-times/", codes=[column, "facility_ccn"])
        print(name, f"{sum(len(d) for d in tables.values()):,} rows, {sizes[name] / 1e6:.1f} MB", flush=True)
    n = len(fips)
    d = pd.DataFrame({"fips": np.repeat(fips, len(YEARS)), "county": [names[c] for c in np.repeat(fips, len(YEARS))], "state": [STATES[c[:2]] for c in np.repeat(fips, len(YEARS))], "year": np.tile(YEARS, n), "people": np.repeat(people.astype(int), len(YEARS)),
                      "minutes": county["minutes"].ravel().round(1), "miles": county["miles"].ravel().round(1), "people_over_30_minutes": county["far"].ravel().round(1), "people_with_a_road": county["road"].ravel().round(1), "facilities": county["facilities"].ravel(),
                      "closest_facility": title[row(county["at"]).ravel()], "facility_ccn": number[row(county["at"]).ravel()], "facility_place": town[row(county["at"]).ravel()]})
    every = pd.read_csv(HERE / "facilities.csv", dtype=str, keep_default_na=False)
    rows = [("fips", "The code of the county.", "text with 5 digits", ""), ("county", "The name of the county in 2020.", "text", ""), ("state", "The state, in two letters.", "text", "the 50 states and DC"), ("year", "The facilities that were open on December 31 of this year count.", "year", f"{FIRST} to {LAST}"), ("people", "People who lived there in 2020.", "people", "1 or more"),
            ("minutes", "Minutes by car to the closest dialysis facility, averaged over the people.", "minutes", "0 or more, empty where no road inside the United States leads to a facility"), ("miles", "Miles on the road of that drive, averaged over the people.", "miles", "0 or more"),
            ("people_over_30_minutes", "Share of the people who live more than 30 minutes from a facility or have no road to one.", "percent", "0 to 100"), ("people_with_a_road", "Share of the people from whose home a road leads to a facility.", "percent", "0 to 100"),
            ("facilities", "Dialysis facilities with hemodialysis in the facility that were open in the county at the end of the year.", "facilities", "0 or more"), ("closest_facility", "The facility that is the closest for the most people of the county.", "text", ""), ("facility_ccn", "Its CMS Certification Number.", "text with 6 digits", ""), ("facility_place", "The city and state of that facility.", "text", "")]
    more = [("ccn", "In dialysis-facilities.csv: the CMS Certification Number of the facility.", "text with 6 digits", ""), ("name, street, city, zip", "In dialysis-facilities.csv: its name and address as Medicare lists them. A facility that moved has one row for each address.", "text", ""), ("county", "In dialysis-facilities.csv: the code of the county of that address.", "text with 5 digits", ""),
            ("certified, ended", "In dialysis-facilities.csv: the first day of its certification by Medicare, and the day on which it ended.", "date", "ended is empty for a facility that is open"), ("in_center_hemodialysis", "In dialysis-facilities.csv: whether it offers hemodialysis in the facility. Only those count for the drive times.", "text", "yes or no"),
            ("special_purpose", "In dialysis-facilities.csv: whether it is certified for a special purpose and a short time, such as a summer camp. Those do not count for the drive times.", "text", "yes or no"),
            ("from_year, to_year", "In dialysis-facilities.csv: the first and the last year in which the facility was open at this address on December 31.", "year", f"{FIRST} to {LAST}"), ("latitude, longitude", "In dialysis-facilities.csv: where the address is.", "degrees", ""),
            ("located_by", "In dialysis-facilities.csv: how the place was found.", "text", "address, street, ZIP code area or city")]
    one = every[(every.city == "Greeley") & (every.in_center_hemodialysis == "yes")].iloc[0]
    example = {**d[(d.fips == "08123") & (d.year == 2017)].iloc[0].to_dict(), "ccn": one.ccn, "name, street, city, zip": f"{one['name']}, {one.street}, {one.city}, {one.zip}", "certified, ended": f"{one.certified}, {one.ended}".rstrip(", "), "in_center_hemodialysis": "yes", "special_purpose": "no", "from_year, to_year": f"{one.from_year}, {one.to_year}", "latitude, longitude": f"{one.latitude}, {one.longitude}", "located_by": one.located_by}
    sizes["dialysis-drive-times-counties"] = write_zip(out / "dialysis-drive-times-counties.zip", {"dialysis-drive-times-counties.csv": ("the drive times of every county and year", d), "dialysis-facilities.csv": ("the facilities with their addresses, the days of their certification and where they are", every)}, dictionary(rows + more, example), license="ODbL", title=f"Drive time to the closest dialysis facility by U.S. county and year, {FIRST} to {LAST}", about=["How long people drive to the closest dialysis facility that was open at the end of each year, for every county. One row is one county in one year. A second file lists the facilities."], know=know, sources=sources, path="dialysis-drive-times/", codes=["fips", "facility_ccn"])
    print("dialysis-drive-times-counties", f"{len(d):,} rows, {sizes['dialysis-drive-times-counties'] / 1e6:.1f} MB")
    (page / "downloads.json").write_text(json.dumps(sizes))


if __name__ == "__main__":
    main(*sys.argv[1:4])
