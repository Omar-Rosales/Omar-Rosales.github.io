set -e
pip install --quiet numpy pandas requests
python smoke-days/model/ground.py . /tmp/ground.csv
