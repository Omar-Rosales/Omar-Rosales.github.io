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
FIRST, LAST = 1998, 2025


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
def links(html):
    return sorted(set(re.findall(r'https?://[^"\'<>\s\\]+?\.(?:csv|zip|xlsx|xls|rar|7z|pdf)', html, re.I)))


def conapo():
    part("CONAPO: where the files are")
    found = []
    raw, note = get("https://www.datos.gob.mx/api/3/action/package_show?id=proyecciones-de-poblacion", tries=2, wait=60)
    print("datos.gob.mx API:", note, len(raw))
    if raw[:1] == b"{":
        for r in json.loads(raw).get("result", {}).get("resources", []):
            print("  ", r.get("name"), "|", r.get("format"), "|", r.get("url"), "|", r.get("last_modified"))
            found.append(r.get("url") or "")
        print("  license:", json.loads(raw).get("result", {}).get("license_title"), json.loads(raw).get("result", {}).get("license_url"))
    for page in ("https://www.datos.gob.mx/dataset/proyecciones-de-poblacion",
                 "https://www.gob.mx/conapo/documentos/reconstruccion-y-proyecciones-de-la-poblacion-de-los-municipios-de-mexico-1990-2040",
                 "https://www.gob.mx/conapo/documentos/bases-de-datos-de-la-conciliacion-demografica-1950-a-2019-y-proyecciones-de-la-poblacion-de-mexico-2020-a-2070",
                 "https://www.gob.mx/conapo/acciones-y-programas/conciliacion-demografica-de-1950-a-2019-y-proyecciones-de-la-poblacion-de-mexico-y-de-las-entidades-federativas-2020-a-2070",
                 "https://www.gob.mx/conapo/articulos/reconstruccion-y-proyecciones-de-la-poblacion-de-los-municipios-de-mexico-1990-2040"):
        raw, note = get(page, tries=2, wait=60)
        html = raw.decode("utf-8", "replace")
        ls = links(html)
        print(page, "|", note, len(raw), "| links:", len(ls))
        title = re.search(r"<title>(.*?)</title>", html, re.S)
        print("   title:", title[1].strip()[:120] if title else None)
        for l in ls:
            print("  ", l)
        found += ls
        for m in re.finditer(r'href="(/conapo/[^"]*(?:municip|proyecc|conciliac)[^"]*)"', html):
            print("   also:", m[1])
    return [u for u in dict.fromkeys(found) if u]


def table(raw, name):
    """A csv, or the csv files of a zip, as tables"""
    if raw[:2] == b"PK":
        z = zipfile.ZipFile(io.BytesIO(raw))
        print("  in the zip:", [(i.filename, i.file_size) for i in z.infolist()][:30])
        return {i.filename: z.read(i) for i in z.infolist() if i.filename.lower().endswith(".csv")}
    return {name: raw}


def people(urls):
    part("CONAPO: the population by municipality")
    wanted = [u for u in urls if re.search(r"\.(csv|zip)$", u, re.I)]
    print(len(wanted), "files to look at")
    kept = False
    for u in wanted:
        raw, note = get(u, wait=900)
        print("\n", u, "|", note, len(raw))
        if not raw:
            continue
        for name, body in (safely(table, raw, u.rsplit("/", 1)[-1]) or {}).items():
            try:
                d = pd.read_csv(io.BytesIO(body), dtype=str, encoding="latin-1", nrows=None if len(body) < 9e8 else 2_000_000)
            except Exception as error:
                print("   cannot read", name, error)
                continue
            print("  ", name, d.shape, list(d.columns))
            print(d.head(4).to_string())
            for c in d.columns:
                n = d[c].nunique()
                if n <= 60:
                    print(f"     {c}: {n} values", sorted(d[c].dropna().unique())[:60])
                else:
                    print(f"     {c}: {n} values, such as", list(d[c].dropna().unique()[:4]), "...", list(d[c].dropna().unique()[-2:]))
            cols = {c.lower(): c for c in d.columns}
            mun = next((cols[c] for c in cols if re.search(r"clave|cve", c) and d[cols[c]].str.len().max() in (4, 5) and d[cols[c]].nunique() > 2000), None)
            if mun is None or kept:
                continue
            safely(keep_people, d, mun, name)
            kept = True


