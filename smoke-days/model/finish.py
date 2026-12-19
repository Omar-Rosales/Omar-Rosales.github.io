"""Turns the smoke of single years into the files that the page reads, and into the files to download.

python finish.py <folder with smoke-YEAR.npz and nation-YEAR.csv> <folder for the page> [<folder for the downloads>]

Years that are already in the folder of the page stay as they are, so an update only needs the newest year.
"""
import csv
import gzip
import json
import sys
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "places"))
from pack import pack, unpack, write_gz  # noqa: E402
from share import dictionary, write_zip  # noqa: E402

FIRST, NO_FILE = 2011, 255          # before 2011, many plumes have no density
LAYERS = {"medium": lambda v: (v == 2) | (v == 3), "heavy": lambda v: v == 3, "any": lambda v: (v > 0) & (v < NO_FILE)}
STATES = {"01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY"}


def through(day, codes):
    """The last day of a year that NOAA has a file for"""
    have = np.flatnonzero((codes != NO_FILE).any(0))
    return date.fromisoformat(day) + timedelta(int(have[-1]))


def main(source, page, downloads=None):
    source, page = Path(source), Path(page)
    found = sorted(int(f.stem[-4:]) for f in source.rglob("smoke-*.npz") if int(f.stem[-4:]) >= FIRST)
    old = json.loads((page / "index.json").read_text()) if (page / "index.json").exists() else {"national": {}, "missing": {}, "through": f"{FIRST - 1}-12-31"}
    tables = {}                                            # {file: (ids, people, {layer: {year: numbers}})}
    files = [page / "counties.gz", *sorted((page / "tracts/2020").glob("*.gz"))]
    for f in files:
        if f.exists():
            ids, layers, more = unpack(f.read_bytes())
            tables[f] = ids, more.get("people"), {k: {first + i: v[:, i] for i in range(v.shape[1])} for k, (first, v) in layers.items()}
    people = pd.read_csv(Path(__file__).resolve().parents[2] / "places/model/tracts-2020.csv.gz", dtype={"tract": str}).set_index("tract").people
    national = {k: {FIRST + i: v for i, v in enumerate(vs)} for k, vs in old["national"].items()}
    missing, last = dict(old["missing"]), date.fromisoformat(old["through"])
    for year in found:
        z = np.load(next(source.rglob(f"smoke-{year}.npz")))
        counties, tracts, by_county, by_tract = [str(c) for c in z["counties"]], np.array(z["tracts"]), z["county"], z["tract"]
        end = through(str(z["first"]), by_county)
        days = (end - date(year, 1, 1)).days + 1
        by_county, by_tract = by_county[:, :days], by_tract[:, :days]
        last = max(last, end)
        write_gz(page / f"days/counties/{year}.gz", by_county.tobytes())
        sets = {page / "counties.gz": (counties, None, by_county)}
        for st in sorted({t[:2] for t in tracts}):
            mine = np.char.startswith(tracts, st)
            sets[page / f"tracts/2020/{st}.gz"] = [str(t) for t in tracts[mine]], [int(people.get(t, 0)) for t in tracts[mine]], by_tract[mine]
            write_gz(page / f"days/{st}/{year}.gz", by_tract[mine].tobytes())
        for f, (ids, n, codes) in sets.items():
            assert f not in tables or tables[f][0] == ids
            part = tables.setdefault(f, (ids, n, {k: {} for k in LAYERS}))[2]
            for k, test in LAYERS.items():
                part[k][year] = test(codes).sum(1)
        n = pd.read_csv(next(source.rglob(f"nation-{year}.csv"))).iloc[:days]
        for k in LAYERS:
            national.setdefault(k, {})[year] = round(float(n[k].sum()), 2)
        missing[str(year)] = [d for d in n.day[n["any"].isna()]]
        print(year, days, "days,", {k: national[k][year] for k in LAYERS}, "without a file:", missing[str(year)], flush=True)
    years = range(FIRST, last.year + 1)
    for f, (ids, n, layers) in tables.items():
        write_gz(f, pack(ids, {k: (FIRST, 1, np.stack([v[y] for y in years], 1)) for k, v in layers.items()}, **({"people": n} if n else {})))
    book = {"first": FIRST, "last": last.year, "through": last.isoformat(), "whole": last.year if (last.month, last.day) == (12, 31) else last.year - 1, "missing": {k: v for k, v in missing.items() if v}, "national": {k: [v[y] for y in years] for k, v in national.items()}}
    (page / "index.json").write_text(json.dumps(book, separators=(",", ":")))
    if downloads:
        share(page, Path(downloads), tables, book)


