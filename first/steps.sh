set -e
here=$PWD
pip install --quiet numpy pandas scipy matplotlib geopandas shapely playwright
python -m playwright install --with-deps chromium firefox webkit > /tmp/install.txt 2>&1 || tail -5 /tmp/install.txt
for b in chromium firefox webkit; do timeout 900 python first/live_try.py https://omar-rosales.github.io/ $b heat-waves/ flu-forecast/ 2>&1 | cut -c1-1500; done
mkdir -p /tmp/py; cd /tmp/py; B=https://raw.githubusercontent.com/Omar-Rosales/Omar-Rosales.github.io/main
for f in heat-waves/model/heat_exposure.py smoke-days/smoke_days.py light-at-night/light_at_night.py deprivation-index/model/deprivation.py tract-converter/tract_converter.py drive-times/drive_times.py rate-calculator/age_adjusted_rates.py trend-charts/trend_charts.py hot-spots/hot_spots.py indice-de-marginacion/indice_marginacion.py; do curl -sSfO $B/$f; done
PYTHONPATH=/tmp/py python $here/first/python_check.py > $here/first/out/python.txt 2>&1 || true
wc -l $here/first/out/python.txt
