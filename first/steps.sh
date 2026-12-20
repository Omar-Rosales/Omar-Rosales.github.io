set -e
pip install --quiet playwright numpy pandas
playwright install --with-deps chromium firefox webkit > /dev/null 2>&1
A=https://omar-rosales.github.io
if [ -n "$EARTHDATA_TOKEN" ]; then echo "The NASA token is there"; else echo "The NASA token is not there yet"; fi
unset EARTHDATA_TOKEN
python first/live_python.py
for b in chromium firefox webkit; do python first/live_try.py $A $b heat-waves/ heat-waves/tracts/ smoke-days/ light-at-night/ drive-times/ tract-converter/ deprivation-index/; done
python first/live_try.py $A webkit
