# A look at Mexico's public death records (INEGI), for a tool about cancer mortality.
# Nothing here is kept on the website: it only saves small counts and notes to this side branch.
pip install --quiet pandas numpy > /dev/null
mkdir -p out look
python -u look3.py 2>&1 | tee look/log3.txt
