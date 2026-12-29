"""Mortalidad por cáncer en los municipios de México, con el periodo, las edades y la población estándar que elijas.

Descarga mortalidad-cancer-por-anio.zip de https://omar-rosales.github.io/mortalidad-por-cancer/ y guárdalo junto a tu programa.

    from mortalidad_por_cancer import leer, mortalidad

    datos = leer("mortalidad-cancer-por-anio.zip")
    tabla = mortalidad(datos, grupo="mama", desde=2015, hasta=2024)

    # Mortalidad prematura por cáncer de pulmón en hombres, de 30 a 69 años
    tabla = mortalidad(datos, grupo="pulmon", sexo="hombres", desde=2020, hasta=2024, edades=(30, 69))

La tabla tiene una fila para el país (clave 00), una para cada estado y una para cada municipio, con las defunciones, las
defunciones esperadas con las tasas del país por edad y sexo, la razón entre las dos con su intervalo exacto, y la tasa por
100,000 habitantes ajustada por edad con su intervalo. Con los periodos de la página produce los mismos números que la página.

Requiere NumPy, pandas y SciPy. Cómo se preparó: https://omar-rosales.github.io/mortalidad-por-cancer/
Cita al INEGI y a CONAPO como las fuentes de las defunciones y de la población, y esta herramienta: Rosales O. Mortalidad por
cáncer en los municipios de México. 2026. https://omar-rosales.github.io/mortalidad-por-cancer/

Copyright (c) 2026 Omar Rosales. Licencia MIT, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import io
import zipfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import chi2, gamma

EDADES = [f"{a}-{a + 4}" for a in range(0, 85, 5)] + ["85+"]
# Población estándar mundial de la OMS para 2000 a 2025, por millón, en los 18 grupos de edad
OMS = [88569, 86870, 85970, 84670, 82171, 79272, 76073, 71475, 65877, 60379, 53681, 45484, 37187, 29590, 22092, 15195, 9097, 6348]
SEXOS = {"ambos": (0, 1), "hombres": (0,), "mujeres": (1,)}
PAIS = "00"


@dataclass
class Datos:
    defunciones: pd.DataFrame      # anio, clave, sexo, edad, grupo, defunciones
    poblacion: pd.DataFrame        # anio, clave, sexo y una columna por grupo de edad
    nuevos: pd.DataFrame           # los municipios creados desde 2000
    grupos: pd.DataFrame           # los tipos de cáncer


def leer(origen="mortalidad-cancer-por-anio.zip"):
    """Lee el archivo zip que se descarga de la página, o la carpeta donde se descomprimió."""
    origen = Path(origen)
    if origen.is_dir():
        abrir = lambda nombre: (origen / nombre).read_bytes()
    else:
        with zipfile.ZipFile(origen) as z:
            partes = {n: z.read(n) for n in z.namelist()}
        abrir = partes.__getitem__
    tabla = lambda nombre, **mas: pd.read_csv(io.BytesIO(abrir(nombre)), encoding="utf-8-sig", **mas)
    return Datos(tabla("defunciones_cancer_por_anio.csv", dtype={"clave": str}), tabla("poblacion_por_anio.csv", dtype={"clave": str}),
                 tabla("municipios_nuevos.csv", dtype=str, keep_default_na=False), tabla("grupos.csv", dtype=str))


def _unidades(nuevos, claves, desde):
    """El lugar de la unidad de cada municipio. Un municipio nuevo se cuenta junto con el municipio del que salió hasta que
    los registros llevan dos años usando su clave, porque antes sus defunciones están en el otro municipio."""
    en, jefe = {c: i for i, c in enumerate(claves)}, list(range(len(claves)))

    def raiz(i):
        while jefe[i] != i:
            jefe[i] = jefe[jefe[i]]
            i = jefe[i]
        return i
    for n in nuevos.itertuples():
        if n.propio and int(n.propio) <= desde:
            continue
        for otro in n.junto_con.split():
            a, b = raiz(en[n.clave]), raiz(en[otro])
            if a != b:
                jefe[max(a, b)] = min(a, b)
    return np.array([raiz(i) for i in range(len(claves))])


def _tasa(defunciones, poblacion, estandar, nivel):
    """Tasas ajustadas por edad de varios lugares (filas) con el intervalo gamma de Fay y Feuer y la modificación de Tiwari.
    Da la tasa, sus dos límites y dónde no se puede calcular, porque alguien murió a una edad sin población."""
    with np.errstate(divide="ignore", invalid="ignore"):
        peso = np.where(poblacion > 0, estandar / estandar.sum() / poblacion, 0.0)
        tasa, varianza, con_gente = (peso * defunciones).sum(1), (peso ** 2 * defunciones).sum(1), np.maximum((poblacion > 0).sum(1), 1)
        mas, mas_varianza = peso.sum(1) / con_gente, (peso ** 2).sum(1) / con_gente
        cola = (1 - nivel) / 2
        bajo = np.where(tasa > 0, gamma.ppf(cola, tasa ** 2 / varianza, scale=varianza / tasa), 0.0)
        alto = gamma.ppf(1 - cola, (tasa + mas) ** 2 / (varianza + mas_varianza), scale=(varianza + mas_varianza) / (tasa + mas))
    return tasa, np.nan_to_num(bajo), alto, ((defunciones > 0) & (poblacion == 0)).any(1)


def mortalidad(datos, grupo="todos", sexo=None, desde=2015, hasta=2024, edades=None, estandar=None, minimo=20, nivel=0.95, por=100_000):
    """La mortalidad de cada municipio, de cada estado y del país.

    grupo     clave de grupos.csv, por ejemplo "todos", "pulmon" o "mama"
    sexo      "ambos", "mujeres" u "hombres". Si no lo das, es "ambos", o el único sexo de un grupo como mama o próstata
    desde, hasta   años de registro, de 2000 a 2024
    edades    (edad menor, edad mayor) en años cumplidos, en grupos de cinco años, por ejemplo (30, 69). (70, None) es de 70 en adelante
    estandar  18 números, uno por grupo de edad. Si no lo das, es la población estándar mundial de la OMS
    minimo    con menos defunciones que estas no se da la tasa ajustada, que sería muy imprecisa
    """
    filas = datos.grupos[datos.grupos.grupo == grupo]
    if filas.empty:
        raise ValueError(f"No hay un grupo llamado {grupo!r}. Los grupos son: {', '.join(datos.grupos.grupo)}.")
    unico = filas.sexos.iloc[0]
    sexo = sexo or unico
    if sexo not in SEXOS:
        raise ValueError('El sexo es "ambos", "mujeres" u "hombres".')
    if unico != "ambos" and sexo != unico:
        raise ValueError(f"El grupo {grupo!r} solo se cuenta en {unico}.")
    anios = sorted(datos.poblacion.anio.unique())
    if not (anios[0] <= desde <= hasta <= anios[-1]):
        raise ValueError(f"Los años van de {anios[0]} a {anios[-1]}, y desde no puede ser mayor que hasta.")
    menor, mayor = edades or (0, None)
    if menor % 5 or menor > 85 or (mayor is not None and (mayor % 5 != 4 or mayor > 84 or mayor < menor)):
        raise ValueError("Las edades van en grupos de cinco años, como (30, 69) o (70, None).")
    usar = np.arange(menor // 5, 18 if mayor is None else mayor // 5 + 1)
    estandar = np.asarray(OMS if estandar is None else estandar, float)
    if estandar.shape != (18,) or (estandar < 0).any():
        raise ValueError("La población estándar tiene 18 números, uno por grupo de edad, y ninguno es negativo.")
    estandar = estandar[usar]

    p = datos.poblacion[datos.poblacion.anio.between(desde, hasta)]
    claves = sorted(set(datos.poblacion.clave) | set(datos.nuevos.clave))
    en, M = {c: i for i, c in enumerate(claves)}, len(claves)
    gente = np.zeros((M, 2, 18))
    np.add.at(gente, (p.clave.map(en).to_numpy(), (p.sexo == "mujeres").to_numpy().astype(int)), p[EDADES].to_numpy(float))

    d = datos.defunciones[datos.defunciones.anio.between(desde, hasta)]
    if grupo != "todos":
        d = d[d.grupo == grupo]
    edad, mujer, n = d.edad.map({e: i for i, e in enumerate(EDADES)}).to_numpy(), (d.sexo == "mujeres").to_numpy().astype(int), d.defunciones.to_numpy()
    lugar = d.clave.map(en)
    con = lugar.notna().to_numpy()
    muertes = np.zeros((M, 2, 18))                               # con municipio
    np.add.at(muertes, (lugar[con].astype(int).to_numpy(), mujer[con], edad[con]), n[con])
    estado = np.where(d.clave == "99999", 32, d.clave.str[:2].astype(int) - 1)
    sueltas = np.zeros((33, 2, 18))                              # sin municipio, por estado, y en el lugar 32 las que no tienen estado
    np.add.at(sueltas, (estado[~con], mujer[~con], edad[~con]), n[~con])

    quien, de_estado = list(SEXOS[sexo]), np.array([int(c[:2]) - 1 for c in claves])
    muertes, sueltas, gente = muertes[:, quien][:, :, usar], sueltas[:, quien][:, :, usar], gente[:, quien][:, :, usar]
    muertes_estado, gente_estado = np.zeros((32, *muertes.shape[1:])), np.zeros((32, *gente.shape[1:]))
    np.add.at(muertes_estado, de_estado, muertes)
    np.add.at(gente_estado, de_estado, gente)
    muertes_estado += sueltas[:32]
    muertes_pais, gente_pais = muertes_estado.sum(0) + sueltas[32], gente_estado.sum(0)
    with np.errstate(divide="ignore", invalid="ignore"):
        tasas_pais = np.where(gente_pais > 0, muertes_pais / gente_pais, 0.0)      # por sexo y edad

    unidad = _unidades(datos.nuevos, claves, desde)
    muertes_unidad, gente_unidad = np.zeros_like(muertes), np.zeros_like(gente)
    np.add.at(muertes_unidad, unidad, muertes)
    np.add.at(gente_unidad, unidad, gente)
    juntos = {}
    for i, u in enumerate(unidad):
        juntos.setdefault(int(u), []).append(claves[i])

    def medir(m, g):
        """m y g: lugares x sexos x edades"""
        vistas, esperadas = m.sum((1, 2)), (g * tasas_pais).sum((1, 2))
        tasa, bajo, alto, sin = _tasa(m.sum(1), g.sum(1), estandar, nivel)
        oculta, cola = (vistas < minimo) | sin, (1 - nivel) / 2
        with np.errstate(divide="ignore", invalid="ignore"):
            razon = np.where(esperadas > 0, vistas / esperadas, np.nan)
            r_bajo = np.where(esperadas > 0, np.where(vistas > 0, chi2.ppf(cola, 2 * np.maximum(vistas, 1e-9)) / 2, 0.0) / esperadas, np.nan)
            r_alto = np.where(esperadas > 0, chi2.ppf(1 - cola, 2 * vistas + 2) / 2 / esperadas, np.nan)
        limpia = lambda v: np.where(oculta, np.nan, v * por)
        return pd.DataFrame({"defunciones": vistas.astype(int), "poblacion": g.sum((1, 2)), "esperadas": esperadas, "razon": razon, "razon_li": r_bajo, "razon_ls": r_alto,
                             "tasa": limpia(tasa), "tasa_li": limpia(bajo), "tasa_ls": limpia(alto)})

    pais = medir(muertes_pais[None], gente_pais[None]).assign(clave=PAIS, junto_con="")
    estados = medir(muertes_estado, gente_estado).assign(clave=[f"{k + 1:02d}" for k in range(32)], junto_con="")
    municipios = medir(muertes_unidad, gente_unidad).iloc[unidad].reset_index(drop=True)
    municipios = municipios.assign(clave=claves, junto_con=[" ".join(c for c in juntos[int(u)] if c != claves[i]) for i, u in enumerate(unidad)])
    orden = ["clave", "defunciones", "poblacion", "esperadas", "razon", "razon_li", "razon_ls", "tasa", "tasa_li", "tasa_ls", "junto_con"]
    return pd.concat([pais, estados, municipios], ignore_index=True)[orden]
