# The cold wave finder: daily low and high of every winter since 1951-52 for every county of the lower 48 states,
# from NOAA's nClimGrid-Daily, and the records of 183 airports to check them against.
# The scripts are the ones of the site. The squares that stand for each county come from the site as well.
set -eo pipefail
mkdir -p look out
pip install --quiet netCDF4==1.7.6 numpy==2.5.5 pandas==3.1.2 scipy==1.18.1
git clone --quiet --depth 1 --filter=blob:none --sparse https://github.com/Omar-Rosales/Omar-Rosales.github.io.git site
(cd site && git sparse-checkout set heat-waves/model/places places)
mkdir -p site/cold-waves/model && cp model/*.py site/cold-waves/model/
export COLD_WORK="$RUNNER_TEMP/cold"
cd site/cold-waves/model
if [ -f ../../../trial ]; then
  # a short trial: three winters and the airports of two states
  python build.py 2011 2013 airports 2>&1 | tee ../../../look/build.txt
  python build.py 2027 2027 2>&1 | tee -a ../../../look/build.txt
  python - <<'PY' 2>&1 | tee ../../../look/trial.txt
import io, os, numpy as np, pandas as pd
from pathlib import Path
from build import WORK, PLACES, NOAA, get
import netCDF4
print(pd.read_csv(WORK / "airports.csv").describe().round(2).to_string())
for w in (2011, 2012, 2013, 2027):
    z = np.load(WORK / "winters" / f"{w}.npz")
    print(w, {k: (z[k].shape, int(z[k].min()), int(z[k].max()), round(float(z[k].mean()), 1)) for k in z.files})
counties = pd.read_csv(PLACES / "counties.csv", dtype={"fips": str})
z = np.load(WORK / "winters" / "2011.npz")
for f in ("17031", "08031", "48201", "27053", "06037", "12086"):
    i = counties.index[counties.fips == f][0]
    print(f, counties.name[i], "coldest low", z["low"][:, i].min() / 10, "on day", int(z["low"][:, i].argmin()), "mean of the winter", round(float((z["low"][:, i] + z["high"][:, i]).mean() / 20), 1))
data = get(NOAA.format(2020, 1, "scaled")); print("bytes of January 2020:", len(data))
p = Path(os.environ["RUNNER_TEMP"]) / "look.nc"; p.write_bytes(data)
with netCDF4.Dataset(p) as f:
    print({k: (v.shape, str(v.dtype), getattr(v, "units", "")) for k, v in f.variables.items()})
    print({k: getattr(f, k) for k in f.ncattrs()})
from check import ARCHIVE
air = pd.read_csv(PLACES / "airports.csv")
for state in ("CO", "IL"):
    g = air[air.state == state]
    url = ARCHIVE.format(2010, 2013, state, "".join(f"&stations={s}" for s in g.station))
    t = pd.read_csv(io.BytesIO(get(url)), na_values=["None", "M"])
    print(state, t.shape, list(t.columns)); print(t.head(3).to_string()); print(t.groupby("station").size().to_string())
PY
else
  python check.py fetch 1952 2026 > ../../../look/airports.txt 2>&1 &
  asking=$!
  python build.py 1952 2027 airports 2>&1 | tee ../../../look/build.txt
  python finish.py 2>&1 | tee -a ../../../look/build.txt
  wait $asking || echo "The airport records did not all arrive" | tee -a ../../../look/build.txt
  tail -3 ../../../look/airports.txt
  python - <<'PY'
import numpy as np, pandas as pd
from check import gather
from build import WORK
points = gather()
np.savez_compressed(WORK / "points.npz", **{f"{k}_{w}": np.rint(v * 10).astype("i2") for w, (low, high) in points.items() for k, v in (("low", low), ("high", high))})
print(len(points), "winters with the squares at the airports")
PY
  cd ../../..
  rm -rf out && mkdir -p out/check && cp -r site/cold-waves/data out/data
  cp "$COLD_WORK/airports.csv" "$COLD_WORK/points.npz" out/check/
  cp "$COLD_WORK/airport-days.csv.gz" out/check/ || true
  du -sh out/data out/data/* out/check/* | tee -a look/build.txt
  cd site/cold-waves/model
fi
cd ../../..
rm -rf site
