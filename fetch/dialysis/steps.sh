# Dialysis facilities by year: a first look at Medicare's public files (the list of facilities, its yearly archives, the Provider of Services file)
set -eo pipefail
mkdir -p look out
pip install --quiet pandas
python look.py 2>&1 | tee look/first.txt
