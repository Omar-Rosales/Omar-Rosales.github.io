"""Turns CONAPO's marginalization index of Mexico into the files that the page reads, and into the files to download.

python build.py <folder with municipio-{2010,2015,2020}.csv.gz, localidad-2020.csv.gz and ageb-2020.csv.gz> <map.gz> <folder for the page> [<folder for the downloads>]

get.py of the project downloads the tables from CONAPO. The map comes from INEGI's geostatistical framework (December 2025), simplified
with mapshaper. The quintiles are made here: every fifth has the same number of people, from the least to the most marginalized places.
"""
import json
import shutil
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "places"))
from pack import pack, write_gz  # noqa: E402
from entrega import diccionario, write_zip  # noqa: E402

YEARS = [2010, 2015, 2020]
GRADES = ["Muy bajo", "Bajo", "Medio", "Alto", "Muy alto"]
INDICATORS = ["ANALF", "SBASC", "OVSDE", "OVSEE", "OVSAE", "OVPT", "VHAC", "PL.5000", "PO2SM"]
NUMBER = lambda s: pd.to_numeric(s, errors="coerce")


def fifths(index, people):
    """1 for the fifth of the people who live in the least marginalized places, 5 for the most. A high index means little marginalization."""
    o = np.argsort(-index, kind="stable")
    share = np.empty(len(index))
    share[o] = (np.cumsum(people[o]) - people[o] / 2) / people.sum()
    return np.minimum(5, np.floor(share * 5) + 1)


def read(source, name, year, code, people):
    d = pd.read_csv(source / f"{name}-{year}.csv.gz", dtype=str)
    d = d.rename(columns={f"IM_{year}": "im", f"GM_{year}": "gm", "IMN_2020": "imn", f"IMN_{year}": "imn", code: "clave", people: "pob"})
    d = d[d.clave.notna() & d.im.notna()].copy()
    for c in ("im", "imn", "pob", *[c for c in INDICATORS if c in d]):
        d[c] = NUMBER(d[c])
    d = d[d.im.notna()].sort_values("clave", ignore_index=True)
    assert not d.clave.duplicated().any() and set(d.gm) <= set(GRADES), (name, year, set(d.gm))
    d["grado"] = d.gm.map({g: i for i, g in enumerate(GRADES)})
    d["quintil"] = fifths(d.im.to_numpy(), d["pob"].fillna(0).to_numpy()).astype(int)
    ratio = d.im / d.imn
    assert ratio.max() - ratio.min() < 1e-6 * ratio.max(), (name, year, ratio.min(), ratio.max())
    return d, float(ratio.median())