def keep_people(d, mun, name):
    """The municipal table, with one column for every age group, for the years of the death files"""
    low = {c.lower(): c for c in d.columns}
    year = next(low[c] for c in low if re.search(r"a.o|anio|year", c))
    sex = next(low[c] for c in low if "sexo" in c)
    age = next(low[c] for c in low if "edad" in c)
    pop = next(low[c] for c in low if re.fullmatch(r"pob.*", c))
    print("   municipal table:", name, "| columns:", mun, year, sex, age, pop)
    d = d.assign(clave=d[mun].str.zfill(5), anio=d[year].astype(int), pob=pd.to_numeric(d[pop]))
    d = d[d.anio.between(FIRST - 8, LAST + 1)]
    wide = d.pivot_table(index=["clave", "anio", sex], columns=age, values="pob", aggfunc="sum").reset_index()
    wide.to_csv(OUT / "poblacion.csv.gz", index=False)
    print("   saved", wide.shape, list(wide.columns))
    print("   people by year:", d.groupby("anio").pob.sum().round().astype(int).to_dict())
    print("   municipalities by year:", d.groupby("anio").clave.nunique().to_dict())
    names = [low[c] for c in low if re.search(r"nom|mun|ent", c) and low[c] not in (mun,)]
    d.drop_duplicates("clave")[["clave", *names]].to_csv(OUT / "poblacion-municipios.csv", index=False)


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
BASE = "https://www.inegi.org.mx/contenidos/programas/"
WAYS = ["mortalidad/datosabiertos/defunciones/{y}/conjunto_de_datos_defunciones_registradas_{y}_csv.zip",
        "edr/datosabiertos/defunciones/{y}/conjunto_de_datos_defunciones_registradas_{y}_csv.zip",
        "mortalidad/datosabiertos/defunciones/{y}/conjunto_de_datos_defunciones_generales_{y}_csv.zip",
        "edr/datosabiertos/defunciones/conjunto_de_datos_defunciones_registradas_{y}_csv.zip",
        "edr/datosabiertos/conjunto_de_datos_edr_{y}_csv.zip",
        "edr/datosabiertos/conjunto_de_datos_defunciones_registradas_{y}_csv.zip",
        "mortalidad/microdatos/defunciones/{y}/defunciones_base_datos_{y}_csv.zip",
        "edr/microdatos/defunciones/{y}/defunciones_base_datos_{y}_csv.zip",
        "mortalidad/microdatos/defunciones/{y}/defunciones_base_datos_{y}_dbf.zip",
        "edr/microdatos/defunciones/{y}/defunciones_base_datos_{y}_dbf.zip",
        "mortalidad/microdatos/defunciones/{y}/defunciones_generales_base_datos_{y}_dbf.zip"]
NEED = ["ent_resid", "mun_resid", "sexo", "edad", "causa_def", "anio_regis", "anio_ocur"]


def where(y, first):
    order = sorted(range(len(WAYS)), key=lambda k: k != first)
    for k in order:
        url = BASE + WAYS[k].format(y=y)
        head, note = get(url, most=4, tries=2, wait=120)
        if head == b"PK\x03\x04":
            return k, url
        time.sleep(.5)
    return None, None


def dbf(raw, need):
    """The wanted columns of a dBase file as text"""
    hlen, rlen = int.from_bytes(raw[8:10], "little"), int.from_bytes(raw[10:12], "little")
    n, fields, at = int.from_bytes(raw[4:8], "little"), [], 32
    while raw[at] != 0x0D:
        fields.append((raw[at:at + 11].split(b"\0")[0].decode().lower(), raw[at + 16]))
        at += 32
    assert 1 + sum(w for _, w in fields) == rlen, (rlen, fields)
    rows = np.frombuffer(raw, np.dtype([("_", "S1"), *[(f, f"S{w}") for f, w in fields]]), n, hlen)
    return pd.DataFrame({f: np.char.strip(np.char.decode(rows[f], "latin-1")) for f, _ in fields if f in need}), [f for f, _ in fields]


