set -e
pip install --quiet -r heat-waves/tracts/model/requirements.txt
mkdir -p /tmp/heat && gh release download heat-tracts -p heat-tracts-squares.npz -p "heat-tracts-daily-202*.zip" -D /tmp/heat && ls -la /tmp/heat
python first/by_hand.py /tmp/heat 2020 2021 2023 2025
