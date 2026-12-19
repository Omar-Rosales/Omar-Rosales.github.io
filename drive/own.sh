#!/bin/bash
# Every street of the United States from OpenStreetMap, and the drive times to every cancer center with roads.cpp
set -e -o pipefail
sudo apt-get -qq update; sudo apt-get -qq install -y osmium-tool libosmium2-dev libprotozero-dev zlib1g-dev > /dev/null
free -g | head -2; df -h / /mnt | tail -2; nproc
sudo mkdir -p /mnt/roads; sudo chown $USER /mnt/roads; W=/mnt/roads; T=$(date +%s); took() { echo "$1: $(($(date +%s) - T)) s"; }
for r in us-northeast us-midwest us-south us-west us/alaska us/hawaii; do
  n=$(basename $r); curl -sSL --retry 5 --retry-delay 20 -A "omar-rosales.github.io drive times" -o $W/$n.pbf https://download.geofabrik.de/north-america/$r-latest.osm.pbf
  osmium fileinfo $W/$n.pbf | grep -i "timestamp" | head -1
  osmium tags-filter -O -o $W/$n-streets.pbf $W/$n.pbf w/highway=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link,unclassified,residential,living_street w/route=ferry > /dev/null
  ls -l $W/$n.pbf $W/$n-streets.pbf | awk '{printf "%s %.2f GB  ", $9, $5/1e9} END {print ""}'; rm $W/$n.pbf; took $n
done
osmium merge -O -o $W/us.pbf $W/*-streets.pbf; rm $W/*-streets.pbf; took merge
osmium add-locations-to-ways -O -i sparse_mmap_array -o $W/ways.pbf $W/us.pbf; rm $W/us.pbf; ls -l $W/ways.pbf | awk '{print $5/1e9 " GB of ways"}'; took places
g++ -O3 -march=native -std=c++17 drive/roads.cpp -o $W/roads -lz -lpthread
python drive/origins.py blocks-data drive/centers-found.csv results; took origins
/usr/bin/time -v $W/roads $W/ways.pbf results/origins.csv results/places.csv $W/times.bin 4 2>&1 | grep -v "^center\|Average\|Page\|Signal\|Socket\|Swaps\|Exit\|File system\|context"; took roads
python - <<'PY'
import numpy as np, pandas as pd
o = pd.read_csv("results/origins.csv", dtype={"id": str}); p = pd.read_csv("results/places.csv"); t = np.fromfile("/mnt/roads/times.bin", np.float32).reshape(2, len(o), len(p))
none = t[0] < 0; print("no road", none.all(1).sum(), "places with", o.people[none.all(1)].sum(), "people"); m = np.where(none, np.nan, t[0] / 60); k = np.where(none, np.nan, t[1] / 1609.344)
np.savez_compressed("results/nci.npz", minutes=np.where(none, 65535, np.rint(np.nan_to_num(m) * 10)).clip(0, 65535).astype(np.uint16), miles=np.where(none, 65535, np.rint(np.nan_to_num(k) * 10)).clip(0, 65535).astype(np.uint16))
o.to_csv("results/origins.csv.gz", index=False); ok = ~none.all(1); best = np.nanmin(m[ok], 1); w = o[ok]
for kind, g in w.groupby("kind"): b = best[(w.kind == kind).to_numpy()]; q = np.argsort(b); c = np.cumsum(g.people.to_numpy()[q]) / g.people.sum(); print(kind, "to any center:", "median", b[q][np.searchsorted(c, .5)].round(1), "quarters", b[q][np.searchsorted(c, [.25, .75])].round(1), "within 60 min", (g.people[b <= 60].sum() / g.people.sum()).round(3))
PY
rm results/origins.csv; ls -l results; took end
