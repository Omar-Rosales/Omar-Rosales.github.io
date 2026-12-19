set -e
here=$PWD
mkdir -p first/out
pip install --quiet playwright
python -m playwright install --with-deps chromium firefox webkit > /tmp/install.txt 2>&1 || tail -5 /tmp/install.txt
gh run download $(gh run list --branch main --workflow publish.yml --limit 1 --json databaseId -q '.[0].databaseId') -n github-pages -D /tmp/pages; mkdir -p /tmp/site; tar -xf /tmp/pages/artifact.tar -C /tmp/site
python first/twice.py /tmp/site
# again, with the files started by a script
