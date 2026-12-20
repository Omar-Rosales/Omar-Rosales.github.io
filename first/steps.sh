set -e
mkdir -p first/out; rm -f first/out/*
pip install --quiet numpy pandas playwright
python -m playwright install --with-deps chromium firefox webkit > /tmp/install.txt 2>&1 || tail -5 /tmp/install.txt
git fetch -q origin main && git log --oneline -1 origin/main
A=https://omar-rosales.github.io/
for f in places/page.js heat-waves/page.js; do curl -s $A$f | grep -c "ResizeObserver(() => requestAnimationFrame" || true; done
for b in chromium firefox webkit; do (timeout 3000 python first/live_try.py $A $b > /tmp/$b.txt 2>&1 || echo "stopped: $b" >> /tmp/$b.txt) & done; wait
cp /tmp/chromium.txt /tmp/firefox.txt /tmp/webkit.txt first/out/
wc -l first/out/*.txt
