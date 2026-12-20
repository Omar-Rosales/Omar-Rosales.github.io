set -e
mkdir -p first/out; rm -f first/out/*
pip install --quiet playwright
python -m playwright install --with-deps webkit > /tmp/install.txt 2>&1 || tail -5 /tmp/install.txt
python first/notice.py https://omar-rosales.github.io/ 6 > first/out/notice.txt 2>&1 || true
cat first/out/notice.txt
