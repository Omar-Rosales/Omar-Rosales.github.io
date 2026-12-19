set -e
mkdir -p first/out
pip install --quiet playwright
python -m playwright install --with-deps chromium firefox webkit > /tmp/install.txt 2>&1 || tail -5 /tmp/install.txt
for b in chromium firefox webkit; do (timeout 3000 python first/live_try.py https://omar-rosales.github.io/ $b > /tmp/$b.txt 2>&1 || echo "stopped: $b" >> /tmp/$b.txt) & done; wait
cp /tmp/chromium.txt /tmp/firefox.txt /tmp/webkit.txt first/out/; wc -l first/out/*.txt
