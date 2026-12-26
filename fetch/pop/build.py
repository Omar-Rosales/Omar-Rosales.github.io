"""Reads NCI's county population estimates and writes them as small files for the rate and SIR calculators.

    python build.py            writes out/<group>/<state>.gz, out/index.json and out/summary.json

Source: U.S. county population data, 1990 to 2024, 19 age groups, from the SEER Program of the National Cancer Institute
(https://seer.cancer.gov/popdata/). A line of the source is 26 characters: year, state, state FIPS, county FIPS, registry,
race (1 White, 2 Black, 3 American Indian/Alaska Native, 4 Asian or Pacific Islander), origin (0 not Hispanic, 1 Hispanic),
sex (1 male, 2 female), age group (00 = under 1, 01 = 1 to 4, ... 18 = 85 and over) and the population.

Nothing is estimated here: the numbers are sums of the source's lines. Each file holds, for one state and one group,
counts[county][sex][age][year] as differences from the year before, written as variable-length whole numbers.
"""
import csv
import gzip
import hashlib
import io
import json
import urllib.request
from pathlib import Path

import numpy as np

AGENT = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
SEER = "https://seer.cancer.gov/popdata/"
FILES = [("yr1990_2024.19ages/us.1990_2024.19ages.adjusted.txt.gz", 19), ("yr1990_2024.20ages/us.1990_2024.20ages.adjusted.txt.gz", 20)]
CENSUS = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/counties/asrh/cc-est2024-alldata.csv"
OUT = Path(__file__).parent / "out"
GROUPS = ["all", "nhw", "nhb", "nhaian", "nhapi", "hisp"]
FIRST, LAST, AGES = 1990, 2024, 19
YEARS = LAST - FIRST + 1
summary = {"sources": {}}


def download(url, to):
    digest, size = hashlib.sha256(), 0
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=900) as answer, open(to, "wb") as f:
        while True:
            piece = answer.read(1 << 22)
            if not piece:
                break
            f.write(piece); digest.update(piece); size += len(piece)
    summary["sources"][url] = {"bytes": size, "sha256": digest.hexdigest()}
    return size


ages_in_file = None
for name, n in FILES:
    try:
        print(f"{name}: {download(SEER + name, '/tmp/pop.gz'):,} bytes")
        ages_in_file = n
        break
    except Exception as problem:
        print(f"{name}: {type(problem).__name__} {problem}")
if not ages_in_file:
    raise SystemExit("the population file could not be downloaded")

index_of = np.full(100000, -1, dtype=np.int64)        # county FIPS as a number -> its place
fips_list, abbr = [], {}
size = 3600 * YEARS * len(GROUPS) * 2 * AGES
total = np.zeros(size, dtype=np.int64)
lines = other_years = odd = 0
with gzip.open("/tmp/pop.gz", "rb") as f:
    first = f.read(64)
    width = first.index(b"\n") + 1
    print("characters in a line:", width, "first line:", first[:width - 1].decode())
    rest = first
    while True:
        block = rest + f.read(width * 2_000_000 - len(rest))
        rest = b""
        if not block:
            break
        usable = len(block) - len(block) % width
        block, rest = block[:usable], block[usable:]
        if not block:
            raise SystemExit("the file ends in the middle of a line")
        a = np.frombuffer(block, dtype=np.uint8).reshape(-1, width)
        d = a.astype(np.int64) - 48
        d[(d < 0) | (d > 9)] = 0

        def number(lo, hi):
            v = np.zeros(len(d), dtype=np.int64)
            for i in range(lo, hi):
                v = v * 10 + d[:, i]
            return v
        year, fips, race, origin, sex, age, pop = number(0, 4), number(6, 11), d[:, 13], d[:, 14], d[:, 15], number(16, 18), number(18, 26)
        lines += len(d)
        for code in np.unique(fips):
            if index_of[code] < 0:
                index_of[code] = len(fips_list)
                fips_list.append(int(code))
                row = a[np.argmax(fips == code)]
                abbr[f"{code:05d}"[:2]] = bytes(row[4:6]).decode()
        if ages_in_file == 20:
            age = np.minimum(age, 18)
        keep = (year >= FIRST) & (year <= LAST) & (sex >= 1) & (sex <= 2) & (age < AGES) & (race >= 1) & (race <= 4) & (origin <= 1)
        other_years += int(((year < FIRST) | (year > LAST)).sum())
        odd += int((~keep).sum())
        group = np.where(origin == 1, 5, race)                       # 1 to 4 not Hispanic by race, 5 Hispanic of any race
        base = ((index_of[fips] * YEARS + (year - FIRST)) * len(GROUPS)) * 2 * AGES + (sex - 1) * AGES + age
        for g in (np.zeros_like(group), group):                       # every line counts for "all" and for its own group
            flat = (base + g * 2 * AGES)[keep]
            total += np.bincount(flat, weights=pop[keep], minlength=size).astype(np.int64)
print(f"{lines:,} lines, {len(fips_list):,} counties, {odd:,} lines left out ({other_years:,} of them for other years)")
counts = total[:len(fips_list) * YEARS * len(GROUPS) * 2 * AGES].reshape(len(fips_list), YEARS, len(GROUPS), 2, AGES)
assert (counts[:, :, 0] == counts[:, :, 1:].sum(axis=2)).all(), "the groups do not add up to everyone"


