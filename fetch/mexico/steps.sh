# A look at Mexico's public death records (INEGI) and the population of the states (CONAPO), for a tool about cancer mortality.
# Nothing here is kept on the website: it only saves small counts and notes to this side branch.
pip install --quiet pandas numpy openpyxl > /dev/null
mkdir -p out look
python -u look2.py 2>&1 | tee look/log2.txt
