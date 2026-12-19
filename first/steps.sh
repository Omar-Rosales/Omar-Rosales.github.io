set -e
pip install --quiet numpy pandas
git fetch -q --depth 1 origin readi-build
git worktree add -q /tmp/side FETCH_HEAD
python tract-converter/model/build.py /tmp/side/blocks/data tract-converter/data /tmp/downloads
git worktree remove --force /tmp/side
ls -l /tmp/downloads; git status --short | head
gh release view tracts > /dev/null 2>&1 || gh release create tracts --target main --title "Census tracts of 2000, 2010 and 2020" --notes-file tract-converter/model/notes.md
gh release upload tracts /tmp/downloads/*.zip --clobber