def main(source, outlines, page, downloads=None):
    source, page = Path(source), Path(page)
    mun, top = {}, {}
    for y in YEARS:
        mun[y], top[y] = read(source, "municipio", y, "CVE_MUN", "POB_TOT")
    now = mun[2020]
    # CONAPO writes some names in two ways, such as Distrito Federal and Ciudad de México. Every file gets the names of 2020.
    states, towns = dict(zip(now.CVE_ENT, now.NOM_ENT)), dict(zip(now.clave, now.NOM_MUN))
    named = lambda d: d.assign(NOM_ENT=d.clave.str[:2].map(states), NOM_MUN=d.clave.str[:5].map(towns).fillna(d.NOM_MUN))
    mun = {y: named(d) for y, d in mun.items()}
    at = {y: d.set_index("clave").reindex(now.clave) for y, d in mun.items()}
    for y in YEARS:                         # the place from the most to the least marginalized
        at[y]["lugar"] = at[y].im.rank(method="first")
    listed = lambda v, digits=None: [None if pd.isna(x) else int(x) if digits is None else round(float(x), digits) for x in v]
    book = {"anios": YEARS, "claves": now.clave.tolist(), "nombres": now.NOM_MUN.tolist(), "estados": dict(zip(now.CVE_ENT, now.NOM_ENT)), "tope": [round(top[y], 6) for y in YEARS],
            **{k: [listed(at[y][c], d) for y in YEARS] for k, c, d in (("pob", "pob", None), ("im", "im", 4), ("grado", "grado", None), ("quintil", "quintil", None), ("lugar", "lugar", None))},
            "indicadores": {k: [listed(at[y][k], 1) for y in YEARS] for k in INDICATORS},
            "pais": {k: [round(float(np.average(mun[y][k], weights=mun[y]["pob"])), 1) for y in YEARS] for k in INDICATORS}}
    write_gz(page / "municipios.gz", book)
    shutil.copy(outlines, page / "mapa.gz")
    small = {"niveles": {}}
    files = {}
    for level, name, code, people in (("localidades", "localidad", "CVE_LOC", "POB_TOT"), ("ageb", "ageb", "CVE_AGEB", "POB_TOTAL")):
        d, limit = read(source, name, 2020, code, people)
        d = named(d)
        small["niveles"][level] = {"tope": round(limit, 6), "lugares": len(d), "personas": int(d["pob"].sum())}
        for st, g in d.groupby(d.clave.str[:2]):
            col = lambda c: g[c].to_numpy(float)[:, None]
            write_gz(page / f"{level}/{st}.gz", pack(g.clave.tolist(), {"im": (2020, 100, col("im")), "grado": (2020, 1, col("grado")), "quintil": (2020, 1, col("quintil"))}))
        files[level] = d
        print(level, f"{len(d):,} places, {d['pob'].sum():,.0f} people, limit {limit:.4f}", d.gm.value_counts().to_dict())
    small["niveles"]["municipios"] = {"lugares": [len(mun[y]) for y in YEARS], "personas": [int(mun[y]["pob"].sum()) for y in YEARS]}
    (page / "index.json").write_text(json.dumps(small, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    for y in YEARS:
        g = mun[y].groupby("gm")["pob"].agg(["size", "sum"]).reindex(GRADES)
        print(y, f"limit {top[y]:.4f}", {k: (int(n), f"{p / g['sum'].sum():.1%}") for k, (n, p) in g.iterrows()})
    print({p.name: round((sum(f.stat().st_size for f in p.rglob("*.gz")) if p.is_dir() else p.stat().st_size) / 1e6, 3) for p in page.iterdir()}, "MB")
    if downloads:
        share(Path(downloads), page, mun, files)


def share(out, page, mun, files):
    out.mkdir(parents=True, exist_ok=True)
    said = [("im", "Valor del índice de marginación. Un valor alto significa poca marginación.", "sin unidad", "mayor que 0"), ("im_normalizado", "El mismo valor en una escala de 0 a 1. Cerca de 1 hay poca marginación.", "sin unidad", "0 a 1"), ("im_grado", "Grado de marginación, según CONAPO.", "texto", "Muy bajo, Bajo, Medio, Alto o Muy alto"),
            ("im_quintil", "Quinta parte de la población del país a la que pertenece el lugar, del menos al más marginado. No es de CONAPO, se calculó para este archivo.", "quintil de la población", "1 (menos marginado) a 5 (más marginado)")]
    meaning = {"ANALF": ("analfabetismo", "Población de 15 años o más que no sabe leer ni escribir."), "SBASC": ("sin_educacion_basica", "Población de 15 años o más sin educación básica."), "OVSDE": ("sin_drenaje_ni_excusado", "Ocupantes de viviendas sin drenaje ni excusado."), "OVSEE": ("sin_electricidad", "Ocupantes de viviendas sin energía eléctrica."), "OVSAE": ("sin_agua_entubada", "Ocupantes de viviendas sin agua entubada."),
               "OVPT": ("piso_de_tierra", "Ocupantes de viviendas con piso de tierra."), "VHAC": ("hacinamiento", "Viviendas con hacinamiento."), "PL.5000": ("localidades_pequenas", "Población que vive en localidades de menos de 5,000 habitantes."), "PO2SM": ("menos_de_2_salarios", "Población ocupada con ingresos menores a 2 salarios mínimos.")}
    know = ["Un valor alto del índice significa poca marginación. El grado dice lo mismo con palabras.", "El índice describe lugares, no personas. En un municipio con grado muy bajo también viven personas con muchas carencias.",
            "No compares el valor del índice entre años. CONAPO cambió de método para acercarse a eso, pero un análisis publicado en 2023 muestra que esas comparaciones solo son aproximadas: https://doi.org/10.18381/eq.v20i1.7294",
            "CONAPO calculó 2010 y 2015 otra vez con el método de 2020, como referencia. Esos valores no reemplazan los que publicó en 2012 y 2016."]
    sources = ["Índice de marginación: Consejo Nacional de Población (CONAPO), datos abiertos, https://www.gob.mx/conapo/documentos/indices-de-marginacion-2020-284372", "CONAPO lo calculó con el Censo de Población y Vivienda 2010 y 2020 y la Encuesta Intercensal 2015 del INEGI."]
    sizes = {}
    tables = []
    for y, d in mun.items():
        t = pd.DataFrame({"clave": d.clave, "estado": d.NOM_ENT, "municipio": d.NOM_MUN, "anio": y, "poblacion": d["pob"].astype(int), "im": d.im.round(4), "im_normalizado": d.imn.round(4), "im_grado": d.gm, "im_quintil": d.quintil, "im_lugar": d.im.rank(method="first").astype(int)})
        for k, (name, _) in meaning.items():
            t[name] = d[k].round(2)
        tables.append(t)
    t = pd.concat(tables, ignore_index=True)
    rows = [("clave", "Clave del municipio, con la del estado al inicio.", "texto de 5 dígitos", ""), ("estado", "Nombre del estado.", "texto", "los 32 estados"), ("municipio", "Nombre del municipio en 2020.", "texto", ""), ("anio", "Año del índice.", "año", "2010, 2015 o 2020"), ("poblacion", "Personas que vivían ahí ese año.", "personas", "1 o más"), *said, ("im_lugar", "Lugar en el país, del más al menos marginado.", "lugar", f"1 (el más marginado) a {len(mun[2020]):,} en 2020"), *[(name, text, "porcentaje", "0 a 100") for name, text in meaning.values()]]
    example = t[(t.clave == "07078") & (t.anio == 2020)].iloc[0].to_dict()
    sizes["marginacion-municipios"] = write_zip(out / "marginacion-municipios.zip", {"marginacion-municipios.csv": ("el índice de cada municipio en 2010, 2015 y 2020, con sus nueve indicadores", t)}, diccionario(rows, example), title="Índice de marginación por municipio, 2010, 2015 y 2020", about=["El índice de marginación de CONAPO para todos los municipios de México. Cada fila es un municipio en un año."], know=know, sources=sources, path="indice-de-marginacion/", codes=["clave"])
    print("municipios", f"{len(t):,} rows, {sizes['marginacion-municipios'] / 1e6:.1f} MB")
    for level, digits, what, names, few in (("localidades", 9, "localidad", {"NOM_ENT": "estado", "NOM_MUN": "municipio", "NOM_LOC": "localidad"}, "Las localidades con una o dos viviendas van juntas por municipio, con una clave que termina en 9999."), ("ageb", 13, "AGEB urbana", {"NOM_ENT": "estado", "NOM_MUN": "municipio", "NOM_LOC": "localidad"}, "Una AGEB es un grupo de manzanas. El índice solo cubre las AGEB urbanas.")):
        d = files[level]
        t = pd.DataFrame({"clave": d.clave, **{v: d[k] for k, v in names.items()}, "poblacion": d["pob"].astype("Int64"), "im": d.im.round(4), "im_normalizado": d.imn.round(4), "im_grado": d.gm, "im_quintil": d.quintil})
        rows = [("clave", f"Clave de la {what}, con la del estado y la del municipio al inicio.", f"texto de {digits} caracteres", ""), *[(v, f"Nombre {'del estado' if v == 'estado' else 'del municipio' if v == 'municipio' else 'de la localidad'}.", "texto", "") for v in names.values()], ("poblacion", "Personas que vivían ahí en 2020.", "personas", "0 o más"), *said]
        example = t[t.clave.str.startswith("07078")].iloc[0].to_dict()
        sizes[f"marginacion-{level}"] = write_zip(out / f"marginacion-{level}-2020.zip", {f"marginacion-{level}-2020.csv": ("el índice de 2020", t)}, diccionario(rows, example), title=f"Índice de marginación por {what}, 2020", about=[f"El índice de marginación de CONAPO para cada {what} de México. Cada fila es una {what}."], know=[*know[:2], few, "Los índices de municipio, localidad y AGEB se calculan aparte. Sus valores no se comparan entre sí."], sources=sources, path="indice-de-marginacion/", codes=["clave"])
        print(level, f"{len(t):,} rows, {sizes[f'marginacion-{level}'] / 1e6:.1f} MB")
    (page / "downloads.json").write_text(json.dumps(sizes))


if __name__ == "__main__":
    main(*sys.argv[1:5])
