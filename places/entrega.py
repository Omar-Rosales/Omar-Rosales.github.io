"""Puts a table, its data dictionary and a read-me in Spanish into one zip file. share.py does the same in English."""
import zipfile
from datetime import date

import pandas as pd
from share import SITE

LICENCIA = ["El índice es de CONAPO, y esta licencia no lo incluye. Cítalo siempre como la fuente.",
            "Lo que se hizo para este sitio, como los quintiles y el diccionario, está bajo Creative Commons Atribución 4.0 Internacional (CC BY 4.0). Puedes usarlo, cambiarlo y compartirlo, también con fines comerciales, si das crédito como se dice abajo. https://creativecommons.org/licenses/by/4.0/deed.es"]
MESES = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()


def as_csv(table):
    """With a mark at the start, so that Excel shows the accents"""
    return ("\ufeff" + table.to_csv(index=False, lineterminator="\n")).encode("utf-8")


def diccionario(rows, example):
    """rows: (column, what it means, unit or type, possible values)"""
    return pd.DataFrame([(c, m, u, v, example.get(c, "")) for c, m, u, v in rows], columns=["columna", "que_significa", "unidad_o_tipo", "valores_posibles", "ejemplo"])


def leeme(title, about, files, know, sources, path, codes, licencia=LICENCIA, cita="Cita también a CONAPO como la fuente del índice."):
    day = date.today()
    first = next(iter(files))
    kinds, cols = ", ".join(f'"{c}": str' for c in codes), ", ".join(f'{c} = "c"' for c in codes)
    lines = [title.upper(), "", *about, "", "LOS ARCHIVOS", *(f"- {name}: {what}" for name, what in files.items()), "- diccionario-de-datos.csv: qué significa cada columna, con su unidad, sus valores posibles y un ejemplo", "- leeme.txt: esta página", "",
             "LO QUE HAY QUE SABER", *(f"- {k}" for k in know), "",
             "CÓMO ABRIRLO", f"- Excel: elige Datos, luego De texto/CSV, y pon {' y '.join(codes)} como Texto. Si no, las claves pierden el cero del inicio.", f'- Python: pd.read_csv("{first}", dtype={{{kinds}}})', f'- R: readr::read_csv("{first}", col_types = readr::cols({cols}))', "",
             "DE DÓNDE VIENE", *(f"- {s}" for s in sources), f"- Cómo se preparó: {SITE}{path}", "",
             "LICENCIA", *(f"- {l}" for l in licencia), "",
             "CÓMO CITARLO", f"Rosales O. {title}. {day.year}. Consultado el {day.day} de {MESES[day.month - 1]} de {day.year}. {SITE}{path}", cita, "",
             "PREGUNTAS", "Omar Rosales, omar.rosales@cuanschutz.edu", ""]
    return "\ufeff" + "\r\n".join(lines)


def write_zip(target, tables, book, **words):
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, (_, table) in tables.items():
            z.writestr(name, as_csv(table))
        z.writestr("diccionario-de-datos.csv", as_csv(book))
        z.writestr("leeme.txt", leeme(files={n: w for n, (w, _) in tables.items()}, **words).encode("utf-8"))
    return target.stat().st_size
