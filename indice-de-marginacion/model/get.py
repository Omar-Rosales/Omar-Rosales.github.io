"""Gets CONAPO's marginalization index of the municipalities, localities and urban AGEB of Mexico as plain tables: python get.py <folder>"""
import io
import sys
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen

import pandas as pd

BASE = "https://conapo.segob.gob.mx/work/models/CONAPO/Datos_Abiertos/"
FILES = {"municipio-2020": "Municipio/IMM_2020.xlsx", "municipio-2015": "Municipio/IMM_DP2_2015.xlsx", "municipio-2010": "Municipio/IMM_DP2_2010.xlsx", "localidad-2020": "Localidad/IML_2020.zip", "ageb-2020": "Marginacion/IMU_2020.zip"}

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
for name, path in FILES.items():
    with urlopen(Request(BASE + path, headers={"User-Agent": "omar-rosales.github.io"}), timeout=600) as answer:
        raw = answer.read()
    if path.endswith(".zip"):
        z = zipfile.ZipFile(io.BytesIO(raw))
        raw = z.read(next(n for n in z.namelist() if n.lower().endswith((".xls", ".xlsx"))))
    sheets = [d for d in pd.read_excel(io.BytesIO(raw), sheet_name=None, dtype=str).values() if len(d) > 500]
    sheets = [d for d in sheets if list(d.columns) == list(sheets[-1].columns)]            # without the sheet that repeats the table with a title
    d = pd.concat(sheets, ignore_index=True)
    d.to_csv(out / f"{name}.csv.gz", index=False)
    print(name, f"{len(d):,} rows")
