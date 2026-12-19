set -e
here=$PWD
mkdir -p first/out /tmp/router /tmp/zips
pip install --quiet numpy pandas scipy matplotlib
git fetch -q origin main && git worktree add -q /tmp/main origin/main
gh release download drive --pattern drive-times-router.zip --dir /tmp/router
(cd /tmp/router && unzip -q drive-times-router.zip && ls -l)
python /tmp/main/drive-times/model/build.py /tmp/router /tmp/main/drive-times/data /tmp/zips
echo "files of the page that differ from the ones that are live:"; git -C /tmp/main status --porcelain | head
ls -l /tmp/zips first/in
gh release upload drive /tmp/zips/*.zip --clobber
gh release upload marginacion first/in/*.zip --clobber
for t in drive marginacion; do gh release view $t --json assets --jq '.assets[]|"\(.name) \(.size) \(.updatedAt)"'; done
mkdir -p /tmp/again && gh release download drive --pattern "drive-times-counties.zip" --dir /tmp/again && gh release download marginacion --pattern "marginacion-municipios.zip" --dir /tmp/again
python first/data_check.py /tmp/again > first/out/data.txt 2>&1 || true; tail -20 first/out/data.txt
