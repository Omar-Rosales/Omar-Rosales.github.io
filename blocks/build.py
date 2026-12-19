"""Where people lived in the censuses of 2000, 2010 and 2020, and how the tracts of one census fit into those of the next.

It writes blocks-{census}.npz with every block that had people (tract, latitude, longitude, people), and pairs-*.csv.gz with the
share of each tract's people that lives in each tract of the other census.
"""
import io
import sys
import time
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import requests

BASE = "https://www2.census.gov/"
STATES = {"01": ("AL", "Alabama"), "02": ("AK", "Alaska"), "04": ("AZ", "Arizona"), "05": ("AR", "Arkansas"), "06": ("CA", "California"), "08": ("CO", "Colorado"), "09": ("CT", "Connecticut"), "10": ("DE", "Delaware"),
          "11": ("DC", "District_of_Columbia"), "12": ("FL", "Florida"), "13": ("GA", "Georgia"), "15": ("HI", "Hawaii"), "16": ("ID", "Idaho"), "17": ("IL", "Illinois"), "18": ("IN", "Indiana"), "19": ("IA", "Iowa"),
          "20": ("KS", "Kansas"), "21": ("KY", "Kentucky"), "22": ("LA", "Louisiana"), "23": ("ME", "Maine"), "24": ("MD", "Maryland"), "25": ("MA", "Massachusetts"), "26": ("MI", "Michigan"), "27": ("MN", "Minnesota"),
          "28": ("MS", "Mississippi"), "29": ("MO", "Missouri"), "30": ("MT", "Montana"), "31": ("NE", "Nebraska"), "32": ("NV", "Nevada"), "33": ("NH", "New_Hampshire"), "34": ("NJ", "New_Jersey"), "35": ("NM", "New_Mexico"),
          "36": ("NY", "New_York"), "37": ("NC", "North_Carolina"), "38": ("ND", "North_Dakota"), "39": ("OH", "Ohio"), "40": ("OK", "Oklahoma"), "41": ("OR", "Oregon"), "42": ("PA", "Pennsylvania"), "44": ("RI", "Rhode_Island"),
          "45": ("SC", "South_Carolina"), "46": ("SD", "South_Dakota"), "47": ("TN", "Tennessee"), "48": ("TX", "Texas"), "49": ("UT", "Utah"), "50": ("VT", "Vermont"), "51": ("VA", "Virginia"), "53": ("WA", "Washington"),
          "54": ("WV", "West_Virginia"), "55": ("WI", "Wisconsin"), "56": ("WY", "Wyoming")}
TOTALS = {2000: 281421906, 2010: 308745538, 2020: 331449281}
web = requests.Session()
web.headers["User-Agent"] = "omar-rosales.github.io census tracts"
HEAD = ("FILEID STUSAB SUMLEV GEOVAR GEOCOMP CHARITER CIFSN LOGRECNO GEOID GEOCODE REGION DIVISION STATE STATENS COUNTY COUNTYCC COUNTYNS COUSUB COUSUBCC COUSUBNS SUBMCD SUBMCDCC SUBMCDNS ESTATE ESTATECC ESTATENS CONCIT CONCITCC CONCITNS "
        "PLACE PLACECC PLACENS TRACT BLKGRP BLOCK AIANHH AIHHTLI AIANHHFP AIANHHCC AIANHHNS AITS AITSFP AITSCC AITSNS TTRACT TBLKGRP ANRC ANRCCC ANRCNS CBSA MEMI CSA METDIV NECTA NMEMI CNECTA NECTADIV CBSAPCI NECTAPCI UA UATYPE UR "
        "CD116 CD118 CD119 CD120 CD121 SLDU18 SLDU22 SLDU24 SLDU26 SLDU28 SLDL18 SLDL22 SLDL24 SLDL26 SLDL28 VTD VTDI ZCTA SDELM SDSEC SDUNI PUMA AREALAND AREAWATR BASENAME NAME FUNCSTAT GCUNI POP100 HU100 INTPTLAT INTPTLON").split()


def get(url, tries=6):
    time.sleep(.4)                                    # the server does not like many requests at once
    for k in range(tries):
        try:
            answer = web.get(url, timeout=600)
            answer.raise_for_status()
            if url.endswith(".zip") and not answer.content.startswith(b"PK"):
                raise requests.RequestException(f"not a zip file but {answer.content[:200]}")
            return answer.content
        except requests.RequestException as error:
            if k == tries - 1:
                raise
            print("again:", url.rsplit("/", 1)[-1], str(error)[:300], flush=True)
            time.sleep(20 * (k + 1))


