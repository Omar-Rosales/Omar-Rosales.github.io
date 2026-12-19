"""Builds the index for one release of the survey: python build.py 2022 results

It writes one table for each kind of area, with the rank, the score and the seventeen measures behind them, and one file with
the weights and a few facts about the release.
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

import acs
import boundaries
import readi

# What the published index calls each measure, and what it is called in the tables here
NAMES = dict(zip(readi.MEASURES, [
    "median_income", "income_disparity", "poverty", "poverty_150", "no_diploma", "bachelors", "white_collar", "unemployment",
    "median_home_value", "median_rent", "median_mortgage", "home_ownership", "single_parents", "no_vehicle", "no_connection",
    "no_plumbing", "crowding"]))


def complete(year, level, t, tracts):
    """The measures, with the gaps filled from the neighbors, and what is left in the block groups from their tracts. The rest stays missing.

    The survey gave no unemployment for block groups before 2007 to 2011, and no internet in 2013 to 2017. There, all of them
    get the number of their tract.
    """
    empty = ~(t.people > 0)
    x = readi.measures(t)
    gaps = x[~empty].isna()
    near, outside = boundaries.neighbors(year, level, t.GEOID)
    facts = {"gaps": {NAMES[c]: int(n) for c, n in gaps.sum().items() if n}, "no_outline": len(outside), "neighbors": round(len(near[1]) / len(t), 2)}
    for c in x.columns[gaps.any()]:
        x[c] = readi.fill(x[c].where(~empty), near)
        if level == "block_group":
            x[c] = x[c].fillna(t.GEOID.str[:11].map(tracts[c]))
    d = pd.concat([t[["GEOID", "people"]], x], axis=1)[~empty].assign(filled=gaps.sum(axis=1))
    facts["left_out"] = d.loc[d.isna().any(axis=1), "GEOID"].tolist()
    return d.dropna().reset_index(drop=True), facts


def deciles(scores, states):
    """Tenths of each state's areas, from 1 for the least deprived to 10. States with fewer than 10 areas have none."""
    g = scores.groupby(states)
    n = g.transform("size")
    return (10 * (g.rank(method="first") - 1) // n + 1).where(n >= 10).astype("Int64")


def index(d):
    """The index twice: among the 50 states and D.C., and among them and Puerto Rico."""
    x, pr = d[readi.MEASURES], d.GEOID.str[:2] == "72"
    score, rank, weights = readi.score(x[~pr], d.people[~pr])
    score2, rank2, weights2 = readi.score(x, d.people)
    out = pd.DataFrame({"GEOID": d.GEOID, "population": d.people.astype(int), "readi_rank": rank.astype("Int64"),
                        "readi_score": score.round(4), "readi_state_decile": deciles(score, d.GEOID[~pr].str[:2]),
                        "readi_rank_with_pr": rank2, "readi_score_with_pr": score2.round(4), "filled": d.filled.astype(int)})
    out.loc[pr, "readi_state_decile"] = deciles(score2[pr], d.GEOID[pr].str[:2])
    return pd.concat([out, x.round(3).rename(columns=NAMES)], axis=1), weights, weights2


def build(year, folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    began = time.time()
    tables, facts, tracts = acs.release(year), {"year": year, "areas": {}}, None
    print(year, {k: len(v) for k, v in tables.items()}, f"{time.time() - began:.0f} s", flush=True)
    for level, t in tables.items():
        d, f = complete(year, level, t, tracts)
        if level == "tract":
            tracts = d.set_index("GEOID")
        table, w, w2 = index(d)
        table.to_csv(folder / f"{level}-{year}.csv.gz", index=False)
        facts["areas"][level] = f | {"all": len(t), "empty": int((~(t.people > 0)).sum()), "ranked": len(table),
                                     "loadings": w.loading.round(5).to_dict(), "weights": w.weight.round(5).to_dict(),
                                     "loadings_with_pr": w2.loading.round(5).to_dict(), "weights_with_pr": w2.weight.round(5).to_dict()}
        print(year, level, {k: v for k, v in facts["areas"][level].items() if "ings" not in k and "weights" not in k}, f"{time.time() - began:.0f} s", flush=True)
    (folder / f"facts-{year}.json").write_text(json.dumps(facts))


if __name__ == "__main__":
    build(int(sys.argv[1]), sys.argv[2])
