"""Estimated agricultural pesticide use in every county of the lower 48 states, 1992 to 2019, for the pesticide use finder.

    python build.py <folder for the downloads from USGS> <folder for the page> [<folder for the files to offer>]

The numbers are the county estimates of the Pesticide National Synthesis Project of the U.S. Geological Survey (EPest-low and
EPest-high, in kilograms of active ingredient). They are in the public domain. This script changes no amount. It puts the 28
years into one table, gives every county its code of 2020, writes the names in lower case, joins six pesticides that the tables
list under two names (names.tsv), adds the land area of the county, and writes the small files that the page reads. It also compares the sums of the counties with the state tables that USGS publishes separately.
"""
import json
import os
import re
import subprocess
import sys
import time
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "places"))
from core import COUNTIES  # noqa: E402  counties that changed, each with the county of 2020 that holds the same people
from pack import write_gz  # noqa: E402
from share import dictionary, write_zip  # noqa: E402

FIRST, LAST = 1992, 2019
PRELIMINARY = [2018, 2019]          # USGS calls these two years preliminary and has announced final estimates for 2018 to 2022
YEARLY = "https://water.usgs.gov/nawqa/pnsp/usage/maps/county-level/PesticideUseEstimates/EPest.county.estimates.{}.txt"       # 1992 to 2012
ITEMS = {"2013-2017": "5e95c12282ce172707f2524e", "2018": "6081a706d34e8564d686618e"}      # data releases on ScienceBase
DOIS = {"2019": "https://doi.org/10.5066/P9EDTHQL"}
STATE_TABLES = "6081ae7cd34e8564d6866222"       # use by state and crop group, 1992 to 2019: the sums of the same estimates, for the check
LAND = "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2020_Gazetteer/2020_Gaz_counties_national.zip"
AGENT = "omar-rosales.github.io pesticide use finder"
TOP = 8                             # how many pesticides the page lists for a county and year
SAME = 0xFFFFFFFF                   # in the files of the page: the low estimate equals the high one
TRIAL = bool(os.environ.get("PESTICIDE_TRIAL"))     # a trial with made-up files that already lie in the folder
STATES = {"01": "AL", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY",
          "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC",
          "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY"}


def get(url, to, least=200):
    """Downloads a file once, and tries again when the server is busy"""
    to, least = Path(to), 1 if TRIAL else least
    if to.exists() and to.stat().st_size >= least:
        return to
    for k in range(6):
        subprocess.run(["curl", "-sSL", "--fail", "--retry", "4", "--retry-delay", "8", "-A", AGENT, "-o", str(to), url])
        if to.exists() and to.stat().st_size >= least:
            return to
        time.sleep(15 * (k + 1))
    raise SystemExit(f"could not get {url}")


def release(item, folder, wanted):
    """The files of a data release on ScienceBase whose names fit: [(name, path)]"""
    folder = Path(folder)
    listing = json.loads(get(f"https://www.sciencebase.gov/catalog/item/{item}?format=json", folder / f"item-{item}.json").read_text())
    files = [f for f in listing.get("files", []) if wanted(f["name"])]
    print("   ", item, listing.get("title", "")[:110], "|", [(f["name"], f.get("size")) for f in listing.get("files", [])], flush=True)
    return [(f["name"], get(f["url"], folder / f["name"], 1000)) for f in files]


def item_of(doi):
    """The ScienceBase item that a DOI of USGS leads to"""
    if TRIAL:
        return doi.rsplit("/", 1)[-1].lower().ljust(24, "0")
    out = subprocess.run(["curl", "-sIL", "-A", AGENT, doi], capture_output=True, text=True).stdout
    found = re.findall(r"sciencebase\.gov/catalog/item/([0-9a-f]{24})", out)
    if not found:
        raise SystemExit(f"{doi} does not lead to ScienceBase: {out[-400:]}")
    return found[-1]


