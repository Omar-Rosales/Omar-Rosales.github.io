set -e
pip install --quiet numpy pandas
git fetch -q --depth 1 origin readi-build
git worktree add -q /tmp/side FETCH_HEAD
python light-at-night/model/finish.py /tmp/side/light/raw light-at-night/data /tmp/downloads
git worktree remove --force /tmp/side
ls -l /tmp/downloads; git status --short | head; unzip -l /tmp/downloads/light-tracts-2010.zip | tail -4; unzip -p /tmp/downloads/light-tracts-2010.zip read-me.txt | head -60; unzip -p /tmp/downloads/light-tracts-2010.zip data-dictionary.csv; unzip -p /tmp/downloads/light-tracts-2010.zip light-tracts-2010-2019.csv | head -4
gh release view light > /dev/null 2>&1 || gh release create light --target main --title "Light at night" --notes-file light-at-night/model/notes.md
gh release upload light /tmp/downloads/*.zip --clobber
