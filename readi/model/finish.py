"""Puts the releases together: python finish.py results [downloads]

It writes the small files that the page reads and, in the second folder, the files that people download. It also checks how
well each release agrees with the one before it.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import downloads
import readi
from build import NAMES

PAGE = Path(__file__).resolve().parent.parent
NONE, EMPTY = 255, 254                  # not in this release, and without an index because nobody lives there
# Places that got another code and kept their borders. The page shows them under the new one in every release. The files for
# merging and the downloads keep the code that the Census Bureau used at the time.
COUNTIES = {"46113": "46102", "02270": "02158"}
TRACTS = {"04019002701": "04019002704", "04019002903": "04019002906", "04019410501": "04019004118", "04019410502": "04019004121", "04019410503": "04019004125",
          "04019470400": "04019005200", "04019470500": "04019005300", "06037930401": "06037137000", "36053940101": "36053030101", "36053940102": "36053030102",
          "36053940103": "36053030103", "36053940200": "36053030200", "36053940300": "36053030300", "36053940401": "36053030401", "36053940403": "36053030403",
          "36053940600": "36053030600", "36053940700": "36053030402", "36065940000": "36065024800", "36065940100": "36065024700", "36065940200": "36065024900"}


def today(codes):
    """The newest code of every county or tract"""
    return codes.map(lambda g: TRACTS.get(g) or COUNTIES.get(g[:5], g[:5]) + g[5:])


def census(year):
    """Which census drew the tracts and block groups of a release."""
    return 2000 if year == 2009 else 2010 if year < 2020 else 2020


def save(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(raw if isinstance(raw, bytes) else json.dumps(raw, separators=(",", ":")).encode(), 9, mtime=0))


def groups(d, where):
    """The quartile, quintile and decile in one number from 0 to 79: the twentieth, from 0 to 19, plus 20 for each of the three
    that a small state does not have."""
    quartile, quintile, decile = (d[f"readi_{where}_{g}"].astype(float).to_numpy() for g in ("quartile", "quintile", "decile"))
    lost = np.isnan(quartile).astype(int) + np.isnan(quintile) + np.isnan(decile)
    return d[f"{where}_20"].astype(float).to_numpy() + 20 * lost


def pack(d, areas):
    """One byte each for the rank and the groups in the country and for the rank and the groups in the state, and two for the
    score, in the order of the list of areas."""
    d = d.set_index("GEOID").reindex(areas)
    none = np.where(d.population.isna(), NONE, EMPTY)
    small = lambda x: np.where(np.isnan(x), none, np.nan_to_num(x)).astype(np.uint8).tobytes()
    return (small(d.readi_us_rank.astype(float).to_numpy()) + small(groups(d, "us")) + small(d.readi_state_rank.astype(float).to_numpy()) + small(groups(d, "state"))
            + (d.readi_score.astype(float).fillna(0) * 1000).round().clip(-32767, 32767).astype("<i2").to_numpy().tobytes())


def for_merging(tables):
    """Every area of the country in one file, for the part of the page that adds the index to somebody's list."""
    for level, years in tables.items():
        for c in sorted({census(y) for y in years}):
            mine = [y for y in sorted(years) if census(y) == c]
            areas = sorted(set().union(*(years[y].GEOID for y in mine)))
            save(PAGE / f"data/areas/{level}-{c}.gz", "\n".join(areas).encode())
            for y in mine:
                save(PAGE / f"data/ranks/{level}-{y}.gz", pack(years[y], areas))


