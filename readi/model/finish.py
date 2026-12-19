"""Puts the releases together: python finish.py results

It writes the small files that the page reads, and checks how well each release agrees with the one before it.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import readi
from build import NAMES

PAGE = Path(__file__).resolve().parent.parent
NONE, EMPTY = 255, 254                  # not in this release, and without an index because nobody lives there


def census(year):
    """Which census drew the tracts and block groups of a release."""
    return 2000 if year == 2009 else 2010 if year < 2020 else 2020


def save(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(raw, 9, mtime=0))


def pack(d, areas, rank, score, decile=None):
    """One byte for the rank, one for the tenth of the state and two for the score, in the order of the list of areas."""
    d = d.set_index("GEOID").reindex(areas)
    small = lambda x: np.where(x.isna(), np.where(d.population.isna(), NONE, EMPTY), x.astype(float).fillna(0)).astype(np.uint8).tobytes()
    return small(d[rank]) + (small(d[decile]) if decile else b"") + (d[score].astype(float).fillna(0) * 1000).round().clip(-32767, 32767).astype("<i2").to_numpy().tobytes()


def main(results):
    tables = {}
    for f in sorted(Path(results).rglob("*.csv.gz")):
        level, year = f.name.removesuffix(".csv.gz").rsplit("-", 1)
        tables.setdefault(level, {})[int(year)] = pd.read_csv(f, dtype={"GEOID": str})
    facts = {y: json.loads(next(Path(results).rglob(f"facts-{y}.json")).read_text()) for y in tables["tract"]}
    index = {"releases": sorted(facts), "levels": {level: sorted(t) for level, t in tables.items()},
             "areas": {y: {level: {k: a[k] for k in ("all", "empty", "ranked")} | {"gaps": a["gaps"], "left_out": len(a["left_out"])}
                           for level, a in f["areas"].items()} for y, f in facts.items()},
             "weights": {y: {level: [a["loadings"], a["weights"]] for level, a in f["areas"].items()} for y, f in facts.items()}}
    (PAGE / "data").mkdir(exist_ok=True)
    (PAGE / "data/index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
    for level, years in tables.items():
        for c in sorted({census(y) for y in years}):
            mine = [y for y in sorted(years) if census(y) == c]
            areas = sorted(set().union(*(years[y].GEOID for y in mine)))
            save(PAGE / f"data/areas/{level}-{c}.gz", "\n".join(areas).encode())
            for y in mine:
                save(PAGE / f"data/ranks/{level}-{y}.gz", pack(years[y], areas, "readi_rank", "readi_score", "readi_state_decile"))
                save(PAGE / f"data/ranks/{level}-{y}-pr.gz", pack(years[y], areas, "readi_rank_with_pr", "readi_score_with_pr"))
    # What lies behind the rank of each county
    rows = pd.concat([t.assign(year=y) for y, t in tables["county"].items()])
    for st, part in rows.groupby(rows.GEOID.str[:2]):
        save(PAGE / f"data/counties/{st}.gz", json.dumps({g: {int(r.year): [None if pd.isna(v) else round(float(v), 3) for v in r[2:-1]] for r in p.itertuples()}
                                                          for g, p in part.groupby("GEOID")}, separators=(",", ":")).encode())
    print("columns for the counties:", list(rows.columns[1:-1]))
    print("\nHow far the ranks of the same areas moved from one release to the next")
    for level, years in tables.items():
        ys = sorted(years)
        for a, b in zip(ys, ys[1:]):
            m = years[a].merge(years[b], on="GEOID", suffixes=("", "_2")).dropna(subset=["readi_rank", "readi_rank_2"])
            off = (m.readi_rank - m.readi_rank_2).abs()
            print(f"{level} {a} to {b}: {len(years[a]):,} and {len(years[b]):,}, the same {len(m):,}; r {m.readi_score.corr(m.readi_score_2):.4f}, "
                  f"typical move {off.median():.0f}, more than 10 points {100 * (off > 10).mean():.1f}%, more than 25 {100 * (off > 25).mean():.2f}%")
    print("\nHow closely each measure follows deprivation (loadings), by release")
    for level in tables:
        print(pd.DataFrame({y: facts[y]["areas"][level]["loadings"] for y in sorted(tables[level])}).loc[readi.MEASURES].rename(index=NAMES).round(2).to_string())
    print("\nGaps filled from the neighbors, by release")
    print(pd.DataFrame({(level, y): facts[y]["areas"][level]["gaps"] for level in tables for y in sorted(tables[level])}).fillna(0).astype(int).T.to_string())
    print("\nAverages of the measures, by release (tracts)")
    print(pd.DataFrame({y: t[list(NAMES.values())].mean() for y, t in sorted(tables["tract"].items())}).round(2).to_string())


if __name__ == "__main__":
    main(sys.argv[1])
