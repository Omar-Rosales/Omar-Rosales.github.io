import io, re, time, zipfile, requests, pandas as pd
web = requests.Session(); web.headers["User-Agent"] = "Mozilla/5.0 (omar-rosales.github.io indice de marginacion)"
def links(url):
    try: a = web.get(url, timeout=60)
    except Exception as e: print(url, e); return []
    print(url, a.status_code, len(a.text)); return re.findall(r'href="([^"]+)"', a.text)
seen = []
for p in ("", "?page=1", "?page=2", "?page=3"):
    for l in links("https://datos.gob.mx/dataset/indices_marginacion" + p):
        if re.search(r"csv|zip|xls|resource", l, re.I) and l not in seen: seen.append(l); print("   ", l)
for l in links("https://www.gob.mx/conapo/documentos/indices-de-marginacion-2020-284372"):
    if re.search(r"conapo|datos|\.(csv|zip|xlsx?|rar)", l, re.I) and "/work/" in l or re.search(r"\.(csv|zip|xlsx?|rar)$", l, re.I): seen.append(l); print("  gob", l)
B = "https://conapo.segob.gob.mx/work/models/CONAPO/Marginacion/Datos_Abiertos/"
seen += [B + x for x in ("Municipio/IMM_2020.xls", "Municipio/IMM_2020.csv", "Municipio/IMM_2015.xls", "Municipio/IMM_2010.xls", "Municipio/IMM_DP2_2010.xls", "Municipio/IMM_DP2_2015.xls", "Municipio/Base_Indice_de_marginacion_municipal_90-15.csv", "AGEB_urb/IMU_2020.zip", "AGEB_urb/IMU_2020.xls", "AGEB_urb/IMU_2010.xls", "AGEB/IMU_2020.zip")]
seen += ["http://www.conapo.gob.mx/work/models/CONAPO/Resource/1755/1/images/Base_Indice_de_marginacion_municipal_90-15.csv", "http://www.conapo.gob.mx/work/models/CONAPO/intranet/Indices_de_Marginacion/Datos_Abiertos/Municipio/Base_Indice_de_marginacion_municipal_90-15.csv"]
done = set()
for u in seen:
    if not re.search(r"\.(csv|zip|xlsx?|rar)$", u, re.I) or u in done: continue
    done.add(u)
    if u.startswith("/"): u = "https://datos.gob.mx" + u
    try:
        a = web.get(u, timeout=120); print("\n", u, a.status_code, a.headers.get("content-type"), len(a.content), flush=True)
        if not a.ok or len(a.content) < 2000 or "html" in a.headers.get("content-type", ""): continue
        raw, name = a.content, u
        if u.lower().endswith("zip"):
            z = zipfile.ZipFile(io.BytesIO(raw)); print("   ", [(n, z.getinfo(n).file_size) for n in z.namelist()][:12]); name = max(z.namelist(), key=lambda n: z.getinfo(n).file_size); raw = z.read(name)
        if name.lower().endswith("csv"):
            for enc in ("utf-8-sig", "latin-1"):
                try: t = raw.decode(enc); break
                except UnicodeDecodeError: pass
            print("   ", enc, repr(t[:900]))
        elif re.search(r"xlsx?$", name, re.I):
            for k, v in pd.read_excel(io.BytesIO(raw), sheet_name=None, header=None, nrows=8).items(): print("   sheet", k, v.shape, v.head(7).values.tolist()[:7])
    except Exception as e: print("   failed", type(e).__name__, str(e)[:200])
