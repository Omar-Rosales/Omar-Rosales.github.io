#!/bin/bash
# The drive from where people live to the closest dialysis facility of every year, over every street of the United States.
# It takes one to three hours, nearly all of it for the download of the streets, and needs Linux with 16 GB of memory and 40 GB of space in the folder WORK.
#
#   WORK=/mnt/roads bash streets.sh <folder for the results>
#
# The streets are the same download as for the drive time finder, and the router is its roads.cpp, which here looks for the closest of many places
# and follows its rules for islands: an island with a facility of its own uses its own streets, and an island without one has no road.
# For a trial, REGIONS can name other downloads of Geofabrik and BOX the part of the country that they cover, as the lowest and highest
# latitude and longitude: REGIONS="us/colorado" BOX="36.9 41.1 -109.2 -101.9". Only the people inside the box then get a drive.
set -e -o pipefail
here=$(cd "$(dirname "$0")" && pwd); out=$1; W=${WORK:-/tmp/roads}; mkdir -p "$W" "$out"
sudo apt-get -qq update > /dev/null; sudo apt-get -qq install -y osmium-tool libosmium2-dev libprotozero-dev zlib1g-dev > /dev/null
kinds=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link,unclassified,residential,living_street
one() {   # one region: download it, keep its streets and ferries, and delete the download
  n=$(basename "$1")
  curl -sSL --fail --retry 8 --retry-delay 30 --retry-all-errors -A "omar-rosales.github.io drive times" -o "$W/$n.pbf" "https://download.geofabrik.de/north-america/$1-latest.osm.pbf"
  { osmium fileinfo "$W/$n.pbf" | grep -i -m 1 "timestamp" | sed "s/^ */$n: /"; } || true
  osmium tags-filter -O -o "$W/$n-streets.pbf" "$W/$n.pbf" w/highway=$kinds w/route=ferry > /dev/null; rm "$W/$n.pbf"
}
# Two downloads at a time. The server sends each one slowly.
regions=${REGIONS:-us-south us-west us-midwest us-northeast us/alaska us/hawaii}
set -- $regions
while [ $# -gt 0 ]; do
  one "$1" & a=$!; b=""
  if [ $# -gt 1 ]; then one "$2" & b=$!; shift; fi
  shift; wait $a; [ -z "$b" ] || wait $b
done
osmium merge -O -o "$W/us.pbf" "$W"/*-streets.pbf; rm "$W"/*-streets.pbf
osmium add-locations-to-ways -O -i sparse_mmap_array -o "$W/ways.pbf" "$W/us.pbf"; rm "$W/us.pbf"
g++ -O3 -march=native -std=c++17 "$here/../../drive-times/model/roads.cpp" -o "$W/roads" -lz -lpthread
# The rules for islands are tried on a made-up map first, which takes a few seconds
python3 "$here/islands.py" "$W/roads" "$W/islands"
# Where people live: the population centers of the census tracts and ZIP code areas that the drive time finder made from the census blocks
curl -sSL --fail --retry 5 -o "$W/router.zip" https://github.com/Omar-Rosales/Omar-Rosales.github.io/releases/download/drive/drive-times-router.zip
unzip -o -q "$W/router.zip" origins.csv.gz -d "$out"
if [ -n "$BOX" ]; then python3 -c "
import sys, pandas as pd
a, b, c, d = map(float, sys.argv[2:6]); o = pd.read_csv(sys.argv[1], dtype={'id': str})
o[o.lat.between(a, b) & o.lon.between(c, d)].to_csv(sys.argv[1], index=False)" "$out/origins.csv.gz" $BOX; fi
gunzip -c "$out/origins.csv.gz" > "$W/origins.csv"
python3 "$here/route.py" before "$out"
"$W/roads" "$W/ways.pbf" "$W/origins.csv" "$out/places.csv" "$out/near.bin" 4 "$out/sets.txt" | { grep -v "^set " || true; }
# The same drives again for Colorado, one facility at a time, to see that the two ways of searching agree
python3 "$here/route.py" check "$out" "$W"
"$W/roads" "$W/ways.pbf" "$W/check-origins.csv" "$W/check-places.csv" "$W/check.bin" 4 - | tail -1
python3 "$here/route.py" same "$out" "$W"
python3 "$here/route.py" after "$out"; rm "$out/near.bin"
