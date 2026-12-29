# Runs the script that looks in the death records for the municipality that the people of each new municipality came from.
# Nothing here is kept on the website.
pip install --quiet pandas numpy > /dev/null
mkdir -p real look
python -u origen.py real 2>&1 | tee look/log5.txt
ls -la real
