"""Finds the public files, reads them once and saves small tables: cancer deaths by municipality of residence, sex, age and cause
for every year, all deaths by municipality, the population by municipality, and notes about what the files look like."""
import gzip
import io
import json
import re
import sys
import time
import traceback
import zipfile
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import numpy as np
import pandas as pd

UA = {"User-Agent": "omar-rosales.github.io"}
OUT, LOOK = Path("out"), Path("look")
FIRST, LAST = 1995, 2025


def get(url, most=None, tries=3, wait=600):
    """The bytes of an address, or the first bytes of it. Gives (bytes, note)."""
    for k in range(tries):
        try:
            with urlopen(Request(url, headers=UA), timeout=wait) as answer:
                return (answer.read(most) if most else answer.read()), f"{answer.status} {answer.headers.get('Content-Type', '')} {answer.headers.get('Content-Length', '')}"
        except HTTPError as error:
            return b"", f"HTTP {error.code}"
        except (URLError, TimeoutError, ConnectionError, OSError) as error:
            note = f"{type(error).__name__} {error}"
            time.sleep(5 * (k + 1))
    return b"", note


def part(title):
    print(f"\n{'=' * 20} {title} {'=' * 20}", flush=True)


def safely(work, *a):
    try:
        return work(*a)
    except Exception:
        traceback.print_exc()
        sys.stderr.flush()
        return None


# ---------------------------------------------------------------- CONAPO
# The addresses are the ones that https://www.datos.gob.mx/dataset/proyecciones-de-poblacion lists (license there: CC BY 4.0)
MUNICIPAL = "https://repodatos.atdt.gob.mx/api_update/conapo/proyecciones-de-poblacion/pobproy_quinq1.csv"
STATES = "https://repodatos.atdt.gob.mx/CONAPO/proyecciones/00_Pob_Mitad_1950_2070.csv"


def read_table(raw):
    for enc in ("utf-8-sig", "latin-1"):
        try:
            return pd.read_csv(io.BytesIO(raw), dtype=str, encoding=enc)
        except UnicodeDecodeError:
            continue


def describe(d):
    print("  ", d.shape, list(d.columns))
    print(d.head(4).to_string())
    print(d.tail(2).to_string())
    for c in d.columns:
        n = d[c].nunique()
        if n <= 70:
            print(f"     {c}: {n} values", sorted(d[c].dropna().unique())[:70])
        else:
            print(f"     {c}: {n} values, such as", list(d[c].dropna().unique()[:4]), "...", list(d[c].dropna().unique()[-2:]))


def people():
    part("CONAPO: the population by municipality")
    raw, note = get(MUNICIPAL, wait=1800)
    print(MUNICIPAL, "|", note, f"{len(raw):,}", raw[:200])
    if raw:
        d = read_table(raw)
        describe(d)
        if safely(keep_people, d) is None:
            (OUT / "poblacion-cruda.csv.gz").write_bytes(gzip.compress(raw, 6))
            print("   kept the file as it came")
    part("CONAPO: the population by state")
    raw, note = get(STATES, wait=1800)
    print(STATES, "|", note, f"{len(raw):,}", raw[:200])
    if raw:
        d = read_table(raw)
        describe(d)
        safely(keep_states, d)


def column(d, *patterns):
    low = {c.lower(): c for c in d.columns}
    for pat in patterns:
        for c in low:
            if re.search(pat, c):
                return low[c]
    raise KeyError(patterns)


def keep_people(d):
    """The municipal table, with one column for every age group"""
    mun = next(c for c in d.columns if re.search(r"clave|cve", c.lower()) and d[c].str.len().max() in (4, 5) and d[c].nunique() > 2000)
    year, sex, age, pop = column(d, r"^a.{1,2}o$", r"anio|year"), column(d, r"sexo"), column(d, r"edad"), column(d, r"^pob")
    print("   municipal table | columns:", mun, year, sex, age, pop)
    d = d.assign(clave=d[mun].str.zfill(5), anio=d[year].astype(int), pob=pd.to_numeric(d[pop]))
    print("   people by year:", d.groupby("anio").pob.sum().round().astype(int).to_dict())
    print("   municipalities by year:", d.groupby("anio").clave.nunique().to_dict())
    print("   whole numbers:", bool((d.pob % 1 == 0).all()), "| smallest and largest:", d.pob.min(), d.pob.max(), "| rows with nothing:", int(d.pob.isna().sum()))
    wide = d.pivot_table(index=["clave", "anio", sex], columns=age, values="pob", aggfunc="sum").reset_index()
    wide.to_csv(OUT / "poblacion.csv.gz", index=False)
    print("   saved", wide.shape, list(wide.columns))
    names = [c for c in d.columns if re.search(r"nom|mun|ent", c.lower()) and c != mun]
    d.drop_duplicates("clave")[["clave", *names]].to_csv(OUT / "poblacion-municipios.csv", index=False)
    return True


