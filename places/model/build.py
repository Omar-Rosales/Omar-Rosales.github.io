"""Makes the small files that all tools about places share: python build.py <folder with the pairs of tracts>

counties.gz            the 3,143 counties of 2020 with their names and people
zips.gz                every ZIP code area of 2020 and the tract where most of its people live
to-2020-from-YEAR.gz   for every tract of 2000 or 2010, the tract of 2020 where most of its people live now
The pairs come from blocks.py, which adds up the census blocks.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from pack import write_gz  # noqa: E402

INDEX = HERE.parents[1] / "deprivation-index" / "data"


def main(source):
    source, data = Path(source), HERE.parent / "data"
    read = lambda name, codes: pd.read_csv(source / name, dtype=dict.fromkeys(codes, str))
    pairs = read("pairs-2010-2020.csv.gz", ["tract_2010", "tract_2020"])
    now = {"p20": "people_2020", "p10": "people_2010"}
    pairs = pairs.rename(columns=now)
    people = pairs.groupby("tract_2020").people_2020.sum().round().astype(int)
    people = people[people > 0]
    people.rename("people").rename_axis("tract").to_csv(HERE / "tracts-2020.csv.gz", compression={"method": "gzip", "mtime": 0})
    c = json.loads(gzip.decompress((INDEX / "counties.gz").read_bytes()))
    names, by_county = dict(zip(c["ids"], c["names"])), people.groupby(people.index.str[:5]).sum()
    write_gz(data / "counties.gz", {"ids": list(by_county.index), "names": [names[f] for f in by_county.index], "people": by_county.tolist()})
    pd.DataFrame({"fips": by_county.index, "name": [names[f] for f in by_county.index], "people": by_county.to_numpy()}).to_csv(HERE / "counties.csv", index=False)
    print(f"{len(people):,} tracts and {len(by_county):,} counties with {people.sum():,} people")
    z = read("pairs-zip-2020.csv.gz", ["zip", "tract"]).sort_values(["zip", "people"], ascending=[True, False]).drop_duplicates("zip")
    write_gz(data / "zips.gz", {"zip": np.diff(z.zip.astype(int), prepend=0).tolist(), "tract": z.tract.tolist()})
    print(f"{len(z):,} ZIP codes, the main tract holds {z.of_zip.median():.0%} of the people of the typical one")
    list_of = lambda census: gzip.decompress((INDEX / f"areas/tract-{census}.gz").read_bytes()).decode().split("\n")
    place = {t: i for i, t in enumerate(list_of(2020))}
    for census in (2000, 2010):
        f = source / f"pairs-{census}-2020.csv.gz"
        if not f.exists():
            print("no pairs for", census)
            continue
        d = (read(f.name, [f"tract_{census}", "tract_2020"]).rename(columns=now).sort_values([f"tract_{census}", f"people_{census}", "people_2020"], ascending=[True, False, False]).drop_duplicates(f"tract_{census}").set_index(f"tract_{census}").tract_2020)
        out = [place.get(d.get(t), -1) for t in list_of(census)]
        write_gz(data / f"to-2020-from-{census}.gz", out)
        print(census, f"{len(out):,} tracts, {sum(i < 0 for i in out)} without a place in 2020")


if __name__ == "__main__":
    main(sys.argv[1])
