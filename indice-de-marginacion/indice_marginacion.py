"""Agrega el índice de marginación de CONAPO a una tabla con claves del INEGI, con los mismos números que la página.

    import pandas as pd
    from indice_marginacion import agregar_marginacion

    casos = pd.read_csv("casos.csv", dtype={"clave_municipio": str})
    casos = agregar_marginacion(casos, clave="clave_municipio", anio="anio_dx")

Sirven las claves de municipio (5 dígitos), localidad (9) y AGEB (13 caracteres). Un valor alto del índice significa poca marginación.
Cómo se preparó: https://omar-rosales.github.io/indice-de-marginacion/
Cita a CONAPO como la fuente del índice, y esta herramienta: Rosales O. Buscador del índice de marginación. 2026.
https://omar-rosales.github.io/indice-de-marginacion/

Copyright (c) 2026 Omar Rosales. Licencia MIT, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import gzip
import json
import re
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd

SITIO = "https://omar-rosales.github.io/"
CARPETA = "indice-de-marginacion/data/"
GRADOS = np.array(["Muy bajo", "Bajo", "Medio", "Alto", "Muy alto"], object)
LARGO = {"municipio": 5, "localidad": 9, "ageb": 13}
_guardado = {}


def _leer(nombre, fuente):
    """Un archivo del sitio, o de una copia en una carpeta, ya descomprimido"""
    llave = str(fuente), nombre
    if llave not in _guardado:
        if str(fuente).startswith("http"):
            for k in range(4):
                try:
                    with urlopen(Request(str(fuente).rstrip("/") + "/" + CARPETA + nombre, headers={"User-Agent": "Python, omar-rosales.github.io"}), timeout=120) as r:
                        crudo = r.read()
                    break
                except (HTTPError, URLError, TimeoutError) as error:
                    if isinstance(error, HTTPError) and error.code == 404 or k == 3:
                        raise
                    time.sleep(2 ** k)
        else:
            crudo = (Path(fuente) / CARPETA / nombre).read_bytes()
        _guardado[llave] = gzip.decompress(crudo) if crudo[:2] == b"\x1f\x8b" else crudo
    return _guardado[llave]


def _estado(nivel, st, fuente):
    """El índice, el grado y el quintil de todos los lugares de un estado"""
    crudo = _leer(f"{nivel}/{st}.gz", fuente)
    corte = crudo.index(b"\n")
    cabeza, en, capas = json.loads(crudo[:corte]), corte + 1, {}
    claves = pd.Index([cabeza["start"] + c for c in cabeza["ids"].split(" ")])
    for capa in cabeza["layers"]:
        tipo = "<u2" if capa["bytes"] == 2 else "u1"
        capas[capa["key"]] = np.frombuffer(crudo, tipo, len(claves), en) / capa["scale"]
        en += len(claves) * capa["bytes"]
    return claves, capas


def _limpiar(serie):
    """Las claves como texto con el cero del inicio, y el nivel de cada una"""
    t = serie.astype("string").str.strip().str.replace(r"^'", "", regex=True).str.replace(r"\.0+$", "", regex=True).str.replace(r"[\s-]", "", regex=True).str.upper()
    rota = t.str.fullmatch(r"\d+(\.\d+)?E\+?\d+").fillna(False).astype(bool)
    nivel = pd.Series(None, serie.index, object)
    nivel[t.str.fullmatch(r"\d{4,5}").fillna(False).astype(bool)] = "municipio"
    nivel[t.str.fullmatch(r"\d{8,9}").fillna(False).astype(bool)] = "localidad"
    nivel[(t.str.fullmatch(r"\d{11,12}[\dA-Z]").fillna(False).astype(bool)) & ~rota] = "ageb"
    return t, nivel, rota


def _anio(texto):
    """El año de 2015, 2015-03-01, 01/03/2015, 20150301 o 01/03/15"""
    t = re.sub(r"\.0+$", "", str(texto).strip())
    for forma in (r"^(\d{4})$", r"^(\d{4})[-/.]\d", r"[-/. ,A-Za-z](\d{4})$", r"^(\d{4})\d{4}$", r"\b((?:19|20)\d{2})\b"):
        if m := re.search(forma, t):
            return float(m[1]) if 1900 <= int(m[1]) <= 2100 else np.nan
    if m := re.fullmatch(r"\d{1,2}[-/]\d{1,2}[-/](\d{2})", t):
        return int(m[1]) + (1900.0 if int(m[1]) > 50 else 2000.0)
    return np.nan


def agregar_marginacion(tabla, clave, anio=None, usar=None, fuente=SITIO):
    """Regresa la tabla con las columnas im, im_normalizado, im_grado, im_quintil, im_anio e im_nota.

    clave    la columna con las claves de municipio, localidad o AGEB
    anio     la columna con los años o las fechas. Cada fila recibe el índice municipal del año más cercano (2010, 2015 o 2020)
    usar     2010, 2015 o 2020, para usar siempre el mismo índice municipal. Sin anio y sin usar, es el de 2020
    fuente   una carpeta con una copia de los archivos del sitio, para computadoras sin internet

    Las localidades y las AGEB solo tienen el índice de 2020.
    """
    como_llego, tabla = tabla.index, tabla.reset_index(drop=True)
    texto, nivel, rota = _limpiar(tabla[clave])
    cual = nivel.value_counts().idxmax() if nivel.notna().any() else "municipio"
    claves = texto.where(nivel == cual).str.zfill(LARGO[cual])
    claves = claves.where(claves.str[:2].isin([f"{n:02d}" for n in range(1, 33)]))
    columnas = ["im", "im_normalizado", "im_grado", "im_quintil", "im_anio", "im_nota"]
    out = pd.DataFrame({c: pd.Series(None, tabla.index, {"im": "float", "im_normalizado": "float", "im_quintil": "Int64", "im_anio": "Int64"}.get(c, "object")) for c in columnas})
    out["im_nota"] = ""
    out.loc[claves.isna(), "im_nota"] = "clave no encontrada"
    out.loc[rota, "im_nota"] = "clave dañada por una hoja de cálculo"
    if anio is not None and usar is None:
        fechas = pd.api.types.is_datetime64_any_dtype(tabla[anio])
        de = tabla[anio].dt.year.astype(float) if fechas else tabla[anio].map({v: _anio(v) for v in tabla[anio].dropna().unique()}).astype(float)
        out.loc[de.isna() & (out.im_nota == ""), "im_nota"] = "año no encontrado"
    else:
        de = pd.Series(float(usar or 2020), tabla.index)
    bien = out.index[out.im_nota == ""]
    if cual == "municipio":
        m = json.loads(_leer("municipios.gz", fuente))
        anios, lugar = np.array(m["anios"]), pd.Index(m["claves"]).get_indexer(claves[bien])
        out.loc[bien[lugar < 0], "im_nota"] = "clave no encontrada"
        bien, lugar = bien[lugar >= 0], lugar[lugar >= 0]
        k = np.abs(de[bien].to_numpy(float)[:, None] - anios).argmin(1) if len(bien) else np.array([], int)
        toma = lambda c: np.array(m[c], float)[k, lugar]
        im, grado, quintil = toma("im"), toma("grado"), toma("quintil")
        hay = ~np.isnan(im)
        out.loc[bien[~hay], "im_nota"] = "municipio creado después de ese año"
        bien = bien[hay]
        out.loc[bien, "im"], out.loc[bien, "im_normalizado"] = im[hay], im[hay] / np.array(m["tope"])[k[hay]]
        out.loc[bien, "im_grado"], out.loc[bien, "im_quintil"], out.loc[bien, "im_anio"] = GRADOS[grado[hay].astype(int)], quintil[hay].astype(int), anios[k[hay]]
    else:
        carpeta = {"localidad": "localidades", "ageb": "ageb"}[cual]
        tope = json.loads(_leer("index.json", fuente))["niveles"][carpeta]["tope"]
        for st, filas in claves[bien].groupby(claves[bien].str[:2]).groups.items():
            ids, capas = _estado(carpeta, st, fuente)
            lugar = ids.get_indexer(claves[filas])
            out.loc[filas[lugar < 0], "im_nota"] = "clave no encontrada"
            filas, lugar = filas[lugar >= 0], lugar[lugar >= 0]
            out.loc[filas, "im"], out.loc[filas, "im_normalizado"] = capas["im"][lugar], capas["im"][lugar] / tope
            out.loc[filas, "im_grado"], out.loc[filas, "im_quintil"], out.loc[filas, "im_anio"] = GRADOS[capas["grado"][lugar].astype(int)], capas["quintil"][lugar].astype(int), 2020
    nuevos, usados = {}, set(tabla.columns)
    for c in columnas:
        n, k = c, 2
        while n in usados:
            n, k = f"{c}_{k}", k + 1
        usados.add(n)
        nuevos[c] = n
    return tabla.join(out.rename(columns=nuevos)).set_axis(como_llego)
