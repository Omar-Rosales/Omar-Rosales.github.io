# Fine particles for every census tract, county and ZIP code, for every year and month from 1998 to 2024, from Washington University's
# 1 km pictures. First the people: every census block of 2000, 2010 and 2020 with its location, by the site's own script.
set -e
mkdir -p look out
pip install --quiet numpy pandas requests h5py
git clone --quiet --depth 1 --filter=blob:none --sparse https://github.com/Omar-Rosales/Omar-Rosales.github.io.git site
(cd site && git sparse-checkout set places/model)
python site/places/model/blocks.py "$RUNNER_TEMP/blocks" > look/blocks.txt 2>&1 || { tail -30 look/blocks.txt; exit 1; }
grep -E "counted|done after|ZIP code" look/blocks.txt | cut -c1-300
python build.py "$RUNNER_TEMP/blocks" "$RUNNER_TEMP/pm" 1998 2024 months 2>&1 | tee look/build.txt
rm -f out/*
# The months of every census tract and ZIP code are too large to keep here. They stay for the counties and the states.
python - <<'PY'
import os, numpy as np
from pathlib import Path
source = Path(os.environ["RUNNER_TEMP"]) / "pm"
for f in sorted(source.glob("pm-*.npz")):
    z = np.load(f)
    keep = {k: z[k] for k in z.files if k != "months" or f.name.startswith(("pm-county-2020", "pm-state-2020"))}
    np.savez_compressed(Path("out") / f.name, **keep)
    print(f.name, {k: v.shape for k, v in keep.items()})
PY
cp "$RUNNER_TEMP/pm"/*.csv out/
ls -la out
rm -rf site
