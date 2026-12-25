"""Makes cases.json, against which the tests of the comorbidity calculator run.

    python comorbidity/tests/make_cases.py          needs pandas and comorbidipy

1. macro() below is NCI's SAS macro of 2021 written out step by step, line for line as its three data steps do it.
   It is separate from comorbidity.py, which works on whole tables, so the two check each other on made-up claims.
2. comorbidipy gives the Charlson and Elixhauser conditions and scores of made-up lists of codes.
3. Every string that has the form of a three or four character code (and five for ICD-9) is counted for each condition.
Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import itertools
import json
import random
import string
import sys
import zlib
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))
import comorbidity as c  # noqa: E402
from make_codes import NCI, NCI_CHARLSON, NCI_INDEX, RENAME  # noqa: E402

CONDITIONS = list(NCI["9"])


def sas_in(dxcode, entry):
    """SAS: dxcode in:('428', ...) or ('4254'<=:dxcode<=:'4259'). dxcode is a variable of 7 characters, filled with blanks."""
    for value in entry.get("p", "").split():
        if dxcode[:len(value)] == value:
            return True
    for both in entry.get("r", "").split():
        low, high = both.split("-")
        if low <= dxcode[:len(low)] <= high:
            return True
    return False


def macro(claims, ruleout):
    """%COMORB(INFILE, ID, STARTDATE, ENDDATE, CLAIMSTARTDATE, CLAIMENDDATE, CLAIMTYPE, DXVARLIST, RULEOUT, OUTFILE)."""
    cut = date(2015, 10, 1)
    kept = []
    for claim in claims:                                                    # data claims
        if ruleout:
            if not (claim["start"] - timedelta(30) <= claim["from"] <= claim["end"] + timedelta(30)):
                continue
            inwindow = claim["start"] <= claim["from"] <= claim["end"]
        else:
            if not (claim["start"] <= claim["from"] <= claim["end"]):
                continue
            inwindow = True
        icdvrsn = "9" if claim["thru"] < cut else "10"
        flags = dict.fromkeys(CONDITIONS, 0)
        for dx in claim["dx"]:
            if dx:
                dxcode = dx.upper().ljust(7)
                for condition in CONDITIONS:
                    if sas_in(dxcode, NCI[icdvrsn][condition]):
                        flags[condition] = 1
        kept.append({**claim, "inwindow": inwindow, "flags": flags})
    kept.sort(key=lambda k: (k["id"], k["from"]))                           # proc sort; by ID CLAIMSTARTDATE
    out = {}
    for person, rows in itertools.groupby(kept, key=lambda k: k["id"]):     # data conditions
        anyclaims = 0
        found = {x: dict(date=None, first=None, last=None, hosp=0) for x in CONDITIONS}
        for row in rows:
            if row["inwindow"]:
                anyclaims = 1
            for condition in CONDITIONS:
                if row["flags"][condition]:
                    f = found[condition]
                    if row["inwindow"] and f["date"] is None:
                        f["date"] = row["from"]
                    if f["first"] is None:
                        f["first"] = row["from"]
                    f["last"] = row["from"]
                    if row["type"][:1] == "M":
                        f["hosp"] = 1
        has = {}                                                            # data &OUTFILE
        for condition in CONDITIONS:
            f = found[condition]
            if ruleout and f["date"] is not None:
                if f["hosp"] == 0 and (f["last"] - f["first"]).days <= 30:
                    f["date"] = None
            has[condition] = int(f["date"] is not None)
        charlson = (1 * (has["acute_mi"] or has["history_mi"]) + 1 * has["chf"] + 1 * has["pvd"] + 1 * has["cvd"] + 1 * has["copd"] + 1 * has["dementia"]
                    + 2 * has["paralysis"] + 1 * (has["diabetes"] and not has["diabetes_comp"]) + 2 * has["diabetes_comp"] + 2 * has["renal_disease"]
                    + 1 * (has["mild_liver_disease"] and not has["liver_disease"]) + 3 * has["liver_disease"] + 1 * has["ulcers"] + 1 * has["rheum_disease"]
                    + 6 * has["aids"])
        nci_index = (0.12624 * has["acute_mi"] + 0.07999 * has["history_mi"] + 0.64441 * has["chf"] + 0.26232 * has["pvd"] + 0.27868 * has["cvd"]
                     + 0.52487 * has["copd"] + 0.72219 * has["dementia"] + 0.39882 * has["paralysis"] + 0.29408 * (has["diabetes"] or has["diabetes_comp"])
                     + 0.47010 * has["renal_disease"] + 0.73803 * (has["mild_liver_disease"] or has["liver_disease"]) + 0.07506 * has["ulcers"]
                     + 0.21905 * has["rheum_disease"] + 0.58362 * has["aids"])
        if anyclaims:
            out[person] = [round(nci_index, 5), int(charlson), *(has[x] for x in CONDITIONS)]
    return out


def some_code(rng, version, share=.6):
    """A code of a comorbidity list, sometimes with more characters, or any other code. Some are in small letters."""
    if rng.random() < share:
        index = rng.choice(["nci", "charlson", "elixhauser"])
        entry = rng.choice(list(c.CODES[index][version].values()))
        if entry.get("r") and (not entry["p"] or rng.random() < .4):
            low, high = rng.choice(entry["r"])
            code = low[:-1] + rng.choice([ch for ch in string.digits if low[-1] <= ch <= high[-1]]) if low[:-1] == high[:-1] else rng.choice([low, high, str(int(low) + 1) if low.isdigit() else low])
        else:
            code = rng.choice(entry["p"])
        code += "".join(rng.choice(string.digits) for _ in range(rng.choice([0, 0, 1, 2])))
    elif version == "9":
        code = rng.choice(["", "", "V", "E"]) + "".join(rng.choice(string.digits) for _ in range(rng.choice([3, 4, 5])))
    else:
        code = rng.choice(string.ascii_uppercase) + "".join(rng.choice(string.digits) for _ in range(rng.choice([2, 3, 4])))
    return code[:7].lower() if rng.random() < .05 else code[:7]


def made_up_claims(people=260, seed=11):
    """Claims around a diagnosis between 2014 and 2018, so that many windows cross October 2015. Pairs of claims sit 29 to 32 days
    apart and at the edges of the window, where the rule for outpatient claims decides."""
    rng, claims = random.Random(seed), []
    for person in range(1, people + 1):
        index = date(2014, 1, 1) + timedelta(rng.randrange(365 * 5))
        start, end = (d.date() for d in c.window_before(index))
        for _ in range(rng.randrange(0, 22)):
            first = start + timedelta(rng.randrange(-75, (end - start).days + 75))
            for gap in rng.choice([[0], [0], [0], [0, 29], [0, 30], [0, 31], [0, 32], [0, 45], [0, 12, 40]]):
                begin = first + timedelta(gap)
                thru = begin + timedelta(rng.choice([0, 0, 0, 1, 3, 9]))
                version = "9" if thru < date(2015, 10, 1) else "10"
                kind = rng.choice("MOONNNNN")
                dx = [some_code(rng, version) for _ in range(rng.randrange(1, 5))] if gap == 0 else dx
                claims.append({"id": person, "index": index, "start": start, "end": end, "from": begin, "thru": thru, "type": kind, "dx": list(dx)})
    rng.shuffle(claims)
    return claims


def plain_lists(version, people=400, seed=5):
    """Lists of codes without dates, as hospital discharge data come, for comorbidipy."""
    rng = random.Random(seed + int(version))
    return [(person, some_code(rng, version, .75).upper()) for person in range(1, people + 1) for _ in range(rng.randrange(0, 9))]


def with_comorbidipy(rows, version):
    import polars
    from comorbidipy import comorbidity
    df, out = polars.DataFrame({"id": [r[0] for r in rows], "code": [r[1] for r in rows]}), {}
    for score, prefix, weighting in (("charlson", "cci", "charlson"), ("charlson", "cci", "quan"), ("elixhauser", "elix", "van_walraven")):
        got = comorbidity(df, id_col="id", code_col="code", score=score, icd=f"icd{version}", variant="quan", weighting=weighting, assign0=True).to_pandas().set_index("id")
        names = [n for n in got.columns if RENAME.get(n, n) in c.CODES[score]["labels"]]
        assert len(names) == len(c.CODES[score]["labels"]), got.columns
        for person, row in got.iterrows():
            mine = out.setdefault(int(person), {})
            mine[f"{prefix}_{weighting}"] = int(row["comorbidity_score"])
            mine.update({f"{prefix}_{RENAME.get(n, n)}": int(row[n]) for n in names})
    return out


def count_codes():
    """For each condition, how many strings of the form of a code belong to it, and a sum over them that changes with any one of them."""
    d, more, out = string.digits, string.digits + string.ascii_uppercase, {}
    spaces = {"9": ["".join(x) for n in (3, 4, 5) for x in itertools.product(d, repeat=n)] + ["V" + "".join(x) for n in (2, 3, 4) for x in itertools.product(d, repeat=n)]
              + ["E" + "".join(x) for n in (3, 4) for x in itertools.product(d, repeat=n)],
              "10": [a + b + e + f for a in string.ascii_uppercase for b in d for e in more for f in [""] + list(more)]}
    for version, codes in spaces.items():
        tally = {}
        for code in codes:
            for name in c.conditions_of(code, version):
                n, check = tally.get(name, (0, 0))
                tally[name] = (n + 1, (check + zlib.crc32(code.encode())) % 2 ** 32)
        out[version] = {"strings": len(codes), "found": tally}
    return out


def main():
    claims = made_up_claims()
    table = pd.DataFrame(claims).assign(**{f"dx{i + 1}": [k["dx"][i] if i < len(k["dx"]) else None for k in claims] for i in range(4)})
    people = {}
    for name, ruleout in (("confirm", True), ("every", False)):
        mine = c.comorbidity(table, id="id", codes=["dx1", "dx2", "dx3", "dx4"], date="from", end="thru", hospital="type", index_date="index", confirm=ruleout)
        sas = macro(claims, ruleout)
        assert list(mine.index) == sorted(sas) or set(mine.index) == set(sas), "other people"
        nci_columns = ["nci_index", "nci_charlson", *(f"nci_{x}" for x in CONDITIONS)]
        apart = [p for p in sas if [round(float(mine.loc[p, "nci_index"]), 5), *map(int, mine.loc[p, nci_columns[1:]])] != sas[p]]
        assert not apart, f"{len(apart)} people differ from the macro, the first is {apart[0]}"
        people[name] = {"macro": {str(p): v for p, v in sorted(sas.items())},
                        "rest": {str(p): [int(v) for v in row] for p, row in mine.sort_index()[[n for n in mine.columns if not n.startswith("nci_")]].iterrows()}}
        print(f"{name}: {len(sas)} people, the same as the macro step by step. With a condition: {sum(1 for v in sas.values() if any(v[2:]))}")
    days = lambda d: (d - date(1970, 1, 1)).days
    cases = {"claims": [[k["id"], days(k["index"]), days(k["from"]), days(k["thru"]), k["type"], " ".join(k["dx"])] for k in claims],
             "rest_columns": [n for n in mine.columns if not n.startswith("nci_")], "people": people, "plain": {}}
    for version in ("9", "10"):
        rows = plain_lists(version)
        theirs = with_comorbidipy(rows, version)
        mine = c.comorbidity(pd.DataFrame(rows, columns=["id", "code"]), version=version)
        for person, their in theirs.items():
            row = mine.loc[person]
            flags = {n: int(row[n]) for n in their if n not in ("cci_charlson", "cci_quan", "elix_van_walraven")}
            for index, prefix in (("charlson", "cci"), ("elixhauser", "elix")):
                for severe, mild in c.CODES[index]["over"]:
                    if flags[f"{prefix}_{severe}"]:
                        flags[f"{prefix}_{mild}"] = 0
            their["cci_quan"] += 2 * their["cci_aids"]              # comorbidipy 0.8.0 gives AIDS 2 points where Quan 2011 gives 4
            assert flags == {n: their[n] for n in flags} and all(int(row[s]) == their[s] for s in ("cci_charlson", "cci_quan", "elix_van_walraven")), person
        cases["plain"][version] = {"rows": [[p, code] for p, code in rows], "scores": {str(p): [t["cci_charlson"], t["cci_quan"], t["elix_van_walraven"]] for p, t in sorted(theirs.items())}}
        print(f"ICD-{version}: {len(theirs)} lists of codes, the same conditions and scores as comorbidipy. With a Charlson condition: {sum(1 for t in theirs.values() if t['cci_charlson'])}")
    cases["codes"] = count_codes()
    print({v: (k["strings"], len(k["found"])) for v, k in cases["codes"].items()})
    (HERE / "cases.json").write_text(json.dumps(cases, separators=(",", ":")) + "\n")
    print(f"cases.json: {(HERE / 'cases.json').stat().st_size:,} bytes, {len(claims):,} claims")


if __name__ == "__main__":
    main()
