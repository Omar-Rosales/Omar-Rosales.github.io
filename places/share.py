"""Puts a table, its data dictionary and a read-me into one zip file, in the same way for every data set on the site."""
import io
import zipfile
from datetime import date

import pandas as pd

SITE = "https://omar-rosales.github.io/"
LICENSES = {"CC BY": "These files are under Creative Commons Attribution 4.0 International (CC BY 4.0). You may use, change and share them, also in commercial work, if you give credit as below and say what you changed. https://creativecommons.org/licenses/by/4.0/",
            "ODbL": "These files are under the Open Database License (ODbL) 1.0, because the streets come from OpenStreetMap. You may use, change and share them, also in commercial work, if you credit Omar Rosales as below and OpenStreetMap contributors. A database that you make from them and publish has to keep the same license. https://opendatacommons.org/licenses/odbl/1-0/"}


def dictionary(rows, example):
    """rows: (column, what it means, unit or type, possible values)"""
    return pd.DataFrame([(c, m, u, v, example.get(c, "")) for c, m, u, v in rows], columns=["column", "what_it_means", "unit_or_type", "possible_values", "example"])


def read_me(title, about, files, know, sources, path, codes, also=(), table=None, license="CC BY", how=None):
    day = date.today()
    today, first = f"{day:%B} {day.day}, {day.year}", table or next(iter(files))
    many = len(files) > 1 and len(set(files.values())) == 1     # one file for each year
    every = first[:-8] + "*.csv" if many else first        # files that end with their year
    kinds, cols = ", ".join(f'"{c}": str' for c in codes), ", ".join(f'{c} = "c"' for c in codes)
    named = [f"- {first} and the {len(files) - 1} like it: one file for each year, so that Excel can open them"] if many else [f"- {name}: {what}" for name, what in files.items()]
    lines = [title.upper(), "", *about, "", "THE FILES", *named, "- data-dictionary.csv: what every column means, with its unit, its possible values and an example", "- read-me.txt: this page", "",
             "GOOD TO KNOW", *(f"- {k}" for k in know), "",
             "HOW TO OPEN IT", *([f"- {h}" for h in how] if how else [f"- Excel: choose Data, then From Text/CSV, and set {' and '.join(codes)} to Text. Otherwise the codes lose a zero at the start."]),
             *([] if how else [f'- Python, all years: pd.concat(pd.read_csv(f, dtype={{{kinds}}}) for f in sorted(glob.glob("{every}")))', f'- R, all years: readr::read_csv(Sys.glob("{every}"), col_types = readr::cols({cols}))'] if many else
               [f'- Python: pd.read_csv("{first}", dtype={{{kinds}}})', f'- R: readr::read_csv("{first}", col_types = readr::cols({cols}))']), "",
             "WHERE IT COMES FROM", *(f"- {s}" for s in sources), f"- How it was made and checked: {SITE}{path}", "",
             "LICENSE", f"- {LICENSES[license]}", "",
             "HOW TO CITE IT", f"Rosales O. {title}. {day.year}. Accessed {today}. {SITE}{path}", *(["Please cite these as well:", *(f"- {a}" for a in also)] if also else []), "",
             "QUESTIONS", "Omar Rosales, omar.rosales@cuanschutz.edu", ""]
    return "\ufeff" + "\r\n".join(lines)


def as_csv(table):
    out = io.StringIO()
    table.to_csv(out, index=False, lineterminator="\n")
    return out.getvalue().encode("utf-8")


def write_zip(target, tables, book, **words):
    """tables: {file name: (what it is, the table or its bytes)}. book: the data dictionary as a table."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, (_, table) in tables.items():
            z.writestr(name, table if isinstance(table, bytes) else as_csv(table))
        z.writestr("data-dictionary.csv", as_csv(book))
        z.writestr("read-me.txt", read_me(files={n: w for n, (w, _) in tables.items()}, **words).encode("utf-8"))
    return target.stat().st_size
