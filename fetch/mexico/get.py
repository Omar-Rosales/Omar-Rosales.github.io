"""Reads Mexico's registered deaths from INEGI's public files and counts the deaths from cancer: python get.py <folder>

It writes four small tables into the folder:
  muertes.csv.gz   cancer deaths (ICD-10 C00 to C97) by year of registration, state and municipality of residence, sex, age group
                   and three-character cause. mismo is 1 when the death occurred in the year in which it was registered.
  todas.csv.gz     all deaths by year and municipality of residence, and how many of them have an ill-defined cause (ICD-10 R00 to
                   R99). Where many causes are ill-defined, cancer deaths are missing from the counts.
  leidos.json      what was read for every year: the address, the size, the rows and the cancer deaths
  oms.csv.gz       Mexico's cancer deaths in the WHO Mortality Database by year, cause and sex, which build.py holds against INEGI's

The files are the ones that https://www.inegi.org.mx/programas/edr/#microdatos lists: one dBase file for each year, in a zip for
each year from 2020 on and in zips of five years before that. ICD-10 starts in 1998.
"""
import io
import json
import re
import sys
import time
import zipfile
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd

PRIMERO, ULTIMO = 1998, 2025
INEGI = "https://www.inegi.org.mx/contenidos/programas/edr/microdatos/"
FILES = ["defunciones_base_datos_2025_dbf.zip", *[f"defunciones/{y}/defunciones_base_datos_{y}_dbf.zip" for y in range(2024, 2019, -1)],
         *[f"defunciones/datos/defunciones_generales_base_datos_{a}_{a + 4}_dbf.zip" for a in (2015, 2010, 2005, 2000, 1995)]]
OMS = "https://cdn.who.int/media/docs/default-source/world-health-data-platform/mortality-raw-data/morticd10_part{k}.zip"
MEXICO = "2310"                                   # the country's code in the WHO files
NEED = ["ent_resid", "mun_resid", "sexo", "edad", "causa_def", "anio_regis", "anio_ocur"]


def get(url, tries=4):
    for k in range(tries):
        try:
            with urlopen(Request(url, headers={"User-Agent": "omar-rosales.github.io"}), timeout=1800) as answer:
                return answer.read()
        except HTTPError as error:
            if error.code in (403, 404) or k == tries - 1:
                raise
        except (URLError, TimeoutError, ConnectionError, OSError):
            if k == tries - 1:
                raise
        time.sleep(10 * (k + 1))


def dbf(raw, need):
    """The wanted columns of a dBase file, as text"""
    hlen, rlen, n, fields, at = int.from_bytes(raw[8:10], "little"), int.from_bytes(raw[10:12], "little"), int.from_bytes(raw[4:8], "little"), [], 32
    while raw[at] != 0x0D:
        fields.append((raw[at:at + 11].split(b"\0")[0].decode().lower(), raw[at + 16]))
        at += 32
    assert 1 + sum(w for _, w in fields) == rlen, (rlen, fields)
    rows = np.frombuffer(raw, np.dtype([("_", "S1"), *[(f, f"S{w}") for f, w in fields]]), n, hlen)
    missing = [f for f in need if f not in dict(fields)]
    assert not missing, (missing, [f for f, _ in fields])
    return pd.DataFrame({f: np.char.strip(np.char.decode(rows[f], "latin-1")) for f in need})


def members(z, depth=0):
    """The files of a zip, and of the zips inside it"""
    for i in z.infolist():
        if i.filename.lower().endswith(".zip") and depth < 2:
            yield from members(zipfile.ZipFile(io.BytesIO(z.read(i))), depth + 1)
        elif not i.is_dir():
            yield z, i


def year_of(name):
    m = re.fullmatch(r"defun(\d{2})\.dbf", name.lower())
    return None if not m else 2000 + int(m[1]) if int(m[1]) < 80 else 1900 + int(m[1])


