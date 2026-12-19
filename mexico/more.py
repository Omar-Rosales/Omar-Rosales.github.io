"""Is there an index of 2010 by the new method for localities and AGEB as well? python mexico/more.py"""
import requests, zipfile, io
BASE = "https://conapo.segob.gob.mx/work/models/CONAPO/Datos_Abiertos/"; web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io indice de marginacion"
for u in ("Localidad/IML_DP2_2010.zip", "Localidad/IML_DP2_2010.xlsx", "Marginacion/IMU_DP2_2010.zip", "Marginacion/IMU_DP2_2010.xlsx", "Marginacion/IMU_2010.zip", "Localidad/IML_2010.zip", "Localidad/IML_2010_DP2.zip", "Marginacion/IMU_2010_DP2.zip", "AGEB/IMU_DP2_2010.zip", "Agebs/IMU_DP2_2010.zip"):
    try:
        a = web.get(BASE + u, timeout=300); print(a.status_code, a.headers.get("content-type"), len(a.content), u, zipfile.ZipFile(io.BytesIO(a.content)).namelist()[:4] if a.content[:2] == b"PK" else "", flush=True)
    except Exception as e: print(type(e).__name__, u)
for p in ("https://www.gob.mx/conapo/documentos/indices-de-marginacion-2020-284372", "https://conapo.segob.gob.mx/es/CONAPO/Datos_Abiertos_del_Indice_de_Marginacion"):
    try:
        a = web.get(p, timeout=120); import re; print(p, a.status_code, len(a.text)); print("\n".join(sorted(set(re.findall(r'href="([^"]*(?:DP2|IM[LMUC]_|marginacion)[^"]*\.(?:zip|xlsx?|csv|pdf))"', a.text, re.I)))[:60]))
    except Exception as e: print(type(e).__name__, str(e)[:100], p)
