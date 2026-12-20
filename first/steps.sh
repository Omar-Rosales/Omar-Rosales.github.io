set -e
if [ -n "$EARTHDATA_TOKEN" ]; then echo "The NASA token is there"; else echo "The NASA token is not there yet"; fi
unset EARTHDATA_TOKEN
rm -rf first/out; mkdir -p first/out /tmp/heat /tmp/out
pip install --quiet numpy pandas scipy pyarrow netCDF4 pyproj
gh release download heat-tracts -D /tmp/heat && ls /tmp/heat | wc -l && du -sh /tmp/heat
python first/turn.py /tmp/heat
python heat-waves/tracts/model/files.py /tmp/heat /tmp/out
ls -la /tmp/out
gh release upload heat-tracts /tmp/heat/*.parquet /tmp/out/heat-tracts-site.zip /tmp/out/summers.zip --clobber
cp /tmp/out/site/index.json first/out/
# go
