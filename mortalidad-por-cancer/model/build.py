"""Turns the cancer deaths of get.py and CONAPO's population into the files that the page reads, and into the files to download.

python build.py <folder of get.py> <folder for the page> [<folder for the downloads>]

For every municipality, state and the country it counts the deaths by cancer group, sex and period, the deaths that the country's
rates by age and sex would give (the expected deaths), and the rate adjusted for age with the WHO world standard population.
Deaths are counted by year of registration and by the place where the person lived.

poblacion.csv.gz is CONAPO's "Población a mitad de año por municipio" of 1990 to 2040 for the years 2000 to 2030 (license CC BY 4.0,
https://www.datos.gob.mx/dataset/proyecciones-de-poblacion). unidades.csv lists the municipalities that were created since 2000 and
the municipalities that their people came from, and notes.md says how both were checked.
"""
import gzip
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import chi2, gamma

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "places"))
sys.path.insert(0, str(ROOT / "rate-calculator"))
sys.path.insert(0, str(ROOT / "sir-calculator"))
from pack import pack, write_gz  # noqa: E402

PRIMERO, ULTIMO = 2000, 2024          # the years that the rates use. get.py also reads the years around them, for the checks.
MINIMO = 20                           # a rate needs at least this many deaths
POBLACION = "68669066da6aa2cde78fd31036abfdd59180429d4fae39f3ba57176e685316e6"   # sha256 of the population table, unpacked
EDADES = [f"{a}-{a + 4}" for a in range(0, 85, 5)] + ["85+"]
# key, name, ICD-10 codes, the only sex that it has (1 men, 2 women), how a sentence names it
GRUPOS = [
    ("todos", "Todos los tipos de cáncer", "C00-C97", None, "cáncer"),
    ("estomago", "Estómago", "C16", None, "cáncer de estómago"),
    ("colon", "Colon, recto y ano", "C18-C21", None, "cáncer de colon, recto o ano"),
    ("higado", "Hígado y vías biliares intrahepáticas", "C22", None, "cáncer de hígado"),
    ("vesicula", "Vesícula y vías biliares", "C23-C24", None, "cáncer de vesícula o de vías biliares"),
    ("pancreas", "Páncreas", "C25", None, "cáncer de páncreas"),
    ("pulmon", "Tráquea, bronquios y pulmón", "C33-C34", None, "cáncer de pulmón"),
    ("mama", "Mama", "C50", 2, "cáncer de mama"),
    ("cervix", "Cuello del útero", "C53", 2, "cáncer de cuello del útero"),
    ("utero", "Cuerpo del útero y útero sin especificar", "C54-C55", 2, "cáncer de útero"),
    ("ovario", "Ovario", "C56", 2, "cáncer de ovario"),
    ("prostata", "Próstata", "C61", 1, "cáncer de próstata"),
    ("rinon", "Riñón", "C64-C65", None, "cáncer de riñón"),
    ("vejiga", "Vejiga", "C67", None, "cáncer de vejiga"),
    ("encefalo", "Encéfalo y sistema nervioso central", "C70-C72", None, "tumores malignos del encéfalo y del sistema nervioso central"),
    ("linfoma", "Linfoma no Hodgkin", "C82-C86, C96", None, "linfoma no Hodgkin"),
    ("leucemia", "Leucemias", "C91-C95", None, "leucemia"),
]
SEXOS = [("a", "ambos", (0, 1)), ("m", "mujeres", (1,)), ("h", "hombres", (0,))]
# What INEGI published: all registered deaths and the deaths from malignant tumors of a year
PUBLICADO = {2022: (847716, 89574), 2023: (799869, 91562), 2024: (819672, 95108), 2025: (792187, None)}


def codes(text):
    """C18-C21 and the like as a set of three-character codes"""
    out = set()
    for part in text.replace(" ", "").split(","):
        a, b = (part.split("-") + [part])[:2]
        out |= {f"C{k:02d}" for k in range(int(a[1:]), int(b[1:]) + 1)}
    return out


def pares():
    """Every cancer group with the sexes that it has: (place of the group, key, letter of the sex, sexes)"""
    return [(g, key, letter, who) for g, (key, _, _, only, _) in enumerate(GRUPOS) for letter, _, who in SEXOS if only is None or who == (only - 1,)]


def periodos():
    five = [(a, a + 4) for a in range(ULTIMO - 4, PRIMERO - 1, -5)][::-1]
    return five + [(ULTIMO - 9, ULTIMO)]


def read(source):
    d = pd.read_csv(source / "muertes.csv.gz", dtype={"ent": str, "mun": str, "sexo": str, "causa": str})
    every = pd.read_csv(source / "todas.csv.gz", dtype={"ent": str, "mun": str})
    raw = gzip.decompress((HERE / "poblacion.csv.gz").read_bytes())
    assert hashlib.sha256(raw).hexdigest() == POBLACION, "poblacion.csv.gz is not the table that was checked against CONAPO's"
    people = pd.read_csv(HERE / "poblacion.csv.gz", dtype={"clave": str})
    names = pd.read_csv(HERE / "municipios.csv", dtype=str)
    units = pd.read_csv(HERE / "unidades.csv", dtype=str, keep_default_na=False)
    return d, every, people, names, units


