# Fine particles for every census tract, county and ZIP code, 1998 to 2024, from Washington University's 1 km pictures.
# First the people: every census block of 2000, 2010 and 2020 with its location, by the site's own script.
set -e
mkdir -p look out
pip install --quiet numpy pandas requests h5py
git clone --quiet --depth 1 --filter=blob:none --sparse https://github.com/Omar-Rosales/Omar-Rosales.github.io.git site
(cd site && git sparse-checkout set places/model)
python site/places/model/blocks.py "$RUNNER_TEMP/blocks" > look/blocks.txt 2>&1 || { tail -30 look/blocks.txt; exit 1; }
grep -E "counted|done after|ZIP code" look/blocks.txt | cut -c1-300
ls -la "$RUNNER_TEMP/blocks"
python build.py "$RUNNER_TEMP/blocks" "$RUNNER_TEMP/pm" 1998 2024 2>&1 | tee look/build.txt
rm -f out/*
cp "$RUNNER_TEMP/pm"/*.npz "$RUNNER_TEMP/pm"/*.csv out/
ls -la out
rm -rf site
