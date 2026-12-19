set -e
pip install --quiet numpy pandas
mkdir -p /tmp/z
cat > /tmp/z/add.py <<'PY'
"""Puts the license into the read-me of every download that is already out: add.py <folder of the site> <folder with the zip files>"""
import re, subprocess, sys, zipfile
from pathlib import Path
site, folder = Path(sys.argv[1]), Path(sys.argv[2])
sys.path.insert(0, str(site / "places"))
from share import LICENSES
from entrega import LICENCIA
for z in sorted(folder.glob("*.zip")):
    with zipfile.ZipFile(z) as f:
        name = next((n for n in f.namelist() if n in ("read-me.txt", "leeme.txt")), None)
        text = f.read(name).decode("utf-8") if name else None
    drive = z.name.startswith("drive-times")
    if name is None:
        assert z.name == "drive-times-router.zip", z
        name, text = "read-me.txt", "\ufeffThe drives from every census tract and ZIP code to every cancer center, as the router gave them. They are for updates of the site.\r\n\r\nLICENSE\r\n- " + LICENSES["ODbL"].replace(" as below", "") + "\r\n"
    elif "\nLICENSE\r\n" in text or "\nLICENCIA\r\n" in text:
        print(z.name, "has it already"); continue
    else:
        title, lines, before = ("LICENCIA", LICENCIA, "CÓMO CITARLO\r\n") if name == "leeme.txt" else ("LICENSE", [LICENSES["ODbL" if drive else "CC BY"]], "HOW TO CITE IT\r\n")
        assert text.count(before) == 1, (z.name, text.count(before))
        text = text.replace(before, "\r\n".join([title, *(f"- {l}" for l in lines), "", ""]) + before)
    work = folder / "work"; work.mkdir(exist_ok=True); (work / name).write_bytes(text.encode("utf-8"))
    size = z.stat().st_size
    subprocess.run(["zip", "-q", "-9", "-j", str(z.resolve()), str(work / name)], check=True)
    with zipfile.ZipFile(z) as f:
        assert f.testzip() is None and f.read(name).decode("utf-8") == text
    print(z.name, f"{size:,} -> {z.stat().st_size:,}", flush=True)
PY
site=$PWD
for t in "smoke *.zip" "light *.zip" "tracts *.zip" "marginacion *.zip" "drive *.zip" "readi readi-*.zip"; do
  set -f; set -- $t; set +f; tag=$1; pattern=$2; rm -rf /tmp/z/$tag; mkdir -p /tmp/z/$tag
  gh release download $tag --pattern "$pattern" --dir /tmp/z/$tag
  python /tmp/z/add.py "$site" /tmp/z/$tag
  gh release upload $tag /tmp/z/$tag/*.zip --clobber
done
gh release edit smoke --notes-file smoke-days/model/notes.md
gh release edit light --notes-file light-at-night/model/notes.md
gh release edit tracts --notes-file tract-converter/model/notes.md
gh release edit marginacion --notes-file indice-de-marginacion/model/notas.md
gh release edit drive --notes-file drive-times/model/notes.md
gh release edit readi --notes-file deprivation-index/model/release.md
