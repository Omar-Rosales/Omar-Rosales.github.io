set -e
mkdir -p first/out
pip install --quiet playwright
python -m playwright install --with-deps chromium firefox webkit > /tmp/install.txt 2>&1 || tail -5 /tmp/install.txt
for b in chromium firefox webkit; do (timeout 3000 python first/live_try.py https://omar-rosales.github.io/ $b > /tmp/$b.txt 2>&1 || echo "stopped: $b" >> /tmp/$b.txt) & done; wait
cp /tmp/chromium.txt /tmp/firefox.txt /tmp/webkit.txt first/out/
for b in firefox webkit; do (KIND=$b timeout 1500 python first/race.py https://omar-rosales.github.io/ > /tmp/race-$b.txt 2>&1 || echo "stopped: $b" >> /tmp/race-$b.txt) & done; wait
for b in firefox webkit; do (KIND=$b timeout 2400 python first/monkey.py https://omar-rosales.github.io/ 150 7 smoke-days/ drive-times/ light-at-night/ heat-waves/ deprivation-index/ tract-converter/ hot-spots/ indice-de-marginacion/ flu-forecast/ rate-calculator/ trend-charts/ > /tmp/monkey-$b.txt 2>&1 || echo "stopped: $b" >> /tmp/monkey-$b.txt) & done; wait
cp /tmp/race-*.txt /tmp/monkey-*.txt first/out/; wc -l first/out/*.txt
