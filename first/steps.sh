set -e
pip install --quiet numpy pandas
git fetch -q --depth 1 origin readi-build
git worktree add -q /tmp/side FETCH_HEAD
cp indice-de-marginacion/data/mapa.gz /tmp/mapa.gz
python indice-de-marginacion/model/build.py /tmp/side/mexico/raw /tmp/mapa.gz indice-de-marginacion/data /tmp/downloads
git worktree remove --force /tmp/side
ls -l /tmp/downloads; git status --short | head
gh release view marginacion > /dev/null 2>&1 || gh release create marginacion --target main --title "Índice de marginación de México, 2010 a 2020" --notes-file indice-de-marginacion/model/notas.md
gh release upload marginacion /tmp/downloads/*.zip --clobber
