"""What NASA's public catalog says about the Daymet files, and whether a file can be read without signing in"""
import json, re, urllib.request
from collections import defaultdict
B = "https://cmr.earthdata.nasa.gov/search/granules.umm_json?collection_concept_id=C2532426483-ORNL_CLOUD&page_size=2000"
got, after, total = [], None, None
while True:
    r = urllib.request.urlopen(urllib.request.Request(B, headers={"CMR-Search-After": after} if after else {}), timeout=90); total = r.headers.get("CMR-Hits"); after = r.headers.get("CMR-Search-After"); items = json.loads(r.read())["items"]
    got += items
    if not items or not after: break
print("files in the catalog:", total, len(got))
sizes, links = defaultdict(dict), {}
for i in got:
    u = i["umm"]; name = u["GranuleUR"]; m = re.search(r"_(na|hi|pr)_(\w+?)_(\d{4})\.nc", name)
    if not m: continue
    info = u.get("DataGranule", {}).get("ArchiveAndDistributionInformation", []); mb = max([float(x.get("SizeInBytes") or 0) / 1e6 or float(x.get("Size") or 0) * {"KB": 1e-3, "MB": 1, "GB": 1e3}.get(x.get("SizeUnit", "MB"), 1) for x in info] or [0])
    sizes[m[1], m[2]][int(m[3])] = mb; links[m[1], m[2], int(m[3])] = [x["URL"] for x in u.get("RelatedUrls", []) if x.get("Type") in ("GET DATA", "USE SERVICE API")]
for k, v in sorted(sizes.items()): print(k, f"{min(v)} to {max(v)}, {len(v)} years, {sum(v.values()) / 1e3:.0f} GB, one year {sorted(v.values())[len(v) // 2] / 1e3:.2f} GB")
k = max(k for k in links if k[0] == "na" and k[1] == "tmax"); print(k, links[k][:4])
class Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None
for u in links[k][:1]:
    try: r = urllib.request.build_opener(Stay).open(urllib.request.Request(u, method="HEAD"), timeout=60); print("opened without signing in", r.status, r.headers.get("Content-Length"))
    except urllib.error.HTTPError as e: print("answer without signing in:", e.code, (e.headers.get("Location") or "")[:60])
