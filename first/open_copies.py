"""Can the 1 km data be read anywhere without signing in? Looks at the copies that are known to be public"""
import json, time, urllib.request, urllib.error
def look(name, url, n=400, head=None):
    t = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "omar-rosales.github.io heat tool", **(head or {})}), timeout=60) as r:
            b = r.read(n); print(name, r.status, r.headers.get("Content-Length"), f"{time.time() - t:.1f} s", b[:n].decode("utf-8", "replace").replace("\n", " | ")[:n])
            return b
    except urllib.error.HTTPError as e: print(name, "HTTP", e.code, e.read(200).decode("utf-8", "replace").replace("\n", " ")[:200])
    except Exception as e: print(name, type(e).__name__, str(e)[:200])
P = "https://planetarycomputer.microsoft.com/api/stac/v1/collections/daymet-daily-na"
b = look("Planetary Computer, collection", P, 200000)
if b:
    c = json.loads(b); print(c.get("title"), json.dumps(c.get("extent"))[:400]); print(json.dumps({k: {q: v.get(q) for q in ("href", "type", "title")} for k, v in c.get("assets", {}).items()})[:1500])
t = look("Planetary Computer, key for reading", "https://planetarycomputer.microsoft.com/api/sas/v1/token/daymet-daily-na", 3000)
look("Single pixel tool", "https://daymet.ornl.gov/single-pixel/api/data?lat=29.6458&lon=-95.2772&vars=tmax,tmin,vp&start=2025-07-01&end=2025-07-05", 900)
look("Single pixel tool, 1980", "https://daymet.ornl.gov/single-pixel/api/data?lat=29.6458&lon=-95.2772&vars=tmax&start=1980-07-01&end=1980-07-03", 900)
