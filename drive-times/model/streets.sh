#!/bin/bash
# The drive times over every street of the United States. Takes up to three hours, nearly all of it for the download, and needs Linux with 16 GB
# of memory and 40 GB of space in the folder WORK.
#
#   WORK=/mnt/roads bash streets.sh <folder with blocks-*.npz from places/model/blocks.py> <folder for the results>
set -e -o pipefail
here=$(cd "$(dirname "$0")" && pwd); blocks=$1; out=$2; W=${WORK:-/tmp/roads}; mkdir -p "$W" "$out"
sudo apt-get -qq install -y osmium-tool libosmium2-dev libprotozero-dev zlib1g-dev
kinds=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link,unclassified,residential,living_street
for r in us-northeast us-midwest us-south us-west us/alaska us/hawaii; do
  n=$(basename $r)
  curl -sSL --retry 5 --retry-delay 20 -o "$W/$n.pbf" "https://download.geofabrik.de/north-america/$r-latest.osm.pbf"
  osmium tags-filter -O -o "$W/$n-streets.pbf" "$W/$n.pbf" w/highway=$kinds w/route=ferry; rm "$W/$n.pbf"
done
osmium merge -O -o "$W/us.pbf" "$W"/*-streets.pbf; rm "$W"/*-streets.pbf
osmium add-locations-to-ways -O -i sparse_mmap_array -o "$W/ways.pbf" "$W/us.pbf"; rm "$W/us.pbf"
g++ -O3 -march=native -std=c++17 "$here/roads.cpp" -o "$W/roads" -lz -lpthread
python3 "$here/origins.py" "$blocks" "$here/centers.csv" "$out"
"$W/roads" "$W/ways.pbf" "$out/origins.csv" "$out/places.csv" "$W/times.bin" 4
python3 - "$W/times.bin" "$out" <<'PY'
import sys
import numpy as np, pandas as pd
o, p = (pd.read_csv(f"{sys.argv[2]}/{n}.csv", dtype={"id": str}) for n in ("origins", "places"))
t = np.fromfile(sys.argv[1], np.float32).reshape(2, len(o), len(p))
whole = lambda v, by: np.where(t[0] < 0, 65535, np.rint(v / by * 10)).clip(0, 65535).astype(np.uint16)     # tenths of minutes and miles
np.savez_compressed(f"{sys.argv[2]}/nci.npz", minutes=whole(t[0], 60), miles=whole(t[1], 1609.344))
o.to_csv(f"{sys.argv[2]}/origins.csv.gz", index=False)
PY
rm "$out/origins.csv"
