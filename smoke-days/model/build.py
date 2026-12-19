"""Which counties and census tracts were under wildfire smoke on each day of a year: python build.py 2023 results

Analysts of NOAA draw the outlines of smoke plumes every day from satellite pictures (Hazard Mapping System). A place counts as
under smoke when at least half of its people were under a plume. Where people live comes from the centers of population of
the 239,780 block groups of the 2020 census.
"""
import io
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import shapefile
import shapely

PLUMES = "https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/Shapefile/{0:%Y}/{0:%m}/hms_smoke{0:%Y%m%d}.zip"
PEOPLE = "https://www2.census.gov/geo/docs/reference/cenpop2020/blkgrp/CenPop2020_Mean_BG.txt"
LEVELS = {"Light": 1, "Medium": 2, "Heavy": 3}
UNKNOWN, NO_FILE = 4, 255             # a plume without a density, as in the first years, and a day that NOAA has no file for
FIRST = date(2005, 8, 5)
web = requests.Session()
web.headers["User-Agent"] = "omar-rosales.github.io smoke days"


def get(url, tries=5):
    for k in range(tries):
        try:
            answer = web.get(url, timeout=120)
            if answer.status_code == 404:
                return None
            answer.raise_for_status()
            return answer.content
        except requests.RequestException as error:
            if k == tries - 1:
                raise
            print("again:", str(error)[:120], flush=True)
            time.sleep(10 * (k + 1))


def people():
    d = pd.read_csv(io.BytesIO(get(PEOPLE)), dtype=str, encoding="utf-8-sig")
    d = d[d.STATEFP.astype(int) < 57]
    return pd.DataFrame({"tract": d.STATEFP + d.COUNTYFP + d.TRACTCE, "n": d.POPULATION.astype(float), "lat": d.LATITUDE.astype(float), "lon": d.LONGITUDE.astype(float)}).query("n > 0").sort_values("tract", ignore_index=True)


def plumes(day):
    """The plumes of one day with their density, from 1 to 4, or None without a file"""
    raw = get(PLUMES.format(day))
    if raw is None:
        return None
    z = zipfile.ZipFile(io.BytesIO(raw))
    part = {n.rsplit(".", 1)[-1].lower(): io.BytesIO(z.read(n)) for n in z.namelist()}
    if "shp" not in part:
        return None
    out = []
    for s in shapefile.Reader(shp=part["shp"], dbf=part["dbf"], shx=part.get("shx")).iterShapeRecords():
        if len(s.shape.points) > 3:
            g = shapely.geometry.shape(s.shape.__geo_interface__)
            out.append((g if g.is_valid else shapely.make_valid(g), LEVELS.get(str(s.record.as_dict().get("Density")).strip().title(), UNKNOWN)))
    return out


def over(p, found):
    """The highest density over each point, and which points have a plume at all"""
    level = np.zeros(len(p), np.uint8)
    x, y = p.lon.to_numpy(), p.lat.to_numpy()
    for shape, density in sorted(found, key=lambda f: {UNKNOWN: 0}.get(f[1], f[1])):       # the denser ones come last and win
        a, b, c, d = shape.bounds
        near = np.flatnonzero((x >= a) & (x <= c) & (y >= b) & (y <= d))
        if len(near):
            shapely.prepare(shape)
            level[near[shapely.contains_xy(shape, x[near], y[near])]] = density
    return level


def most(level, n, group, size):
    """The highest density that at least half of the people of each place were under. Light smoke or more, and so on."""
    total, out = np.bincount(group, n, size), np.zeros(size, np.uint8)
    any_smoke = np.bincount(group, n * (level > 0), size) >= total / 2
    out[any_smoke] = 1
    known = np.bincount(group, n * ((level > 0) & (level < UNKNOWN)), size) >= total / 2
    out[any_smoke & ~known] = UNKNOWN
    for k in (2, 3):
        out[np.bincount(group, n * ((level >= k) & (level < UNKNOWN)), size) >= total / 2] = k
    return out


def build(year, folder, through=None):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    p = people()
    tract, tracts = pd.factorize(p.tract)
    county, counties = pd.factorize(p.tract.str[:5])
    days = [date(year, 1, 1) + timedelta(d) for d in range(366 if year % 4 == 0 else 365)]
    days = [d for d in days if FIRST <= d <= (through or date.today())]
    n, began = p.n.to_numpy(), time.time()
    by_county, by_tract, nation = np.full((len(counties), len(days)), NO_FILE, np.uint8), np.full((len(tracts), len(days)), NO_FILE, np.uint8), []
    with ThreadPoolExecutor(3) as pool:
        for i, found in enumerate(pool.map(plumes, days)):
            if found is None:
                nation.append((days[i].isoformat(), np.nan, np.nan, np.nan, 0))
                continue
            level = over(p, found)
            by_county[:, i], by_tract[:, i] = most(level, n, county, len(counties)), most(level, n, tract, len(tracts))
            nation.append((days[i].isoformat(), *(round(n[(level >= k) & ((level < UNKNOWN) | (k == 1))].sum() / n.sum(), 5) for k in (1, 2, 3)), len(found)))
            if i % 60 == 0:
                print(days[i], len(found), "plumes", f"{time.time() - began:.0f} s", flush=True)
    np.savez_compressed(folder / f"smoke-{year}.npz", county=by_county, tract=by_tract, counties=np.array(counties, "U5"), tracts=np.array(tracts, "U11"), first=days[0].isoformat())
    d = pd.DataFrame(nation, columns=["day", "any", "medium", "heavy", "plumes"])
    d.to_csv(folder / f"nation-{year}.csv", index=False)
    print(year, len(days), "days,", int(d["any"].isna().sum()), "without a file,", f"{d['any'].sum():.1f} smoke days for the average person, medium {d.medium.sum():.1f}, heavy {d.heavy.sum():.1f},", "days with unknown density", int((by_county == UNKNOWN).any(0).sum()), f"{time.time() - began:.0f} s")


if __name__ == "__main__":
    build(int(sys.argv[1]), sys.argv[2])