def keep_states(d):
    year, sex, age, pop = column(d, r"^a.{1,2}o$", r"anio|year"), column(d, r"sexo"), column(d, r"edad"), column(d, r"^pob")
    place = column(d, r"cve_geo", r"clave|cve")
    d = d.assign(anio=d[year].astype(int), pob=pd.to_numeric(d[pop]), edad5=np.minimum(pd.to_numeric(d[age]) // 5, 17).astype(int))
    d = d[d.anio.between(1990, 2040)]
    out = d.groupby([place, "anio", sex, "edad5"]).pob.sum().unstack("edad5").reset_index()
    out.to_csv(OUT / "poblacion-estados.csv.gz", index=False)
    print("   saved", out.shape, "| the country by year:", d[d[place].astype(str).str.lstrip("0").isin(["", "0"])].groupby("anio").pob.sum().round().astype(int).to_dict())
    return True


# ---------------------------------------------------------------- the paper trail of new municipalities
def insp():
    part("INSP: notes on the death files of 1990 to 2024 (municipalities that changed)")
    raw, note = get("https://riisp.insp.mx/nada/index.php/catalog/21/pdf-documentation", tries=2, wait=120)
    print(note, len(raw), raw[:8])
    if raw[:4] != b"%PDF":
        return
    import pypdfium2
    pdf = pypdfium2.PdfDocument(raw)
    text = "\n".join(f"--- page {i + 1} ---\n" + pdf[i].get_textpage().get_text_range() for i in range(len(pdf)))
    (LOOK / "insp.txt").write_text(text, encoding="utf-8")
    print(len(pdf), "pages,", len(text), "characters")


# ---------------------------------------------------------------- INEGI
# The files that https://www.inegi.org.mx/programas/edr/#microdatos lists
BASE = "https://www.inegi.org.mx/contenidos/programas/edr/microdatos/"
FILES = ["defunciones_base_datos_2025_dbf.zip", *[f"defunciones/{y}/defunciones_base_datos_{y}_dbf.zip" for y in range(2024, 2019, -1)],
         *[f"defunciones/datos/defunciones_generales_base_datos_{a}_{a + 4}_dbf.zip" for a in (2015, 2010, 2005, 2000, 1995)]]
NEED = ["ent_resid", "mun_resid", "sexo", "edad", "causa_def", "anio_regis", "anio_ocur"]


def dbf(raw, need=None):
    """The wanted columns of a dBase file as text"""
    hlen, rlen = int.from_bytes(raw[8:10], "little"), int.from_bytes(raw[10:12], "little")
    n, fields, at = int.from_bytes(raw[4:8], "little"), [], 32
    while raw[at] != 0x0D:
        fields.append((raw[at:at + 11].split(b"\0")[0].decode().lower(), raw[at + 16]))
        at += 32
    assert 1 + sum(w for _, w in fields) == rlen, (rlen, fields)
    rows = np.frombuffer(raw, np.dtype([("_", "S1"), *[(f, f"S{w}") for f, w in fields]]), n, hlen)
    return pd.DataFrame({f: np.char.strip(np.char.decode(rows[f], "latin-1")) for f, _ in fields if need is None or f in need}), [f for f, _ in fields]


def members(z, depth=0):
    for i in z.infolist():
        if i.filename.lower().endswith(".zip") and depth < 2:
            yield from members(zipfile.ZipFile(io.BytesIO(z.read(i))), depth + 1)
        elif not i.is_dir():
            yield z, i


def one_year(y, body, name, url, size):
    d, cols = dbf(body, NEED)
    missing = [c for c in NEED if c not in d.columns]
    assert not missing, (y, missing, cols)
    ent, mun = d.ent_resid.str.zfill(2), d.mun_resid.str.zfill(3)
    code = pd.to_numeric(d.edad, errors="coerce").fillna(-1).astype(int)
    years = np.where(code < 0, -1, np.where(code < 4000, 0, code - 4000))
    age = np.where((code < 0) | (code >= 4998) | (years > 130), 99, np.minimum(years // 5, 17))
    cause = d.causa_def.str.upper()
    cancer = cause.str.match(r"C\d\d") & (cause.str[:3] <= "C97")
    all_deaths = pd.DataFrame({"ent": ent, "mun": mun}).value_counts().rename("n").reset_index().sort_values(["ent", "mun"])
    c = pd.DataFrame({"ent": ent, "mun": mun, "sexo": d.sexo, "edad": age, "causa": cause.str[:3]})[cancer]
    c = c.value_counts().rename("n").reset_index().sort_values(["ent", "mun", "sexo", "edad", "causa"], ignore_index=True)
    old = OUT / f"cancer-{y}.csv.gz"
    if old.exists() and "csv" in json.loads((OUT / f"resumen-{y}.json").read_text()).get("url", ""):
        before = pd.read_csv(old, dtype=str)
        now = c.astype(str)
        same = before.reset_index(drop=True).equals(now.reset_index(drop=True))
        print(f"   {y}: the open-data csv of the first look and this dBase file give {'the same table' if same else 'DIFFERENT tables'} ({len(before):,} and {len(now):,} rows, {before.n.astype(int).sum():,} and {int(c.n.sum()):,} deaths)")
    all_deaths.to_csv(OUT / f"todas-{y}.csv.gz", index=False)
    c.to_csv(old, index=False)
    lag = (pd.to_numeric(d.anio_regis[cancer], errors="coerce") - pd.to_numeric(d.anio_ocur[cancer], errors="coerce"))
    note = {"year": y, "url": url, "bytes": size, "file": name, "rows": int(len(d)), "columns": cols, "cancer": int(cancer.sum()),
            "cancer_by_sex": d.sexo[cancer].value_counts().to_dict(), "cancer_age_unknown": int((age[cancer] == 99).sum()),
            "cancer_abroad_or_unknown_state": {k: int(v) for k, v in ent[cancer][~ent[cancer].between("01", "32")].value_counts().items()},
            "cancer_unknown_municipality": int(((mun == "999") & ent.between("01", "32") & cancer).sum()),
            "all_unknown_municipality": int(((mun == "999") & ent.between("01", "32")).sum()),
            "years_of_registration": d.anio_regis.value_counts().head(4).to_dict(),
            "cancer_lag": {"same": int((lag == 0).sum()), "one": int((lag == 1).sum()), "more": int((lag > 1).sum()), "other": int((~(lag >= 0)).sum())},
            "edad_codes": {"hours_days_months": int(((code >= 0) & (code < 4000)).sum()), "years": int(((code >= 4000) & (code < 4998)).sum()), "4998_or_more": int((code >= 4998).sum()), "none": int((code < 0).sum()),
                           "largest_under_4998": int(code[code < 4998].max()), "cancer_under_one_year": int(((code >= 0) & (code < 4000) & cancer).sum())},
            "cause_first_letters": cause.str[:1].value_counts().head(30).to_dict(), "cause_lengths": cause.str.len().value_counts().to_dict(),
            "c_codes_past_97": cause[cause.str.match(r"C\d\d") & ~cancer].str[:3].value_counts().to_dict(), "municipalities": int(len(all_deaths)),
            "icd9_like": int(cause.str.match(r"\d").sum())}
    (OUT / f"resumen-{y}.json").write_text(json.dumps(note, ensure_ascii=False))
    print(f"{y}: {name} | {len(d):,} deaths, {int(cancer.sum()):,} from cancer, {len(c):,} rows kept, {len(all_deaths):,} places of residence, lag {note['cancer_lag']}, registered in {note['years_of_registration']}", flush=True)
    return note


def places(y, body, name, show):
    """The names of the municipalities in the list of places that comes with a year"""
    t, cols = dbf(body)
    if show:
        print("   list of places:", name, t.shape, cols)
        print(t.head(4).to_string())
    e = next((c for c in t.columns if "ent" in c), None)
    m = next((c for c in t.columns if "mun" in c and "nom" not in c), None)
    loc = next((c for c in t.columns if "loc" in c and "nom" not in c), None)
    if not (e and m):
        return
    if loc:
        t = t[t[loc].str.zfill(4) == "0000"]
    names = [c for c in t.columns if c not in (e, m, loc)]
    t = t.assign(ent=t[e].str.zfill(2), mun=t[m].str.zfill(3)).drop_duplicates(["ent", "mun"])[["ent", "mun", *names[:2]]]
    t.to_csv(OUT / f"municipios-{y}.csv", index=False)
    if show:
        print("   municipalities named:", len(t), "| states:", t.ent.nunique())


def year_of(name):
    m = re.search(r"(\d{2,4})\.dbf$", name.lower())
    if not m:
        return None
    v = int(m[1][-2:]) if len(m[1]) != 4 else int(m[1])
    return v if v > 1900 else 2000 + v if v < 80 else 1900 + v


def inegi():
    part("INEGI: the registered deaths, year by year")
    notes = {}
    for f in FILES:
        url = BASE + f
        raw, note = get(url, wait=1800)
        print(f"\n{url} | {note} | {len(raw):,} bytes", flush=True)
        if raw[:2] != b"PK":
            continue
        inside = list(members(zipfile.ZipFile(io.BytesIO(raw))))
        for z, i in inside:
            print("     ", i.filename, f"{i.file_size:,}")
        for z, i in inside:
            low = i.filename.lower().rsplit("/", 1)[-1]
            if low.endswith(".txt") and i.file_size < 6000:
                print("   note in the file:", z.read(i).decode("latin-1", "replace").strip()[:1500])
            y = year_of(low)
            if y is None or not FIRST <= y <= LAST:
                continue
            if re.match(r"defun", low):
                got = safely(one_year, y, z.read(i), i.filename, url, len(raw))
                if got:
                    notes[y] = got
            elif re.match(r"cateml", low):
                safely(places, y, z.read(i), i.filename, y in (LAST, 2010, FIRST))
        del raw, inside
        time.sleep(2)
    for y in range(FIRST, LAST + 1):
        if y not in notes and (OUT / f"resumen-{y}.json").exists():
            notes[y] = json.loads((OUT / f"resumen-{y}.json").read_text())
    (OUT / "resumen.json").write_text(json.dumps({str(y): notes[y] for y in sorted(notes)}, ensure_ascii=False, indent=1))
    print("\nyears read:", sorted(notes))
    print("missing:", [y for y in range(FIRST, LAST + 1) if y not in notes])


# ---------------------------------------------------------------- WHO
def who():
    part("WHO Mortality Database: Mexico's deaths as the country reported them")
    base = "https://cdn.who.int/media/docs/default-source/world-health-data-platform/mortality-raw-data/"
    rows = []
    for k in range(1, 7):
        f = base + f"morticd10_part{k}.zip"
        raw, note = get(f, tries=2, wait=900)
        print(f, "|", note, f"{len(raw):,}", raw[:2], flush=True)
        if raw[:2] != b"PK":
            continue
        z = zipfile.ZipFile(io.BytesIO(raw))
        for i in z.infolist():
            try:
                t = pd.read_csv(io.BytesIO(z.read(i)), dtype=str, encoding="latin-1", low_memory=False)
                m = t[t.Country == "2310"]
                print("  ", i.filename, f"{len(t):,} rows,", f"{len(m):,} of Mexico, years", sorted(m.Year.unique())[:1], sorted(m.Year.unique())[-1:], "lists", m.List.value_counts().to_dict(), "age formats", m.Frmat.value_counts().to_dict())
                rows.append(m[m.Cause.str.match(r"C\d\d") | (m.Cause == "AAA")])
            except Exception:
                traceback.print_exc()
    if rows:
        m = pd.concat(rows, ignore_index=True)
        m.to_csv(OUT / "who-mexico.csv.gz", index=False)
        print("saved", m.shape, "| years", sorted(m.Year.unique()))
        cancer = m[m.Cause != "AAA"].assign(n=lambda d: pd.to_numeric(d.Deaths1))
        print("cancer deaths by year:", cancer.groupby("Year").n.sum().astype(int).to_dict())
        print("all deaths by year:", m[m.Cause == "AAA"].assign(n=lambda d: pd.to_numeric(d.Deaths1)).groupby("Year").n.sum().astype(int).to_dict())


if __name__ == "__main__":
    safely(people)
    safely(inegi)
    safely(who)
    print("\ndone", flush=True)
