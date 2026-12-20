set -e
mkdir -p first/out; rm -f first/out/*
pip install --quiet numpy pandas playwright
python -m playwright install --with-deps chromium firefox webkit > /tmp/install.txt 2>&1 || tail -5 /tmp/install.txt
git fetch -q origin main && git log --oneline -1 origin/main
A=https://omar-rosales.github.io/
for b in chromium firefox webkit; do (timeout 3000 python first/live_try.py $A $b > /tmp/$b.txt 2>&1 || echo "stopped: $b" >> /tmp/$b.txt) & done; wait
cp /tmp/chromium.txt /tmp/firefox.txt /tmp/webkit.txt first/out/
CHANGED="smoke-days/ drive-times/ light-at-night/ heat-waves/ heat-waves/tracts/ deprivation-index/ tract-converter/ hot-spots/ indice-de-marginacion/"
for b in chromium firefox webkit; do (KIND=$b timeout 1500 python first/monkey.py $A 70 41 $CHANGED > /tmp/monkey-$b.txt 2>&1 || echo "stopped: $b" >> /tmp/monkey-$b.txt) & done; wait
for b in chromium webkit; do (KIND=$b timeout 1500 python first/race.py $A > /tmp/race-$b.txt 2>&1 || echo "stopped: $b" >> /tmp/race-$b.txt) & done; wait
cp /tmp/race-*.txt /tmp/monkey-*.txt first/out/
wc -l first/out/*.txt
