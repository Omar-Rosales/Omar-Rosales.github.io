"""Compara la versión de Python con los archivos de la página y escribe casos.json: python hacer_casos.py <mortalidad-cancer-por-anio.zip>

La versión de Python parte de los archivos de descarga y hace las cuentas por su lado. Aquí se comprueba que da lo mismo que los
archivos de la página en todos los tipos de cáncer, sexos y periodos. Los casos que guarda son los que la prueba de la página
compara después con lo que la página lee y calcula en el navegador.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(ROOT / "places"))
from mortalidad_por_cancer import OMS, leer, mortalidad  # noqa: E402
from pack import unpack  # noqa: E402

datos, page = leer(sys.argv[1]), HERE.parent / "data"
index = json.loads((page / "index.json").read_text(encoding="utf-8"))
towns = json.loads(gzip.decompress((page / "municipios.gz").read_bytes()))
names, rng = {"a": "ambos", "m": "mujeres", "h": "hombres"}, np.random.default_rng(29)
always = ["20067", "07023", "02001", "02006", "02002", "02007", "09007", "24059", "24028", "20444", "07052", "14039", "19039", "31050", "12028", "12079", "30211", "25020"]
num = lambda v, k: None if v is None or np.isnan(v) else round(float(v), k)
cases, combos, most = [], 0, {"esperadas": 0.0, "tasa": 0.0}
for pair in index["pares"]:
    group, letter = pair.split("-")
    ids, layers, head = unpack((page / f"capas/{pair}.gz").read_bytes())
    assert ids == towns["claves"]
    for k, (a, b) in enumerate(index["periodos"]):
        t = mortalidad(datos, grupo=group, sexo=names[letter], desde=a, hasta=b)
        top, mun = t.iloc[:33], t.iloc[33:].reset_index(drop=True)
        assert list(mun.clave) == ids and list(top.clave) == [f"{n:02d}" for n in range(33)]
        # every municipality, state and the country against the files of the page
        assert (mun.defunciones.to_numpy() == layers["d"][1][:, k]).all() and (top.defunciones.to_numpy() == np.array(head["estados"]["d"])[:, k]).all(), (pair, k)
        expected = (layers["e"][1][:, k] * 128 + layers["ef"][1][:, k]) / 2.0 ** layers["ex"][1][:, k]
        most["esperadas"] = max(most["esperadas"], float((np.abs(mun.esperadas - expected) / np.maximum(mun.esperadas, 1e-300)).max()))
        assert most["esperadas"] < 2.5e-7 and np.abs(top.esperadas - np.array(head["estados"]["e"])[:, k]).max() < 5.1e-7, (pair, k)
        for layer, column in (("t", "tasa"), ("li", "tasa_li"), ("ls", "tasa_ls")):
            seen = layers[layer][1][:, k]
            assert (np.isnan(seen) == mun[column].isna().to_numpy()).all(), (pair, k, layer)
            if (~np.isnan(seen)).any():
                most["tasa"] = max(most["tasa"], float(np.nanmax(np.abs(mun[column] - seen))))
            assert np.abs(top[column] - np.array(head["estados"][layer], float)[:, k]).max() < .0501, (pair, k, layer)
        assert most["tasa"] < .0501, (pair, k)
        # the expected deaths of the country are its deaths
        assert abs(top.esperadas[0] - top.defunciones[0]) < 1e-6 * max(top.defunciones[0], 1)
        combos += 1
        some = [*always, *rng.choice(ids, 2)] if k == 5 or group == "todos" else list(rng.choice(ids, 2))
        for clave in dict.fromkeys(some):
            r = mun.iloc[ids.index(clave)]
            cases.append([clave, group, letter, k, int(r.defunciones), num(r.esperadas, 12), num(r.razon, 9), num(r.razon_li, 9), num(r.razon_ls, 9), num(r.tasa, 6), num(r.tasa_li, 6), num(r.tasa_ls, 6), r.junto_con])
        for clave in ("00", f"{1 + (combos % 32):02d}"):
            r = top.iloc[int(clave)]
            cases.append([clave, group, letter, k, int(r.defunciones), num(r.esperadas, 12), num(r.razon, 9), num(r.razon_li, 9), num(r.razon_ls, 9), num(r.tasa, 6), num(r.tasa_li, 6), num(r.tasa_ls, 6), ""])

# What the page does not have: other ages and other years. The pieces have to add up to the whole.
whole = mortalidad(datos, "pulmon", "ambos", 2020, 2024)
young, old = mortalidad(datos, "pulmon", "ambos", 2020, 2024, edades=(0, 64)), mortalidad(datos, "pulmon", "ambos", 2020, 2024, edades=(65, None))
assert (young.defunciones + old.defunciones == whole.defunciones).all() and np.allclose(young.esperadas + old.esperadas, whole.esperadas, rtol=1e-9, atol=1e-9)
by_year = sum(mortalidad(datos, "todos", "ambos", y, y).defunciones[0] for y in range(2015, 2025))
assert by_year == mortalidad(datos, "todos", "ambos", 2015, 2024).defunciones[0]
same = mortalidad(datos, "mama", desde=2015, hasta=2024, estandar=OMS)
assert same.equals(mortalidad(datos, "mama", "mujeres", 2015, 2024))
for wrong in (dict(grupo="mama", sexo="hombres"), dict(grupo="no"), dict(desde=1999), dict(edades=(3, 20)), dict(estandar=[1, 2, 3])):
    try:
        mortalidad(datos, **wrong)
    except ValueError:
        continue
    raise AssertionError(wrong)

(HERE / "casos.json").write_text(json.dumps({"columnas": ["clave", "grupo", "sexo", "periodo", "defunciones", "esperadas", "razon", "razon_li", "razon_ls", "tasa", "tasa_li", "tasa_ls", "junto_con"], "combinaciones": combos, "casos": cases},
                                            separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
print(f"{combos} combinaciones de tipo de cáncer, sexo y periodo iguales a los archivos de la página; {len(cases):,} casos guardados; mayor diferencia {most}")
