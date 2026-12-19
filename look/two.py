import io, re, zipfile, requests, tempfile, pandas as pd
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io drive times to cancer care"
OLD = {"number": r"^provider number$|^medicare.*provider number|^provider number", "name": r"^\*? ?facility name$|^provider name$", "street": r"^\*? ?street address$", "city": r"^city( name)?$|^city and state$", "state": r"^state( code| abbreviation)?$|^provider state|^state abbrev", "fips": r"^fips state code$", "county": r"^fips county|^ssa county|^county code", "zip": r"^zip code$", "category": r"^provider category$|^category of provider/supplier$", "subtype": r"^category - subtype of provider$", "end": r"^termination code( # ?1)?$", "endday": r"^termination date( # ?1)?$|^date of termination", "start": r"^participation date$|^original participation", "radiation": r"radiology \(therapeutic\)"}
def files(y):
    a = web.get(f"https://data.nber.org/pos/{y}/", timeout=60); return sorted(set(re.findall(r'href="([^"?/]+\.(?:csv|zip|dta|sas7bdat|gz|txt|dct|do|DAT|dat|ZIP))"', a.text)))
def table(raw, name, use):
    if raw[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(raw)); inside = [n for n in z.namelist() if not n.endswith("/")]
        if not inside: return None
        name = max(inside, key=lambda n: z.getinfo(n).file_size); raw = z.read(name)
    low = name.lower()
    if low.endswith(".dta"):
        with tempfile.NamedTemporaryFile(suffix=".dta") as t:
            t.write(raw); t.flush(); r = pd.read_stata(t.name, iterator=True, convert_categoricals=False); cols = [c for c in r.variable_labels() if c.lower() in use]; return pd.read_stata(t.name, columns=cols, convert_categoricals=False).astype(str)
    if low.endswith(".csv"): return pd.read_csv(io.BytesIO(raw), dtype=str, encoding="latin-1", low_memory=False, usecols=lambda c: c.lower() in use)
    return None
parts = []
for y in range(1991, 2011):
    try:
        have = files(y); print(y, have[:30], flush=True)
        a = web.get(f"https://data.nber.org/pos/{y}/desc_pos{y}.txt", timeout=60); labels = [(m[1], m[2].strip().lower()) for l in a.text.splitlines() if (m := re.match(r"\s*(\w+)\s+(?:str\d+|float|double|byte|int|long)\s+\S+\s+(.*)$", l))]
        names = {}
        for k, p in OLD.items():
            hit = [c for c, t in labels if re.search(p, t)]
            if hit: names[hit[0]] = k
            else: print(y, "no label for", k, [t for _, t in labels if k[:4] in t][:8])
        if y in (1991, 1996, 2010): print(y, names)
        d = None
        for f in [f for f in (f"pos{y}.csv", f"pos{y}.csv.zip", f"pos{y}.dta", f"pos{y}.dta.zip", *[h for h in have if re.search(r"\.(csv|dta)(\.zip)?$", h)])]:
            a = web.get(f"https://data.nber.org/pos/{y}/{f}", timeout=900); print("  ", f, a.status_code, len(a.content))
            if a.ok: d = table(a.content, f, names)
            if d is not None: break
        if d is None: print(y, "no table"); continue
        d.columns = [names[c.lower()] for c in d.columns]
        n = len(d); d["category"] = d.category.str.extract(r"(\d+)")[0].str.zfill(2); h = d[d.category == "01"].copy(); h["active"] = h.end.fillna("0").str.replace(".0", "", regex=False).str.strip().str.strip("0").isin(["", "nan"])
        print(y, f"{n:,} rows, {len(h):,} hospitals, {h.active.sum():,} active;", "radiation", h[h.active].radiation.value_counts(dropna=False).to_dict(), "subtypes", h[h.active].subtype.value_counts().head(8).to_dict(), flush=True)
        parts.append(h.assign(year=y))
    except Exception as e: print(y, "failed", type(e).__name__, str(e)[:300], flush=True)
if parts: d = pd.concat(parts, ignore_index=True); d.to_csv("look/hospitals-old.csv.gz", index=False); print(d.shape, list(d.columns)); print(d.sample(5, random_state=1).T.to_string())
