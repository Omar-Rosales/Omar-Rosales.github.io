# First look at the files for the air pollution finder: Washington University's grids on Amazon's open data, EPA's monitors and EPA's daily estimates
mkdir -p look
pip install --quiet h5py fsspec aiohttp requests numpy
python look.py 2>&1 | tee look/log.txt
