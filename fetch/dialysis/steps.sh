# Dialysis drive times: the list with the county of each facility, and a trial of the whole model on the streets of Colorado.
# site/ holds copies of the files of the main branch that the model needs.
set -eo pipefail
mkdir -p look
pip install --quiet numpy pandas requests
python model/facilities.py list out 2>&1 | tee look/list.txt
OSM_REQUESTS=150 python model/facilities.py geocode out 2>&1 | tee look/geocode-2.txt
python model/facilities.py places out 2>&1 | tee look/places.txt
rm -f out/origins.csv.gz
cp model/facilities.csv site/dialysis-drive-times/model/facilities.csv
sudo mkdir -p /mnt/roads; sudo chown "$USER" /mnt/roads
free -g | head -2; df -h /mnt | tail -1; nproc
T=$(date +%s)
REGIONS="us/colorado" BOX="36.9 41.1 -109.2 -101.9" WORK=/mnt/roads bash site/dialysis-drive-times/model/streets.sh /mnt/roads/drives 2>&1 | tee look/trial.txt
echo "streets and drives: $(($(date +%s) - T)) s" | tee -a look/trial.txt
rm -rf trial; python site/dialysis-drive-times/model/build.py /mnt/roads/drives trial/data /mnt/roads/downloads 2>&1 | tee -a look/trial.txt
ls -la /mnt/roads/downloads | tee -a look/trial.txt; cp /mnt/roads/drives/check.json trial/
echo "with the files: $(($(date +%s) - T)) s" | tee -a look/trial.txt