def unzip(raw, ending):
    z = zipfile.ZipFile(io.BytesIO(raw))
    return z.read(next(n for n in z.namelist() if n.lower().endswith(ending)))


def blocks(st, census):
    """Code, people and location of every block of a state"""
    ab, name = STATES[st]
    if census == 2020:
        raw = unzip(get(f"{BASE}programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/{name}/{ab.lower()}2020.pl.zip"), "geo2020.pl")
        use = ["SUMLEV", "GEOCODE", "AREALAND", "POP100", "INTPTLAT", "INTPTLON"]
        d = pd.read_csv(io.BytesIO(raw), sep="|", header=None, dtype=str, usecols=sorted(HEAD.index(c) for c in use), encoding="latin-1", quoting=3)
        d.columns = sorted(use, key=HEAD.index)
        d = d[d.SUMLEV == "750"]
        return pd.DataFrame({"block": d.GEOCODE, "land": d.AREALAND.astype(float), "people": d.POP100.astype(int), "lat": d.INTPTLAT.astype(float), "lon": d.INTPTLON.astype(float)}).reset_index(drop=True)
    if census == 2010:
        raw = unzip(get(f"{BASE}census_2010/01-Redistricting_File--PL_94-171/{name}/{ab.lower()}2010.pl.zip"), "geo2010.pl")
        at = {"level": (8, 11), "st": (27, 29), "co": (29, 32), "tr": (54, 60), "bl": (61, 65), "land": (198, 212), "people": (318, 327), "lat": (336, 347), "lon": (347, 359)}
    else:
        raw = unzip(get(f"{BASE}census_2000/datasets/redistricting_file--pl_94-171/{name}/{ab.lower()}geo.upl.zip"), "geo.upl")
        at = {"level": (8, 11), "st": (29, 31), "co": (31, 34), "tr": (55, 61), "bl": (62, 66), "land": (172, 186), "people": (292, 301), "lat": (310, 319), "lon": (319, 329)}
    lines = [x for x in raw.decode("latin-1").splitlines() if x[8:11] == "750"]
    d = pd.DataFrame({k: [x[a:b] for x in lines] for k, (a, b) in at.items()})
    number = lambda c: pd.to_numeric(d[c].str.strip(), errors="coerce")
    scale = 1e-6 if census == 2000 else 1
    return pd.DataFrame({"block": d.st + d.co + d.tr.str.strip().str.ljust(6, "0") + d.bl, "land": number("land"), "people": number("people").astype(int), "lat": number("lat") * scale, "lon": number("lon") * scale})


def shares(d, a, b, n):
    """Pairs of places with the share of the people of a who live in b, and of b who live in a"""
    d = d.groupby([a, b], as_index=False)[n].sum()
    return d.assign(of_a=d[n[0]] / d.groupby(a)[n[0]].transform("sum"), of_b=d[n[1]] / d.groupby(b)[n[1]].transform("sum"))


