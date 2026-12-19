"""Makes the files of the census tract converter: python build.py <folder with the pairs of tracts> <folder for the page> [<folder for the downloads>]

A pair is an old tract and a new one that share people. pairs.py works them out from census blocks. For every pair there are the
people of the old census and those of the new one who lived in the land that both tracts share.
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "places"))
from pack import write_gz  # noqa: E402
from share import dictionary, write_zip  # noqa: E402

PAIRS = [(2000, 2010), (2010, 2020), (2000, 2020)]
SMALL = .001                  # parts with less than 0.1% of the people of both tracts are noise from blocks that were cut
STATES = {"01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY"}


def read(source, a, b):
    """The pairs with the share of the old tract (forward) and of the new tract (back) that each one holds"""
    d = pd.read_csv(Path(source) / f"pairs-{a}-{b}.csv.gz", dtype={f"tract_{a}": str, f"tract_{b}": str})
    d = d.set_axis(["old", "new", "then", "now", *d.columns[4:]], axis=1)[["old", "new", "then", "now"]]
    d[["then", "now"]] = d[["then", "now"]].round(1)
    d = d[(d.then > 0) | (d.now > 0)].copy()

    def shares(d):
        for mine, other, key, name in (("then", "now", "old", "forward"), ("now", "then", "new", "back")):
            total, rest = d.groupby(key)[mine].transform("sum"), d.groupby(key)[other].transform("sum")
            d[name] = np.where(total > 0, d[mine] / total.where(total > 0), d[other] / rest.where(rest > 0))
        return d

    before = d.then.sum(), d.now.sum()
    d = shares(d)
    d = shares(d[(d.forward >= SMALL) | (d.back >= SMALL)].copy())
    print(a, b, f"{len(d):,} pairs, {before[0] - d.then.sum():,.0f} and {before[1] - d.now.sum():,.0f} people in pieces that are left out")
    return d


def kinds(d):
    """What happened to every new tract: the same, part of a split, merged or redrawn"""
    d = d[d.back >= .01]
    g = d.groupby("new")
    n, whole = g.size(), g.forward.min() >= .99
    return pd.Series(np.select([(n == 1) & whole, n == 1, whole], ["same", "split", "merged"], "redrawn"), n.index)


def main(source, page, downloads=None):
    page, book = Path(page), {}
    data = {}
    for a, b in PAIRS:
        if not (Path(source) / f"pairs-{a}-{b}.csv.gz").exists():
            print("no pairs for", a, b)
            continue
        d = data[a, b] = read(source, a, b)
        for st, g in d.groupby(d.old.str[:2]):
            g = g.sort_values(["old", "new"])
            olds, news = sorted(g.old.unique()), sorted(g.new.unique())
            i, j = np.searchsorted(olds, g.old), np.searchsorted(news, g.new)
            write_gz(page / f"{a}-{b}/{st}.gz", {"old": " ".join(c[2:] for c in olds), "new": " ".join(c[2:] for c in news), "i": np.diff(i, prepend=0).tolist(), "j": np.diff(j, prepend=0).tolist(), "then": g.then.round(1).tolist(), "now": g.now.round(1).tolist()})
        k, people = kinds(d), d.groupby("new").now.sum()
        book[f"{a}-{b}"] = {"old": int(d.old.nunique()), "new": int(d.new.nunique()), "kinds": {x: [int((k == x).sum()), round(float(people[k.index[k == x]].sum() / people.sum()), 4)] for x in ("same", "split", "merged", "redrawn")}}
        print(book[f"{a}-{b}"], f"{sum(f.stat().st_size for f in (page / f'{a}-{b}').glob('*.gz')) / 1e6:.2f} MB")
    (page / "index.json").write_text(json.dumps(book, separators=(",", ":")))
    if downloads:
        share(Path(downloads), data, page)


def share(out, data, page):
    out.mkdir(parents=True, exist_ok=True)
    names = {r["fips"]: r["name"] for r in csv.DictReader(open(ROOT / "places/model/counties.csv", encoding="utf-8"))}
    sizes = {}
    for (a, b), d in data.items():
        o, n = f"tract_{a}", f"tract_{b}"
        t = pd.DataFrame({o: d.old, n: d.new, "state": d.new.str[:2].map(STATES), "county": d.new.str[:5].map(names), f"people_{a}": d.then.round(1), f"people_{b}": d.now.round(1), f"share_of_{a}": d.forward.round(6), f"share_of_{b}": d.back.round(6), "change": d.new.map(kinds(d))}).sort_values([o, n])
        rows = [(o, f"The code of the old census tract, from the {a} census.", "text with 11 digits", ""), (n, f"The code of the new census tract, from the {b} census.", "text with 11 digits", ""), ("state", "The state, in two letters.", "text", "the 50 states and DC"), ("county", "The name of the county of the new tract, as of 2020.", "text", ""),
                (f"people_{a}", f"People counted in {a} who lived in the land that both tracts share.", "people, estimated", "0 or more"), (f"people_{b}", f"People counted in {b} who lived in the land that both tracts share.", "people, estimated", "0 or more"),
                (f"share_of_{a}", f"The part of the people of the old tract who lived there. Multiply a count of the old tract by it to move the count to the new one.", "share", "0 to 1, adding up to 1 for each old tract"), (f"share_of_{b}", f"The part of the people of the new tract who lived there. Multiply a count of the new tract by it to move the count back to the old one.", "share", "0 to 1, adding up to 1 for each new tract"),
                ("change", "What happened to the new tract.", "word", "same, split (it is one part of an old tract), merged (it is made of whole old tracts) or redrawn")]
        name = f"tracts-{a}-{b}"
        example = t[t[n].str.startswith("08031")].iloc[0].to_dict()
        sizes[name] = write_zip(out / f"{name}.zip", {f"{name}.csv": ("the data", t)}, dictionary(rows, example), title=f"How the U.S. census tracts of {a} and {b} fit together", about=[f"Every census tract of {a} with the tracts of {b} that its land became part of, and how many people lived in each piece. One row is one piece."],
                                know=["The pieces were worked out from census blocks, the smallest areas of the census. Where a block was cut in two, its people were divided in proportion to the people of the other census, or to the land where nobody lived.",
                                      "To move counts from old tracts to new ones, join by the old tract, multiply each count by the share of the old tract, and add up by the new tract.",
                                      "To move rates, percentages or averages, take the mean over the pieces with the number of people as the weight.",
                                      "Pieces with less than 0.1% of the people of both tracts are left out. Tracts where nobody lived in either census are not in the table.",
                                      "Connecticut has its eight old counties in the codes of all three censuses. Tables of the American Community Survey since 2022 use the codes of its nine planning regions."],
                                sources=["People by census block: redistricting files of the 2000, 2010 and 2020 censuses, U.S. Census Bureau.", "How blocks fit together: block relationship files of 2010 and 2020, U.S. Census Bureau."], path="tract-converter/", codes=[o, n])
        print(name, f"{len(t):,} rows, {sizes[name] / 1e6:.1f} MB")
    (page / "downloads.json").write_text(json.dumps(sizes))


if __name__ == "__main__":
    main(*sys.argv[1:4])
