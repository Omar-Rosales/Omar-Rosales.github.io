"""From which municipality the people of each new municipality came, as far as the death records show: python origen.py <folder>

It reads the same public files as get.py and writes evidencia.csv. It is not part of the job that builds the tool, because the
answer only changes when Mexico creates a municipality. Run it then, and bring unidades.csv up to date by hand.

The records give the town where the person lived from 2002 on. For a municipality whose code first appears in the records in the
year s, and for every other municipality of its state, the script counts the deaths of the five years before s in towns that
  (a) are no longer used with the code of the other municipality in the years s+2 to s+4, and
  (b) have a name that a town of the new municipality has in the records.
These are the deaths of towns that moved. A town that only got another number inside its municipality fails (b), and two towns
that share a common name fail (a), because the one that stayed keeps its deaths.

unidades.csv joins a new municipality with one municipality, the one that these deaths point to. Where the records cannot show
it (codes of 2000 and 2002, whose towns the records do not have before, and codes that were used for two years only), the documents
decide: INEGI's list of the municipalities created from 2010 to 2020, INSP's notes on the death records, and the decrees.
"""
import io
import re
import sys
import unicodedata
import zipfile
from pathlib import Path

import pandas as pd

from get import FILES, INEGI, dbf, get, members, year_of

HERE = Path(__file__).resolve().parent
SIN_LOCALIDAD = {"0000", "7777", "8888", "9999"}


def forms(name):
    """A name without accents, read in both ways in which the files of different years write it"""
    out = set()
    for text in (name, name.encode("latin-1", "ignore").decode("cp850", "ignore")):
        plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
        out.add(re.sub(r"[^a-z0-9]+", " ", plain).strip())
    return out - {""}


def same(a, b):
    """Two towns have the same name: one form is equal, or a long name holds the other as whole words. The seat of a new
    municipality often changes its name, as Ignacio Allende (Santa María de la Paz) did."""
    for x in a:
        for y in b:
            short, long = sorted((x, y), key=len)
            if x == y or (len(short) >= 12 and f" {short} " in f" {long} "):
                return True
    return False


def read(states):
    """Deaths by year, municipality and town, and the names of the towns in every year"""
    deaths, names = [], []
    for f in FILES:
        raw = get(INEGI + f)
        for z, i in members(zipfile.ZipFile(io.BytesIO(raw))):
            low = i.filename.rsplit("/", 1)[-1].lower()
            m = re.fullmatch(r"catemlde(\d{2})\.dbf", low)
            y = year_of(low) if not m else 2000 + int(m[1]) if int(m[1]) < 80 else 1900 + int(m[1])
            if y is None or y < 2002:
                continue
            if m:
                t = dbf(z.read(i), ["cve_ent", "cve_mun", "cve_loc", "nom_loc"])
                t = pd.DataFrame({"anio": y, "clave": t.cve_ent.str.zfill(2) + t.cve_mun.str.zfill(3), "loc": t.cve_loc.str.zfill(4), "nombre": t.nom_loc})
                names.append(t[t.clave.str[:2].isin(states)])
            else:
                d = dbf(z.read(i), ["ent_resid", "mun_resid", "loc_resid"])
                d = pd.DataFrame({"anio": y, "clave": d.ent_resid.str.zfill(2) + d.mun_resid.str.zfill(3), "loc": d.loc_resid.str.zfill(4)})
                deaths.append(d[d.clave.str[:2].isin(states)].value_counts().rename("n").reset_index())
                print(y, f"{int(deaths[-1].n.sum()):,} defunciones", flush=True)
        del raw
    return pd.concat(deaths, ignore_index=True), pd.concat(names, ignore_index=True)


def main(folder):
    units = pd.read_csv(HERE / "unidades.csv", dtype=str, keep_default_na=False)
    label = dict(pd.read_csv(HERE / "municipios.csv", dtype=str)[["clave", "nombre"]].values)
    deaths, names = read(set(units.clave.str[:2]))
    names = names[~names["loc"].isin(SIN_LOCALIDAD)]
    last = int(deaths.anio.max())
    called = {}                                      # (municipality, town) -> {year: forms of its name}
    for r in names.itertuples():
        called.setdefault((r.clave, r.loc), {})[r.anio] = forms(r.nombre)
    by = {k: t for k, t in deaths.groupby("clave")}
    rows = []
    for u in units.itertuples():
        s = int(u.aparece)
        before, after = [y for y in range(s - 5, s) if y >= 2002], [y for y in range(s + 2, s + 5) if y <= last]
        if not before:
            continue
        new = {tuple(sorted(f)) for (c, _), years in called.items() if c == u.clave for y, f in years.items() if y >= s}
        named = (u.padres + " " + u.otros).split()
        for other in sorted(c for c in by if c[:2] == u.clave[:2] and c != u.clave):
            t = by[other]
            was, still = t[t.anio.isin(before)].groupby("loc").n.sum(), set(t[t.anio.isin(after)]["loc"])
            moved = []
            for loc, n in was.items():
                mine = set().union(*[f for y, f in called.get((other, loc), {}).items() if y <= s] or [set()])
                if loc not in SIN_LOCALIDAD and loc not in still and mine and any(same(mine, town) for town in new):
                    moved.append((int(n), min(mine, key=len)))
            left, all_ = sum(n for n, _ in moved), int(was.sum())
            if other in named or left >= 10:
                rows.append({"nuevo": u.clave, "nombre": u.nombre, "aparece": s, "de": other, "nombre_de": label[other], "documentado": int(other in named), "unido": int(other in u.padres.split()),
                             "ventana": f"{before[0]}-{before[-1]}", "con_anios_despues": int(bool(after)), "defunciones_de": all_, "salieron": left, "pct": round(100 * left / max(all_, 1), 1),
                             "localidades": ", ".join(f"{name} {n}" for n, name in sorted(moved, reverse=True)[:3])})
    out = pd.DataFrame(rows).sort_values(["nuevo", "salieron"], ascending=[True, False])
    out.to_csv(Path(folder) / "evidencia.csv", index=False, lineterminator="\n")
    print(out.to_string(index=False))


if __name__ == "__main__":
    main(sys.argv[1])
