import io, re, time, zipfile, requests, pandas as pd
from pathlib import Path
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io drive times to cancer care"
out = Path("look")
# 1. Who held a Cancer Center Support Grant (P30) in each fiscal year, from NIH RePORTER
rows = []
for years in [list(range(a, min(a + 4, 2028))) for a in range(1985, 2028, 4)]:
    offset = 0
    while True:
        a = web.post("https://api.reporter.nih.gov/v2/projects/search", json={"criteria": {"activity_codes": ["P30"], "agencies": ["NCI"], "fiscal_years": years}, "include_fields": ["ProjectNum", "CoreProjectNum", "FiscalYear", "Organization", "ProjectTitle", "ProjectStartDate", "ProjectEndDate", "AwardNoticeDate", "AwardAmount", "AwardType", "SubprojectId"], "limit": 500, "offset": offset, "sort_field": "fiscal_year", "sort_order": "asc"}, timeout=90)
        if not a.ok: print(years, a.status_code, a.text[:300]); break
        j = a.json(); total = j["meta"]["total"]
        for p in j["results"]:
            if p.get("subproject_id"): continue
            o = p.get("organization") or {}
            rows.append({"fy": p["fiscal_year"], "num": p["project_num"], "core": p["core_project_num"], "type": p.get("award_type"), "org": o.get("org_name"), "city": o.get("org_city"), "state": o.get("org_state"), "title": p.get("project_title"), "start": (p.get("project_start_date") or "")[:10], "end": (p.get("project_end_date") or "")[:10], "notice": (p.get("award_notice_date") or "")[:10], "amount": p.get("award_amount")})
        offset += 500; time.sleep(1.1)
        if offset >= total or offset > 14500: break
    print(years, total, len(rows), flush=True)
d = pd.DataFrame(rows); d.to_csv(out / "p30.csv", index=False); print(d.groupby("fy").core.nunique().to_dict())
# 2. Hospitals with radiation therapy in Medicare's Provider of Services files
def links(url):
    a = web.get(url, timeout=60); return [l for l in re.findall(r'href="([^"?]+)"', a.text) if not l.startswith("/")] if a.ok else [str(a.status_code)]
print("cms/pos/csv", links("https://data.nber.org/cms/pos/csv/")[:80])
for y in (1991, 1996, 2000, 2005, 2010, 2015, 2019, 2022):
    print(y, links(f"https://data.nber.org/pos/{y}/")[:30])
def table(y):
    for name in (f"https://data.nber.org/pos/{y}/pos{y}.csv.zip", f"https://data.nber.org/pos/{y}/pos{y}.csv", f"https://data.nber.org/cms/pos/csv/pos{y}.csv.zip", f"https://data.nber.org/cms/pos/csv/pos{y}.csv"):
        a = web.get(name, timeout=600)
        if a.ok and len(a.content) > 1e5:
            raw = a.content
            if name.endswith("zip"):
                z = zipfile.ZipFile(io.BytesIO(raw)); raw = z.read(max(z.namelist(), key=lambda n: z.getinfo(n).file_size))
            return name, pd.read_csv(io.BytesIO(raw), dtype=str, encoding="latin-1", low_memory=False)
    return None, None
for y in range(1990, 2023):
    try:
        name, t = table(y)
        if t is None: print(y, "no file"); continue
        t.columns = [c.lower() for c in t.columns]
        find = [c for c in t.columns if re.search(r"rdlgy|radi|thrptc|radthr|onclg|cancer|megav", c)]
        print(y, name.rsplit("/", 1)[-1], t.shape, "columns:", find, {c: t[c].value_counts().head(5).to_dict() for c in find[:8]}, flush=True)
        if y in (1991, 2000, 2010, 2022): print("   all:", list(t.columns)[:400])
    except Exception as e: print(y, "failed", type(e).__name__, str(e)[:200], flush=True)
