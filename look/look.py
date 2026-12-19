import requests, json, time
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io indice de marginacion"
def ask(u, head=False, **k):
    t = time.time()
    try:
        a = web.request("HEAD" if head else "GET", u, timeout=120, allow_redirects=True, stream=True, **k); n = a.headers.get("content-length"); print(a.status_code, a.headers.get("content-type"), n, f"{time.time() - t:.1f}s", u, flush=True); return a
    except Exception as e: print("failed", type(e).__name__, str(e)[:120], u, flush=True)
B = "https://www.inegi.org.mx/contenidos/productos/prod_serv/contenidos/espanol/bvinegi/productos/geografia/marcogeo/889463807469/"
for f in ("mg_2020_integrado.zip", "09_ciudaddemexico.zip", "01_aguascalientes.zip", "00_nacional.zip"): ask(B + f, head=True)
for u in ("https://gaia.inegi.org.mx/wscatgeo/v2/mgem/01", "https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/01", "https://gaia.inegi.org.mx/wscatgeo/geo/mgem/01", "https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgee/01", "https://gaia.inegi.org.mx/wscatgeo/v2/geo/agebu/09/015"):
    a = ask(u)
    if a is not None and a.ok:
        raw = a.content; print("  ", len(raw), raw[:300])
        try:
            j = json.loads(raw); f = j.get("features"); print("   features", f and len(f), f and f[0]["properties"], f and f[0]["geometry"]["type"], f and sum(len(str(x["geometry"])) for x in f))
        except Exception as e: print("   no json", str(e)[:80])
for u in ("https://raw.githubusercontent.com/diegovalle/mxmaps/master/data-raw/maps/mx_tj.json", "https://raw.githubusercontent.com/diegovalle/mxmaps/master/README.md", "https://api.github.com/repos/diegovalle/mxmaps/git/trees/master?recursive=1"):
    a = ask(u)
    if a is not None and a.ok and "api.github" in u: print([(t["path"], t.get("size")) for t in a.json()["tree"] if t.get("size", 0) > 200000][:40])