def table(path):
    """One table of USGS: compound, year, county and the two estimates, whatever the exact titles of the columns are"""
    d = pd.read_csv(path, sep="\t", dtype=str, encoding="latin-1", keep_default_na=False)
    d.columns = [c.strip().upper() for c in d.columns]
    pick = lambda *words: next(c for c in d.columns if all(w in c for w in words))
    out = pd.DataFrame({"name": d[pick("COMPOUND")].str.strip(), "year": d[pick("YEAR")].str.strip().astype(int),
                        "fips": d[pick("STATE", "FIPS")].str.strip().str.zfill(2) + d[pick("COUNTY", "FIPS")].str.strip().str.zfill(3),
                        "low": pd.to_numeric(d[pick("LOW")].str.strip().replace("", np.nan), errors="coerce"), "high": pd.to_numeric(d[pick("HIGH")].str.strip().replace("", np.nan), errors="coerce")})
    print(f"    {Path(path).name}: columns {list(d.columns)}, {len(out):,} rows, years {sorted(out.year.unique())}, {out.name.nunique()} compounds, low empty {int(out.low.isna().sum()):,}, high empty {int(out.high.isna().sum()):,}", flush=True)
    return out


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def cap(name):
    """A name at the start of a line: glyphosate becomes Glyphosate, and 2,4-D stays as it is"""
    return re.sub(r"[A-Za-z]", lambda m: m.group(0).upper(), name, count=1)


def readable():
    """names.tsv: every name as USGS writes it, in capitals, with the way this site writes it. Two names of one pesticide lead to one name.

    Five pairs differ only in spelling and never have an amount in the same year. The sixth, IBA and indolyl-butyric acid, is one ingredient,
    and the state tables of USGS have it under IBA alone."""
    lines = (Path(__file__).parent / "names.tsv").read_text(encoding="utf-8").splitlines()[1:]
    return dict(line.split("\t") for line in lines if line.strip())