def arrays(d, people, claves):
    """Deaths by year, place, sex, age and group, and the people by year, place, sex and age"""
    years, at = list(range(PRIMERO, ULTIMO + 1)), {c: i for i, c in enumerate(claves)}
    d = d[d.anio.between(PRIMERO, ULTIMO)].copy()
    inside = d.ent.between("01", "32")
    notes = {"todas": int(d.n.sum()), "extranjero": int(d[d.ent.isin(["33", "34", "35"])].n.sum()), "sin_estado": int(d[d.ent == "99"].n.sum())}
    assert set(d.ent) <= {f"{k:02d}" for k in range(1, 36)} | {"99"}, sorted(set(d.ent))
    known = d.sexo.isin(["1", "2"]) & (d.edad < 99)
    notes["sin_edad_o_sexo"] = int(d[~known & ~d.ent.isin(["33", "34", "35"])].n.sum())
    d = d[known & (inside | (d.ent == "99"))]
    place, inside = (d.ent + d.mun).map(at), d.ent.between("01", "32")
    lost = d[inside & place.isna()]
    notes["sin_municipio"] = int(lost.n.sum())
    assert set(lost.mun) <= {"999"}, sorted(set(lost.ent + lost.mun))
    member = {}
    for g, (_, _, text, _, _) in enumerate(GRUPOS):
        for c in codes(text):
            member.setdefault(c, []).append(g)
    y, s, a, n = (d.anio - PRIMERO).to_numpy(), d.sexo.astype(int).to_numpy() - 1, d.edad.to_numpy(), d.n.to_numpy()
    m, st = place.fillna(-1).astype(int).to_numpy(), np.where(d.ent == "99", -1, d.ent.astype(int) - 1)
    town = np.zeros((len(years), len(claves), 2, 18, len(GRUPOS)), np.int32)       # with a municipality
    loose = np.zeros((len(years), 33, 2, 18, len(GRUPOS)), np.int32)               # without one: by state, and place 32 without a state
    groups = d.causa.map(lambda c: member.get(c, [0])).to_numpy()
    for k in range(2):                                # every death is in the group of all cancers, and at most in one more
        g = np.array([q[k] if len(q) > k else -1 for q in groups])
        ok = g >= 0
        has = ok & (m >= 0)
        np.add.at(town, (y[has], m[has], s[has], a[has], g[has]), n[has])
        rest = ok & (m < 0)
        np.add.at(loose, (y[rest], np.where(st[rest] < 0, 32, st[rest]), s[rest], a[rest], g[rest]), n[rest])
    assert max(len(q) for q in groups) <= 2
    for g, (key, _, _, only, _) in enumerate(GRUPOS):                              # breast cancer of men counts among all cancers only
        if only:
            town[:, :, 2 - only, :, g] = 0
            loose[:, :, 2 - only, :, g] = 0
    p = people[people.anio.between(PRIMERO, ULTIMO)]
    pop = np.zeros((len(years), len(claves), 2, 18))
    pop[(p.anio - PRIMERO).to_numpy(), p.clave.map(at).to_numpy(), p.sexo.to_numpy() - 1] = p.filter(regex=r"^e\d\d$").to_numpy()
    assert set(p.clave) <= set(claves) and len(p) == (ULTIMO - PRIMERO + 1) * p.clave.nunique() * 2
    return town, loose, pop, notes


