"""Builds the code lists of the comorbidity calculator and checks them against other people's transcriptions.

    python comorbidity/tests/make_codes.py [a copy of github.com/ellessenne/comorbidity] [--quick]

It writes comorbidity/codes.js, puts the same lists into comorbidity/comorbidity.py and prints what it compared.
With --quick it leaves out the two minutes in which every possible code is compared.
It needs comorbidipy (pip install comorbidipy), whose Charlson and Elixhauser lists follow Quan et al. 2005.

The NCI lists below were typed from NCI's SAS macro of 2021 (NCI.comorbidity.macro.sas, updated 3/15/2022),
https://healthcaredelivery.cancer.gov/seermedicare/considerations/macro-2021.html. "p" are the codes of its
in:(...) lists, which match a code that begins with them. "r" are its ranges, such as '4254'<=:dxcode<=:'4259'.
Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import itertools
import json
import re
import string
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent

NCI = {
    "9": {
        "acute_mi": dict(p="410"),
        "history_mi": dict(p="412"),
        "chf": dict(p="39891 40201 40211 40291 40401 40403 40411 40413 40491 40493 428", r="4254-4259"),
        "pvd": dict(p="0930 440 441 4471 5571 5579 V434", r="4431-4439"),
        "cvd": dict(p="36234", r="430-438"),
        "copd": dict(p="4168 4169 5064 5081 5088", r="490-505"),
        "dementia": dict(p="290 2941 3312"),
        "paralysis": dict(p="3341 342 343 3449", r="3440-3446"),
        "diabetes": dict(p="2500 2501 2502 2503 2508 2509"),
        "diabetes_comp": dict(p="2504 2505 2506 2507"),
        "renal_disease": dict(p="40301 40311 40391 40402 40403 40412 40413 40492 40493 582 585 586 5880 V420 V451 V56", r="5830-5837"),
        "mild_liver_disease": dict(p="07022 07023 07032 07033 07044 07054 0706 0709 570 571 5733 5734 5738 5739 V427"),
        "liver_disease": dict(r="4560-4562 5722-5728"),
        "ulcers": dict(r="531-534"),
        "rheum_disease": dict(p="4465 7148 725", r="7100-7104 7140-7142"),
        "aids": dict(r="042-044"),
    },
    "10": {
        "acute_mi": dict(p="I21 I22"),
        "history_mi": dict(p="I252"),
        "chf": dict(p="I099 I110 I130 I132 I255 I420 I43 I50 P290", r="I425-I429"),
        "pvd": dict(p="I70 I71 I731 I738 I739 I771 I790 I792 K551 K558 K559 Z958 Z959"),
        "cvd": dict(p="G45 G46 H340 I6"),
        "copd": dict(p="I278 I279 J684 J701 J703", r="J40-J47 J60-J67"),
        "dementia": dict(p="F051 G30 G311", r="F00-F03"),
        "paralysis": dict(p="G041 G114 G801 G802 G81 G82 G839", r="G830-G834"),
        "diabetes": dict(p="E100 E101 E106 E108 E109 E110 E111 E116 E118 E119 E130 E131 E136 E138 E139"),
        "diabetes_comp": dict(p="E102 E103 E104 E105 E107 E112 E113 E114 E115 E117 E132 E133 E134 E135 E137"),
        "renal_disease": dict(p="I120 I131 N18 N19 N250 Z940 Z992", r="N032-N037 N052-N057 Z490-Z492"),
        "mild_liver_disease": dict(p="B18 K709 K717 K73 K74 K760 K768 K769 Z944", r="K700-K703 K713-K715 K762-K764"),
        "liver_disease": dict(p="I850 I859 I864 I982 K704 K711 K721 K729 K765 K766 K767"),
        "ulcers": dict(r="K25-K28"),
        "rheum_disease": dict(p="M05 M06 M315 M32 M33 M34 M351 M353 M360"),
        "aids": dict(p="B20 B21 B22 B24"),
    },
}
NCI_LABELS = {"acute_mi": "Acute myocardial infarction", "history_mi": "History of myocardial infarction", "chf": "Congestive heart failure",
              "pvd": "Peripheral vascular disease", "cvd": "Cerebrovascular disease", "copd": "Chronic obstructive pulmonary disease",
              "dementia": "Dementia", "paralysis": "Hemiplegia or paraplegia", "diabetes": "Diabetes", "diabetes_comp": "Diabetes with complications",
              "renal_disease": "Moderate or severe renal disease", "mild_liver_disease": "Mild liver disease",
              "liver_disease": "Moderate or severe liver disease", "ulcers": "Peptic ulcer disease", "rheum_disease": "Rheumatologic disease", "aids": "AIDS"}
# The two formulas of the macro, term by term. A term counts when any of its conditions is there and none of "not".
NCI_INDEX = [["acute_mi", 0.12624], ["history_mi", 0.07999], ["chf", 0.64441], ["pvd", 0.26232], ["cvd", 0.27868], ["copd", 0.52487],
             ["dementia", 0.72219], ["paralysis", 0.39882], ["diabetes diabetes_comp", 0.29408], ["renal_disease", 0.47010],
             ["mild_liver_disease liver_disease", 0.73803], ["ulcers", 0.07506], ["rheum_disease", 0.21905], ["aids", 0.58362]]
NCI_CHARLSON = [["acute_mi history_mi", 1], ["chf", 1], ["pvd", 1], ["cvd", 1], ["copd", 1], ["dementia", 1], ["paralysis", 2],
                ["diabetes", 1, "diabetes_comp"], ["diabetes_comp", 2], ["renal_disease", 2], ["mild_liver_disease", 1, "liver_disease"],
                ["liver_disease", 3], ["ulcers", 1], ["rheum_disease", 1], ["aids", 6]]

CHARLSON_LABELS = {"mi": "Myocardial infarction", "chf": "Congestive heart failure", "pvd": "Peripheral vascular disease",
                   "cevd": "Cerebrovascular disease", "dementia": "Dementia", "cpd": "Chronic pulmonary disease", "rheumd": "Rheumatic disease",
                   "pud": "Peptic ulcer disease", "mld": "Mild liver disease", "diab": "Diabetes without chronic complication",
                   "diabwc": "Diabetes with chronic complication", "hp": "Hemiplegia or paraplegia", "rend": "Renal disease",
                   "canc": "Any malignancy, including lymphoma and leukemia", "msld": "Moderate or severe liver disease",
                   "metacanc": "Metastatic solid tumor", "aids": "AIDS/HIV"}
CHARLSON_1987 = dict(mi=1, chf=1, pvd=1, cevd=1, dementia=1, cpd=1, rheumd=1, pud=1, mld=1, diab=1, diabwc=2, hp=2, rend=2, canc=2, msld=3, metacanc=6, aids=6)
QUAN_2011 = dict(mi=0, chf=2, pvd=0, cevd=0, dementia=2, cpd=1, rheumd=1, pud=0, mld=2, diab=0, diabwc=1, hp=2, rend=1, canc=2, msld=4, metacanc=6, aids=4)
ELIX_LABELS = {"chf": "Congestive heart failure", "carit": "Cardiac arrhythmias", "valv": "Valvular disease", "pcd": "Pulmonary circulation disorders",
               "pvd": "Peripheral vascular disorders", "hypunc": "Hypertension, uncomplicated", "hypc": "Hypertension, complicated", "para": "Paralysis",
               "ond": "Other neurological disorders", "cpd": "Chronic pulmonary disease", "diabunc": "Diabetes, uncomplicated",
               "diabc": "Diabetes, complicated", "hypothy": "Hypothyroidism", "rf": "Renal failure", "ld": "Liver disease",
               "pud": "Peptic ulcer disease, excluding bleeding", "aids": "AIDS/HIV", "lymph": "Lymphoma", "metacanc": "Metastatic cancer",
               "solidtum": "Solid tumor without metastasis", "rheumd": "Rheumatoid arthritis or collagen vascular diseases", "coag": "Coagulopathy",
               "obes": "Obesity", "wloss": "Weight loss", "fed": "Fluid and electrolyte disorders", "blane": "Blood loss anemia",
               "dane": "Deficiency anemia", "alcohol": "Alcohol abuse", "drug": "Drug abuse", "psycho": "Psychoses", "depre": "Depression"}
VAN_WALRAVEN = dict(chf=7, carit=5, valv=-1, pcd=4, pvd=2, hypunc=0, hypc=0, para=7, ond=6, cpd=3, diabunc=0, diabc=0, hypothy=0, rf=5, ld=11, pud=0,
                    aids=0, lymph=9, metacanc=12, solidtum=4, rheumd=0, coag=3, obes=-4, wloss=6, fed=5, blane=-2, dane=-2, alcohol=0, drug=-7,
                    psycho=0, depre=-3)
# When the more severe form is there, the milder one does not count in a score
CHARLSON_OVER = [["msld", "mld"], ["diabwc", "diab"], ["metacanc", "canc"]]
ELIX_OVER = [["hypc", "hypunc"], ["diabc", "diabunc"], ["metacanc", "solidtum"]]
RENAME = {"ami": "mi", "copd": "cpd"}             # comorbidipy's names for two Charlson conditions


def nci_lists():
    return {v: {c: {"p": d.get("p", "").split(), "r": [r.split("-") for r in d.get("r", "").split()]} for c, d in conditions.items()} for v, conditions in NCI.items()}


def has(code, entry):
    """Whether a code belongs to a condition, the way SAS compares with in: and <=: (on the first characters, a short code filled with blanks)."""
    if any(code.startswith(p) for p in entry["p"]):
        return True
    return any(low <= code[:len(low)].ljust(len(low)) <= high for low, high in entry.get("r", []))


def quan_lists():
    from comorbidipy.codemaps.mapping import mapping
    out = {}
    for name, key in (("charlson", "charlson"), ("elixhauser", "elixhauser")):
        out[name] = {v: {RENAME.get(c, c): {"p": sorted(codes)} for c, codes in mapping[f"{key}_icd{v}_quan"].items()} for v in ("9", "10")}
    return out


def r_package(folder):
    """The same lists as the R package comorbidity writes them in data-raw/make-mapping.R."""
    maps, name = {}, None
    for line in (Path(folder) / "data-raw/make-mapping.R").read_text().splitlines():
        if found := re.match(r'\.tmpn <- "(\w+)"', line):
            name = found[1]
        elif found := re.match(r'\.maps\[\[\.tmpn\]\]\[\["(\w+)"\]\] <- c\((.*)\)', line):
            maps.setdefault(name, {})[found[1]] = sorted(re.findall(r'"([^"]+)"', found[2]))
    return maps


def every_code(version):
    """Every string that has the form of a code, real or not: about 130,000 for ICD-9 and a million for ICD-10."""
    d, more = string.digits, string.digits + string.ascii_uppercase
    if version == "9":
        yield from ("".join(c) for n in (3, 4, 5) for c in itertools.product(d, repeat=n))
        yield from ("V" + "".join(c) for n in (2, 3, 4) for c in itertools.product(d, repeat=n))
        yield from ("E" + "".join(c) for n in (3, 4) for c in itertools.product(d, repeat=n))
    else:
        for letter in string.ascii_uppercase:
            for a, b in itertools.product(d, more):
                yield letter + a + b
                for c in more:
                    yield letter + a + b + c
                    yield from (letter + a + b + c + e for e in d)


def main(r_folder=None):
    nci, quan = nci_lists(), quan_lists()
    codes = {"nci": {"labels": NCI_LABELS, "9": nci["9"], "10": nci["10"], "index": NCI_INDEX, "charlson": NCI_CHARLSON},
             "charlson": {"labels": CHARLSON_LABELS, **quan["charlson"], "weights": {"charlson": CHARLSON_1987, "quan": QUAN_2011}, "over": CHARLSON_OVER},
             "elixhauser": {"labels": ELIX_LABELS, **quan["elixhauser"], "weights": {"van_walraven": VAN_WALRAVEN}, "over": ELIX_OVER}}
    for name in ("charlson", "elixhauser"):
        assert list(codes[name]["9"]) == list(codes[name]["10"]) == list(codes[name]["labels"]), name
        assert all(set(w) == set(codes[name]["labels"]) for w in codes[name]["weights"].values())
    report = []

    # 1. Weights against comorbidipy, which has them from the R package
    from comorbidipy.codemaps.weights import weights
    theirs = weights["charlson_icd10_quan"]
    assert {RENAME.get(c, c): w for c, w in theirs["charlson"].items()} == CHARLSON_1987
    other = {RENAME.get(c, c): w for c, w in theirs["quan"].items()}
    report.append("Quan's weights that differ in comorbidipy: " + (", ".join(f"{c} {other[c]} there and {w} here" for c, w in QUAN_2011.items() if other[c] != w) or "none"))
    assert {c: w for c, w in weights["elixhauser_icd10_quan"]["van_walraven"].items()} == VAN_WALRAVEN

    # 2. The R package's lists, if a copy of it is at hand
    if r_folder:
        r = r_package(r_folder)
        for name in ("charlson", "elixhauser"):
            for v in ("9", "10"):
                assert {c: e["p"] for c, e in codes[name][v].items()} == r[f"{name}_icd{v}_quan"], (name, v)
        w = (Path(r_folder) / "data-raw/make-weights.R").read_text()
        block = w[w.index('[["quan"]]'):]
        assert {c: int(n) for c, n in re.findall(r"(\w+) = (-?\d+)", block[:block.index(")")])} == QUAN_2011
        report.append("The R package comorbidity has the same Charlson and Elixhauser lists and the same weights by Quan.")

    # 3. NCI's lists against Quan's Charlson lists, on every string that has the form of a code
    same = {"acute_mi history_mi": "mi", "chf": "chf", "pvd": "pvd", "cvd": "cevd", "copd": "cpd", "dementia": "dementia", "paralysis": "hp",
            "diabetes": "diab", "diabetes_comp": "diabwc", "renal_disease": "rend", "mild_liver_disease": "mld", "liver_disease": "msld",
            "ulcers": "pud", "rheum_disease": "rheumd", "aids": "aids"}
    for v in ("9", "10") if "--quick" not in sys.argv else ():
        n, apart = 0, {}
        for code in every_code(v):
            n += 1
            for ours, theirs_ in same.items():
                a = any(has(code, nci[v][c]) for c in ours.split())
                b = has(code, quan["charlson"][v][theirs_])
                if a != b:
                    apart.setdefault((theirs_, "only in Quan's" if b else "only in NCI's"), []).append(code)
        short = {k: sorted({c[:4] if v == "9" else c[:3] for c in found}) for k, found in apart.items()}
        report.append(f"ICD-{v}: {n:,} strings, NCI's macro against Quan's Charlson lists. Apart: {short or 'nothing'}")

    out = json.dumps(codes, separators=(",", ":"))
    (HERE / "codes.js").write_text("// Made by tests/make_codes.py, which says where every list comes from. Do not edit by hand.\nexport const CODES = " + out + ";\n")
    python = HERE / "comorbidity.py"
    if python.exists():
        text = python.read_text()
        a, b = text.index("# codes begin\n") + len("# codes begin\n"), text.index("# codes end")
        python.write_text(text[:a] + "CODES = json.loads(r'''" + out + "''')\n" + text[b:])
    print("\n".join(report))


if __name__ == "__main__":
    main(next((a for a in sys.argv[1:] if not a.startswith("--")), None))
