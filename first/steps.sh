set -e
pip install --quiet numpy pandas
gh run download 50455656732 --pattern "smoke-*" --dir /tmp/got
python smoke-days/model/finish.py /tmp/got smoke-days/data /tmp/downloads
ls -l /tmp/downloads; unzip -l /tmp/downloads/smoke-days-tracts.zip | tail -4; unzip -p /tmp/downloads/smoke-days-daily.zip read-me.txt | head -60
gh release view smoke > /dev/null 2>&1 || gh release create smoke --target main --title "Smoke days" --notes-file smoke-days/model/notes.md
gh release upload smoke /tmp/downloads/*.zip --clobber
