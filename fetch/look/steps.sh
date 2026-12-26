# Third look: older editions of the Social Vulnerability Index, the population file, and other official homes of the rurality codes
pip install --quiet openpyxl
S=https://svi.cdc.gov/Documents/Data
python ../explore.py \
  $S/2018/csv/states/SVI_2018_US.csv $S/2018/csv/states_counties/SVI_2018_US_county.csv \
  $S/2016/csv/states/SVI_2016_US.csv $S/2014/csv/states/SVI_2014_US.csv $S/2010/csv/states/SVI_2010_US.csv $S/2000/csv/states/SVI_2000_US.csv \
  https://www.ers.usda.gov/media/5768/2023-rural-urban-continuum-codes.csv \
  "https://catalog.data.gov/api/3/action/package_search?q=rural-urban+continuum+codes&rows=5" \
  "https://catalog.data.gov/api/3/action/package_search?q=rural-urban+commuting+area+codes&rows=5" \
  https://www.cdc.gov/nchs/data-analysis-tools/urban-rural.html \
  https://www.hrsa.gov/rural-health/about-us/what-is-rural/data-files \
  https://seer.cancer.gov/popdata/popdic.html
python - <<'PY'
import re, urllib.request, zlib
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
def get(url, n=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=180) as a:
        return a.read(n) if n else a.read(), a.headers.get("Content-Length")
# How the population file begins
body, size = get("https://seer.cancer.gov/popdata/yr1969_2024.20ages/us.1969_2024.20ages.adjusted.txt.gz", 400_000)
text = zlib.decompressobj(31).decompress(body).decode("latin-1")
print("\n=== national population file,", size, "bytes zipped"); print("\n".join(text.splitlines()[:5]))
# The layout of that file and the conditions of use, as the pages say them
for url in ("https://seer.cancer.gov/popdata/popdic.html", "https://seer.cancer.gov/popdata/download.html", "https://seer.cancer.gov/popdata/"):
    page = get(url)[0].decode("utf-8", "replace")
    main = re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S)
    plain = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", main))
    start = max(0, plain.find("Data Dictionary") if "popdic" in url else plain.find("Download U.S.") if "download" in url else plain.find("U.S. County Population Data"))
    print(f"\n=== text of {url}\n{plain[start:start + (4500 if 'popdic' in url else 2500)]}")
    if "download" in url:
        names = sorted(set(re.findall(r'href="(yr[^"]+/us\.[^"]+)"', page)))
        print("national files:", names)
        for word in ("citation", "Suggested", "agreement", "permission", "restrict"):
            for m in re.finditer(word, plain):
                print(f"   ...{plain[max(0, m.start() - 160):m.start() + 240]}...")
                break
PY
