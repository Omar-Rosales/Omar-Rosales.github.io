# Dialysis facilities by year: a second look at Medicare's public files (where the dialysis rows of the Provider of Services file are, by year)
set -eo pipefail
mkdir -p look out
pip install --quiet pandas
python look2.py 2>&1 | tee look/second.txt
