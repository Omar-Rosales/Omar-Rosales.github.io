"""Gets the outlines of the municipalities from INEGI and makes them small enough for a page: python mapa.py <mapa.gz>   needs Node, for mapshaper"""
import gzip
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen

URL = "https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/"
with tempfile.TemporaryDirectory() as folder:
    for e in range(1, 33):
        with urlopen(Request(f"{URL}{e:02d}", headers={"User-Agent": "omar-rosales.github.io"}), timeout=600) as answer:
            d = json.load(answer)
        for x in d["features"]:
            x["properties"] = {"id": x["properties"]["cvegeo"]}
        Path(folder, f"{e:02d}.json").write_text(json.dumps({"type": "FeatureCollection", "features": d["features"]}))
    files = [str(Path(folder, f"{e:02d}.json")) for e in range(1, 33)]
    subprocess.run(["npx", "--yes", "mapshaper@0.6.102", "-i", *files, "combine-files", "snap", "-merge-layers", "-simplify", "weighted", "10%", "keep-shapes", "-simplify", "weighted", "30%", "keep-shapes", "-clean", "-o", f"{folder}/map.json", "format=topojson", "id-field=id", "quantization=60000"], check=True)
    t = json.loads(Path(folder, "map.json").read_text())
shapes = sorted(({"i": g["id"], **({"t": 1} if g["type"] == "MultiPolygon" else {}), "a": g["arcs"]} for g in next(iter(t["objects"].values()))["geometries"]), key=lambda s: s["i"])
raw = json.dumps({"k": t["transform"], "arcs": [[v for p in a for v in p] for a in t["arcs"]], "shapes": shapes}, separators=(",", ":")).encode()
Path(sys.argv[1]).write_bytes(gzip.compress(raw, 9, mtime=0))
print(len(shapes), "municipalities")