def main(work, page, downloads=None):
    work, page, began = Path(work), Path(page), time.time()
    work.mkdir(parents=True, exist_ok=True)
    # ---- 1. the tables of USGS ----
    parts = [table(get(YEARLY.format(y), work / f"EPest.county.estimates.{y}.txt", 100000)) for y in range(FIRST, 2013)]
    items = {**ITEMS, **{k: item_of(v) for k, v in DOIS.items()}}
    for label, item in items.items():
        for name, path in release(item, work, lambda n: n.lower().endswith(".txt") and "epest" in n.lower() and "version" not in n.lower()):
            parts.append(table(path))
    d = pd.concat(parts, ignore_index=True)
    assert set(d.year.unique()) == set(range(FIRST, LAST + 1)), sorted(d.year.unique())
    d = d[d.high.notna() | d.low.notna()]
    read = len(d)
    print(f"all years: {len(d):,} rows; high empty {int(d.high.isna().sum()):,}; low empty {int(d.low.isna().sum()):,}; low above high {int((d.low > d.high * 1.0001).sum()):,}; below zero {int(((d.low < 0) | (d.high < 0)).sum())}", flush=True)
    above = d[d.low > d.high * 1.0001]
    if len(above):       # how the tables look where the low estimate is the larger one, and where only the low one is given
        ratio = (above.low / above.high.where(above.high > 0)).dropna()
        print("   low above high: by year", above.groupby("year").size().to_dict(), "| high is 0 in", int((above.high <= 0).sum()), "| ratio low/high elsewhere: median %.3f, 90%% of rows below %.3f, 99%% below %.3f | share of all kilograms in these rows %.2f%%" % (
            *(ratio.quantile(q) if len(ratio) else float("nan") for q in (.5, .9, .99)), above.high.sum() / d.high.sum() * 100), flush=True)
        print("   by state:", above.assign(st=above.fips.str[:2]).groupby("st").size().sort_values(ascending=False).head(8).to_dict(), "| examples:", above.sample(min(6, len(above)), random_state=1)[["name", "year", "fips", "low", "high"]].values.tolist(), flush=True)
    only = d[d.high.isna()]
    if len(only):
        print("   only a low estimate: by year", only.groupby("year").size().to_dict(), "| examples:", only.head(5)[["name", "year", "fips", "low"]].values.tolist(), flush=True)
    d["high"] = d.high.fillna(d.low)           # a row with a low estimate only keeps it as its high one
    d["low"] = d.low.fillna(0)                 # an empty low estimate: the low method took a district without reports of the pesticide as no use

    # ---- 2. the counties of 2020, and their land ----
    mine = json.loads(__import__("gzip").decompress((ROOT / "places/data/counties.gz").read_bytes()))
    names = dict(zip(mine["ids"], mine["names"]))
    counties = [f for f in mine["ids"] if f[:2] in STATES]
    d["fips"] = d.fips.replace(COUNTIES)
    odd = d[~d.fips.isin(set(counties))]
    print(f"codes that are not counties of 2020 in the lower 48 states: {odd.fips.nunique()} codes, {len(odd):,} rows, {odd.high.sum():,.0f} kg of {d.high.sum():,.0f}:", odd.groupby('fips').high.sum().round().astype(int).sort_values(ascending=False).head(12).to_dict(), flush=True)
    d = d[d.fips.isin(set(counties))]
    with zipfile.ZipFile(get(LAND, work / "counties-2020.zip", 10000)) as z:
        g = pd.read_csv(z.open(z.namelist()[0]), sep="\t", dtype=str, encoding="latin-1")
    g.columns = [c.strip() for c in g.columns]
    land = (g.set_index("GEOID").ALAND.astype(float) / 1e6).reindex(counties)
    assert land.notna().all() and (land > 0).all(), land[land.isna()].index.tolist()

    # ---- 3. one name for each pesticide ----
    # USGS writes the names in capitals. names.tsv has each of them as people write it. A name that the table does not know yet stays as USGS writes it.
    table_of_names = readable()
    d["usgs"] = d.name.str.upper().str.replace(r"\s+", " ", regex=True)
    d["name"] = d.usgs.map(table_of_names).fillna(d.usgs)
    unknown = sorted(set(d.usgs[~d.usgs.isin(table_of_names)]))
    spelled = d.groupby("name").usgs.unique().map(sorted)
    joined = spelled[spelled.map(len) > 1]
    twice = d[d.name.isin(joined.index)].groupby(["name", "year", "fips"]).usgs.nunique()
    print("pesticides:", d.name.nunique(), "| names that names.tsv does not have:", unknown[:20], "| spellings joined:", joined.to_dict(), "| rows where both spellings have a number:", int((twice > 1).sum()), flush=True)
    d = d.groupby(["name", "year", "fips"], as_index=False)[["low", "high"]].sum()
    d["low"], d["high"] = d.low.round(1), d.high.round(1)
    zero = int(((d.high <= 0) & (d.low <= 0)).sum())
    print(f"rows where both estimates are 0: {zero:,}; rows with a low estimate and a high estimate of 0: {int(((d.high <= 0) & (d.low > 0)).sum()):,}", flush=True)
    d = d[(d.high > 0) | (d.low > 0)]                # a row whose amounts are both zero says nothing
    spelled = spelled.to_dict()
    order = sorted(d.name.unique(), key=str.casefold)
    ids = {}
    for n in order:
        s = slug(n) or "x"
        while s in ids.values():
            s += "-2"
        ids[n] = s
    years = list(range(FIRST, LAST + 1))
    n_by_year = d.groupby("year").name.nunique()
    print("pesticides by year:", n_by_year.to_dict(), flush=True)

    # ---- 4. the files of the page ----
    at, col = {f: i for i, f in enumerate(counties)}, {y: i for i, y in enumerate(years)}
    listing, tenths = [], lambda v: np.rint(np.asarray(v) * 10).astype(np.uint64)
    assert d.high.max() * 10 < SAME - 1, d.high.max()
    d["c"], d["y"], d["density"] = d.fips.map(at), d.year.map(col), d.high / d.fips.map(land).to_numpy()
    groups = dict(tuple(d.groupby("name")))
    for name in order:
        rows = groups[name]
        used = np.unique(rows.c.to_numpy())
        where = {c: i for i, c in enumerate(used)}
        high, low = np.zeros((len(used), len(years)), np.uint64), np.zeros((len(used), len(years)), np.uint64)
        r = rows.c.map(where).to_numpy()
        high[r, rows.y.to_numpy()], low[r, rows.y.to_numpy()] = tenths(rows.high), tenths(rows.low)
        low[low == high] = SAME
        estimated = rows.groupby("y").high.sum().reindex(range(len(years)))
        total_low = rows.groupby("y").low.sum().reindex(range(len(years)))
        head = {"id": ids[name], "name": name, "first": FIRST, "count": len(years), "ids": " ".join(counties[c] for c in used), "years": "".join("0" if pd.isna(v) else "1" for v in estimated),
                "high": [None if pd.isna(v) else round(float(v), 1) for v in estimated], "low": [None if pd.isna(v) else round(float(v), 1) for v in total_low]}
        write_gz(page / f"compounds/{ids[name]}.gz", json.dumps(head, separators=(",", ":")).encode() + b"\n" + high.astype("<u4").tobytes() + low.astype("<u4").tobytes())
        last = max(y for y, flag in zip(years, head["years"]) if flag == "1")
        with_use = rows.density[rows.density > 0]
        listing.append({"id": ids[name], "name": name, "years": head["years"], "kg": round(head["high"][col[last]]), "counties": int(len(used)), "top": round(float(np.quantile(with_use, .99)) if len(with_use) else 0, 4),
                        **({"sum": 1} if " & " in name else {}), "usgs": spelled[name]})
    write_gz(page / "land.gz", {"ids": counties, "km2": [round(float(v), 1) for v in land]})
    # the pesticides with the most use in every county and year. An entry such as "metolachlor & metolachlor-S" repeats the amounts of its two parts, so it is left out here.
    place = {n: i for i, n in enumerate(order)}
    d["p"] = d.name.map(place)
    best = d[~d.name.str.contains(" & ", regex=False) & (d.high > 0)].sort_values(["c", "y", "high", "p"], ascending=[True, True, False, True]).groupby(["c", "y"]).head(TOP)
    best = best.assign(k=best.groupby(["c", "y"]).cumcount())
    who, much = np.full((len(counties), len(years), TOP), 65535, np.uint16), np.zeros((len(counties), len(years), TOP), np.uint64)
    who[best.c.to_numpy(), best.y.to_numpy(), best.k.to_numpy()], much[best.c.to_numpy(), best.y.to_numpy(), best.k.to_numpy()] = best.p.to_numpy(), tenths(best.high)
    for st in sorted(STATES):
        rows = [i for i, f in enumerate(counties) if f[:2] == st]
        head = {"start": st, "ids": " ".join(counties[i][2:] for i in rows), "first": FIRST, "count": len(years), "k": TOP}
        write_gz(page / f"top/{st}.gz", json.dumps(head, separators=(",", ":")).encode() + b"\n" + who[rows].astype("<u2").tobytes() + much[rows].astype("<u4").tobytes())

    # ---- 5. the check: the counties of a state, summed, against the state tables that USGS publishes ----
    checks = compare(d, work)
    above = int((d.low > d.high).sum())
    larger = d[(d.low > d.high) & (d.high > 0)]
    excess = int(round(float((larger.low / larger.high).median() - 1) * 100)) if len(larger) else 0       # in half of these rows, the low estimate is larger by this many percent or less
    book = {"first": FIRST, "last": LAST, "preliminary": PRELIMINARY, "k": TOP, "counties": len(counties), "read": int(read), "zero": zero, "rows": int(len(d)), "low_above": above, "low_above_share": round(above / len(d) * 100, 2), "low_above_median": excess, "joined": int(sum(len(p["usgs"]) > 1 for p in listing)),
            "pesticides": [{k: v for k, v in p.items() if k != "usgs"} for p in listing], "by_year": [int(n_by_year[y]) for y in years], "checks": checks}
    page.mkdir(parents=True, exist_ok=True)
    (page / "index.json").write_text(json.dumps(book, separators=(",", ":"), ensure_ascii=False))
    size = lambda p: round(sum(f.stat().st_size for f in Path(p).rglob("*") if f.is_file()) / 1e6, 2)
    print(f"{len(d):,} rows, {len(order)} pesticides, {len(counties)} counties; page {size(page)} MB (compounds {size(page / 'compounds')}, top {size(page / 'top')}); {time.time() - began:.0f} s", flush=True)
    print("checks", json.dumps(checks), flush=True)
    if downloads:
        share(Path(downloads), d, names, land, listing, years, page)


