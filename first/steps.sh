set -e
pip install --quiet playwright numpy pandas
playwright install --with-deps chromium firefox webkit > /dev/null 2>&1
A=https://omar-rosales.github.io
for k in $(seq 1 40); do curl -s "$A/heat-waves/tracts/?$k" | grep -q "2022, 2024\|2022.*2024" && break; sleep 10; done
python first/live_python.py
for b in chromium firefox webkit; do python first/live_try.py $A $b heat-waves/tracts/; done
