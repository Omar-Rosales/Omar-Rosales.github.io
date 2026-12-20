set -e
mkdir -p first/out
pip install --quiet numpy numcodecs pyproj
python first/zarr_look.py
