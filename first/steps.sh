set -e
git fetch -q --depth 1 origin readi-build
git worktree add -q /tmp/side FETCH_HEAD
(cd /tmp/side/drive/results; zip -q -9 /tmp/drive-times-router.zip origins.csv.gz places.csv nci.npz)
git worktree remove --force /tmp/side
ls -l /tmp/drive-times-router.zip
gh release upload drive /tmp/drive-times-router.zip --clobber
