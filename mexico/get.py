"""CONAPO's marginalization index of the municipalities, localities and urban AGEB of Mexico, as plain tables: python mexico/get.py"""
import io, zipfile, requests, pandas as pd
from pathlib import Path
BASE = "https://conapo.segob.gob.mx/work/models/CONAPO/Datos_Abiertos/"
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io indice de marginacion"; out = Path("mexico/raw"); out.mkdir(exist_ok=True)
def get(url):
    for k in range(5):
        try: a = web.get(BASE + url, timeout=600); a.raise_for_status(); return a.content
        except Exception as e: print("again", url, type(e).__name__, str(e)[:120], flush=True)
    raise SystemExit("no " + url)
def sheets(raw, name):
    if name.lower().endswith((".xlsx", ".xls")): return pd.read_excel(io.BytesIO(raw), sheet_name=None, dtype=str)
    return {name: pd.read_csv(io.BytesIO(raw), dtype=str, encoding="latin-1")}
for url, keep in (("Municipio/IMM_2020.xlsx", "municipio-2020"), ("Municipio/IMM_DP2_2015.xlsx", "municipio-2015"), ("Municipio/IMM_DP2_2010.xlsx", "municipio-2010"), ("Localidad/IML_2020.zip", "localidad-2020"), ("Marginacion/IMU_2020.zip", "ageb-2020")):
    raw = get(url); files, parts = {url: raw}, []
    if url.endswith(".zip"): z = zipfile.ZipFile(io.BytesIO(raw)); files = {n: z.read(n) for n in z.namelist() if n.lower().endswith((".xlsx", ".xls", ".csv"))}; print(url, z.namelist())
    for name, r in files.items():
        for sheet, d in sheets(r, name).items():
            print(f"== {name} [{sheet}] {d.shape}"); print(d.head(3).to_string()[:300]); print(d.tail(2).to_string()[:200], flush=True)
            if len(d) > 500: parts.append(d)
    d = pd.concat([x for x in parts if list(x.columns) == list(parts[-1].columns)], ignore_index=True); print(keep, d.shape, [x.shape for x in parts]); d.to_csv(out / f"{keep}.csv.gz", index=False)
