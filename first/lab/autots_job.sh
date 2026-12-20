# One season of AutoTS on a runner: bash first/lab/autots_job.sh YEAR OUT [MINUTES] [LIST] [SEARCHES]
set -e
pip install --quiet -r flu-forecast/model/requirements.txt autots statsmodels scikit-learn xgboost
# Models of the full list that need more packages. One that will not install is left out, and the notes say which kinds never ran.
pip install --quiet torch --index-url https://download.pytorch.org/whl/cpu || echo "no torch"
for extra in prophet arch neuralforecast pytorch-forecasting "gluonts[torch]"; do pip install --quiet "$extra" || echo "no $extra"; done
pip install --quiet -r flu-forecast/model/requirements.txt || true
python -c "import numpy, pandas, autots; print('numpy', numpy.__version__, 'pandas', pandas.__version__, 'autots', autots.__version__)"
python first/lab/autots_lab.py hub "$@"
