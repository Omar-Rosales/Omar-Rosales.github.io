"""Turns the drive times to every cancer center into the files that the page reads, and into the files to download.

python build.py <folder with origins.csv.gz, places.csv and nci.npz> <folder for the page> [<folder for the downloads>]

For every place and year, the closest center is the one with the shortest drive among those that were designated on December 31 of that
year. Today's streets count for every year. Centers that only treat children are left out.
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "places"))
from pack import pack, write_gz  # noqa: E402
from share import dictionary, write_zip  # noqa: E402

FIRST, LAST = 1985, 2026
YEARS = np.arange(FIRST, LAST + 1)
BANDS = [30, 60, 90, 120, 180, 240]         # minutes. The last band is for longer drives, and the one after it for places without a road
CHILDREN = ["St. Jude"]
STATES = {"01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY"}


def on_map(lat, lon):
    """Where a place is on the maps of the site, which use the Albers projection of us-atlas. Nothing for Alaska and Hawaii."""
    if lon < -125 or lat < 24:
        return None
    a, b = np.radians([29.5, 45.5])
    n = (np.sin(a) + np.sin(b)) / 2
    c = np.cos(a) ** 2 + 2 * n * np.sin(a)
    spot = lambda la, lo: (np.sqrt(c - 2 * n * np.sin(np.radians(la))) / n * np.sin(n * np.radians(lo)), np.sqrt(c - 2 * n * np.sin(np.radians(la))) / n * np.cos(n * np.radians(lo)))
    (x, y), (x0, y0) = spot(lat, lon + 96), spot(38.7, -.6)
    return [round(487.5 + 1300 * (x - x0), 1), round(305 + 1300 * (y - y0), 1)]


def centers(source):
    """The places with their times of designation, in the order of the columns of nci.npz, and which of them count in each year"""
    c = pd.read_csv(HERE / "centers.csv", dtype=str, keep_default_na=False)
    where = pd.read_csv(Path(source) / "places.csv", dtype=str)
    out, there = [], np.zeros((len(where), len(YEARS)), bool)
    for i, p in enumerate(where.itertuples()):
        mine = c[(c.lat == p.lat) & (c.lon == p.lon)]
        spans = mine[["from", "to"]].values.tolist()
        r = mine.iloc[-1]
        assert len(mine.grant.str[:0]) and mine.city.nunique() == 1, mine
        out.append({"name": r["name"], "city": r.city, "state": r.state, "spans": spans, "lat": float(r.lat), "lon": float(r.lon), "at": on_map(float(r.lat), float(r.lon))})
        if not r["name"].startswith(tuple(CHILDREN)):
            for begin, end in spans:
                there[i] |= np.array([(begin or "0") <= f"{y}-12-31" <= (end or "9") for y in YEARS])
    return out, there


def closest(minutes, miles, there):
    """Minutes, miles and the number of the closest center for every place and year"""
    n = len(minutes)
    best, far, at = (np.full((n, len(YEARS)), np.nan) for _ in range(3))
    for j in range(len(YEARS)):
        if j and (there[:, j] == there[:, j - 1]).all():
            best[:, j], far[:, j], at[:, j] = best[:, j - 1], far[:, j - 1], at[:, j - 1]
            continue
        use = np.flatnonzero(there[:, j])
        v = minutes[:, use]
        k = v.argmin(1)
        m = v[np.arange(n), k]
        ok = np.isfinite(m)
        best[ok, j], at[ok, j] = m[ok], use[k[ok]]
        far[ok, j] = miles[np.flatnonzero(ok), use[k[ok]]]
    return best, far, at


def main(source, page, downloads=None):
    source, page = Path(source), Path(page)
    o = pd.read_csv(source / "origins.csv.gz", dtype={"id": str})
    z = np.load(source / "nci.npz")
    minutes, miles = (np.where(z[k] == 65535, np.inf, z[k] / 10).astype(np.float32) for k in ("minutes", "miles"))
    places, there = centers(source)
    print(len(places), "places,", "centers that count:", {int(y): int(there[:, i].sum()) for i, y in enumerate(YEARS) if y % 5 == 0 or y == LAST})
    best, far, at = closest(minutes, miles, there)
    of = {k: np.flatnonzero(o.kind == k) for k in ("tract-2000", "tract-2010", "tract-2020", "zip")}
    layers = lambda rows: {"minutes": (FIRST, 1, np.rint(best[rows])), "miles": (FIRST, 10, far[rows]), "at": (FIRST, 1, at[rows])}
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
    road = ~np.isnan(best[rows])
    total = np.stack([np.bincount(code, w * road[:, j], len(fips)) for j in range(len(YEARS))], 1)
    mean = lambda v: np.stack([np.bincount(code, w * np.nan_to_num(v[rows, j]), len(fips)) for j in range(len(YEARS))], 1) / np.where(total > 0, total, np.nan)
    most = np.full(total.shape, np.nan)
    for j in range(len(YEARS)):
        if j and (there[:, j] == there[:, j - 1]).all():
            most[:, j] = most[:, j - 1]
            continue
        g = np.zeros((len(fips), len(places)))
        np.add.at(g, (code[road[:, j]], at[rows, j][road[:, j]].astype(int)), w[road[:, j]])
        most[:, j] = np.where(g.sum(1) > 0, g.argmax(1), np.nan)
    county = {"minutes": mean(best), "miles": mean(far), "at": most, "road": total / np.bincount(code, w)[:, None] * 100}
    write_gz(page / "counties.gz", pack(list(fips), {"minutes": (FIRST, 10, county["minutes"]), "miles": (FIRST, 10, county["miles"]), "at": (FIRST, 1, most)}))
    share = lambda test: (w[:, None] * test).sum(0) / w.sum() * 100
    m = np.where(road, best[rows], np.inf)
    edges = [-1, *BANDS, 1e9]
    bands = np.stack([*(share((m > a) & (m <= b)) for a, b in zip(edges, edges[1:])), share(~road)], 1)
    order = np.argsort(m, axis=0, kind="stable")
    middle = [float(m[order[:, j], j][np.searchsorted(np.cumsum(w[order[:, j]]), w.sum() / 2)]) for j in range(len(YEARS))]
    national = {k: [round(float((w[road[:, j]] * v[rows, j][road[:, j]]).sum() / w[road[:, j]].sum()), 1) for j in range(len(YEARS))] for k, v in (("minutes", best), ("miles", far))}
    book = {"first": FIRST, "last": LAST, "whole": LAST, "edges": BANDS, "national": national, "middle": [round(v, 1) for v in middle], "bands": bands.round(2).tolist(), "centers": there.sum(0).tolist(), "places": places}
    (page / "index.json").write_text(json.dumps(book, separators=(",", ":"), ensure_ascii=False))
    for y in (1985, 1990, 2000, 2010, 2020, LAST):
        j = y - FIRST
        print(y, "centers", there[:, j].sum(), "average", national["minutes"][j], "min,", national["miles"][j], "miles; middle", round(middle[j], 1), "; within an hour", round(bands[j, :2].sum(), 1), "% ; more than 4 hours", round(bands[j, 6], 1), "% ; no road", round(bands[j, 7], 2), "%")
    print({str(p.relative_to(page)): round(sum(f.stat().st_size for f in p.rglob("*.gz")) / 1e6, 2) for p in page.iterdir() if p.is_dir()}, "MB;", {p.name: p.stat().st_size for p in page.glob("*.*")})
    if downloads:
        share_files(Path(downloads), page, o, of, best, far, at, places, county, fips, w, code)


def share_files(out, page, o, of, best, far, at, places, county, fips, w, code):
    out.mkdir(parents=True, exist_ok=True)
    names = {r["fips"]: r["name"] for r in csv.DictReader(open(ROOT / "places/model/counties.csv", encoding="utf-8"))}
    title, town = np.array([p["name"] for p in places] + [""], object), np.array([f'{p["city"]}, {p["state"]}' for p in places] + [""], object)
    sizes = {}
    know = ["The year says which centers count: those that were designated on December 31 of it. For people diagnosed in 2018, use the rows of 2017 if a center has to be there before the diagnosis.",
            "The centers are those that the National Cancer Institute has designated and that treat patients. A hospital may have treated cancer long before it was designated, and many hospitals that treat cancer were never designated.",
            "The time of designation goes from the first to the last day of the center's support grant (P30) in NIH RePORTER, which begins with 1985.",
            "The drive is the fastest one by car over today's streets, without traffic jams. It begins where the average resident of the area lives and ends at the main campus of the center as of today. Other sites of the same center do not count.",
            "St. Jude Children's Research Hospital in Memphis is left out because it only treats children.",
            "The drives follow roads inside the United States only. Alaska, the islands of Hawaii except Oahu and a few smaller islands have no numbers."]
    sources = ["Centers: National Cancer Institute, NCI-Designated Cancer Centers, and NIH RePORTER", "Streets: OpenStreetMap contributors, December 2026, under the Open Database License, https://www.openstreetmap.org/copyright", "People and places: redistricting files of the 2000, 2010 and 2020 censuses, U.S. Census Bureau."]
    drives = lambda r, j: {"minutes": pd.array(np.where(np.isnan(best[r, j]), 0, np.rint(best[r, j])), "Int64"), "miles": far[r, j].round(1), "closest_center": title[np.where(np.isnan(at[r, j]), -1, at[r, j]).astype(int)], "center_place": town[np.where(np.isnan(at[r, j]), -1, at[r, j]).astype(int)]}
    meaning = [("minutes", "Minutes by car to the closest center.", "minutes", "0 or more, empty where no road inside the United States leads to a center"), ("miles", "Miles on the road of that drive.", "miles", "0 or more"), ("closest_center", "The name of that center today.", "text", "one of the designated cancer centers"), ("center_place", "The city and state of the center.", "text", "")]
    for key, name, column, what in (("tract-2020", "drive-times-tracts-2020", "tract", "census tract of 2020"), ("tract-2010", "drive-times-tracts-2010", "tract", "census tract of 2010"), ("tract-2000", "drive-times-tracts-2000", "tract", "census tract of 2000"), ("zip", "drive-times-zip-codes", "zip", "ZIP code area (ZCTA) of 2020")):
        r = of[key]
        ids, people = o.id.to_numpy()[r].astype(str), o.people.to_numpy()[r]
        tables = {}
        for j, y in enumerate(YEARS):
            d = pd.DataFrame({column: ids})
            if column == "tract":
                d["state"], d["county"] = d.tract.str[:2].map(STATES), d.tract.str[:5].map(names)
            d["year"], d["people"] = y, people
            for c, v in drives(r, j).items():
                d[c] = v
            d.loc[np.isnan(best[r, j]), "minutes"] = pd.NA
            tables[y] = d
        rows = [(column, f"The code of the {what}.", f"text with {len(ids[0])} digits", ""), *([] if column == "zip" else [("state", "The state, in two letters.", "text", "the 50 states and DC"), ("county", "The name of the county in 2020.", "text", "")]), ("year", "The centers that were designated on December 31 of this year count.", "year", f"{FIRST} to {LAST}"), ("people", "People who lived there in the census that the codes are from.", "people", "1 or more"), *meaning]
        example = tables[2017][tables[2017][column].str.startswith("08123" if column == "tract" else "80631")].iloc[0].to_dict()
        sizes[name] = write_zip(out / f"{name}.zip", {f"{name}-{y}.csv": ("the data", d) for y, d in tables.items()}, dictionary(rows, example), license="ODbL", title=f"Drive time to the closest designated cancer center by U.S. {what} and year, {FIRST} to {LAST}", about=[f"How long people drive to the closest NCI-designated cancer center, for every {what}. One row is one place in one year."], know=know, sources=sources, path="drive-times/", codes=[column])
        print(name, f"{sum(len(d) for d in tables.values()):,} rows, {sizes[name] / 1e6:.1f} MB", flush=True)
    n, people = len(fips), np.bincount(code, w).astype(int)
    d = pd.DataFrame({"fips": np.repeat(fips, len(YEARS)), "county": [names[f] for f in np.repeat(fips, len(YEARS))], "state": [STATES[f[:2]] for f in np.repeat(fips, len(YEARS))], "year": np.tile(YEARS, n), "people": np.repeat(people, len(YEARS)), "minutes": county["minutes"].ravel().round(1), "miles": county["miles"].ravel().round(1), "people_with_a_road": county["road"].ravel().round(1), "closest_center": title[np.where(np.isnan(county["at"]), -1, county["at"]).astype(int).ravel()], "center_place": town[np.where(np.isnan(county["at"]), -1, county["at"]).astype(int).ravel()]})
    c = pd.DataFrame([{"name": p["name"], "city": p["city"], "state": p["state"], "latitude": p["lat"], "longitude": p["lon"], "designated_from": a or "1985 or earlier", "designated_to": b or "today", "counts_here": "no" if p["name"].startswith(tuple(CHILDREN)) else "yes"} for p in places for a, b in p["spans"]]).sort_values(["state", "city", "name"])
    rows = [("fips", "The code of the county.", "text with 5 digits", ""), ("county", "The name of the county in 2020.", "text", ""), ("state", "The state, in two letters.", "text", "the 50 states and DC"), ("year", "The centers that were designated on December 31 of this year count.", "year", f"{FIRST} to {LAST}"), ("people", "People who lived there in 2020.", "people", "1 or more"), ("minutes", "Minutes by car to the closest center, averaged over the people.", "minutes", "0 or more, empty where no road inside the United States leads to a center"), ("miles", "Miles on the road of that drive, averaged over the people.", "miles", "0 or more"), ("people_with_a_road", "Share of the people from whose home a road leads to a center.", "percent", "0 to 100"), ("closest_center", "The center that is closest for most people of the county.", "text", "one of the designated cancer centers"), ("center_place", "The city and state of the center.", "text", "")]
    more = [("name", "In cancer-centers.csv: the name of the center today.", "text", ""), ("city", "In cancer-centers.csv: the city of its main campus.", "text", ""), ("latitude and longitude", "In cancer-centers.csv: where its main campus is today.", "degrees", ""), ("designated_from", "In cancer-centers.csv: the first day of its designation.", "date", "a date, or 1985 or earlier"), ("designated_to", "In cancer-centers.csv: the last day of its designation.", "date", "a date, or today"), ("counts_here", "In cancer-centers.csv: whether the drive times use it.", "text", "yes, or no for the one that only treats children")]
    example = {**d[(d.fips == "08123") & (d.year == 2017)].iloc[0].to_dict(), **{k: v for k, v in c[c.city == "Aurora"].iloc[0].to_dict().items() if k not in ("state",)}, "latitude and longitude": "39.74278, -104.83766"}
    sizes["drive-times-counties"] = write_zip(out / "drive-times-counties.zip", {"drive-times-counties.csv": ("the drive times of every county and year", d), "cancer-centers.csv": ("the centers with the time of their designation", c)}, dictionary(rows + more, example), license="ODbL", title=f"Drive time to the closest designated cancer center by U.S. county and year, {FIRST} to {LAST}", about=["How long people drive to the closest NCI-designated cancer center, for every county. One row is one county in one year."], know=know, sources=sources, path="drive-times/", codes=["fips"])
    print("drive-times-counties", f"{len(d):,} rows, {sizes['drive-times-counties'] / 1e6:.1f} MB")
    (page / "downloads.json").write_text(json.dumps(sizes))


if __name__ == "__main__":
    main(*sys.argv[1:4])
