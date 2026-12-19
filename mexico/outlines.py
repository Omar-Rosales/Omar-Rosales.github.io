"""The outlines of the municipalities and states of Mexico from INEGI's web service, made simple for a map in the browser.
python mexico/outlines.py -> mexico/municipios.json.gz (GeoJSON, simplified by mapshaper), mexico/claves.csv"""
import csv, gzip, json, subprocess, time
from pathlib import Path
import requests
web = requests.Session(); web.headers["User-Agent"] = "omar-rosales.github.io indice de marginacion"
out = Path("mexico"); work = Path("/tmp/mx"); work.mkdir(exist_ok=True); rows = []
for e in range(1, 33):
    for k in range(5):
        try:
            a = web.get(f"https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/{e:02d}", timeout=600); a.raise_for_status(); d = a.json(); break
        except Exception as error: print("again", e, type(error).__name__, str(error)[:100], flush=True); time.sleep(10 * (k + 1))
    f = d["features"]; print(f"{e:02d}", len(f), f"{len(a.content) / 1e6:.1f} MB", d["metadatos"].get("Fuente_informacion_vectorial"), flush=True)
    for x in f:
        p = x["properties"]; rows.append((p["cvegeo"], p["nomgeo"], p.get("pob_total", ""), p.get("nom_cab", ""))); x["properties"] = {"id": p["cvegeo"]}
    (work / f"{e:02d}.json").write_text(json.dumps({"type": "FeatureCollection", "features": f}))
with open(out / "claves.csv", "w", newline="") as f: w = csv.writer(f); w.writerow(["clave", "nombre", "poblacion_2020", "cabecera"]); w.writerows(rows)
print(len(rows), "municipalities")
run = lambda *a: print(subprocess.run(a, capture_output=True, text=True).stderr[-1500:], flush=True)
files = [str(work / f"{e:02d}.json") for e in range(1, 33)]
for name, keep in (("municipios", "3%"), ("municipios-fino", "10%")):
    run("npx", "--yes", "mapshaper@0.6.102", "-i", *files, "combine-files", "snap", "-merge-layers", "-simplify", "weighted", keep, "keep-shapes", "-clean", "-o", str(work / f"{name}.json"), "format=geojson", "precision=0.0005")
    raw = (work / f"{name}.json").read_bytes(); (out / f"{name}.json.gz").write_bytes(gzip.compress(raw, 9, mtime=0)); print(name, len(raw) / 1e6, "MB", (out / f"{name}.json.gz").stat().st_size / 1e6, "MB zipped", len(json.loads(raw)["features"]), "shapes")
