"""First step for the heat by census tract: which 1 km squares stand for each tract. It only has to run once.

Every census block with people is tied to the square around its middle. A tract is then the average of its squares, and
each square counts as much as the people of the tract who live in it.

    python squares.py folder        writes folder/heat-tracts-squares.npz
"""
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import pyproj
from scipy import ndimage

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "model"), str(HERE.parents[2] / "places" / "model")]
from blocks import STATES, blocks  # noqa: E402
from daymet import COLS, HIGH, LEFT, PROJECTION, ROWS, TOP, WIDE, OpenCopy  # noqa: E402
from places import both_grids  # noqa: E402

NOT_HERE = {"02", "15"}              # Alaska and Hawaii: the humidity that the tool uses does not cover them
REACH = 20                           # a block on the shore takes the closest square with data, up to this many km away


def square_of(lat, lon):
    x, y = pyproj.Transformer.from_crs("EPSG:4326", PROJECTION, always_xy=True).transform(lon, lat)
    return np.rint((TOP - y) / 1000).astype(int), np.rint((x - LEFT) / 1000).astype(int)


def land(row, col):
    """Where Daymet has data, in every piece of the grid that holds one of these squares"""
    copy, has, tiles = OpenCopy(), np.zeros((ROWS, COLS), bool), sorted({(i, j) for i, j in zip(row // HIGH, col // WIDE)})
    tiles = sorted({(i + a, j + b) for i, j in tiles for a in (-1, 0, 1) for b in (-1, 0, 1)} & {(i, j) for i in range(-(-ROWS // HIGH)) for j in range(-(-COLS // WIDE))})

    def one(tile):
        i, j = tile
        day = np.isfinite(copy.piece("tmax", 2019, i, j, 190, 1)[0])
        part = has[i * HIGH:(i + 1) * HIGH, j * WIDE:(j + 1) * WIDE]
        part[:] = day[:part.shape[0], :part.shape[1]]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(one, tiles))
    print(len(tiles), "pieces of the grid,", f"{has.sum():,} squares with data", flush=True)
    return has


def main(folder):
    folder, began, parts = Path(folder), time.time(), []
    folder.mkdir(parents=True, exist_ok=True)
    for st in STATES:
        if st in NOT_HERE:
            continue
        b = blocks(st, 2020)
        b = b[b.people > 0]
        row, col = square_of(b.lat.values, b.lon.values)
        parts.append(pd.DataFrame({"tract": b.block.str[:11], "row": row, "col": col, "people": b.people}).groupby(["tract", "row", "col"], as_index=False).people.sum())
        print(STATES[st][0], f"{len(b):,} blocks, {b.people.sum():,} people, {len(parts[-1]):,} squares", f"{time.time() - began:.0f} s", flush=True)
    d = pd.concat(parts, ignore_index=True)
    has = land(d.row.values, d.col.values)
    sea = ~has[d.row, d.col]
    print("people in squares without data:", f"{d.people[sea].sum():,}", "of", f"{d.people.sum():,}")
    r0, r1, c0, c1 = d.row.min() - 40, d.row.max() + 41, d.col.min() - 40, d.col.max() + 41
    far, (r, c) = ndimage.distance_transform_edt(~has[r0:r1, c0:c1], return_indices=True)
    at = d.row.values - r0, d.col.values - c0
    d["far"], d["row"], d["col"] = far[at], r[at] + r0, c[at] + c0
    print("left out, with their people:", d[d.far > REACH].groupby("tract").people.sum().to_dict(), "| moved by 5 km or more:", f"{d.people[d.far >= 5].sum():,}")
    d = d[d.far <= REACH].groupby(["tract", "row", "col"], as_index=False).people.sum()
    people = d.groupby("tract").people.sum()
    d["share"] = d.people / d.tract.map(people)
    squares = d[["row", "col"]].drop_duplicates()
    squares = squares.assign(tile=squares.row // HIGH * 100 + squares.col // WIDE).sort_values(["tile", "row", "col"]).reset_index(drop=True)
    number = pd.Series(np.arange(len(squares)), pd.MultiIndex.from_frame(squares[["row", "col"]]))
    which = number.reindex(pd.MultiIndex.from_frame(d[["row", "col"]])).values
    tract = people.index.get_indexer(d.tract)
    order = np.argsort(which, kind="stable")
    _, moist, pressure = both_grids()
    np.savez_compressed(folder / "heat-tracts-squares.npz", tracts=np.array(list(people.index), "U11"), people=people.values.astype("i4"), row=squares.row.values.astype("i2"), col=squares.col.values.astype("i2"),
                        pair_square=which[order].astype("i4"), pair_tract=tract[order].astype("i4"), pair_share=d.share.values[order].astype("f4"),
                        moist_has=moist[0], moist_lat=moist[1], moist_lon=moist[2], pressure=pressure.astype("f4"))
    n = d.groupby("tract").size()
    print(f"{len(people):,} tracts, {people.sum():,} people, {len(squares):,} squares, {len(d):,} pairs; squares in a tract: median {n.median():.0f}, from {n.min()} to {n.max()}; {time.time() - began:.0f} s")


if __name__ == "__main__":
    main(sys.argv[1])
