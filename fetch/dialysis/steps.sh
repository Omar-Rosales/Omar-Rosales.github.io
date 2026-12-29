# Dialysis facilities by year: the list of facilities with their addresses, the places of the addresses, and the list that the drive times use
set -eo pipefail
mkdir -p look
pip install --quiet pandas requests
[ -f out/pos.csv.gz ] || python model/facilities.py get out 2>&1 | tee look/get.txt
python model/facilities.py list out 2>&1 | tee look/list.txt
python model/facilities.py geocode out 2>&1 | tee look/geocode.txt
python model/facilities.py places out 2>&1 | tee look/places.txt
rm -f out/origins.csv.gz
