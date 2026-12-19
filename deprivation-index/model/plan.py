"""Says which releases the weekly job has to build: python plan.py ["2015 2022" or "all"]

Without an answer from a person it is the next release, if the Census Bureau has put it online.
"""
import json
import sys
from pathlib import Path

import acs

have = json.loads((Path(__file__).resolve().parent.parent / "data/index.json").read_text())["releases"]
asked = (sys.argv[1] if len(sys.argv) > 1 else "").replace(",", " ").split()
new = [have[-1] + 1] if acs.exists(have[-1] + 1) else []
print("years=" + json.dumps([*have, *new] if asked == ["all"] else sorted({int(y) for y in asked}) if asked else new))