def main(folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    kept, pairs, zips, began = {c: [] for c in TOTALS}, [], [], time.time()
    for st, (ab, _) in STATES.items():
        d = {c: blocks(st, c) for c in TOTALS}
        for c in TOTALS:
            kept[c].append(d[c][d[c].people > 0].drop(columns="land"))
        r = pd.read_csv(io.BytesIO(unzip(get(f"{BASE}geo/docs/maps-data/data/rel2020/t10t20/TAB2010_TAB2020_ST{st}.zip"), ".txt")), sep="|", dtype=str, encoding="utf-8-sig")
        r.columns = [c.upper() for c in r.columns]
        code = lambda y: r[f"STATE_{y}"] + r[f"COUNTY_{y}"] + r[f"TRACT_{y}"] + r[f"BLK_{y}"]
        r = pd.DataFrame({"a": code(2010), "b": code(2020), "land": r.AREALAND_INT.astype(float)})
        r = r.merge(d[2010][["block", "people"]].rename(columns={"block": "a", "people": "n10"}), on="a").merge(d[2020][["block", "people"]].rename(columns={"block": "b", "people": "n20"}), on="b")
        # A block of 2010 that was cut in pieces: its people go where the people of 2020 are, and by land where there are none.
        # And the other way around.
        r["land"] += 1e-3
        dense20, dense10 = r.n20 * r.land / r.groupby("b").land.transform("sum"), r.n10 * r.land / r.groupby("a").land.transform("sum")
        split = lambda w, by: np.where(w.groupby(r[by]).transform("sum") > 0, w / w.groupby(r[by]).transform("sum"), r.land / r.groupby(by).land.transform("sum"))
        r["p10"], r["p20"] = r.n10 * split(dense20, "a"), r.n20 * split(dense10, "b")
        r["ta"], r["tb"] = r.a.str[:11], r.b.str[:11]
        pairs.append(r.groupby(["ta", "tb"], as_index=False)[["p10", "p20", "land"]].sum())
        print(ab, {c: f"{len(d[c]):,} blocks, {d[c].people.sum():,} people" for c in TOTALS}, f"{len(pairs[-1]):,} pairs, {r.p10.sum():,.0f} and {r.p20.sum():,.0f} people", f"{time.time() - began:.0f} s", flush=True)
    raw = get(BASE + "geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_tabblock20_natl.txt")
    print("ZIP code areas", f"{len(raw):,} bytes", raw[:500].decode("utf-8-sig"))
    z = pd.read_csv(io.BytesIO(raw), sep="|", dtype=str, encoding="utf-8-sig", usecols=["GEOID_ZCTA5_20", "GEOID_TABBLOCK_20"]).dropna()
    z.columns = ["zip", "block"] if z.columns[0] == "GEOID_ZCTA5_20" else ["block", "zip"]
    for c, parts in kept.items():
        d = pd.concat(parts, ignore_index=True).sort_values("block", ignore_index=True)
        tract, tracts = pd.factorize(d.block.str[:11])
        print(c, f"{d.people.sum():,} people, the Census Bureau counted {TOTALS[c]:,};", f"{len(tracts):,} tracts with people; latitude {d.lat.min()} to {d.lat.max()}, longitude {d.lon.min()} to {d.lon.max()}, {d.isna().any(axis=1).sum()} without a location")
        more = {}
        if c == 2020:
            d = d.merge(z, on="block", how="left")
            assert len(d) == len(tract)
            print("people without a ZIP code area", f"{d.people[d.zip.isna()].sum():,}")
            more["zip"], zips = pd.factorize(d.zip, sort=True)
            more = {"zip": more["zip"].astype(np.int32), "zips": np.array(zips, "U5")}
            b = d.dropna().assign(tract=lambda q: q.block.str[:11]).groupby(["zip", "tract"], as_index=False).people.sum()
            b.assign(of_zip=(b.people / b.groupby("zip").people.transform("sum")).round(6)).to_csv(folder / "pairs-zip-2020.csv.gz", index=False)
            print(f"{len(b):,} pairs of ZIP codes and tracts, {b.zip.nunique():,} ZIP codes")
        np.savez_compressed(folder / f"blocks-{c}.npz", block=d.block.astype(np.int64).to_numpy(), tract=tract.astype(np.int32), tracts=np.array(tracts, "U11"), lat=d.lat.to_numpy(np.float32), lon=d.lon.to_numpy(np.float32), people=d.people.to_numpy(np.int32), **more)
    d = pd.concat(pairs, ignore_index=True).groupby(["ta", "tb"], as_index=False).sum()
    d["of_2010"], d["of_2020"] = d.p10 / d.groupby("ta").p10.transform("sum"), d.p20 / d.groupby("tb").p20.transform("sum")
    d.rename(columns={"ta": "tract_2010", "tb": "tract_2020"}).round({"p10": 2, "p20": 2, "land": 0, "of_2010": 6, "of_2020": 6}).to_csv(folder / "pairs-2010-2020.csv.gz", index=False)
    print(f"{len(d):,} pairs of tracts")
    for name, url in {"trf-2000-2010.txt": "geo/docs/maps-data/data/rel/trf_txt/us2010trf.txt", "pop-1990-2000.txt": "geo/relfiles/tract/us/us2kpop.txt", "connecticut-2022.txt": "geo/docs/maps-data/data/rel2022/acs22_cousub22_tract22_st09.txt"}.items():
        raw = get(BASE + url)
        (folder / name).write_bytes(raw)
        print(name, f"{len(raw):,} bytes", raw[:420].decode("latin-1").replace("\n", " / "))
    print(f"done after {time.time() - began:.0f} s")


if __name__ == "__main__":
    main(sys.argv[1])
