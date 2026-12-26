# Fifth look: where the files for air pollution, pesticides, dialysis facilities and deaths in Mexico are, in short
python - <<'PY'
import io, json, re, urllib.request, zipfile
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
def get(url, n=None, timeout=120):
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=timeout) as a:
        return a.status, a.headers.get("Content-Type", ""), a.headers.get("Content-Length"), (a.read(n) if n else a.read())
def page(url, pattern, most=40):
    try:
        s, kind, size, body = get(url)
    except Exception as p:
        print(f"\n== {url}: {type(p).__name__} {str(p)[:120]}"); return ""
    text = body.decode("utf-8", "replace")
    found = sorted(set(re.findall(pattern, text)))
    print(f"\n== {url}: {s}, {len(body):,} bytes, {len(found)} matches")
    for f in found[:most]: print("   " + str(f)[:230])
    return text
def head(url, lines=4, n=3000):
    try:
        s, kind, size, body = get(url, n)
        print(f"\n== {url}: {s} {kind} {size}")
        if body[:2] in (b"PK", b"\x1f\x8b") or b"\x00" in body[:200]: print("   binary:", body[:12])
        else:
            for line in body.decode("latin-1").splitlines()[:lines]: print("   " + line[:300])
    except Exception as p:
        print(f"\n== {url}: {type(p).__name__} {str(p)[:120]}")
# air pollution: EPA's daily estimates by census tract, and Washington University's yearly grids
page("https://www.epa.gov/hesc/rsig-related-downloadable-data-files", r'href="([^"]*(?:FAQSD|pm25|PM25|ozone)[^"]*)"', 60)
head("https://ofmpub.epa.gov/rsig/rsigserver?data/FAQSD/outputs/2016_pm25_daily_average.txt.gz", 2, 400)
page("https://sites.wustl.edu/acag/datasets/surface-pm2-5/", r'href="([^"]*(?:amazonaws|opendata\.aws|box\.com|V6|v6)[^"]*)"', 40)
page("https://registry.opendata.aws/surface-pm2-5-v6gl/", r'(s3://[^\s<"]+|arn:aws:s3:::[^\s<"]+|https://[^\s<"]*amazonaws[^\s<"]*)', 20)
for bucket in ("v6.pm25.global", "v6-pm25-global", "wustl-acag"):
    page(f"https://s3.us-west-2.amazonaws.com/{bucket}/?list-type=2&delimiter=/&max-keys=40", r"<(?:Prefix|Key)>([^<]+)<", 40)
# pesticides: USGS county estimates
page("https://water.usgs.gov/nawqa/pnsp/usage/maps/county-level/", r'href="([^"]*(?:EPest|\.txt|sciencebase|doi\.org)[^"]*)"', 60)
for y in (1992, 2012, 2017, 2019):
    head(f"https://water.usgs.gov/nawqa/pnsp/usage/maps/county-level/PesticideUseEstimates/EPest.county.estimates.{y}.txt", 3, 600)
# dialysis facilities: Medicare's list, and its yearly archives
try:
    s, kind, size, body = get("https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/23ew-n7w9")
    d = json.loads(body)
    print("\n== CMS dialysis facility list:", d.get("title"), d.get("modified"), [x.get("downloadURL") for x in d.get("distribution", [])][:3])
    url = d["distribution"][0]["downloadURL"]
    head(url, 3, 6000)
except Exception as p:
    print("\n== CMS dialysis facility list:", type(p).__name__, str(p)[:200])
page("https://data.cms.gov/provider-data/archived-data/dialysis-facilities", r'href="([^"]*\.zip[^"]*)"', 60)
# deaths in Mexico: INEGI's open files
t = page("https://www.inegi.org.mx/programas/edr/", r'href="([^"]*(?:datosabiertos|\.zip|microdatos)[^"]*)"', 40)
t = page("https://www.inegi.org.mx/programas/mortalidad/", r'href="([^"]*(?:datosabiertos|\.zip|microdatos)[^"]*)"', 40)
for u in ("https://www.inegi.org.mx/contenidos/programas/edr/datosabiertos/defunciones/conjunto_de_datos_edr2023_csv.zip",
          "https://www.inegi.org.mx/contenidos/programas/mortalidad/datosabiertos/defunciones/2020/conjunto_de_datos_defunciones_registradas_2020_csv.zip",
          "https://www.inegi.org.mx/contenidos/programas/mortalidad/datosabiertos/defunciones/1990/conjunto_de_datos_defunciones_generales_1990_csv.zip"):
    head(u, 1, 200)
PY
