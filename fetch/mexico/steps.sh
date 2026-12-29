# Runs the script that the cancer mortality tool will use on the main branch, to try it and to save what it makes.
# Nothing here is kept on the website.
pip install --quiet pandas numpy > /dev/null
mkdir -p real look
python -u get.py real 2>&1 | tee look/log6.txt
ls -la real
