"""How the census tracts of 2000, 2010 and 2020 fit together, worked out from blocks, and how well that moves other numbers.

python pairs.py <folder with blocks-*.npz> <folder for the results>

People of an old block go to the new blocks that share land with it, in proportion to the people who live there in the newer
census (or to the land, where nobody does). That is done for every block, and then added up by tract.
The test moves the Hispanic and the Black population of 2010 from the tracts of 2010 to those of 2020 with nothing but the
tract numbers, and compares the result with the count from the blocks.
"""
import io
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import requests

sys.path.insert(0, str(Path(__file__).parent))
from blocks import BASE, STATES, unzip, web  # noqa: E402
from blocks import get as get_now  # noqa: E402


def get(url):
    try:
        return get_now(url, 2)
    except requests.RequestException:
        # The website keeps a copy of its answers, and for a few files that copy is an error page. This asks for a fresh one.
        answer = web.get(url, params={"fresh": int(time.time())}, timeout=600)
        if answer.ok and answer.content.startswith(b"PK"):
            return answer.content
        raise                         # what does not come now is asked for again after the other states


kept = {}


def relation(st, name, a, b, **how):
    d = pd.read_csv(io.BytesIO(unzip(kept.pop(BASE + name), ".txt")), dtype=str, encoding="utf-8-sig", skipinitialspace=True, **how)
    d.columns = [c.strip().upper() for c in d.columns]
    code = lambda y: d[f"STATE_{y}"].str.zfill(2) + d[f"COUNTY_{y}"].str.zfill(3) + d[f"TRACT_{y}"].str.strip().str.ljust(6, "0") + d[f"BLK_{y}"].str.zfill(4)
    return pd.DataFrame({"a": code(a), "b": code(b), "land": d.AREALAND_INT.astype(float) + 1e-3}).groupby(["a", "b"], as_index=False).sum()


def share(r, frm, to, people):
    """What part of the people of every block in column frm lives in its part of the block in column to"""
    there = r[to].map(people).fillna(0) * r.land / r.groupby(to).land.transform("sum")
    total = there.groupby(r[frm]).transform("sum")
    return np.where(total > 0, there / total.where(total > 0), r.land / r.groupby(frm).land.transform("sum"))


def groups(st):
    """Hispanic and Black (alone) people of every block of 2010"""
    ab, name = STATES[st]
    raw = get(f"{BASE}census_2010/01-Redistricting_File--PL_94-171/{name}/{ab.lower()}2010.pl.zip")
    lines = [x for x in unzip(raw, "geo2010.pl").decode("latin-1").splitlines() if x[8:11] == "750"]
    geo = pd.DataFrame({"n": [int(x[18:25]) for x in lines], "block": [x[27:32] + x[54:60] + x[61:65] for x in lines]})
    d = pd.read_csv(io.BytesIO(unzip(raw, "000012010.pl")), header=None, usecols=[4, 5, 8, 77], names=range(149), low_memory=False)
    d.columns = ["n", "people", "black", "hispanic"]
    return geo.merge(d, on="n").set_index("block")[["people", "black", "hispanic"]]


