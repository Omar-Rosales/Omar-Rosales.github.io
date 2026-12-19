import io, re, zipfile, requests, pandas as pd
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io drive times to cancer care"
OLD = {"number": r"^provider number$|^medicare.*provider number|^provider number", "name": r"^facility name$|^provider name$", "street": r"^street address$", "city": r"^city( name)?$", "state": r"^state( code| abbreviation)?$|^provider state|^state abbrev", "zip": r"^zip code$", "category": r"^provider category$|^category$|^provider category code", "subtype": r"subtype", "end": r"^termination code( # ?1)?$", "radiation": r"radiology \(therapeutic\)"}
NEW = {"prvdr_num": "number", "fac_name": "name", "st_adr": "street", "city_name": "city", "state_cd": "state", "zip_cd": "zip", "prvdr_ctgry_cd": "category", "prvdr_ctgry_sbtyp_cd": "subtype", "pgm_trmntn_cd": "end", "thrptc_rdlgy_srvc_cd": "radiation"}
def read(url, use):
    a = web.get(url, timeout=900)
    if not a.ok: return None
    raw = a.content
    if raw[:2] == b"PK": z = zipfile.ZipFile(io.BytesIO(raw)); raw = z.read(max(z.namelist(), key=lambda n: z.getinfo(n).file_size))
    return pd.read_csv(io.BytesIO(raw), dtype=str, encoding="latin-1", low_memory=False, usecols=lambda c: c.lower() in use)
parts = []
for y in range(1991, 2025):
    try:
        if y <= 2010:
            a = web.get(f"https://data.nber.org/pos/{y}/desc_pos{y}.txt", timeout=60); labels = [(m[1], m[2].strip().lower()) for l in a.text.splitlines() if (m := re.match(r"\s+(\w+)\s+(?:str\d+|float|double|byte|int|long)\s+\S+\s+(.*)$", l))]
            names = {}
            for k, p in OLD.items():
                hit = [c for c, t in labels if re.search(p, t)]
                if hit: names[hit[0]] = k
                else: print(y, "no label for", k, [t for _, t in labels if k[:4] in t][:8])
            if y in (1991, 2000, 2010): print(y, names, [l for l in labels if re.search("city|state|category|name", l[1])][:24])
            d = read(f"https://data.nber.org/pos/{y}/pos{y}.csv.zip", names); d = read(f"https://data.nber.org/pos/{y}/pos{y}.csv", names) if d is None else d
        else:
            names = NEW; base = f"https://data.nber.org/cms/pos/csv/{y}/"
            for f in (f"posotherdec{y}.zip", f"posotherdec{y}.csv", f"pos{y}.csv.zip"):
                d = read(base + f, names)
                if d is not None: break
        d.columns = [names[c.lower()] for c in d.columns]
        n = len(d); d["category"] = d.category.str.extract(r"(\d+)")[0].str.zfill(2); h = d[d.category == "01"].copy(); h["active"] = h.end.fillna("0").str.strip().str.strip("0").eq("")
        print(y, f"{n:,} rows, {len(h):,} hospitals, {h.active.sum():,} active;", "radiation", h[h.active].radiation.value_counts(dropna=False).to_dict(), "subtypes", h[h.active].subtype.value_counts().head(8).to_dict(), flush=True)
        parts.append(h.assign(year=y))
    except Exception as e: print(y, "failed", type(e).__name__, str(e)[:300], flush=True)
d = pd.concat(parts, ignore_index=True); d.to_csv("look/hospitals.csv.gz", index=False); print(d.shape, list(d.columns))
