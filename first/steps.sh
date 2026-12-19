set -e
here=$PWD
mkdir -p first/out
pip install --quiet -r heat-waves/model/requirements.txt
export HEAT_WORK=/tmp/heat
cd heat-waves/model
for y in 1979 2012 2026; do python build.py $y $y; done
python - <<'PY'
import numpy as np, os
out=os.environ["GITHUB_WORKSPACE"]+"/first/out/"
for y in (1979,2012,2026):
    z=np.load(f"/tmp/heat/days/{y}.npz"); print(y,z["heat"].shape,z["low"].shape)
    np.savez_compressed(out+f"days_{y}.npz",heat=z["heat"],low=z["low"])
PY
