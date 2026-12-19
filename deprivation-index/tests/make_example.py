"""Writes tests/example.json: lists of every kind, with the answers of the Python version. index.test.mjs checks that the page gives the same.

    python make_example.py
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "model"))
from deprivation import DeprivationData, add_deprivation, year_of

rng = np.random.default_rng(11)
data = DeprivationData(HERE.parent / "data")
lists = []
for level in ("tract", "block_group", "county"):
    for census in (2010, 2020, 2000) if level == "tract" else (2010, 2020) if level == "block_group" else (2020,):
        if not any(data.census[y] == census for y in data.book["levels"][level]):
            continue
        codes = rng.choice(data.areas(level, census), 40).tolist() + ["99999999999"[:{"county": 5}.get(level, 11)], "72001956300"[:{"county": 5}.get(level, 11)], "", "4.82E+10"]
        if level == "tract":
            codes = [c.lstrip("0") if i % 3 == 0 else "1400000US" + c if i % 7 == 0 else c for i, c in enumerate(codes)]       # as spreadsheets and NHGIS leave them
        years = rng.integers(2003, 2028, len(codes)).tolist()
        for rule in ("around", "ending"):
            t = add_deprivation(pd.DataFrame({"code": codes, "year": years}), "code", "year", rule=rule, source=data)
            lists.append({"level": level, "census": census if level != "county" else None, "rule": rule, "codes": codes, "years": years,
                          "answers": json.loads(t[["readi_rank", "readi_state_decile", "readi_score", "readi_years", "readi_note"]].to_json(orient="values"))})
        t = add_deprivation(pd.DataFrame({"code": codes}), "code", release=data.book["releases"][-1], source=data)
        lists.append({"level": level, "census": census if level != "county" else None, "release": data.book["releases"][-1], "codes": codes,
                      "answers": json.loads(t[["readi_rank", "readi_state_decile", "readi_score", "readi_years", "readi_note"]].to_json(orient="values"))})
texts = ["2015", "2015.0", "2015-03-01", "3/1/2015", "20150301", "3/1/15", "3/1/67", "March 1, 2015", "01MAR2015", "x", ""]
(HERE / "example.json").write_text(json.dumps({"lists": lists, "years": [[t, None if np.isnan(y := year_of(t)) else y] for t in texts]}, separators=(",", ":")) + "\n")
print(len(lists), "lists")
