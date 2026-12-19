"""Finds which areas touch each other, from the Census Bureau's cartographic boundary files.

Two areas are neighbors when they are in the same state and share at least one point of their outlines.
"""
import tempfile
from pathlib import Path

import numpy as np
import pyogrio.raw
import shapely
from scipy.sparse import coo_array

import acs

GEO = "https://www2.census.gov/geo/tiger/"


def url(year, level, state):
    """The survey's 2009 release has the tracts of the 2000 census, and the next three have no boundary files of their own."""
    if year == 2009:
        kind = {"tract": "tr", "block_group": "bg"}.get(level)
        return GEO + (f"PREVGENZ/{kind}/{kind}00shp/{kind}{state}_d00_shp.zip" if kind else "PREVGENZ/co/co00shp/co99_d00_shp.zip")
    if year <= 2012:
        return GEO + "GENZ2010/gz_2010_" + ("us_050" if level == "county" else f"{state}_{acs.LEVELS[level]}") + "_00_500k.zip"
    folder = f"GENZ{year}/" + ("" if year == 2013 else "shp/")
    return GEO + folder + f"cb_{year}_" + ("us_county" if level == "county" else f"{state}_" + {"tract": "tract", "block_group": "bg"}[level]) + "_500k.zip"


def outlines(year, level, state):
    """The GEOID and the outline of every polygon in one file. Where the file is refused, the one of the next or the last year does."""
    raw = None
    for y in (year, year + 1, year - 1) if year > 2013 else (year,):
        try:
            raw = acs.get(url(y, level, state))
        except acs.Refused as e:
            print(f"   {e}", flush=True)
            continue
        if raw is not None:
            break
    if raw is None:
        return np.array([], object), np.array([], object)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "outlines.zip"
        path.write_bytes(raw)
        meta, _, shapes, columns = pyogrio.raw.read(path)
    f = dict(zip([x.upper() for x in meta["fields"]], columns))
    if "GEOID" in f:
        ids = f["GEOID"]
    elif "GEO_ID" in f:
        ids = np.array([x.split("US")[1] for x in f["GEO_ID"]], object)
    else:                                                       # the files of the 2000 census leave out the last zeros
        ids = [s + c for s, c in zip(f["STATE"], f["COUNTY"])]
        if level != "county":
            ids = [a + (t or "").strip().ljust(6, "0") for a, t in zip(ids, f["TRACT"])]
        if level == "block_group":
            ids = [a + (b or "") for a, b in zip(ids, f["BLKGROUP"])]
        ids = np.array(ids, object)
    return ids, shapely.from_wkb(shapes)


def neighbors(year, level, geoids):
    """For `readi.fill`: the neighbors of area i are other[start[i]:start[i + 1]]. Also the areas that have no outline."""
    place = {g: i for i, g in enumerate(geoids)}
    states = sorted({g[:2] for g in geoids})
    points, areas = [], []
    for n, st in enumerate(["us"] if level == "county" else states):
        ids, shapes = outlines(year, level, st)
        xy, which = shapely.get_coordinates(shapes, return_index=True)
        at = np.array([place.get(g, -1) for g in ids], np.int64)[which] if len(ids) else np.array([], np.int64)
        fits = at >= 0
        points.append(np.round((xy[fits] + [180, 90]) * 1e6).astype(np.uint64))
        areas.append(at[fits])
    points, areas = np.concatenate(points), np.concatenate(areas)
    state = np.array([states.index(g[:2]) for g in geoids], np.uint64)[areas]
    key = state << np.uint64(57) | points[:, 0] << np.uint64(28) | points[:, 1]
    order = np.lexsort((areas, key))
    key, areas = key[order], areas[order]
    once = np.ones(len(key), bool)
    once[1:] = (key[1:] != key[:-1]) | (areas[1:] != areas[:-1])
    key, areas = key[once], areas[once]
    a, b, step = [], [], 1
    while step < len(key) and (same := key[step:] == key[:-step]).any():
        a.append(areas[:-step][same])
        b.append(areas[step:][same])
        step += 1
    a, b = np.concatenate(a), np.concatenate(b)
    m = coo_array((np.ones(2 * len(a), np.int8), (np.r_[a, b], np.r_[b, a])), shape=(len(geoids),) * 2).tocsr()
    return (m.indptr, m.indices), np.setdiff1d(np.arange(len(geoids)), areas)
