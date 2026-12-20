"""How long one summer takes and how large it gets"""
import os, resource, sys, time
from pathlib import Path
import numpy as np
sys.path.insert(0, "heat-waves/tracts/model")
import days
f = Path("/tmp/heat"); f.mkdir(exist_ok=True); os.system("cp first/out/squares.npz /tmp/heat/")
for y in (2012, 2019): days.one_year(y, f, days.OpenCopy())
print("memory", round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6, 1), "GB")
os.system("mkdir -p first/out/days; cp /tmp/heat/days/*.npz first/out/days/; df -h / | tail -1; nproc; free -g | head -2")
