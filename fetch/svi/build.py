"""Reads every edition of the CDC/ATSDR Social Vulnerability Index and writes its percentile ranks as small files.

    python build.py            writes out/counties.gz, out/tracts/<census>/<state>.gz and out/summary.json

Source: https://www.atsdr.cdc.gov/place-health/php/svi/svi-data-documentation-download.html. The ranks are kept as CDC gives them,
times 10,000 as whole numbers. CDC's -999 for "not calculated" becomes empty.
"""
import csv
import gzip
import hashlib
import io
import json
import urllib.request
from pathlib import Path

AGENT = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
BASE = "https://svi.cdc.gov/Documents/Data"
OUT = Path(__file__).parent / "out"
EDITIONS = {2000: "2000", 2010: "2010", 2014: "2010", 2016: "2010", 2018: "2010", 2020: "2020", 2022: "2020"}     # edition -> census of its tracts
THEMES = ["RPL_THEMES", "RPL_THEME1", "RPL_THEME2", "RPL_THEME3", "RPL_THEME4"]
sources, summary = {}, {"editions": {}}


def read(url, year):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=600) as answer:
        body = answer.read()
    sources[url] = {"bytes": len(body), "sha256": hashlib.sha256(body).hexdigest()}
    rows = csv.reader(io.StringIO(body.decode("latin-1").lstrip("ï»¿")))
    names = [{h.strip().upper().replace("R_PL_", "RPL_")} for h in next(rows)]
    if year == 2000:                                   # the files of 2000 have a second line with the names that later editions use
        for i, h in enumerate(next(rows)[:len(names)]):
            names[i].add(h.strip().upper())
    return names, rows


def at(names, *wanted):
    for w in wanted:
        for i, n in enumerate(names):
            if w in n:
                return i
    raise KeyError(f"no column {wanted} among {[sorted(n) for n in names][:200]}")


def ranks(url, year, digits):
    names, rows = read(url, year)
    k = at(names, "FIPS") if digits == 11 else at(names, "FIPS", "STCOFIPS", "STCNTY")
    places = [at(names, t) for t in THEMES]
    people = at(names, "E_TOTPOP", "TOTPOP")
    out = {}
    for r in rows:
        code = "".join(ch for ch in r[k] if ch.isdigit()).zfill(digits)
        if len(code) != digits:
            continue
        values = []
        for i in places:
            try:
                v = float(r[i])
            except ValueError:
                v = -999
            values.append(None if v < 0 or v > 1 else round(v * 10000))
        try:
            n = round(float(r[people]))
        except ValueError:
            n = None
        out[code] = values + [n if n is not None and n >= 0 else None]
    return out


def save(name, data):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(json.dumps(data, separators=(",", ":")).encode(), 9, mtime=0))


counties, tracts = {}, {"2000": {}, "2010": {}, "2020": {}}
for year, census in EDITIONS.items():
    t = ranks(f"{BASE}/{year}/csv/states/SVI_{year}_US.csv", year, 11)
    c = ranks(f"{BASE}/{year}/csv/states_counties/SVI_{year}_US_county.csv", year, 5)
    counties[year], tracts[census][year] = c, t
    ranked = [v[0] for v in t.values() if v[0] is not None]
    summary["editions"][year] = {"tracts": len(t), "tracts_ranked": len(ranked), "counties": len(c), "counties_ranked": sum(1 for v in c.values() if v[0] is not None),
                                 "mean_rank": round(sum(ranked) / len(ranked) / 10000, 4), "top": sum(1 for v in ranked if v == 10000), "bottom": sum(1 for v in ranked if v == 0),
                                 "denver_county": c.get("08031"), "tract_08031001701": t.get("08031001701") or t.get("08031001700")}
    print(year, summary["editions"][year])
ids = sorted(set().union(*counties.values()))
save("counties.gz", {"ids": ids, **{str(y): [c.get(i) for i in ids] for y, c in counties.items()}})
for census, editions in tracts.items():
    codes = sorted(set().union(*editions.values()))
    for state in sorted({c[:2] for c in codes}):
        mine = [c for c in codes if c[:2] == state]
        save(f"tracts/{census}/{state}.gz", {"ids": mine, **{str(y): [t.get(i) for i in mine] for y, t in editions.items()}})
summary["sources"] = sources
(OUT / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")
print(f"{sum(f.stat().st_size for f in OUT.rglob('*') if f.is_file()):,} bytes in {sum(1 for f in OUT.rglob('*') if f.is_file())} files")
