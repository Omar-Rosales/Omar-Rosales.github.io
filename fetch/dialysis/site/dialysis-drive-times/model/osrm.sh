#!/bin/bash
# Do the drives to the closest dialysis facility agree with those of OSRM, a routing engine that many people use?
# For every census tract of Colorado, Oklahoma and Texas, and the facilities of each state that were open at the end of the last year.
# Both engines get the same download of the streets. It needs Docker and takes about half an hour.
#
#   bash osrm.sh <folder for the work>      writes osrm.json next to this file
set -e -o pipefail
here=$(cd "$(dirname "$0")" && pwd); W=$1; mkdir -p "$W"
I=ghcr.io/project-osrm/osrm-backend:v5.27.1; docker pull -q $I
sudo apt-get -qq update > /dev/null; sudo apt-get -qq install -y osmium-tool libosmium2-dev libprotozero-dev zlib1g-dev > /dev/null
g++ -O3 -march=native -std=c++17 "$here/../../drive-times/model/roads.cpp" -o "$W/roads" -lz -lpthread
curl -sSL --fail --retry 5 -o "$W/router.zip" https://github.com/Omar-Rosales/Omar-Rosales.github.io/releases/download/drive/drive-times-router.zip
unzip -o -q "$W/router.zip" origins.csv.gz -d "$W"
kinds=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link,unclassified,residential,living_street
run() { docker run --rm -v "$W":/data $I "$@" 2>&1 | grep -iE "error|RAM: peak" | tail -2 || true; }
for s in colorado oklahoma texas; do
  curl -sSL --fail --retry 8 --retry-delay 30 --retry-all-errors -A "omar-rosales.github.io drive times" -o "$W/$s.osm.pbf" "https://download.geofabrik.de/north-america/us/$s-latest.osm.pbf"
  osmium tags-filter -O -o "$W/$s-streets.pbf" "$W/$s.osm.pbf" w/highway=$kinds w/route=ferry > /dev/null
  osmium add-locations-to-ways -O -i sparse_mmap_array -o "$W/$s-ways.pbf" "$W/$s-streets.pbf"
  python3 "$here/osrm.py" before $s "$W"
  "$W/roads" "$W/$s-ways.pbf" "$W/$s-origins.csv" "$W/$s-places.csv" "$W/$s-near.bin" 4 "$W/$s-sets.txt" | tail -1
  run osrm-extract -p /opt/car.lua /data/$s.osm.pbf; run osrm-partition /data/$s.osrm; run osrm-customize /data/$s.osrm
  docker rm -f osrm > /dev/null 2>&1 || true
  docker run -d --name osrm -p 5000:5000 -v "$W":/data $I osrm-routed --algorithm mld --max-table-size 2000 /data/$s.osrm > /dev/null; sleep 20
  python3 "$here/osrm.py" compare $s "$W"
  docker rm -f osrm > /dev/null; sudo rm -f "$W"/$s.osrm* "$W"/$s*.pbf
done
python3 "$here/osrm.py" sum all "$W"
