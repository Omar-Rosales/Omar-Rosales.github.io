import io, re, zipfile, sys
sys.path.insert(0, "scratch")
import requests
S = requests.Session(); S.headers["User-Agent"] = "omar-rosales.github.io ReADI"
BASE = "https://www2.census.gov/programs-surveys/acs/summary_file/"
def get(u):
    r = S.get(u, timeout=120); return r if r.status_code == 200 else None
def names(u):
    r = get(u); return None if r is None else re.findall(r'href="([^"?/][^"]*)"', r.text)
for y in (2009, 2012, 2015, 2020):
    for g in ("Tracts_Block_Groups_Only", "All_Geographies_Not_Tracts_Block_Groups"):
        u = f"{BASE}{y}/data/5_year_seq_by_state/Delaware/{g}/"; n = names(u)
        print("=====", y, g, None if n is None else (len(n), n[:2], n[-3:]))
        if not n: continue
        geo = [k for k in n if k.startswith("g")]
        for k in geo:
            t = get(u + k).content.decode("latin-1").splitlines(); print(k, len(t)); print(repr(t[0][:260])); print(repr(t[-1][:260]))
        z = [k for k in n if k.endswith(".zip")][1]; b = get(u + z).content
        with zipfile.ZipFile(io.BytesIO(b)) as f:
            print(z, len(b), f.namelist()); d = f.read([k for k in f.namelist() if k.startswith("e")][0]).decode("latin-1").splitlines(); print(len(d)); print(d[0][:200] if d else None); print(d[-1][:200] if d else None)
for y in (2021, 2022, 2023, 2024, 2025):
    u = f"{BASE}{y}/table-based-SF/"
    for sub in ("", "data/", "data/5YRData/", "documentation/"):
        n = names(u + sub); print("=====", y, sub, None if n is None else (len(n), n[:6], n[-4:]))
    for t in ("b01003", "b28002", "b11012", "b15003", "c24010"):
        r = S.get(u + f"data/5YRData/acsdt5y{y}-{t}.dat", stream=True, timeout=120); print(t, r.status_code, r.headers.get("content-length"))
        if r.status_code == 200 and t in ("b01003",):
            h = next(r.iter_content(3000)).decode("latin-1").splitlines(); print("\n".join(x[:160] for x in h[:3]))
for u in ("https://www2.census.gov/geo/tiger/GENZ2010/", "https://www2.census.gov/geo/tiger/GENZ2013/", "https://www2.census.gov/geo/tiger/GENZ2014/", "https://www2.census.gov/geo/tiger/GENZ2014/shp/", "https://www2.census.gov/geo/tiger/GENZ2022/shp/", "https://www2.census.gov/geo/tiger/GENZ2024/shp/", "https://www2.census.gov/geo/tiger/GENZ2025/shp/", "https://www2.census.gov/geo/tiger/PREVGENZ/", "https://www2.census.gov/geo/tiger/PREVGENZ/tr/tr00shp/", "https://www2.census.gov/geo/tiger/PREVGENZ/co/co00shp/", "https://www2.census.gov/geo/tiger/PREVGENZ/tr/"):
    n = names(u); print("=====", u, None if n is None else (len(n), [k for k in n if "_us_" in k and ("county" in k or "050" in k)][:6], [k for k in n if "_08_" in k or "tr08" in k or "co99" in k][:20]))
