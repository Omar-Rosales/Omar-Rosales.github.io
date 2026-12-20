set -e
pip install --quiet playwright
playwright install --with-deps firefox webkit > /dev/null 2>&1
if [ -n "$EARTHDATA_TOKEN" ]; then echo "The NASA token is there"; else echo "The NASA token is not there yet"; fi
unset EARTHDATA_TOKEN
# waits until the new version of the page is online
for k in $(seq 1 40); do curl -s "https://omar-rosales.github.io/heat-waves/tracts/page.js?$k" | grep -q "late-" && break; sleep 10; done
for b in firefox webkit; do python first/live_try.py https://omar-rosales.github.io $b heat-waves/tracts/; done