def one_year(y, raw):
    d = dbf(raw, NEED)
    assert (d.anio_regis.astype(int) == y).all(), y
    ent, mun = d.ent_resid.str.zfill(2), d.mun_resid.str.zfill(3)
    # The age comes as a unit and a number: 1 hours, 2 days, 3 months, 4 years. 4998 means that the age is not known.
    code = pd.to_numeric(d.edad, errors="coerce").fillna(-1).astype(int)
    years = np.where(code < 4000, 0, code - 4000)
    age = np.where((code < 1000) | (code >= 4998) | (years > 130), 99, np.minimum(years // 5, 17))
    cause = d.causa_def.str.upper()
    cancer = cause.str.match(r"C\d\d") & (cause.str[:3] <= "C97")
    same = (pd.to_numeric(d.anio_ocur, errors="coerce") == y).astype(int)
    c = pd.DataFrame({"anio": y, "ent": ent, "mun": mun, "sexo": d.sexo, "edad": age, "causa": cause.str[:3], "mismo": same})[cancer]
    c = c.value_counts().rename("n").reset_index().sort_values(["ent", "mun", "sexo", "edad", "causa", "mismo"], ignore_index=True)
    vague = cause.str.match(r"R\d\d")
    every = pd.DataFrame({"anio": y, "ent": ent, "mun": mun, "mal": vague.astype(int)}).groupby(["anio", "ent", "mun"], as_index=False).agg(n=("mal", "size"), mal=("mal", "sum"))
    return c, every.sort_values(["ent", "mun"], ignore_index=True), {"filas": int(len(d)), "cancer": int(cancer.sum()), "mal_definidas": int(vague.sum())}


def inegi(out):
    cancer, every, read = [], [], {}
    for f in FILES:
        raw = get(INEGI + f)
        for z, i in members(zipfile.ZipFile(io.BytesIO(raw))):
            y = year_of(i.filename.rsplit("/", 1)[-1])
            if y is None or not PRIMERO <= y <= ULTIMO:
                continue
            c, e, note = one_year(y, z.read(i))
            cancer.append(c), every.append(e)
            read[y] = {"direccion": INEGI + f, "bytes": len(raw), "archivo": i.filename, **note}
            print(f"{y}: {note['filas']:,} defunciones, {note['cancer']:,} por cáncer, {note['mal_definidas']:,} con causa mal definida", flush=True)
        del raw
        time.sleep(2)
    assert sorted(read) == list(range(PRIMERO, ULTIMO + 1)), sorted(read)
    pd.concat(cancer, ignore_index=True).sort_values(["anio", "ent", "mun", "sexo", "edad", "causa", "mismo"]).to_csv(out / "muertes.csv.gz", index=False)
    pd.concat(every, ignore_index=True).sort_values(["anio", "ent", "mun"]).to_csv(out / "todas.csv.gz", index=False)
    (out / "leidos.json").write_text(json.dumps({str(y): read[y] for y in sorted(read)}, ensure_ascii=False, indent=1), encoding="utf-8")


def oms(out):
    """Mexico's rows of the six files with ICD-10 deaths. WHO counts a death in the year in which it occurred."""
    rows = []
    for k in range(1, 7):
        z = zipfile.ZipFile(io.BytesIO(get(OMS.format(k=k))))
        for i in z.infolist():
            t = pd.read_csv(io.BytesIO(z.read(i)), dtype=str, encoding="latin-1", usecols=["Country", "Year", "List", "Cause", "Sex", "Deaths1"])
            t = t[(t.Country == MEXICO) & t.Cause.str.match(r"C\d\d")]
            rows.append(pd.DataFrame({"anio": t.Year.astype(int), "causa": t.Cause.str[:3], "sexo": t.Sex, "n": t.Deaths1.astype(int)}))
    t = pd.concat(rows).groupby(["anio", "causa", "sexo"], as_index=False).n.sum()
    t[t.causa <= "C97"].to_csv(out / "oms.csv.gz", index=False)
    print(f"OMS: {int(t.n.sum()):,} defunciones por cáncer de {t.anio.min()} a {t.anio.max()}", flush=True)


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    inegi(folder)
    oms(folder)
