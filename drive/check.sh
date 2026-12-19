#!/bin/bash
# Do the drive times of roads.cpp agree with those of OSRM, a router that many people use? For all tracts of a few states.
set -e
I=ghcr.io/project-osrm/osrm-backend:v5.27.1; docker pull -q $I; sudo mkdir -p /mnt/check; sudo chown $USER /mnt/check
for s in colorado oklahoma texas; do
  curl -sSL --retry 5 -A "omar-rosales.github.io drive times" -o /mnt/check/$s.osm.pbf https://download.geofabrik.de/north-america/us/$s-latest.osm.pbf; ls -l /mnt/check/$s.osm.pbf | awk '{print $5/1e6 " MB", $9}'
  run() { docker run --rm -v /mnt/check:/data $I "$@" 2>&1 | grep -iE "error|RAM: peak" | tail -2; }
  run osrm-extract -p /opt/car.lua /data/$s.osm.pbf; run osrm-partition /data/$s.osrm; run osrm-customize /data/$s.osrm
  docker rm -f osrm > /dev/null 2>&1 || true; docker run -d --name osrm -p 5000:5000 -v /mnt/check:/data $I osrm-routed --algorithm mld --max-table-size 5000 /data/$s.osrm > /dev/null; sleep 15
  python drive/check.py $s drive-data; docker rm -f osrm > /dev/null; rm /mnt/check/$s*
done