def one_year(y, first):
    k, url = where(y, first)
    if url is None:
        print(y, "NOT FOUND in any of the ways", flush=True)
        return first, None
    raw, note = get(url, wait=1800)
    z = zipfile.ZipFile(io.BytesIO(raw))
    infos = z.infolist()
    data = [i for i in infos if i.filename.lower().endswith((".csv", ".dbf")) and not re.search(r"catalog|diccionario|metadato", i.filename.lower())]
    main = max(data, key=lambda i: i.file_size)
    show = y in (LAST, LAST - 1, 2020, 2012, 2005, FIRST) or k != first
    if show:
        print(f"\n{y}: way {k} {url} | {note} | {len(raw):,} bytes | {len(infos)} files | main {main.filename} {main.file_size:,}")
        for i in infos[:70]:
            print("     ", i.filename, i.file_size)
    body = z.read(main)
    if main.filename.lower().endswith(".dbf"):
        d, cols = dbf(body, NEED)
    else:
        cols = body[:4000].decode("latin-1").splitlines()[0].replace('"', "").split(",")
        d = pd.read_csv(io.BytesIO(body), dtype=str, encoding="latin-1", usecols=lambda c: c.lower() in NEED)
        d.columns = [c.lower() for c in d.columns]
        cols = [c.lower() for c in cols]
    missing = [c for c in NEED if c not in d.columns]
    assert not missing, (y, missing, cols)
    for c in NEED:
        d[c] = d[c].fillna("").str.strip()
    ent, mun = d.ent_resid.str.zfill(2), d.mun_resid.str.zfill(3)
    code = pd.to_numeric(d.edad, errors="coerce").fillna(-1).astype(int)
    years = np.where(code < 0, -1, np.where(code < 4000, 0, code - 4000))
    age = np.where((code < 0) | (code >= 4998) | (years > 130), 99, np.minimum(years // 5, 17))
    cause = d.causa_def.str.upper()
    cancer = cause.str.match(r"C\d\d") & (cause.str[:3] <= "C97")
    all_deaths = pd.DataFrame({"ent": ent, "mun": mun}).value_counts().rename("n").reset_index().sort_values(["ent", "mun"])
    all_deaths.to_csv(OUT / f"todas-{y}.csv.gz", index=False)
    c = pd.DataFrame({"ent": ent, "mun": mun, "sexo": d.sexo, "edad": age, "causa": cause.str[:3]})[cancer]
    c = c.value_counts().rename("n").reset_index().sort_values(["ent", "mun", "sexo", "edad", "causa"])
    c.to_csv(OUT / f"cancer-{y}.csv.gz", index=False)
    lag = (pd.to_numeric(d.anio_regis[cancer], errors="coerce") - pd.to_numeric(d.anio_ocur[cancer], errors="coerce"))
    note = {"year": y, "url": url, "bytes": len(raw), "file": main.filename, "rows": int(len(d)), "columns": cols, "cancer": int(cancer.sum()),
            "cancer_by_sex": d.sexo[cancer].value_counts().to_dict(), "cancer_age_unknown": int((age[cancer] == 99).sum()),
            "cancer_abroad_or_unknown_state": {k: int(v) for k, v in ent[cancer][~ent[cancer].between("01", "32")].value_counts().items()},
            "cancer_unknown_municipality": int(((mun == "999") & ent.between("01", "32") & cancer).sum()),
            "all_unknown_municipality": int(((mun == "999") & ent.between("01", "32")).sum()),
            "years_of_registration": d.anio_regis.value_counts().head(4).to_dict(),
            "cancer_lag": {"same": int((lag == 0).sum()), "one": int((lag == 1).sum()), "more": int((lag > 1).sum()), "other": int((~(lag >= 0)).sum())},
            "edad_codes": {"hours_days_months": int(((code >= 0) & (code < 4000)).sum()), "years": int(((code >= 4000) & (code < 4998)).sum()), "4998_or_more": int((code >= 4998).sum()), "none": int((code < 0).sum()),
                           "largest_under_4998": int(code[code < 4998].max())},
            "cause_first_letters": cause.str[:1].value_counts().head(30).to_dict(), "cause_lengths": cause.str.len().value_counts().to_dict(),
            "c_codes_past_97": cause[cause.str.match(r"C\d\d") & ~cancer].str[:3].value_counts().to_dict(), "municipalities": int(len(all_deaths))}
    (OUT / f"resumen-{y}.json").write_text(json.dumps(note, ensure_ascii=False))
    print(f"{y}: {len(d):,} deaths, {int(cancer.sum()):,} from cancer, {len(c):,} rows kept, {len(all_deaths):,} places of residence, lag {note['cancer_lag']}", flush=True)
    # the lists of codes that come with the file
    cats = [i for i in infos if re.search(r"catalog", i.filename.lower()) and i.filename.lower().endswith((".csv", ".dbf"))]
    for i in cats:
        low = i.filename.lower()
        if re.search(r"entidad|municip", low) and low.endswith(".csv"):
            t = safely(lambda: pd.read_csv(io.BytesIO(z.read(i)), dtype=str, encoding="latin-1"))
            if t is None:
                continue
            t.columns = [c.lower() for c in t.columns]
            if show:
                print("   list of places:", i.filename, t.shape, list(t.columns))
                print(t.head(3).to_string())
            e, m = next((c for c in t.columns if "ent" in c), None), next((c for c in t.columns if "mun" in c and "nom" not in c), None)
            if e and m:
                loc = next((c for c in t.columns if "loc" in c and "nom" not in c), None)
                names = [c for c in t.columns if c not in (e, m, loc)]
                t = t[t[loc].astype(str).str.zfill(4).isin(["0000", "0", ""]) | t[loc].isna()] if loc and t[loc].nunique() > 1 else t
                t.assign(ent=t[e].str.zfill(2), mun=t[m].str.zfill(3)).drop_duplicates(["ent", "mun"])[["ent", "mun", *names[:2]]].to_csv(OUT / f"municipios-{y}.csv", index=False)
        elif show and low.endswith(".csv") and re.search(r"edad|sexo|capitulo|lista_mex|grupo", low) and i.file_size < 400000:
            text = z.read(i).decode("latin-1")
            print("   list:", i.filename, i.file_size, "|", " ## ".join(text.splitlines()[:6]), "...", " ## ".join(text.splitlines()[-3:]))
    if show:
        for i in infos:
            if re.search(r"diccionario", i.filename.lower()) and i.filename.lower().endswith(".csv"):
                for line in z.read(i).decode("latin-1").splitlines():
                    if re.search(r"edad|causa_def|_resid|anio_|sexo|lista", line.lower()):
                        print("   dictionary:", line[:400])
    return k, note


def inegi():
    part("INEGI: the registered deaths, year by year")
    first, notes = 0, {}
    for y in range(LAST, FIRST - 1, -1):
        if (OUT / f"resumen-{y}.json").exists():
            notes[y] = json.loads((OUT / f"resumen-{y}.json").read_text())
            continue
        got = safely(one_year, y, first)
        if got and got[1]:
            first, notes[y] = got
        time.sleep(2)
    (OUT / "resumen.json").write_text(json.dumps({str(y): notes[y] for y in sorted(notes)}, ensure_ascii=False, indent=1))
    print("\nyears read:", sorted(notes))
    print("missing:", [y for y in range(FIRST, LAST + 1) if y not in notes])


# ---------------------------------------------------------------- WHO
def who():
    part("WHO Mortality Database: Mexico's deaths as the country reported them")
    raw, note = get("https://www.who.int/data/data-collection-tools/who-mortality-database", tries=2, wait=90)
    html = raw.decode("utf-8", "replace")
    found = sorted(set(re.findall(r'https?://[^"\'<>\s\\]+?\.zip', html, re.I)) | {("https://www.who.int" + m) for m in re.findall(r'href="(/[^"]+?\.zip)', html, re.I)} | set(re.findall(r'(https?://[^"\'<>\s\\]*mort[^"\'<>\s\\]*)', html, re.I)))
    print(note, len(raw), "| links:", len(found))
    for f in found[:80]:
        print("  ", f)
    base = "https://cdn.who.int/media/docs/default-source/world-health-data-platform/mortality-raw-data/"
    files = [f for f in found if re.search(r"morticd10|country_codes", f, re.I)] or [base + f"morticd10_part{k}.zip" for k in range(1, 7)] + [base + "mort_country_codes.zip"]
    rows = []
    for f in files:
        raw, note = get(f, tries=2, wait=900)
        print(f, "|", note, len(raw), raw[:2])
        if raw[:2] != b"PK":
            continue
        z = zipfile.ZipFile(io.BytesIO(raw))
        for i in z.infolist():
            body = z.read(i)
            if "country" in i.filename.lower():
                t = pd.read_csv(io.BytesIO(body), dtype=str)
                print("  ", i.filename, list(t.columns), t[t.iloc[:, 1].str.contains("Mexico", na=False)].to_dict("records"))
                continue
            t = pd.read_csv(io.BytesIO(body), dtype=str, low_memory=False)
            m = t[t.Country == "2310"]
            print("  ", i.filename, len(t), "rows,", len(m), "of Mexico, years", sorted(m.Year.unique())[:1], sorted(m.Year.unique())[-1:], "lists", m.List.value_counts().to_dict(), "formats", m.Frmat.value_counts().to_dict())
            rows.append(m[m.Cause.str.match(r"C\d\d") | (m.Cause == "AAA")])
    if rows:
        m = pd.concat(rows, ignore_index=True)
        m.to_csv(OUT / "who-mexico.csv.gz", index=False)
        print("saved", m.shape)


if __name__ == "__main__":
    urls = safely(conapo) or []
    safely(people, urls)
    safely(insp)
    safely(inegi)
    safely(who)
    print("\ndone", flush=True)