def share(page, out, tables, book):
    out.mkdir(parents=True, exist_ok=True)
    names = {r["fips"]: r["name"] for r in csv.DictReader(open(Path(__file__).resolve().parents[2] / "places/model/counties.csv", encoding="utf-8"))}
    years, sizes = range(book["first"], book["last"] + 1), {}
    know = ["A place counts as under smoke on a day when at least half of its people lived under a plume that NOAA's analysts drew from satellite pictures.", "The pictures show smoke anywhere above the ground. The air that people breathe can be clean under a plume, most of all under light smoke.",
            "Since 2021 the plumes on NOAA's maps are much larger, and light smoke covers many more places. That looks more like a change in how they are drawn than in the air. Medium and heavy smoke compare better over the years.", f"The last year is not over. It goes through {book['through']}." if not book["through"].endswith("12-31") else "Every year is complete.",
            f"NOAA has no file for {sum(map(len, book['missing'].values()))} of the days since {book['first']}. They count as days without smoke in the yearly numbers.", "Tract codes are those of the 2020 census. Counties are those of 2020, so Connecticut has its eight old counties."]
    sources = ["Smoke: Hazard Mapping System Fire and Smoke Product, NOAA National Environmental Satellite, Data, and Information Service.", "People: centers of population of the block groups, 2020 census, U.S. Census Bureau."]
    book_years = lambda code, place: [(code, f"The Census code of the {place}.", "text", ""), ("state", "The state, in two letters.", "text", "the 50 states and DC"), ("county", "The name of the county.", "text", ""), ("year", "The year.", "year", f"{book['first']} to {book['last']}"),
                                      ("smoke_days", "Days with medium or heavy smoke overhead.", "days", "0 to 366"), ("heavy_smoke_days", "Days with heavy smoke overhead. They are part of smoke_days.", "days", "0 to 366"), ("any_smoke_days", "Days with smoke of any density, light smoke included.", "days", "0 to 366")]
    for level, files in {"counties": [page / "counties.gz"], "tracts": [f for f in tables if f.parent.name == "2020"]}.items():
        code, parts = "fips" if level == "counties" else "tract", []
        for f in files:
            ids, _, layers = tables[f]
            parts.append(pd.DataFrame({code: np.repeat(ids, len(years)), "year": np.tile(list(years), len(ids)), **{name: np.stack([layers[k][y] for y in years], 1).ravel() for name, k in (("smoke_days", "medium"), ("heavy_smoke_days", "heavy"), ("any_smoke_days", "any"))}}))
        d = pd.concat(parts, ignore_index=True)
        d.insert(1, "state", d[code].str[:2].map(STATES))
        d.insert(2, "county", d[code].str[:5].map(names))
        name = f"smoke-days-{level}"
        sizes[name] = write_zip(out / f"{name}.zip", {f"{name}.csv": ("the data", d)} if level == "counties" else {f"{name}-{y}.csv": ("the data", g) for y, g in d.groupby("year")}, dictionary(book_years(code, "county" if level == "counties" else "census tract"), {"fips": "06067", "tract": "06067001101", "state": "CA", "county": "Sacramento County", "year": 2020, "smoke_days": 56, "heavy_smoke_days": 35, "any_smoke_days": 84} if level == "counties" else d[d[code].str.startswith("06067") & (d.year == 2020)].iloc[0].to_dict()),
                                title=f"Wildfire smoke days by U.S. {'county' if level == 'counties' else 'census tract'} and year, {book['first']} to {book['last']}", about=["How many days of each year a place was under wildfire smoke, as seen from satellites. One row is one place in one year."], know=know, sources=sources, path="smoke-days/", codes=[code])
        print(name, f"{len(d):,} rows, {sizes[name] / 1e6:.1f} MB")
    ids, parts = tables[page / "counties.gz"][0], []
    for y in years:
        v = np.frombuffer(gzip.decompress((page / f"days/counties/{y}.gz").read_bytes()), np.uint8).reshape(len(ids), -1)
        i, d = np.nonzero((v > 0) & (v < 4))
        parts.append(pd.DataFrame({"fips": np.array(ids)[i], "date": (np.datetime64(f"{y}-01-01") + d).astype(str), "smoke": v[i, d]}))
    d, name = pd.concat(parts, ignore_index=True), "smoke-days-daily"
    sizes[name] = write_zip(out / f"{name}.zip", {f"{name}-{y}.csv": ("the data", p) for y, p in zip(years, parts)}, dictionary([("fips", "The Census code of the county.", "text with 5 digits", ""), ("date", "The day.", "date, as year-month-day", f"{book['first']}-01-01 to {book['through']}"), ("smoke", "The densest smoke that at least half of the people of the county were under.", "class", "1 = light, 2 = medium, 3 = heavy")], {"fips": "06067", "date": "2020-09-10", "smoke": 3}),
                            title=f"Wildfire smoke by U.S. county and day, {book['first']} to {book['last']}", about=["Every county and day with wildfire smoke overhead, as seen from satellites. One row is one county on one day.", "A county and day that is not in the table had no smoke, or NOAA has no file for that day."], know=[*know[:3], f"NOAA has no file for these days: {', '.join(x for v in book['missing'].values() for x in v)}.", know[5]], sources=sources, path="smoke-days/", codes=["fips"])
    print(name, f"{len(d):,} rows, {sizes[name] / 1e6:.1f} MB")
    (page / "downloads.json").write_text(json.dumps(sizes))


if __name__ == "__main__":
    main(*sys.argv[1:4])
