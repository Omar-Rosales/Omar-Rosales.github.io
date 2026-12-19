"""Escribe casos.json: listas con claves de cada tipo y lo que la versión de Python les agrega. La página tiene que dar lo mismo."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
import indice_marginacion as s  # noqa: E402

rng, out = np.random.default_rng(3), []
mun = json.loads(s._leer("municipios.gz", ROOT))["claves"]
for way, claves in (("mun", [*mun, "02007", "02006", "33001", "4001"]), ("loc", [*s._estado("localidades", "20", ROOT)[0], *s._estado("localidades", "01", ROOT)[0], "010019998", "10010001"]), ("ageb", [*s._estado("ageb", "09", ROOT)[0], *s._estado("ageb", "02", ROOT)[0], "0900200010000", "20010001006A"])):
    for rule in ("cerca", "2015"):
        algunas = [str(c) for c in rng.choice(np.array(claves), 60)] + claves[-4:]
        anios = [int(y) for y in rng.integers(2005, 2027, len(algunas))]
        d = s.agregar_marginacion(pd.DataFrame({"clave": algunas, "anio": anios}), "clave", "anio", None if rule == "cerca" else int(rule), fuente=ROOT)
        cols = ["im", "im_normalizado", "im_grado", "im_quintil", "im_anio", "im_nota"]
        rows = [[None if v is None or pd.isna(v) else v if isinstance(v, str) else round(float(v), 9) for v in r] for r in d[cols].itertuples(index=False)]
        out.append({"way": way, "rule": rule, "codes": algunas, "years": anios, "rows": rows})
(HERE / "casos.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(len(out), "listas,", sum(r[-1] == "" for c in out for r in c["rows"]), "de", sum(len(c["rows"]) for c in out), "filas con índice")