def compare(d, work):
    out = {}
    try:
        files = release(STATE_TABLES, work, lambda n: n.lower().endswith(".txt") and "version" not in n.lower())
    except SystemExit as e:
        print("the state tables could not be read:", e)
        return out
    mine = d.assign(state=d.fips.str[:2]).groupby(["name", "year", "state"])[["low", "high"]].sum()
    for name, path in files:
        kind = "low" if "low" in name.lower() else "high" if "high" in name.lower() else None
        if not kind:
            continue
        t = pd.read_csv(path, sep="\t", dtype=str, encoding="latin-1", keep_default_na=False)
        t.columns = [c.strip().upper() for c in t.columns]
        pick = lambda *words: next(c for c in t.columns if all(w in c for w in words))
        known = [pick("COMPOUND"), pick("YEAR"), pick("STATE", "FIPS")]
        crops = [c for c in t.columns if c not in known and c not in ("STATE", "UNITS") and pd.to_numeric(t[c].replace("", np.nan), errors="coerce").notna().any()]
        total = t[crops].apply(lambda c: pd.to_numeric(c.replace("", np.nan), errors="coerce")).sum(axis=1)
        theirs = pd.DataFrame({"name": t[known[0]].str.strip(), "year": t[known[1]].str.strip().astype(int), "state": t[known[2]].str.strip().str.zfill(2), "theirs": total})
        # The state tables write two names without the hyphen or the space of the county tables
        names = {**readable(), "DIALLATE": "di-allate", "METHYLIODIDE": "methyl iodide"}
        theirs["name"] = theirs.name.str.upper().str.replace(r"\s+", " ", regex=True).map(lambda n: names.get(n, n))
        strange = sorted(set(theirs.name) - set(d.name.unique()))
        # They also have the two sums of an ingredient and its isomer for every year, and the county tables only since 2013. Those years cannot be compared.
        began = d[d.name.str.contains(" & ", regex=False)].groupby("name").year.min().to_dict()
        early = theirs.name.isin(began) & (theirs.year < theirs.name.map(began).fillna(0))
        print(f"    state totals of the sums that the county tables do not have yet: {int((early & (theirs.theirs > 0)).sum()):,}", flush=True)
        theirs = theirs[theirs.name.isin(set(d.name.unique())) & (theirs.theirs > 0) & ~early].groupby(["name", "year", "state"]).theirs.sum()
        own = mine[kind][mine[kind] > 0].rename("mine")
        j = pd.concat([own, theirs], axis=1)
        both = j.dropna()
        gap = (both.mine - both.theirs).abs()
        rel = gap / both[["mine", "theirs"]].max(axis=1)
        close = (gap <= 1) | (rel <= .001)
        here, there = j[j.theirs.isna()], j[j.mine.isna()]
        print(f"    {name}: columns {list(t.columns)}; {len(both):,} state totals in both, only here {len(here):,} ({here.mine.sum():,.0f} kg), only there {len(there):,} ({there.theirs.sum():,.0f} kg); within 1 kg or 0.1%: {float(close.mean() * 100):.2f}%; "
              f"within 1%: {float(((gap <= 1) | (rel <= .01)).mean() * 100):.2f}%; within 5%: {float(((gap <= 1) | (rel <= .05)).mean() * 100):.2f}%; kilograms in the totals that are close: {both.theirs[close].sum() / both.theirs.sum() * 100:.2f}%; sum here {both.mine.sum():,.0f}, there {both.theirs.sum():,.0f}; "
              f"names of the state tables without county numbers: {len(strange)} {strange[:8]}", flush=True)
        year_of = lambda frame: frame.groupby(level="year").size().to_dict()
        print("      not close, by year:", year_of(both[~close]), "| only there, by year:", year_of(there), "| only here, by year:", year_of(here), flush=True)
        print("      only there, largest:", [(i, round(v)) for i, v in there.theirs.sort_values(ascending=False).head(6).items()], "| only here, largest:", [(i, round(v)) for i, v in here.mine.sort_values(ascending=False).head(6).items()], flush=True)
        worst = both.assign(gap=gap).sort_values("gap", ascending=False).head(6)
        print("      largest gaps:", [(i, round(r.mine), round(r.theirs)) for i, r in worst.iterrows()], flush=True)
        out[kind] = {"rows": int(len(both)), "close": round(float(close.mean() * 100), 2), "within1": round(float(((gap <= 1) | (rel <= .01)).mean() * 100), 2), "sum_here": round(float(both.mine.sum())), "sum_there": round(float(both.theirs.sum())),
                     "gap": round(float(abs(both.mine.sum() / both.theirs.sum() - 1) * 100), 4), "first": int(both.index.get_level_values("year").min()), "last": int(both.index.get_level_values("year").max()),
                     "only_here": int(len(here)), "only_there": int(len(there)), "kg_only_here": round(float(here.mine.sum())), "kg_only_there": round(float(there.theirs.sum()))}
    return out


