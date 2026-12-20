set -e
rm -rf first/out; mkdir -p first/out
pip install --quiet numpy pandas numcodecs pyproj
python first/partial.py
python first/pixels.py
ls -la first/out
