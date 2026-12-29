# Dialysis drive times: the comparison with OSRM in three states again, with the rules for islands in the router. site/ holds copies of the files of the main branch that the model needs.
set -eo pipefail
mkdir -p look
pip install --quiet numpy pandas requests
sudo mkdir -p /mnt/check; sudo chown "$USER" /mnt/check
T=$(date +%s)
bash site/dialysis-drive-times/model/osrm.sh /mnt/check 2>&1 | tee look/osrm.txt
cp site/dialysis-drive-times/model/osrm.json model/osrm.json
echo "all: $(($(date +%s) - T)) s" | tee -a look/osrm.txt