def share(out, d, names, land, listing, years, page):
    out.mkdir(parents=True, exist_ok=True)
    sizes, estimated = {}, {p["name"]: p["years"] for p in listing}
    t = pd.DataFrame({"fips": d.fips, "state": d.fips.str[:2].map(STATES), "county": d.fips.map(names), "year": d.year, "pesticide": d.name.map({p["name"]: cap(p["name"]) for p in listing}), "low_kg": d.low, "high_kg": d.high,
                      "land_km2": d.fips.map(land).round(1).to_numpy(), "high_kg_per_km2": (d.high / d.fips.map(land).to_numpy()).round(4)}).sort_values(["year", "fips", "pesticide"])
    know = ["One row is one pesticide in one county in one year. The amounts are kilograms of active ingredient applied to crops, as estimated by the U.S. Geological Survey (EPest).",
            "The two estimates differ where the farms of a crop district were surveyed and none of them reported the pesticide on a crop. The low estimate takes that as no use. The high estimate takes it as missing and uses the rates of neighboring districts.",
            "The amounts are exactly those that USGS published. In about 1 of every 80 rows the low estimate is larger than the high one, usually by a small amount, and those rows are kept as they are.",
            "The names are written in lower case here, and six pesticides that the tables list under two names are joined under one name. pesticides.csv lists every name as USGS writes it.",
            "Two entries, metolachlor & metolachlor-S and dimethenamid & dimethenamid-P, repeat the amounts of their two parts from 2013 on. Do not add them to the parts.",
            "A county without a row had no estimated use of that pesticide in that year. A pesticide without any row in a year was not estimated in that year, which is different from no use. The file pesticides.csv lists the years of every pesticide.",
            "From 2015 on, seed treatments are not included, so pesticides that are mostly applied to seed drop in that year without a real change in use.",
            "The years 2018 and 2019 are preliminary, and 2019 has fewer pesticides than the years before it.",
            "The amounts cover crops only. Use on lawns, in homes, on roadsides and in forests is not included.",
            "Counties have their codes of 2020. A county that was merged into another one is counted with it. In California the two estimates are equal, because they come from the use reports of the state.",
            "USGS made the estimates for regions and watersheds and warns that they become less reliable at smaller scales. A single county in a single year is an approximation.",
            "high_kg_per_km2 divides the high estimate by the land area of the county in 2020, which the page uses to compare counties of different size."]
    sources = ["Pesticide use: Pesticide National Synthesis Project, U.S. Geological Survey. County estimates for 1992 to 2012 (Stone, 2013; Baker and Stone, 2015), for 2013 to 2017 (Wieben, 2019, https://doi.org/10.5066/P9F2SRYH), and preliminary estimates for 2018 (https://doi.org/10.5066/P920L09S) and 2019 (https://doi.org/10.5066/P9EDTHQL). Public domain.",
               "Land area: 2020 Gazetteer files, U.S. Census Bureau."]
    also = ["Thelin GP, Stone WW. Estimation of annual agricultural pesticide use for counties of the conterminous United States, 1992-2009. U.S. Geological Survey Scientific Investigations Report 2013-5009. https://pubs.usgs.gov/sir/2013/5009/",
            "Wieben CM. Estimated annual agricultural pesticide use for counties of the conterminous United States, 2013-17 (ver. 2.0, May 2020). U.S. Geological Survey data release. https://doi.org/10.5066/P9F2SRYH"]
    rows = [("fips", "The code of the county (FIPS), as of 2020.", "text with 5 digits", "the lower 48 states and DC"), ("state", "The state, in two letters.", "text", ""), ("county", "The name of the county in 2020.", "text", ""), ("year", "The year.", "year", f"{years[0]} to {years[-1]}"),
            ("pesticide", "The name of the active ingredient. USGS writes the names in capitals, and pesticides.csv has them that way.", "text", f"{len(listing)} names"), ("low_kg", "The low estimate of the amount applied to crops in the county (EPest-low).", "kilograms of active ingredient", "0 or more"),
            ("high_kg", "The high estimate (EPest-high).", "kilograms of active ingredient", "0 or more"), ("land_km2", "The land area of the county in 2020.", "square kilometers", ""), ("high_kg_per_km2", "The high estimate divided by the land area.", "kilograms per square kilometer", "")]
    plist = pd.DataFrame([{"pesticide": cap(p["name"]), "usgs_names": "; ".join(p["usgs"]), "first_year": years[p["years"].index("1")], "last_year": years[len(p["years"]) - 1 - p["years"][::-1].index("1")], "years_with_estimates": p["years"].count("1"),
                           "years_without_estimates": " ".join(str(y) for y, flag in zip(years, p["years"]) if flag == "0"), "counties_ever": p["counties"], "high_kg_in_last_year": p["kg"], "sum_of_two_others": "yes" if p.get("sum") else ""} for p in listing])
    example = t[(t.fips == "08123") & (t.year == 2017) & (t.pesticide == "Glyphosate")]
    example = (example if len(example) else t.head(1)).iloc[0].to_dict()
    for a, b in ((1992, 2001), (2002, 2011), (2012, 2019)):
        part = t[(t.year >= a) & (t.year <= b)]
        name = f"pesticide-use-{a}-{b}"
        files = {**{f"{name[:-10]}-{y}.csv": ("the data, one file for each year", part[part.year == y]) for y in range(a, b + 1)}, "pesticides.csv": ("every pesticide with the years that have estimates", plist)}
        how = ["Excel: choose Data, then From Text/CSV, and set fips to Text. Otherwise the codes lose a zero at the start.", 'Python, all years: pd.concat(pd.read_csv(f, dtype={"fips": str}) for f in sorted(glob.glob("pesticide-use-[12]*.csv")))',
               'R, all years: readr::read_csv(Sys.glob("pesticide-use-[12]*.csv"), col_types = readr::cols(fips = "c"))']
        sizes[name] = write_zip(out / f"{name}.zip", files, dictionary(rows, example), title=f"Estimated agricultural pesticide use by U.S. county, {a} to {b}",
                                about=[f"The amount of every pesticide applied to crops in every county of the lower 48 states, in each year from {a} to {b}, from the estimates of the U.S. Geological Survey."],
                                know=know, sources=sources, path="pesticide-use/", codes=["fips"], also=also, how=how)
        print(name, f"{len(part):,} rows, {sizes[name] / 1e6:.1f} MB", flush=True)
    (page / "downloads.json").write_text(json.dumps(sizes))


if __name__ == "__main__":
    main(*sys.argv[1:4])
