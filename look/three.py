import requests, re, time
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io census tracts"
B = "https://www2.census.gov/geo/docs/maps-data/data/rel/t00t10/"
def ask(u, **k):
    a = web.get(u, timeout=120, **k); print(u.rsplit("/", 1)[-1] or u, a.status_code, a.headers.get("content-type"), len(a.content), a.content[:60], flush=True); time.sleep(2); return a
a = ask(B); names = re.findall(r'href="([^"]+)"', a.text); print(len(names), [n for n in names if "11" in n or "_10_" in n or "_12_" in n][:20])
for f in ("TAB2000_TAB2010_ST_11_v2.zip", "TAB2000_TAB2010_ST_11.zip", "TAB2010_TAB2000_ST_11_v2.zip", "TAB2000_TAB2010_ST_10_v2.zip", "tab2000_tab2010_st_11_v2.zip", "TAB2000_TAB2010_ST_11_v2.zip?x=1"): ask(B + f)
ask(B + "TAB2000_TAB2010_ST_11_v2.zip", headers={"User-Agent": "Mozilla/5.0"}); ask(B + "TAB2000_TAB2010_ST_11_v2.zip", headers={"Accept-Encoding": "identity"}); ask(B.replace("https", "http") + "TAB2000_TAB2010_ST_11_v2.zip")
for k in range(4):
    h = {"Range": f"bytes={k * 50000}-{k * 50000 + 49999}"}; a = ask(B + "TAB2000_TAB2010_ST_11_v2.zip", headers=h); print(a.headers.get("content-range"))
