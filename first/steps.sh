set -e
here=$PWD
mkdir -p first/out
pip install --quiet numpy pandas scipy matplotlib geopandas shapely playwright
python -m playwright install --with-deps chromium firefox webkit > /tmp/install.txt 2>&1 || tail -5 /tmp/install.txt
git fetch -q origin main && git worktree add -q /tmp/main origin/main; git -C /tmp/main log --oneline -1
# Are the drive times on the page the ones that the code makes?
mkdir -p /tmp/router /tmp/built; gh release download drive --pattern drive-times-router.zip --dir /tmp/router; (cd /tmp/router && unzip -q drive-times-router.zip)
cp -r /tmp/main/drive-times/data/. /tmp/built/; python /tmp/main/drive-times/model/build.py /tmp/router /tmp/built > /dev/null; python first/same_numbers.py /tmp/main/drive-times/data /tmp/built
for b in chromium firefox webkit; do (timeout 3000 python first/live_try.py https://omar-rosales.github.io/ $b > /tmp/$b.txt 2>&1 || echo "stopped: $b" >> /tmp/$b.txt) & done; wait
cp /tmp/chromium.txt /tmp/firefox.txt /tmp/webkit.txt first/out/
# The Python files as the pages offer them
mkdir -p /tmp/py; cd /tmp/py; B=https://raw.githubusercontent.com/Omar-Rosales/Omar-Rosales.github.io/main
for f in heat-waves/model/heat_exposure.py smoke-days/smoke_days.py light-at-night/light_at_night.py deprivation-index/model/deprivation.py tract-converter/tract_converter.py drive-times/drive_times.py rate-calculator/age_adjusted_rates.py trend-charts/trend_charts.py hot-spots/hot_spots.py indice-de-marginacion/indice_marginacion.py; do curl -sSfO $B/$f; done
cd $here; PYTHONPATH=/tmp/py python first/python_check.py > first/out/python.txt 2>&1 || true
mkdir -p /tmp/zips
for t in smoke light tracts marginacion drive; do gh release download $t --dir /tmp/zips/$t; done
gh release download readi --pattern "readi-counties.zip" --pattern "readi-tracts-20*.zip" --pattern "readi-block-groups-2020-2024.zip" --dir /tmp/zips/readi
rm -f /tmp/zips/drive/drive-times-router.zip
python first/data_check.py /tmp/zips > first/out/data.txt 2>&1 || true
for z in /tmp/zips/smoke/smoke-days-counties.zip /tmp/zips/drive/drive-times-counties.zip /tmp/zips/marginacion/marginacion-municipios.zip; do echo "## $z"; unzip -p $z "*.txt"; done > first/out/read-me.txt
gh run download $(gh run list --branch main --workflow publish.yml --limit 1 --json databaseId -q '.[0].databaseId') -n github-pages -D /tmp/pages; mkdir -p /tmp/site; tar -xf /tmp/pages/artifact.tar -C /tmp/site
python first/links_out.py /tmp/site > first/out/links.txt 2>&1 || true
wc -l first/out/*.txt
