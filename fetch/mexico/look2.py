"""A second pass over the same public files: the lists of places that come with every year of INEGI's death records (to see in which
municipality the towns of a new municipality were listed before), the cancer deaths by year of occurrence for the comparison with the
WHO Mortality Database, and CONAPO's population by state to hold against the sum of its municipal table."""
import io
import json
import re
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

from look import BASE, FILES, FIRST, LAST, OUT, dbf, get, members, part, safely, year_of


def deaths(y, body):
    d, _ = dbf(body, ["sexo", "causa_def", "anio_regis", "anio_ocur", "ent_resid", "edad"])
    cause = d.causa_def.str.upper()
    cancer = cause.str.match(r"C\d\d") & (cause.str[:3] <= "C97")
    same = (pd.to_numeric(d.anio_regis, errors="coerce") == pd.to_numeric(d.anio_ocur, errors="coerce")).astype(int)
    t = pd.DataFrame({"causa": cause.str[:3], "sexo": d.sexo, "mismo": same})[cancer].value_counts().rename("n").reset_index().sort_values(["causa", "sexo", "mismo"])
    t.to_csv(OUT / f"ocurridas-{y}.csv", index=False)
    four = pd.DataFrame({"causa": cause, "sexo": d.sexo})[cancer & (same == 1)].value_counts().rename("n").reset_index().sort_values(["causa", "sexo"])
    four.to_csv(OUT / f"cuatro-{y}.csv.gz", index=False)
    print(f"{y}: {int(t.n.sum()):,} cancer deaths, {int(t[t.mismo == 1].n.sum()):,} of them in the year they were registered", flush=True)


def towns(y, body, name):
    t, cols = dbf(body)
    t.to_csv(OUT / f"localidades-{y}.csv.gz", index=False)
    print(f"   {y}: {name} {t.shape} {cols}", flush=True)


def inegi():
    part("INEGI: the lists of places of every year, and the deaths by year of occurrence")
    for f in FILES:
        url = BASE + f
        raw, note = get(url, wait=1800)
        print(f"\n{url} | {note} | {len(raw):,} bytes", flush=True)
        if raw[:2] != b"PK":
            continue
        for z, i in members(zipfile.ZipFile(io.BytesIO(raw))):
            low = i.filename.lower().rsplit("/", 1)[-1]
            y = year_of(low)
            if y is None or not 1998 <= y <= LAST:
                continue
            if re.match(r"defun", low):
                safely(deaths, y, z.read(i))
            elif re.match(r"cateml", low):
                safely(towns, y, z.read(i), i.filename)
        del raw


def states():
    part("CONAPO: the population by state, from its own server")
    url = "https://conapo.segob.gob.mx/work/models/CONAPO/pry23/DB/ConDem50a19_ProyPob20a70.zip"
    raw, note = get(url, wait=1800)
    print(url, "|", note, f"{len(raw):,}")
    z = zipfile.ZipFile(io.BytesIO(raw))
    name = next(n for n in z.namelist() if "Pob_Mitad" in n)
    d = pd.read_excel(io.BytesIO(z.read(name)), dtype=str)
    print(name, d.shape, list(d.columns))
    print(d.head(3).to_string())
    low = {c.lower(): c for c in d.columns}
    year = next(low[c] for c in low if re.fullmatch(r"a.{1,2}o", c))
    d = d.assign(anio=d[year].astype(int), pob=pd.to_numeric(d[low["poblacion"]]), edad5=np.minimum(pd.to_numeric(d[low["edad"]]) // 5, 17).astype(int))
    d = d[d.anio.between(1990, 2040)]
    out = d.groupby([low["cve_geo"], "anio", low["sexo"], "edad5"]).pob.sum().unstack("edad5").reset_index()
    out.to_csv(OUT / "poblacion-estados.csv.gz", index=False)
    print("saved", out.shape, "| whole numbers:", bool((d.pob % 1 == 0).all()))
    print("the country by year:", d[d[low["cve_geo"]].astype(str).str.lstrip("0") == ""].groupby("anio").pob.sum().round().astype(int).to_dict())


if __name__ == "__main__":
    safely(inegi)
    safely(states)
    print("\ndone", flush=True)
