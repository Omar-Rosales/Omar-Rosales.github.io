set -e
rm -rf first/out; mkdir -p first/out
pip install --quiet numpy pandas scipy netCDF4 numcodecs pyproj requests
python heat-waves/tracts/model/squares.py /tmp/heat
ls -la /tmp/heat
cp /tmp/heat/squares.npz first/out/
# again
# and again
