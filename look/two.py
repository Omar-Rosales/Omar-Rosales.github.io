import io, re, zipfile, requests, shapefile, collections
S = requests.Session(); S.headers["User-Agent"] = "omar-rosales.github.io data check"
def head(u):
    try:
        r = S.get(u, timeout=60, stream=True); print(r.status_code, r.headers.get("content-length"), r.headers.get("last-modified"), u, flush=True); return r
    except Exception as e: print("failed", u, str(e)[:200], flush=True)
H = "https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/Shapefile/"
for y in (2005, 2006, 2009, 2012, 2017, 2023, 2026):
    r = S.get(f"{H}{y}/", timeout=60); months = re.findall(r'href="(\d{2})/"', r.text); n = {m: len(set(re.findall(r'hms_smoke\d{8}\.zip', S.get(f"{H}{y}/{m}/", timeout=60).text))) for m in months}; print(y, r.status_code, n, flush=True)
for d in ("20050810", "20070815", "20080701", "20100815", "20130820", "20200915", "20230607", "20261101"):
    r = S.get(f"{H}{d[:4]}/{d[4:6]}/hms_smoke{d}.zip", timeout=60); print(d, r.status_code, len(r.content), end=" ")
    if r.ok:
        z = zipfile.ZipFile(io.BytesIO(r.content)); b = {n.rsplit(".", 1)[-1].lower(): io.BytesIO(z.read(n)) for n in z.namelist()}; s = shapefile.Reader(shp=b["shp"], dbf=b["dbf"], shx=b.get("shx")); f = [x[0] for x in s.fields[1:]]; rec = [dict(zip(f, x)) for x in s.records()]
        print(len(rec), f, collections.Counter(str(x.get("Density")) for x in rec), rec[:1], b.get("prj", io.BytesIO(b"no prj")).read()[:80], flush=True)
C = "https://www2.census.gov/geo/docs/"
for u in ("maps-data/data/rel/trf_txt/us2010trf.txt", "maps-data/data/rel2020/tract/tab20_tract20_tract10_natl.txt", "maps-data/data/rel2020/blkgrp/tab20_blkgrp20_blkgrp10_natl.txt", "maps-data/data/rel2020/t10t20/TAB2010_TAB2020_ST08.zip", "reference/cenpop2020/blkgrp/CenPop2020_Mean_BG.txt", "reference/cenpop2020/tract/CenPop2020_Mean_TR.txt", "reference/cenpop2010/tract/CenPop2010_Mean_TR.txt", "reference/cenpop2010/blkgrp/CenPop2010_Mean_BG.txt"): head(C + u)
for u in ("https://www2.census.gov/geo/relfiles/tract/us/", "https://www2.census.gov/geo/relfiles/", "https://www2.census.gov/geo/docs/maps-data/data/rel2022/", "https://www2.census.gov/geo/docs/maps-data/data/rel2020/", "https://www2.census.gov/geo/docs/reference/cenpop2000/", "https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/Colorado/", "https://www2.census.gov/census_2010/01-Redistricting_File--PL_94-171/Colorado/", "https://www2.census.gov/census_2000/datasets/redistricting_file--pl_94-171/Colorado/"):
    r = head(u)
    if r is not None and r.ok: print("   ", re.findall(r'href="([^"?/][^"]*)"', r.text)[:24])
r = S.get(C + "maps-data/data/rel/trf_txt/us2010trf.txt", timeout=60); print(r.text[:900])
r = S.get("https://www.nber.org/research/data/provider-services-files", timeout=60); print("NBER", r.status_code, sorted(set(re.findall(r'https?://data\.nber\.org/[^"\s<>]*', r.text)))[:30])
r = head("https://data.nber.org/pos/")
if r is not None and r.ok: print(re.findall(r'href="([^"?][^"]*)"', r.text)[:60])
