# Estimated agricultural pesticide use by county, 1992 to 2019, from the tables of the U.S. Geological Survey.
# The script is the one of the site. It needs two helpers and the list of counties from the site, which are fetched here.
set -eo pipefail
mkdir -p look out
pip install --quiet numpy pandas
git clone --quiet --depth 1 --filter=blob:none --sparse https://github.com/Omar-Rosales/Omar-Rosales.github.io.git site
(cd site && git sparse-checkout set places)
mkdir -p site/pesticide-use/model && cp build.py names.tsv site/pesticide-use/model/
python site/pesticide-use/model/build.py "$RUNNER_TEMP/usgs" "$RUNNER_TEMP/page" "$RUNNER_TEMP/downloads" 2>&1 | tee look/build.txt
rm -rf out && mkdir -p out && cp -r "$RUNNER_TEMP/page" out/data
ls -la "$RUNNER_TEMP/downloads" | tee -a look/build.txt
du -sh out/data out/data/compounds out/data/top | tee -a look/build.txt
# the first lines of two tables, to see how USGS writes them
for f in EPest.county.estimates.1992.txt EPest.county.estimates.2012.txt; do head -4 "$RUNNER_TEMP/usgs/$f" | cut -c1-200; done | tee -a look/build.txt
ls -la "$RUNNER_TEMP/usgs" | awk '{print $5, $9}' | tee look/files.txt
rm -rf site
