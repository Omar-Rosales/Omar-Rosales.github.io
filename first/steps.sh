set -e
pip install --quiet numpy pandas scipy pyarrow netCDF4 pyproj h5py numcodecs requests
if [ -n "$EARTHDATA_TOKEN" ]; then echo "The NASA token is there"; python first/nasa.py; else echo "The NASA token is not there yet"; fi
unset EARTHDATA_TOKEN
rm -rf first/out; mkdir -p first/out /tmp/heat /tmp/out
gh release download heat-tracts -D /tmp/heat -p "*.parquet" -p "squares.npz" && mv /tmp/heat/squares.npz /tmp/heat/heat-tracts-squares.npz && du -sh /tmp/heat
python first/turn.py /tmp/heat | tail -3
python first/by_hand.py /tmp/heat
python heat-waves/tracts/model/files.py /tmp/heat /tmp/out
ls -la /tmp/out /tmp/heat | head -20
gh release upload heat-tracts /tmp/heat/*.zip /tmp/heat/heat-tracts-squares.npz /tmp/out/heat-tracts-site.zip /tmp/out/heat-tracts-by-summer.zip --clobber
for f in $(gh release view heat-tracts --json assets --jq '.assets[].name' | grep -E "parquet$|^squares.npz$|^summers.zip$"); do gh release delete-asset heat-tracts $f --yes; done
gh release view heat-tracts --json assets --jq '.assets[].name' | wc -l
