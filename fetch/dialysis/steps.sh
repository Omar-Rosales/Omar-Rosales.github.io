# Dialysis facilities by year: Medicare's files, the list of facilities with their addresses, and the places of the addresses
set -eo pipefail
mkdir -p look out
pip install --quiet pandas requests
[ -f out/pos.csv.gz ] && [ -f out/reports.json ] || python model/facilities.py get 2>&1 | tee look/get.txt
python model/facilities.py list 2>&1 | tee look/list.txt
python model/facilities.py geocode 2>&1 | tee look/geocode.txt
ls -la out | tee look/files.txt
