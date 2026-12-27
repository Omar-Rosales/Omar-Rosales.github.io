# A first look at the data tables that CDC publishes with its U.S. Cancer Statistics Data Visualizations tool:
# which releases exist, which files each one holds, and which columns and values the files by state and by county have.
# CDC says that the tables may be reproduced or copied without permission and asks for a citation.
python - <<'PY'
import csv, io, pathlib, re, sys, time, urllib.request, zipfile
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
PAGE = "https://www.cdc.gov/united-states-cancer-statistics/dataviz/data-tables.html"
look = pathlib.Path("look"); look.mkdir(exist_ok=True)
def get(url, timeout=600):
    time.sleep(1)
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=timeout) as a:
        return a.read()
problems = []
try:
    page = get(PAGE).decode("utf-8", "replace")
    links = sorted(set(re.findall(r'href="([^"]+\.zip)"', page)))
except Exception as e:
    links, page = [], ""
    problems.append(f"the page of data tables: {e!r}")
(look / "links.txt").write_text("\n".join(links) + "\n")
# the words of the page around its terms of use
words = re.sub(r"\s+", " ", re.sub(r"(?s)<(script|style)\b.*?</\1>|<[^>]+>", " ", page))
(look / "page-words.txt").write_text(words[:20000] + "\n")
wanted = [l if l.startswith("http") else "https://www.cdc.gov" + l for l in links if re.search(r"ASCII", l, re.I)]
for extra in ["https://www.cdc.gov/cancer/uscs/USCS-1999-2023-ASCII.zip", "https://www.cdc.gov/cancer/uscs/USCS-1999-2022-ASCII.zip"]:
    if extra not in wanted: wanted.append(extra)
report = []
for url in wanted:
    name = url.rsplit("/", 1)[-1]
    try:
        raw = get(url)
    except Exception as e:
        problems.append(f"{url}: {e!r}"); continue
    try:
        z = zipfile.ZipFile(io.BytesIO(raw))
    except Exception as e:
        problems.append(f"{url}: not a zip file ({e!r}), {len(raw)} bytes"); continue
    lines = [f"{name}: {len(raw):,} bytes"]
    for info in z.infolist():
        lines.append(f"  {info.filename}: {info.file_size:,} bytes")
        if info.is_dir() or not re.search(r"\.(txt|csv)$", info.filename, re.I): continue
        with z.open(info) as f:
            text = io.TextIOWrapper(f, encoding="latin-1", newline="")
            head = text.readline().rstrip("\r\n")
            mark = "|" if head.count("|") >= head.count(",") and "|" in head else ","
            names = head.split(mark)
            lines.append(f"    columns ({len(names)}, separated by {mark!r}): {names}")
            if not re.search(r"BYAREA", info.filename, re.I):
                for _ in range(2): lines.append("    " + text.readline().rstrip("\r\n")[:300])
                continue
            seen, rows, first = {n: set() for n in names}, 0, []
            for row in csv.reader(text, delimiter=mark):
                rows += 1
                if rows <= 3: first.append(mark.join(row)[:300])
                for n, v in zip(names, row):
                    if len(seen[n]) <= 80: seen[n].add(v)
            lines.append(f"    rows: {rows:,}"); lines += ["    " + r for r in first]
            for n in names:
                values = sorted(seen[n])
                lines.append(f"    {n}: " + (f"{len(values)} values: {values}" if len(values) <= 80 else f"more than 80 values, such as {values[:6]}"))
    report.append("\n".join(lines)); print("\n".join(lines[:3]), flush=True)
(look / "releases.txt").write_text("\n\n".join(report) + "\n")
(look / "problems.txt").write_text("\n".join(problems) + "\n")
print(len(report), "releases read;", len(problems), "problems")
PY
