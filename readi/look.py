import re, sys
sys.path.insert(0, "readi/model")
import acs
for y in (2018, 2019, 2020):
    for sub in ("prototype/", "prototype/5YRData/", "prototype/data/", "prototype/documentation/"):
        page = acs.get(f"{acs.BASE}{y}/{sub}")
        if page:
            files = [f for f in re.findall(r'href="([^"?/][^"]*)"', page.decode("utf-8", "replace")) if not f.startswith("http")]
            print(y, sub, len(files), files[:6], [f for f in files if "b19013" in f.lower() or "b01003" in f.lower()])
