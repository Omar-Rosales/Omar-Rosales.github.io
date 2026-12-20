set -e
if [ -n "$EARTHDATA_TOKEN" ]; then echo "The NASA token is there"; else echo "The NASA token is not there yet"; fi
pip install --quiet -r heat-waves/tracts/model/requirements.txt
python first/nasa.py
df -h /tmp | tail -1; free -g | head -2 | tail -1; nproc
