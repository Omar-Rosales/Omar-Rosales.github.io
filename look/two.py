import io, re, zipfile, requests, pandas as pd
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io drive times to cancer care"
def links(url):
    a = web.get(url, timeout=60); return [l for l in re.findall(r'href="([^"?]+)"', a.text) if not l.startswith("/")] if a.ok else [str(a.status_code)]
for y in (1991, 2000, 2005, 2010):
    print("\n", y, links(f"https://data.nber.org/pos/{y}/desc/")[:10])
    for f in (f"poslayout{y % 100:02d}.txt", f"poscobol{y % 100:02d}.txt", f"desc_pos{y}.txt", "cobol_Dec10.txt", "RLOUT_Dec10.txt", "cobol.dec05.txt"):
        a = web.get(f"https://data.nber.org/pos/{y}/{f}", timeout=60)
        if not a.ok: continue
        hits = [l for l in a.text.splitlines() if re.search(r"radiol|rdlgy|radthr|termin|X-?RAY|therap.*rad|street|zip", l, re.I)]
        print("  ", f, len(a.text)); [print("      ", h[:160]) for h in hits[:24]]
for y in (2011, 2018, 2019, 2020, 2022, 2024): print(y, links(f"https://data.nber.org/cms/pos/csv/{y}/"))
for url in ("https://data.nber.org/cms/pos/csv/2024/", "https://data.nber.org/cms/pos/csv/2019/"):
    for l in links(url):
        if l.endswith((".csv", ".csv.zip")):
            a = web.get(url + l, timeout=600); raw = a.content; print(l, a.status_code, len(raw))
            if l.endswith("zip"): z = zipfile.ZipFile(io.BytesIO(raw)); raw = z.read(z.namelist()[0])
            d = pd.read_csv(io.BytesIO(raw), dtype=str, nrows=200000, encoding="latin-1", low_memory=False); print(d.shape, [c for c in d.columns if re.search("rdlgy|trmntn|prvdr_num|fac_name|st_adr|zip|ctgry", c, re.I)]); break
