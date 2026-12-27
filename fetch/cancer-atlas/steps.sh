# The words of the data dictionaries that come with CDC's U.S. Cancer Statistics data tables, which say what the marks in
# place of numbers mean. The tables themselves were extracted by an earlier version of these steps (see look/extract-log.txt).
python - <<'PY'
import io, pathlib, re, time, urllib.request, zipfile
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
BASE = "https://www.cdc.gov/cancer/uscs/"
look = pathlib.Path("look")
def get(url, timeout=900):
    time.sleep(1)
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=timeout) as a:
        return a.read()
def clean(s):
    for a, b in (("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"'), ("&apos;", "'"), ("&amp;", "&")): s = s.replace(a, b)
    return s
def sheets(raw):
    x = zipfile.ZipFile(io.BytesIO(raw))
    shared = [clean("".join(re.findall(r"(?s)<t[^>]*>(.*?)</t>", si))) for si in re.findall(r"(?s)<si>(.*?)</si>", x.read("xl/sharedStrings.xml").decode("utf-8"))]
    book = x.read("xl/workbook.xml").decode("utf-8")
    names = re.findall(r'<sheet [^>]*name="([^"]*)"', book)
    out = []
    files = sorted((n for n in x.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml", n)), key=lambda n: int(re.search(r"(\d+)\.xml", n).group(1)))
    for i, name in enumerate(files):
        out.append(f"--- sheet {i + 1}: {clean(names[i]) if i < len(names) else ''}")
        for row in re.findall(r"(?s)<row[^>]*>(.*?)</row>", x.read(name).decode("utf-8")):
            cells = []
            for tag, body in re.findall(r"(?s)<c\b([^>]*?)(?<!/)>(.*?)</c>", row):
                kind = re.search(r'\bt="(\w+)"', tag); v = re.search(r"(?s)<v>(.*?)</v>", body); t = re.findall(r"(?s)<t[^>]*>(.*?)</t>", body)
                cells.append(shared[int(v.group(1))] if kind and kind.group(1) == "s" and v else clean("".join(t)) if t else clean(v.group(1)) if v else "")
            if any(c.strip() for c in cells): out.append(" | ".join(c.strip() for c in cells))
    return "\n".join(out)
for name in ["USCS_1999_2015_ASCII", "USCS-1999-2016-ASCII", "USCS-1999-2019-ASCII", "USCS-1999-2020-ASCII", "USCS-1999-2021-ASCII", "USCS-1999-2023-ASCII"]:
    z = zipfile.ZipFile(io.BytesIO(get(BASE + name + ".zip")))
    release = re.search(r"1999.(\d{4})", name).group(1)
    for info in z.infolist():
        if re.search(r"dictionary.*\.xlsx$", info.filename, re.I):
            (look / f"dictionary-{release}.txt").write_text(sheets(z.read(info)) + "\n"); print(release, info.filename, flush=True)
PY