def varints(values):
    """Whole numbers of either sign as bytes: zigzag, then seven bits at a time."""
    v = np.asarray(values, dtype=np.int64)
    z = ((v << 1) ^ (v >> 63)).astype(np.uint64)
    out = bytearray()
    for n in z.tolist():
        while n >= 0x80:
            out.append((n & 0x7F) | 0x80)
            n >>= 7
        out.append(n)
    return bytes(out)


order = np.argsort(fips_list)
codes = [f"{fips_list[i]:05d}" for i in order]
index = {"years": [FIRST, LAST], "ages": AGES, "groups": GROUPS, "order": "county, sex (male, female), age, year; each year as the difference from the year before",
         "states": {}, "bytes": {}}
for state in sorted({c[:2] for c in codes}):
    mine = [i for i in order if f"{fips_list[i]:05d}"[:2] == state]
    index["states"][state] = {"abbr": abbr.get(state, ""), "counties": [f"{fips_list[i]:05d}" for i in mine]}
    for g, group in enumerate(GROUPS):
        block = counts[mine][:, :, g].transpose(0, 2, 3, 1)           # county, sex, age, year
        steps = np.diff(block, axis=3, prepend=0)
        path = OUT / group / f"{state}.gz"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(gzip.compress(varints(steps.ravel()), 9, mtime=0))
        index["bytes"][group] = index["bytes"].get(group, 0) + path.stat().st_size
(OUT / "index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")

us = counts.sum(axis=(0, 3, 4))                                       # year, group
place = {c: i for i, c in zip(order, codes)}


def county(code, year):
    c = counts[place[code], year - FIRST]
    return {"all": int(c[0].sum()), "male": int(c[0, 0].sum()), "female": int(c[0, 1].sum()), "hisp": int(c[5].sum()), "by_age_all": c[0].sum(axis=0).tolist()}


summary.update({
    "lines": lines, "counties": len(codes), "left_out": odd, "ages_in_file": ages_in_file,
    "us_by_year": {str(FIRST + y): int(us[y, 0]) for y in range(YEARS)},
    "us_2020_by_group": {g: int(us[2020 - FIRST, i]) for i, g in enumerate(GROUPS)},
    "counties_by_year": {str(FIRST + y): int((counts[:, y, 0].sum(axis=(1, 2)) > 0).sum()) for y in range(YEARS)},
    "examples": {f"{c} {y}": county(c, y) for c in ("08031", "08001", "48201") for y in (1990, 2000, 2010, 2020, 2024) if c in place},
    "special_codes": [c for c in codes if c[2:] >= "900"][:80], "bytes": index["bytes"],
})

# ---- an independent check: the Census Bureau's own county estimates by age, sex and Hispanic origin, 2020 to 2024 ----
try:
    print(f"Census file: {download(CENSUS, '/tmp/census.csv'):,} bytes")
    same = {"all": 0, "hisp": 0}
    differ = {"all": 0, "hisp": 0}
    worst = {"all": [0, ""], "hisp": [0, ""]}
    missing, names, by_state = set(), {}, {}
    with open("/tmp/census.csv", encoding="latin-1", newline="") as f:
        for r in csv.DictReader(f):
            code, y, a = r["STATE"].zfill(2) + r["COUNTY"].zfill(3), int(r["YEAR"]), int(r["AGEGRP"])
            names[code] = r["CTYNAME"]
            if y < 2 or a == 0:                                       # 1 is the April 2020 base, age group 0 is the total
                continue
            year = 2018 + y                                           # 2 = July 2020 ... 6 = July 2024
            if code not in place:
                missing.add(code)
                continue
            c = counts[place[code], year - FIRST]
            ages = [0, 1] if a == 1 else [a]                          # the Census file has 0 to 4 as one group
            for group, g, fields in (("all", 0, ("TOT_MALE", "TOT_FEMALE")), ("hisp", 5, ("H_MALE", "H_FEMALE"))):
                for s, field in enumerate(fields):
                    ours, theirs = int(c[g, s, ages].sum()), int(r[field])
                    if ours == theirs:
                        same[group] += 1
                    else:
                        differ[group] += 1
                        by_state[code[:2]] = by_state.get(code[:2], 0) + 1
                        if abs(ours - theirs) > worst[group][0]:
                            worst[group] = [abs(ours - theirs), f"{code} {year} sex {s + 1} age group {a}: {ours} here, {theirs} at the Census Bureau"]
    summary["census_check"] = {"same": same, "differ": differ, "worst": worst, "counties_only_at_census": sorted(missing)[:40],
                               "counties_only_here": [c for c in codes if c not in names][:60], "differences_by_state": dict(sorted(by_state.items()))}
    (OUT / "names.json").write_text(json.dumps({c: names[c] for c in codes if c in names}, ensure_ascii=False, separators=(",", ":")) + "\n")
except Exception as problem:
    summary["census_check"] = f"not done: {type(problem).__name__} {problem}"
(OUT / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")
print(json.dumps({k: v for k, v in summary.items() if k != "sources"})[:6000])
print(f"{sum(f.stat().st_size for f in OUT.rglob('*') if f.is_file()):,} bytes in {sum(1 for f in OUT.rglob('*') if f.is_file())} files")