def roots(claves, units, first):
    """The place of the group that every municipality belongs to in a period that begins in `first`. A new municipality stays
    with the municipalities that its people came from until the death records have used its code for two years."""
    at, parent = {c: i for i, c in enumerate(claves)}, list(range(len(claves)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for u in units.itertuples():
        if u.propio and int(u.propio) <= first:
            continue
        for p in u.padres.split():
            a, b = find(at[u.clave]), find(at[p])
            if a != b:
                parent[max(a, b)] = min(a, b)
    return np.array([find(i) for i in range(len(claves))])


def floats(e):
    """Expected deaths as three whole numbers, e = (a * 128 + b) / 2 ** c, so that small and large ones keep 22 bits each.
    The page shows the ratio of the deaths to them, and a ratio needs the same care for 0.02 expected deaths as for 20,000."""
    e = np.asarray(e, float)
    c = np.where(e > 0, 21 - np.floor(np.log2(np.where(e > 0, e, 1.0))), 0.0)
    m = np.rint(e * 2.0 ** c)
    over = m >= 2 ** 22                                # rounding reached the next power of two
    m, c = np.where(over, m / 2, m), np.where(over, c - 1, c)
    assert ((c >= 0) & (c < 255)).all() and (m < 2 ** 22).all()
    return {"e": (0, 1, m // 128), "ef": (0, 1, m % 128), "ex": (0, 1, c)}


def interval(rate, variance, extra, extra_variance):
    """The gamma interval of Fay and Feuer with the change of Tiwari, Clegg and Zou, as the rate calculator of this site has it"""
    with np.errstate(divide="ignore", invalid="ignore"):
        low = np.where(rate > 0, gamma.ppf(.025, rate ** 2 / variance, scale=variance / rate), 0.0)
        high = gamma.ppf(.975, (rate + extra) ** 2 / (variance + extra_variance), scale=(variance + extra_variance) / (rate + extra))
    return np.nan_to_num(low), high


def adjust(deaths, people, standard):
    """deaths and people: places x ages. Gives the rate for each 100,000, its interval, and where no rate can be given
    because somebody died at an age at which the table has no people."""
    with np.errstate(divide="ignore", invalid="ignore"):
        w = np.where(people > 0, standard / standard.sum() / people, 0.0)
    rate, variance, lived = (w * deaths).sum(1), (w * w * deaths).sum(1), (people > 0).sum(1)
    extra, extra_variance = w.sum(1) / np.maximum(lived, 1), (w * w).sum(1) / np.maximum(lived, 1)
    low, high = interval(rate, variance, extra, extra_variance)
    return rate * 1e5, low * 1e5, high * 1e5, ((deaths > 0) & (people == 0)).any(1)


def main(source, page, downloads=None):
    source, page = Path(source), Path(page)
    from age_adjusted_rates import age_adjust, standard_population
    standard = np.array(standard_population([(a, a + 4) for a in range(0, 85, 5)] + [(85, 999)], "who"), float)
    d, every, people, names, units = read(source)
    claves = sorted(set(people.clave) | set(units.clave))
    name = dict(zip(names.clave, names.nombre))
    states = dict(zip(names.clave.str[:2], names.estado))
    assert not set(claves) - set(name), sorted(set(claves) - set(name))
    shapes = [s["i"] for s in json.loads(gzip.decompress((ROOT / "indice-de-marginacion" / "data" / "mapa.gz").read_bytes()))["shapes"]]
    assert sorted(shapes) == claves, (sorted(set(shapes) ^ set(claves)))
    town, loose, pop, notes = arrays(d, people, claves)
    spans, pairs = periodos(), pares()
    state_of = np.array([int(c[:2]) - 1 for c in claves])
    Y, M = town.shape[0], len(claves)
    print(f"{notes['todas']:,} defunciones por cáncer de {PRIMERO} a {ULTIMO}, {int(town[..., 0].sum()):,} con municipio, edad y sexo")

    layers = {(key, letter): {k: np.full((M, len(spans)), np.nan) for k in ("d", "e", "t", "li", "ls")} for _, key, letter, _ in pairs}
    tops = {(key, letter): {k: np.full((33, len(spans)), np.nan) for k in ("d", "e", "t", "li", "ls", "p")} for _, key, letter, _ in pairs}
    together, sums = [], {}
    for k, (a, b) in enumerate(spans):
        ys = slice(a - PRIMERO, b - PRIMERO + 1)
        root = roots(claves, units, a)
        groups = {}
        for i, r in enumerate(root):
            groups.setdefault(int(r), []).append(i)
        together.append([g for g in groups.values() if len(g) > 1])
        D, P = town[ys].sum(0), pop[ys].sum(0)                                   # places x sexes x ages (x groups)
        Du, Pu = np.zeros_like(D), np.zeros_like(P)                              # the same for the groups of municipalities
        np.add.at(Du, root, D)
        np.add.at(Pu, root, P)
        L = loose[ys].sum(0)                                                     # 33 x sexes x ages x groups
        Ds, Ps = np.zeros((32, 2, 18, len(GRUPOS)), np.int64), np.zeros((32, 2, 18))
        np.add.at(Ds, state_of, D)
        np.add.at(Ps, state_of, P)
        Ds += L[:32]
        Dn, Pn = Ds.sum(0) + L[32], Ps.sum(0)
        with np.errstate(divide="ignore", invalid="ignore"):
            country = np.where(Pn[..., None] > 0, Dn / Pn[..., None], 0.0)      # the country's rates by sex, age and group
        for g, key, letter, who in pairs:
            who = list(who)
            rates = country[..., g][who]                                         # sexes x ages
            # groups of municipalities
            deaths, lived = Du[..., g][:, who].sum(1), Pu[:, who].sum(1)         # places x ages
            expected = (Pu[:, who] * rates).sum((1, 2))
            rate, low, high, bad = adjust(deaths, lived, standard)
            total = deaths.sum(1)
            few = total < MINIMO
            layer = layers[key, letter]
            layer["d"][:, k], layer["e"][:, k] = total[root], expected[root]
            for c, v in (("t", rate), ("li", low), ("ls", high)):
                layer[c][:, k] = np.where(few | bad, np.nan, v)[root]
            notes["sin_tasa_por_edad"] = notes.get("sin_tasa_por_edad", 0) + int((bad & ~few)[sorted(groups)].sum())
            # states and the country
            deaths = np.concatenate([Dn[..., g][who].sum(0)[None], Ds[..., g][:, who].sum(1)])
            lived = np.concatenate([Pn[who].sum(0)[None], Ps[:, who].sum(1)])
            expected_top = np.concatenate([[Dn[..., g][who].sum()], (Ps[:, who] * rates).sum((1, 2))])
            rate, low, high, bad = adjust(deaths, lived, standard)
            assert not bad.any()
            top, few = tops[key, letter], deaths.sum(1) < MINIMO                 # a state with few deaths gets no rate either
            top["d"][:, k], top["e"][:, k], top["p"][:, k] = deaths.sum(1), expected_top, lived.sum(1)
            top["t"][:, k], top["li"][:, k], top["ls"][:, k] = (np.where(few, np.nan, v) for v in (rate, low, high))
            sums[key, letter, k] = (float(total[sorted(groups)].sum()), float(expected[sorted(groups)].sum()), float(Dn[..., g][who].sum()), float(L[..., g][:, who].sum()))
    quality = records(d, every, claves, units, spans)
    # The expected deaths of all groups of municipalities add up to the country's deaths, and the deaths differ by those without a municipality
    for (key, letter, k), (seen, expected, all_, without) in sums.items():
        assert abs(expected - all_) < 1e-6 * max(all_, 1) and seen + without == all_, (key, letter, k, seen, expected, all_, without)

    # ---- the files of the page
    page.mkdir(parents=True, exist_ok=True)
    for old in [*page.glob("capas/*.gz"), *page.glob("perfil/*.gz")]:
        old.unlink()
    r1, r2 = lambda v: [[None if np.isnan(x) else round(float(x), 1) for x in row] for row in v], lambda v: [[round(float(x), 6) for x in row] for row in v]
    for (key, letter), layer in layers.items():
        top = tops[key, letter]
        head = {"estados": {"d": top["d"].astype(int).tolist(), "e": r2(top["e"]), "t": r1(top["t"]), "li": r1(top["li"]), "ls": r1(top["ls"])}}
        write_gz(page / f"capas/{key}-{letter}.gz", pack(claves, {"d": (0, 1, layer["d"]), **floats(layer["e"]), "t": (0, 10, layer["t"]), "li": (0, 10, layer["li"]), "ls": (0, 10, layer["ls"])}, **head))
    write_gz(page / "calidad.gz", pack(claves, {"r": (0, 10, quality["r"]), "c": (0, 10, quality["c"])}, estados={"r": quality["tr"], "c": quality["tc"]}))
    ten = len(spans) - 1
    order = [f"{key}-{letter}" for _, key, letter, _ in pairs]
    for st in sorted(states):
        rows = [i for i, c in enumerate(claves) if c[:2] == st]
        seen = np.stack([layers[key, letter]["d"][rows, ten] for _, key, letter, _ in pairs], 1)
        expected = np.stack([layers[key, letter]["e"][rows, ten] for _, key, letter, _ in pairs], 1)
        write_gz(page / f"perfil/{st}.gz", pack([claves[i] for i in rows], {"d": (0, 1, seen), **floats(expected)}))
    last = pop[-1].sum((1, 2))
    new = {u.clave: {"aparece": int(u.aparece), "propio": int(u.propio) if u.propio else None, "padres": u.padres.split(), "otros": u.otros.split()} for u in units.itertuples()}
    write_gz(page / "municipios.gz", {"claves": claves, "nombres": [name[c] for c in claves], "estados": dict(sorted(states.items())), "pob": [int(v) for v in last],
                                      "juntos": together, "nuevos": new})
    checks = review(source, d, every, town, loose, pop, claves, units, layers, tops, spans, pairs, standard, age_adjust, people)
    index = {"primero": PRIMERO, "ultimo": ULTIMO, "periodos": [list(s) for s in spans], "minimo": MINIMO,
             "grupos": [{"clave": key, "nombre": label, "cie": text, "sexo": {None: None, 1: "h", 2: "m"}[only], "frase": phrase} for key, label, text, only, phrase in GRUPOS],
             "pares": order, "municipios": M, "cuentas": notes, "revision": checks}
    (page / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sizes = {}
    if downloads:
        sizes = write_downloads(Path(downloads), claves, name, states, layers, tops, spans, pairs, together, town, loose, people, units)
        (page / "downloads.json").write_text(json.dumps(sizes))
    files = sorted(page.rglob("*.gz"))
    print(f"{len(files)} archivos, {sum(f.stat().st_size for f in files) / 1e6:.1f} MB; el primero que lee la página pesa {(page / 'capas/todos-a.gz').stat().st_size / 1e3:.0f} KB")


VAGO = "C76-C80, C97"                  # cancer deaths that do not say where the cancer began


def records(d, every, claves, units, spans):
    """How good the death records of a place are, in percent, for the groups of municipalities, the states and the country:
    r  all deaths with an ill-defined cause (ICD-10 R00 to R99). Where many are, cancer deaths are missing.
    c  cancer deaths without the organ where the cancer began (C76 to C80 and C97). Where many are, the counts by type are low."""
    at, vague = {c: i for i, c in enumerate(claves)}, codes(VAGO)
    M, Y = len(claves), ULTIMO - PRIMERO + 1

    def table(t, value):
        """years x municipalities, and years x 33 with the state of every death that has one (place 32: all deaths of the country)"""
        t = t[t.anio.between(PRIMERO, ULTIMO) & ~t.ent.isin(["33", "34", "35"])]
        y, n, place = (t.anio - PRIMERO).to_numpy(), t[value].to_numpy(), (t.ent + t.mun).map(at)
        town, top = np.zeros((Y, M)), np.zeros((Y, 33))
        has = place.notna().to_numpy()
        np.add.at(town, (y[has], place[has].astype(int).to_numpy()), n[has])
        state = t.ent.between("01", "32").to_numpy()
        np.add.at(top, (y[state], t.ent[state].astype(int).to_numpy() - 1), n[state])
        np.add.at(top, (y, np.full(len(y), 32)), n)
        return town, top
    all_, bad = table(every, "n"), table(every, "mal")
    c = d.groupby(["anio", "ent", "mun", "causa"], as_index=False).n.sum()
    cancer, organ = table(c, "n"), table(c[c.causa.isin(vague)], "n")
    out = {k: np.full((M, len(spans)), np.nan) for k in ("r", "c")} | {"tr": [], "tc": []}
    for k, (a, b) in enumerate(spans):
        ys, root = slice(a - PRIMERO, b - PRIMERO + 1), roots(claves, units, a)
        for key, (part, whole) in (("r", (bad, all_)), ("c", (organ, cancer))):
            p, w = np.zeros(M), np.zeros(M)
            np.add.at(p, root, part[0][ys].sum(0))
            np.add.at(w, root, whole[0][ys].sum(0))
            with np.errstate(divide="ignore", invalid="ignore"):
                out[key][:, k] = np.where(w > 0, np.minimum(100 * p / w, 100), np.nan)[root]
            tp, tw = part[1][ys].sum(0), whole[1][ys].sum(0)
            out["t" + key].append([round(float(100 * x / y), 1) if y else None for x, y in zip([tp[32], *tp[:32]], [tw[32], *tw[:32]])])
    for key in ("tr", "tc"):                                   # 33 rows (the country first) x periods, as the other tables of the states
        out[key] = [list(row) for row in zip(*out[key])]
    return out


LICENCIA = ["Las defunciones vienen de las Estadísticas de Defunciones Registradas del INEGI, que se pueden usar con sus Términos de Libre Uso (https://www.inegi.org.mx/inegi/terminos.html). Cita al INEGI como la fuente y di que estos números son una transformación que el INEGI no hizo ni revisó.",
            "La población es de CONAPO, que la publica con la licencia CC BY 4.0.",
            "Lo que se hizo para este sitio, como las tasas, las razones, las defunciones esperadas y el diccionario, está bajo Creative Commons Atribución 4.0 Internacional (CC BY 4.0). Puedes usarlo, cambiarlo y compartirlo, también con fines comerciales, si das crédito como se dice abajo. https://creativecommons.org/licenses/by/4.0/deed.es"]
FUENTES = ["Defunciones: INEGI, Estadísticas de Defunciones Registradas, microdatos de 2000 a 2024. https://www.inegi.org.mx/programas/edr/",
           "Población: CONAPO, Reconstrucción y proyecciones de la población de los municipios de México 1990-2040. https://www.datos.gob.mx/dataset/proyecciones-de-poblacion",
           "Población estándar: Ahmad OB y colaboradores, Age standardization of rates: a new WHO standard, Organización Mundial de la Salud, 2001."]
SABER = ["Las defunciones se cuentan en el año en que se registraron y en el municipio donde vivía la persona.",
         "No entran las defunciones sin edad o sin sexo, ni las de personas que vivían en otro país.",
         f"La tasa ajustada por edad solo se da cuando hay {MINIMO} defunciones o más. La razón frente al país se da siempre, con su intervalo.",
         "Un municipio nuevo se cuenta junto con el municipio del que salió la mayor parte de su gente hasta que los registros llevan dos años usando su clave. La columna junto_con dice con cuál.",
         "Las defunciones esperadas son las que habría con las tasas del país por edad y sexo en el mismo periodo."]


def limits(deaths, expected):
    """The exact limits of observed over expected deaths, from the Poisson distribution"""
    with np.errstate(divide="ignore", invalid="ignore"):
        low = np.where(deaths > 0, chi2.ppf(.025, 2 * np.maximum(deaths, 1e-9)) / 2, 0.0) / expected
        high = chi2.ppf(.975, 2 * deaths + 2) / 2 / expected
        return np.where(expected > 0, deaths / expected, np.nan), np.where(expected > 0, low, np.nan), np.where(expected > 0, high, np.nan)


def write_downloads(folder, claves, name, states, layers, tops, spans, pairs, together, town, loose, people, units):
    """Two zip files: the numbers of every municipality, state and period, and the deaths of every year by age"""
    from entrega import diccionario, write_zip
    folder.mkdir(parents=True, exist_ok=True)
    sexes, r = {"a": "ambos", "m": "mujeres", "h": "hombres"}, lambda v, k: np.round(v.astype(float), k)
    with_ = {}
    for k, groups in enumerate(together):
        for g in groups:
            for i in g:
                with_[i, k] = " ".join(claves[j] for j in g if j != i)
    parts, tops_ = [], []
    for _, key, letter, _ in pairs:
        layer, top = layers[key, letter], tops[key, letter]
        for k, (a, b) in enumerate(spans):
            ratio, low, high = limits(layer["d"][:, k], layer["e"][:, k])
            parts.append(pd.DataFrame({"clave": claves, "municipio": [name[c] for c in claves], "estado": [states[c[:2]] for c in claves], "grupo": key, "sexo": sexes[letter], "periodo": f"{a}-{b}",
                                       "defunciones": layer["d"][:, k].astype(int), "esperadas": r(layer["e"][:, k], 2), "razon": r(ratio, 3), "razon_li": r(low, 3), "razon_ls": r(high, 3),
                                       "tasa": r(layer["t"][:, k], 1), "tasa_li": r(layer["li"][:, k], 1), "tasa_ls": r(layer["ls"][:, k], 1), "junto_con": [with_.get((i, k), "") for i in range(len(claves))]}))
            ratio, low, high = limits(top["d"][:, k], top["e"][:, k])
            tops_.append(pd.DataFrame({"clave": ["00", *sorted(states)], "estado": ["Estados Unidos Mexicanos", *[states[c] for c in sorted(states)]], "grupo": key, "sexo": sexes[letter], "periodo": f"{a}-{b}",
                                       "defunciones": top["d"][:, k].astype(int), "poblacion": np.round(top["p"][:, k]).astype(int), "esperadas": r(top["e"][:, k], 2), "razon": r(ratio, 3), "razon_li": r(low, 3), "razon_ls": r(high, 3),
                                       "tasa": r(top["t"][:, k], 1), "tasa_li": r(top["li"][:, k], 1), "tasa_ls": r(top["ls"][:, k], 1)}))
    mun, top = pd.concat(parts, ignore_index=True), pd.concat(tops_, ignore_index=True)
    keys = ", ".join(key for key, *_ in GRUPOS)
    book = diccionario([("clave", "Clave del INEGI: 5 dígitos para un municipio, 2 para un estado y 00 para el país", "texto", "01001 a 32058"), ("municipio", "Nombre del municipio", "texto", ""), ("estado", "Nombre del estado", "texto", ""),
                        ("grupo", "Tipo de cáncer. grupos.csv dice los códigos de la CIE-10 de cada uno", "texto", keys), ("sexo", "Sexo", "texto", "ambos, mujeres, hombres"), ("periodo", "Años de registro de las defunciones", "texto", ", ".join(f"{a}-{b}" for a, b in spans)),
                        ("defunciones", "Defunciones registradas de residentes, con edad y sexo conocidos", "número entero", "0 o más"), ("poblacion", "Suma de la población a mitad de cada año del periodo (años persona)", "número entero", ""),
                        ("esperadas", "Defunciones que habría con las tasas del país por edad y sexo en el mismo periodo", "número", "0 o más"), ("razon", "Defunciones entre defunciones esperadas. 1 es igual al país", "número", "0 o más"),
                        ("razon_li", "Límite inferior del intervalo de confianza de 95% de la razón (exacto, de Poisson)", "número", ""), ("razon_ls", "Límite superior del mismo intervalo", "número", ""),
                        ("tasa", f"Tasa por 100,000 habitantes al año, ajustada por edad con la población estándar mundial de la OMS. Vacía con menos de {MINIMO} defunciones", "número", ""),
                        ("tasa_li", "Límite inferior del intervalo de confianza de 95% de la tasa (gamma, con la modificación de Tiwari)", "número", ""), ("tasa_ls", "Límite superior del mismo intervalo", "número", ""),
                        ("junto_con", "Claves de los municipios con los que se cuenta en ese periodo, cuando los registros todavía no lo separaban", "texto", "")],
                       {**mun.iloc[len(mun) // 3].astype(str).to_dict(), "poblacion": str(top.poblacion.iloc[5])})
    groups = pd.DataFrame([(key, label, text, {None: "ambos", 1: "hombres", 2: "mujeres"}[only]) for key, label, text, only, _ in GRUPOS], columns=["grupo", "nombre", "cie_10", "sexos"])
    sizes = {}
    title = "Mortalidad por cáncer en los municipios de México"
    words = dict(sources=FUENTES, path="mortalidad-por-cancer/", codes=["clave"], licencia=LICENCIA, cita="Cita también al INEGI y a CONAPO como las fuentes de las defunciones y de la población.")
    sizes["mortalidad-cancer-municipios"] = write_zip(folder / "mortalidad-cancer-municipios.zip", {
        "mortalidad_cancer_municipios.csv": ("una fila por municipio, tipo de cáncer, sexo y periodo", mun), "mortalidad_cancer_estados.csv": ("lo mismo para cada estado y para el país", top),
        "grupos.csv": ("los tipos de cáncer y sus códigos de la CIE-10", groups)}, book, title=f"{title}, {PRIMERO} a {ULTIMO}",
        about=[f"Defunciones por cáncer, defunciones esperadas, razón frente al país y tasa ajustada por edad de cada municipio, de cada estado y del país, por tipo de cáncer, sexo y periodo, de {PRIMERO} a {ULTIMO}."], know=SABER, **words)
    # the deaths of every year, as the records have them
    member = {}
    for key, _, text, only, _ in GRUPOS[1:]:
        for c in codes(text):
            member[c] = (key, only)
    specific = town[..., 1:].sum(-1)
    rows = []
    other_town, other_loose = town[..., 0] - specific, loose[..., 0] - loose[..., 1:].sum(-1)
    def add(values, key, place):
        y, m, s, a = np.nonzero(values)
        rows.append(pd.DataFrame({"anio": y + PRIMERO, "clave": place(m), "sexo": np.where(s == 0, "hombres", "mujeres"), "edad": np.array(EDADES)[a], "grupo": key, "defunciones": values[y, m, s, a]}))
    town_code, loose_code = lambda m: np.array(claves)[m], lambda m: np.array([f"{k + 1:02d}999" for k in range(32)] + ["99999"])[m]
    for g, (key, *_ ) in enumerate(GRUPOS[1:], 1):
        add(town[..., g], key, town_code), add(loose[..., g], key, loose_code)
    add(other_town, "otros", town_code), add(other_loose, "otros", loose_code)
    yearly = pd.concat(rows, ignore_index=True).sort_values(["anio", "clave", "grupo", "sexo", "edad"], ignore_index=True)
    assert yearly.defunciones.sum() == town[..., 0].sum() + loose[..., 0].sum()
    lived = people[people.anio.between(PRIMERO, ULTIMO)].sort_values(["anio", "clave", "sexo"], ignore_index=True)
    lived = lived.assign(sexo=lived.sexo.map({1: "hombres", 2: "mujeres"})).rename(columns={f"e{a:02d}": label for a, label in zip(range(0, 90, 5), EDADES)})[["anio", "clave", "sexo", *EDADES]]
    new = units.assign(junto_con=units.padres, otros=units.otros)[["clave", "nombre", "aparece", "propio", "junto_con", "otros", "fuente"]]
    book2 = diccionario([("anio", "Año en que se registró la defunción, o año de la población", "año", f"{PRIMERO} a {ULTIMO}"), ("clave", "Clave del municipio donde vivía la persona, como está en el registro. Las que terminan en 999 no tienen municipio, y 99999 no tiene estado", "texto", ""),
                         ("sexo", "Sexo", "texto", "hombres, mujeres"), ("edad", "Grupo de edad en años cumplidos", "texto", ", ".join(EDADES)),
                         ("grupo", "Tipo de cáncer. otros reúne el resto de los códigos C00 a C97, y el cáncer de mama en hombres", "texto", keys.replace("todos, ", "") + ", otros"), ("defunciones", "Defunciones registradas", "número entero", "1 o más"),
                         ("0-4 a 85+", "poblacion_por_anio.csv: personas de ese grupo de edad a mitad del año, según CONAPO", "personas", "0 o más"),
                         ("aparece", "municipios_nuevos.csv: primer año en que los registros de defunciones usan la clave del municipio nuevo", "año", ""),
                         ("propio", "municipios_nuevos.csv: primer año desde el que un periodo puede dar números propios al municipio nuevo. Vacío si todavía no puede", "año", ""),
                         ("junto_con", "municipios_nuevos.csv: municipio del que salió la mayor parte de su gente, con el que se cuenta antes de ese año", "texto", ""),
                         ("otros", "municipios_nuevos.csv: otros municipios que los documentos nombran como origen y que no se juntan", "texto", ""), ("fuente", "municipios_nuevos.csv: de dónde se tomó el municipio de origen", "texto", "")],
                        {**yearly.iloc[len(yearly) // 2].astype(str).to_dict(), "0-4 a 85+": str(lived["0-4"].iloc[len(lived) // 2]), **new.iloc[0].astype(str).to_dict()})
    sizes["mortalidad-cancer-por-anio"] = write_zip(folder / "mortalidad-cancer-por-anio.zip", {
        "defunciones_cancer_por_anio.csv": ("una fila por año, municipio, sexo, grupo de edad y tipo de cáncer que tuvo defunciones", yearly),
        "poblacion_por_anio.csv": ("la población de CONAPO por año, municipio, sexo y grupo de edad", lived), "municipios_nuevos.csv": ("los municipios creados desde 2000 y el municipio con el que se cuentan al principio", new),
        "grupos.csv": ("los tipos de cáncer y sus códigos de la CIE-10", groups)}, book2, title=f"Defunciones por cáncer y población en México por año, municipio, sexo y edad, {PRIMERO} a {ULTIMO}",
        about=[f"Defunciones por cáncer registradas de {PRIMERO} a {ULTIMO}, por año, municipio de residencia, sexo, grupo de edad y tipo de cáncer, con la población de cada año. Con estos archivos, mortalidad_por_cancer.py calcula las tasas y las razones de otros periodos, de otras edades o con otra población estándar."],
        know=[SABER[0], SABER[1], "Las claves son las de los registros de cada año. Un municipio nuevo aparece desde el año en que los registros empezaron a usar su clave, y antes sus defunciones están en el municipio del que salió.",
              "La suma de todos los grupos de una fila de año, municipio, sexo y edad es el total de cáncer (C00 a C97).", "La población tiene los límites municipales de hoy en todos los años. Por eso un municipio nuevo se cuenta junto con el municipio del que salió hasta que los registros llevan dos años usando su clave."], **words)
    print("descargas:", {k: f"{v / 1e6:.1f} MB" for k, v in sizes.items()}, f"| {len(mun):,} y {len(yearly):,} filas")
    return sizes


def census(people, units):
    """CONAPO's population at the middle of a census year against the count of that census, which INEGI made and which the tables
    of the marginalization index on this site carry. It is the one check with a source that does not come from the same records.

    It also shows where the people of a new municipality came from. CONAPO draws today's borders in every year, so the municipality
    that lost a part has fewer people in CONAPO's table than in the census before the split. The difference has to be the people
    of the new municipality, and the other municipalities that a document names must not have lost any to speak of."""
    table = json.loads(gzip.decompress((ROOT / "indice-de-marginacion" / "data" / "municipios.gz").read_bytes()))
    total = people.assign(n=people.filter(regex=r"^e\d\d$").sum(axis=1)).groupby(["anio", "clave"]).n.sum().unstack("anio")
    count = {y: pd.Series(table["pob"][k], index=table["claves"], dtype=float) for k, y in enumerate(table["anios"])}
    out, usual = {"anios": {}, "origen": []}, {}
    for y, c in count.items():
        c = c.dropna()
        ratio = total[y].reindex(c.index) / c
        usual[y] = float(ratio.median())              # CONAPO adds the people that a census misses
        out["anios"][str(y)] = {"municipios": int(len(c)), "censo": int(c.sum()), "conapo": int(total[y].reindex(c.index).sum()), "mediana": round(100 * (usual[y] - 1), 2),
                                "dentro_de_5": round(float(100 * ((ratio - 1).abs() <= .05).mean()), 1), "dentro_de_10": round(float(100 * ((ratio - 1).abs() <= .10).mean()), 1)}
    for u in units.itertuples():
        before = [y for y in count if pd.isna(count[y].get(u.clave, np.nan))]      # the counts that do not have the new municipality yet
        if not before or u.clave not in total.index:
            continue
        y = max(before)
        for joined, donors in ((1, u.padres.split()), (0, u.otros.split())):
            for donor in donors:
                lost = 1 - total.loc[donor, y] / count[y][donor] / usual[y]
                out["origen"].append({"nuevo": u.clave, "de": donor, "unido": joined, "anio": y, "perdio": round(float(100 * lost), 1), "personas": int(round(count[y][donor] * lost)), "poblacion_del_nuevo": int(total.loc[u.clave, y])})
    rows = pd.DataFrame(out["origen"])
    assert (rows[rows.unido == 0].perdio < 3).all(), rows[(rows.unido == 0) & (rows.perdio >= 3)]
    for donor, t in rows[(rows.unido == 1) & (rows.perdio >= 10)].groupby("de"):       # what it lost is what its new municipalities have
        assert abs(t.personas.iloc[0] / t.poblacion_del_nuevo.sum() - 1) < .3, t
    return out


def review(source, d, every, town, loose, pop, claves, units, layers, tops, spans, pairs, standard, age_adjust, people):
    """The checks whose numbers the pages quote"""
    from sir_calculator import count_limits
    out = {"censo": census(people, units)}
    read = json.loads((source / "leidos.json").read_text(encoding="utf-8"))
    # 1. what INEGI published for the same years
    by_year = d.groupby("anio").n.sum()
    out["inegi"] = [{"anio": y, "defunciones": read[str(y)]["filas"], "publicadas": all_, "cancer": int(by_year[y]), "cancer_publicado": cancer} for y, (all_, cancer) in sorted(PUBLICADO.items()) if str(y) in read]
    for q in out["inegi"]:
        assert q["defunciones"] == q["publicadas"] and q["cancer_publicado"] in (None, q["cancer"]), q
    out["por_anio"] = {int(y): int(v) for y, v in by_year.items()}
    # 2. the WHO Mortality Database counts a death in the year in which it occurred. From 2015 on its numbers are those of the deaths
    #    that were registered in the year in which they occurred, so the two can be compared group by group.
    who = pd.read_csv(source / "oms.csv.gz", dtype={"causa": str, "sexo": str})
    member = {}
    for key, _, text, only, _ in GRUPOS:
        for c in codes(text):
            member.setdefault(c, []).append(key)
    def by_group(t):
        t = t[t.sexo.isin(["1", "2"])]
        rows = [(r.anio, key, r.sexo, r.n) for r in t.itertuples() for key in member.get(r.causa, [])]
        return pd.DataFrame(rows, columns=["anio", "grupo", "sexo", "n"]).groupby(["anio", "grupo", "sexo"]).n.sum()
    years = [y for y in range(2015, int(who.anio.max()) + 1)]
    a = by_group(who[who.anio.isin(years)])
    b = by_group(d[d.anio.isin(years) & (d.mismo == 1)].groupby(["anio", "causa", "sexo"], as_index=False).n.sum())
    both = pd.concat([a.rename("oms"), b.rename("inegi")], axis=1).fillna(0)
    codes3 = pd.concat([who[who.anio.isin(years)].groupby(["anio", "causa", "sexo"]).n.sum().rename("oms"),
                        d[d.anio.isin(years) & (d.mismo == 1)].groupby(["anio", "causa", "sexo"]).n.sum().rename("inegi")], axis=1).fillna(0)
    out["oms"] = {"de": years[0], "a": years[-1], "defunciones": int(both.loc[(slice(None), "todos"), "oms"].sum()), "celdas": int(len(both)), "distintas": int((both.oms != both.inegi).sum()),
                  "codigos": int(len(codes3)), "codigos_distintos": int((codes3.oms != codes3.inegi).sum()),
                  "cuales": sorted({f"{y} {c}" for (y, c, _), r in codes3.iterrows() if r.oms != r.inegi})}
    assert out["oms"]["distintas"] == 0, both[both.oms != both.inegi]
    # 3. the rates again with the rate calculator of this site, and the limits of the ratio with its SIR calculator
    rng, worst, far, tried = np.random.default_rng(7), 0.0, 0.0, 0
    for n in range(20000):
        if tried == 400:
            break
        g, key, letter, who_ = pairs[rng.integers(len(pairs))]
        k, m = int(rng.integers(len(spans))), int(rng.integers(len(claves)))
        a_, b_ = spans[k]
        root = roots(claves, units, a_)
        rows, ys = np.flatnonzero(root == root[m]), slice(a_ - PRIMERO, b_ - PRIMERO + 1)
        deaths, lived = town[ys][:, rows][..., g][:, :, list(who_)].sum((0, 1, 2)), pop[ys][:, rows][:, :, list(who_)].sum((0, 1, 2))
        layer = layers[key, letter]
        assert deaths.sum() == layer["d"][m, k]
        # the limits of the ratio, with the SIR calculator of this site
        mine, theirs = limits(np.array([layer["d"][m, k]]), np.array([layer["e"][m, k]])), count_limits(float(layer["d"][m, k]), .95, "exact")
        far = max(far, *(abs(float(x[0]) - y / layer["e"][m, k]) / max(y / layer["e"][m, k], 1e-9) for x, y in zip(mine[1:], theirs)))
        if deaths.sum() < MINIMO or (deaths[lived == 0] > 0).any():
            assert np.isnan(layer["t"][m, k])
            continue
        r = age_adjust(deaths, lived, standard)
        got = [layer[c][m, k] for c in ("t", "li", "ls")]
        worst, tried = max(worst, *(abs(x - y) / max(y, 1e-9) for x, y in zip(got, (r.adjusted, r.low, r.high)))), tried + 1
    assert worst < 1e-9 and far < 1e-9 and tried == 400, (worst, far, tried)
    out["tasas"] = {"probadas": tried, "mayor_diferencia": worst, "razones": n, "mayor_diferencia_razones": far}
    # 4. the deaths of every year by state, to see years in which a state registered far fewer than the year before
    c = d[d.ent.between("01", "32")].groupby(["ent", "anio"]).n.sum().unstack()
    change = (c / c.shift(1, axis=1) - 1).stack().sort_values()
    out["caidas"] = [{"estado": e, "anio": int(y), "cambio": round(float(v) * 100, 1), "antes": int(c.loc[e, y - 1]), "despues": int(c.loc[e, y])} for (e, y), v in change.head(6).items()]
    # 5. the year after the last one that the page uses: all deaths of every state against the year before. A fall of more than
    #    12% in one year is not a fall of the mortality, so the page waits with that year.
    a = every[every.ent.between("01", "32")].groupby(["ent", "anio"]).n.sum().unstack()
    if ULTIMO + 1 in a.columns:
        fall = (a[ULTIMO + 1] / a[ULTIMO] - 1).sort_values()
        out["siguiente"] = {"anio": ULTIMO + 1, "estados": [{"estado": e, "cambio": round(float(v) * 100, 1), "antes": int(a.loc[e, ULTIMO]), "despues": int(a.loc[e, ULTIMO + 1])} for e, v in fall[fall < -.12].items()]}
    # 6. cancer deaths that were registered in a later year than they occurred, in percent
    w = d[d.anio.between(PRIMERO, ULTIMO)]
    out["tarde"] = round(float(100 * (1 - w[w.mismo == 1].n.sum() / w.n.sum())), 2)
    return out


if __name__ == "__main__":
    main(*sys.argv[1:4])