def for_the_map(tracts):
    """The tracts of one state in every release. Each number holds the rank and the twentieth in the country and in the state:
    (us x 303 + state), where both are the rank x 3, plus 1, plus how far the twentieth is from the one that the rank suggests."""
    def both(t, where):
        rank, part = t[f"readi_{where}_rank"].astype(int), t[f"{where}_20"].astype(int)
        off = part - (rank // 5).clip(upper=19)
        assert off.abs().max() <= 1
        return rank * 3 + 1 + off
    states = {}
    for y, t in tracts.items():
        t = t.assign(GEOID=today(t.GEOID), v=both(t, "us") * 303 + both(t, "state"))
        for st, part in t.groupby(t.GEOID.str[:2]):
            states.setdefault(st, {}).setdefault(census(y), {})[y] = dict(zip(part.GEOID.str[2:], part.v))
    for st, parts in states.items():
        out = {}
        for c, years in parts.items():
            ids = sorted(set().union(*years.values()))
            out[c] = {"ids": " ".join(ids)} | {y: [v.get(i, -1) for i in ids] for y, v in years.items()}
        save(PAGE / f"data/states/{st}.gz", out)


def for_the_counties(counties, facts):
    """What lies behind the rank of each county, and where it stands on each measure from 0 (least deprived) to 100."""
    book, typical, every, names, people = {}, {}, {}, json.loads((PAGE / "data/names.json").read_text()), {}
    for y, t in counties.items():
        t = t.assign(GEOID=today(t.GEOID))
        x = t[list(NAMES.values())]
        sign = np.sign([facts[y]["areas"]["county"]["loadings"][m] for m in readi.MEASURES])
        stands = ((x * sign).rank(pct=True) * 100).round().astype(int)
        typical[y] = [round(float(v), 3) for v in x.median()]
        every[y] = dict(zip(t.GEOID, t.readi_us_rank.astype(int).tolist()))
        people |= dict(zip(t.GEOID, t.population.tolist()))
        inside = [None if pd.isna(r) else int(r) for r in t.readi_state_rank]
        for g, n, rank, values, where, state in zip(t.GEOID, t.population, t.readi_us_rank, x.to_numpy(), stands.to_numpy(), inside):
            book.setdefault(g[:2], {}).setdefault(g, {})[y] = [int(n), int(rank), [float(f"{v:.4g}") if abs(v) < 1000 else round(float(v)) for v in values], where.tolist(), state]
    for st, part in book.items():
        save(PAGE / f"data/counties/{st}.gz", part)
    ids = sorted(people)
    save(PAGE / "data/counties.gz", {"ids": ids, "names": [names[i] for i in ids], "people": [people[i] for i in ids],
                                     "ranks": {y: [v.get(i, -1) for i in ids] for y, v in every.items()}})
    return typical


def checks(tables, facts):
    print("\nPlaces with another code: people and rank before and after")
    for level, names in (("county", COUNTIES), ("tract", TRACTS | {"46113940500": "46102940500", "02270000100": "02158000100"})):
        for a, b in names.items():
            rows = {y: t[t.GEOID.isin([a, b])] for y, t in tables[level].items()}
            rows = {y: (r.GEOID.iloc[0] == b, int(r.population.iloc[0]), int(r.readi_us_rank.iloc[0])) for y, r in rows.items() if len(r)}
            old, new = [y for y, r in rows.items() if not r[0]], [y for y, r in rows.items() if r[0]]
            if old and new:
                print(f"{a} until {max(old)}: {rows[max(old)][1:]}, {b} from {min(new)}: {rows[min(new)][1:]}")
    print("\nHow far the ranks of the same areas moved from one release to the next")
    for level, years in tables.items():
        ys = sorted(years)
        for a, b in zip(ys, ys[1:]):
            m = years[a].merge(years[b], on="GEOID", suffixes=("", "_2"))
            off = (m.readi_us_rank - m.readi_us_rank_2).abs()
            print(f"{level} {a} to {b}: {len(years[a]):,} and {len(years[b]):,}, the same {len(m):,}; r {m.readi_score.corr(m.readi_score_2):.4f}, "
                  f"typical move {off.median():.0f}, more than 10 points {100 * (off > 10).mean():.1f}%, more than 25 {100 * (off > 25).mean():.2f}%")
    print("\nHow closely each measure follows deprivation (loadings), by release")
    for level in tables:
        print(pd.DataFrame({y: facts[y]["areas"][level]["loadings"] for y in sorted(tables[level])}).loc[readi.MEASURES].rename(index=NAMES).round(2).to_string())
    print("\nGaps filled from the neighbors, by release")
    print(pd.DataFrame({(level, y): facts[y]["areas"][level]["gaps"] for level in tables for y in sorted(tables[level])}).fillna(0).astype(int).T.to_string())
    print("\nAverages of the measures, by release (tracts)")
    print(pd.DataFrame({y: t[list(NAMES.values())].mean() for y, t in sorted(tables["tract"].items())}).round(2).to_string())


def with_puerto_rico(t, level, year):
    """How much the ranks would change if Puerto Rico were ranked as well"""
    off = (t.readi_rank - t.readi_rank_with_pr)[t.readi_rank.notna()].abs()
    print(f"{level} {year}: {100 * (off > 0).mean():.1f}% of the ranks would be another one with Puerto Rico, by {off.max():.0f} at most")


def main(results):
    tables = {}
    print("With and without Puerto Rico")
    for f in sorted(Path(results).rglob("*.csv.gz")):
        level, year = f.name.removesuffix(".csv.gz").rsplit("-", 1)
        t = pd.read_csv(f, dtype={"GEOID": str})
        if int(year) in (2015, 2022):
            with_puerto_rico(t, level, year)
        t = t[t.readi_rank.notna()].reset_index(drop=True)                                              # Puerto Rico is not ranked
        t = t.join(readi.ranks(t.readi_score, t.GEOID.str[:2]))
        assert (t.readi_us_rank == t.readi_rank).all()
        tables.setdefault(level, {})[int(year)] = t.drop(columns=["readi_rank", "readi_rank_with_pr", "readi_score_with_pr"])
    facts = {y: json.loads(next(Path(results).rglob(f"facts-{y}.json")).read_text()) for y in sorted(tables["tract"])}
    for_merging(tables)
    for_the_map(tables["tract"])
    typical = for_the_counties(tables["county"], facts)
    index = {"releases": sorted(facts), "levels": {level: sorted(t) for level, t in tables.items()}, "measures": list(NAMES.values()), "typical": typical,
             "areas": {y: {level: {"ranked": len(tables[level][y]), "gaps": a["gaps"]} for level, a in f["areas"].items()} for y, f in facts.items()},
             "census": {y: census(y) for y in facts}, "weights": {y: {level: [list(a["loadings"].values()), list(a["weights"].values())] for level, a in f["areas"].items()} for y, f in facts.items()}}
    (PAGE / "data/index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
    checks(tables, facts)
    if len(sys.argv) > 2:
        downloads.main(tables, facts, sys.argv[2])


if __name__ == "__main__":
    main(sys.argv[1])
