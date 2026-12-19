#!/bin/bash
# The main roads of the United States from OpenStreetMap, ready for OSRM. Writes roads/us.osrm*
set -e
sudo apt-get -qq update; sudo apt-get -qq install -y osmium-tool > /dev/null
free -g | head -2; df -h / /mnt | tail -2
sudo mkdir -p /mnt/roads; sudo chown $USER /mnt/roads; cd /mnt/roads
for r in us-northeast us-midwest us-south us-west us/alaska us/hawaii; do
  n=$(basename $r); t=$(date +%s)
  curl -sSL --retry 5 --retry-delay 20 -A "omar-rosales.github.io drive times" -o $n.pbf https://download.geofabrik.de/north-america/$r-latest.osm.pbf
  ls -l $n.pbf | awk '{print $5/1e9 " GB", $9}'
  osmium fileinfo $n.pbf | grep -i "replication_timestamp\|timestamp" | head -1
  osmium tags-filter -O -o $n-roads.pbf $n.pbf w/highway=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link,unclassified w/route=ferry
  rm $n.pbf; ls -l $n-roads.pbf | awk '{print $5/1e6 " MB", $9}'; echo "$n took $(($(date +%s) - t)) s"
done
osmium merge -O -o us.pbf *-roads.pbf; rm *-roads.pbf; ls -l us.pbf | awk '{print $5/1e6 " MB", $9}'
sudo fallocate -l 24G /mnt/swap && sudo chmod 600 /mnt/swap && sudo mkswap /mnt/swap > /dev/null && sudo swapon /mnt/swap; free -g | head -3
docker pull -q ghcr.io/project-osrm/osrm-backend:v5.27.1
run() { docker run --rm -t -v /mnt/roads:/data ghcr.io/project-osrm/osrm-backend:v5.27.1 "$@"; }
run osrm-extract -p /opt/car.lua /data/us.pbf 2>&1 | grep -i "warn\|error\|RAM\|nodes\|edges\|finished" | tail -25
run osrm-partition /data/us.osrm 2>&1 | grep -i "warn\|error\|RAM\|finished" | tail -5
run osrm-customize /data/us.osrm 2>&1 | grep -i "warn\|error\|RAM\|finished" | tail -5
ls -l /mnt/roads | awk '{s += $5} END {print s/1e9 " GB of files"}'; df -h /mnt | tail -1