def main(blocks, folder):
    folder, began = Path(folder), time.time()
    folder.mkdir(parents=True, exist_ok=True)
    people = {}
    for c in (2000, 2010, 2020):
        z = np.load(Path(blocks) / f"blocks-{c}.npz")
        people[c] = pd.Series(z["people"].astype(float), index=pd.Series(z["block"]).astype(str).str.zfill(15).to_numpy())
    out, tests = {"2000-2010": [], "2010-2020": [], "2000-2020": []}, []
    queue, rounds = list(STATES), {}
    while queue:
        st = queue.pop(0)
        ab = STATES[st][0]
        try:
            files = [(BASE + f"geo/docs/maps-data/data/rel/t00t10/TAB2000_TAB2010_ST_{st}_v2.zip"), (BASE + f"geo/docs/maps-data/data/rel2020/t10t20/TAB2010_TAB2020_ST{st}.zip")]
            for url in files:
                kept[url] = kept.get(url) or get(url)
            g = groups(st)
        except Exception as error:
            rounds[st] = rounds.get(st, 0) + 1
            print(ab, "comes later,", str(error)[:80], flush=True)
            if rounds[st] > 6:
                print(ab, "is left out", flush=True)
                continue
            queue.append(st)
            time.sleep(60)
            continue
        n = {c: p[p.index.str.startswith(st)] for c, p in people.items()}
        r1 = relation(st, f"geo/docs/maps-data/data/rel/t00t10/TAB2000_TAB2010_ST_{st}_v2.zip", 2000, 2010)
        r2 = relation(st, f"geo/docs/maps-data/data/rel2020/t10t20/TAB2010_TAB2020_ST{st}.zip", 2010, 2020, sep="|")
        for r, a, b in ((r1, 2000, 2010), (r2, 2010, 2020)):
            r["ab"], r["ba"] = share(r, "a", "b", n[b]), share(r, "b", "a", n[a])
            r["pa"], r["pb"] = r.a.map(n[a]).fillna(0) * r.ab, r.b.map(n[b]).fillna(0) * r.ba
            q = r.assign(ta=r.a.str[:11], tb=r.b.str[:11])
            out[f"{a}-{b}"].append(q.groupby(["ta", "tb"], as_index=False)[["pa", "pb", "land"]].sum())
        both = r1[["a", "b", "ab", "ba"]].merge(r2[["a", "b", "ab", "ba"]], left_on="b", right_on="a", suffixes=("1", "2"))
        both["pa"], both["pb"] = both.a1.map(n[2000]).fillna(0) * both.ab1 * both.ab2, both.b2.map(n[2020]).fillna(0) * both.ba2 * both.ba1
        both["ta"], both["tb"] = both.a1.str[:11], both.b2.str[:11]
        out["2000-2020"].append(both.groupby(["ta", "tb"], as_index=False)[["pa", "pb"]].sum())
        print(ab, {k: f"{len(v[-1]):,} pairs, {v[-1].pa.sum():,.0f} and {v[-1].pb.sum():,.0f} people" for k, v in out.items()}, {c: f"{p.sum():,.0f}" for c, p in n.items()}, f"{time.time() - began:.0f} s", flush=True)
        # The test
        q = out["2010-2020"][-1]
        q = q.assign(by_people=q.pa / q.groupby("ta").pa.transform("sum"), by_land=q.land / q.groupby("ta").land.transform("sum"))
        for what in ("people", "hispanic", "black"):
            true = (r2.a.map(g[what]).fillna(0) * r2.ab).groupby(r2.b.str[:11]).sum()
            old = g[what].groupby(g.index.str[:11]).sum()
            t = pd.DataFrame({"true": true, **{k: (q.ta.map(old).fillna(0) * q[k].fillna(0)).groupby(q.tb).sum() for k in ("by_people", "by_land")}}).fillna(0)
            changed = q[(q.by_people > 1e-9) & (q.by_people < 1 - 1e-9)].tb.unique()
            tests.append(t.assign(what=what, changed=t.index.isin(changed)).reset_index(names="tract"))
    for k, parts in out.items():
        d = pd.concat(parts, ignore_index=True)
        d = d[(d.pa > 0) | (d.pb > 0)].rename(columns={"ta": f"tract_{k[:4]}", "tb": f"tract_{k[5:]}", "pa": f"people_{k[:4]}", "pb": f"people_{k[5:]}"})
        d.round(3).to_csv(folder / f"pairs-{k}.csv.gz", index=False)
        print(k, f"{len(d):,} pairs with people", {c: f"{d[c].sum():,.0f}" for c in d.columns if c.startswith("people")})
    t = pd.concat(tests, ignore_index=True)
    for (what, changed), g in [*t.groupby(["what", "changed"]), *(((w, "all"), g) for w, g in t.groupby("what"))]:
        for k in ("by_people", "by_land"):
            e = (g[k] - g.true).abs()
            big = g.true >= 50
            print(what, "tracts that changed" if changed is True else "tracts that did not" if changed is False else "all tracts", k, f"{len(g):,} tracts, {e.sum() / g.true.sum():.2%} of the people in the wrong tract, median error {(e[big] / g.true[big]).median():.2%}, within 5% {(e[big] / g.true[big] <= .05).mean():.1%}, within 10% {(e[big] / g.true[big] <= .1).mean():.1%}")
    t.round(2).to_csv(folder / "test.csv.gz", index=False)
    print(f"done after {time.time() - began:.0f} s")


if __name__ == "__main__":
    main(*sys.argv[1:3])
