set -e
pip install --quiet numpy pandas
git fetch -q --depth 1 origin readi-build
git worktree add -q /tmp/side FETCH_HEAD
python drive-times/model/build.py /tmp/side/drive/results drive-times/data /tmp/downloads
git worktree remove --force /tmp/side
ls -l /tmp/downloads; git status --short | head -5
gh release view drive > /dev/null 2>&1 || gh release create drive --target main --title "Drive times to cancer centers, 1985 to 2026" --notes-file drive-times/model/notes.md
gh release upload drive /tmp/downloads/*.zip --clobber
