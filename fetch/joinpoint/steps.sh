# NCI's sample analyses for its Joinpoint program (input files and the results the program gave), and the text of its help pages.
# They are needed to check the joinpoint tool's calculated rates, proportions and monthly data against NCI's own answers.
python - <<'PY'
import html, json, pathlib, re, time, urllib.request
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
BASE = "https://surveillance.cancer.gov"
def get(url, timeout=90):
    time.sleep(0.4)
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=timeout) as a:
        return a.read()
def links(text, here):
    found = set()
    for h in re.findall(r'href="([^"#?]+)', text):
        h = html.unescape(h)
        if h.startswith("//"): continue
        if h.startswith("/"): h = BASE + h
        elif not h.startswith("http"): h = here.rsplit("/", 1)[0] + "/" + h
        if h.startswith(BASE): found.add(h)
    return found
def plain(text):
    """The words of a page, with the alternative text of pictures and the formulas that the page writes in TeX."""
    text = re.sub(r"(?is)<(script|style|nav|header|footer)\b.*?</\1>", " ", text)
    text = re.sub(r'(?is)<img[^>]*alt="([^"]*)"[^>]*>', r" [picture: \1] ", text)
    text = re.sub(r"(?i)<(br|/p|/div|/li|/tr|/h[1-6]|/table)\s*/?>", "\n", text)
    text = re.sub(r"(?i)</t[dh]>", " | ", text)
    text = html.unescape(re.sub(r"(?s)<[^>]+>", " ", text))
    return "\n".join(line for line in (re.sub(r"[ \t\xa0]+", " ", l).strip() for l in text.splitlines()) if line)
log = {"samples": {}, "files": {}, "help": {}, "problems": []}
files, pages, helps = pathlib.Path("files"), pathlib.Path("samples"), pathlib.Path("help")
for folder in (files, pages, helps): folder.mkdir(exist_ok=True)

# ---- the sample analyses
start = BASE + "/joinpoint/analyses.html"
try:
    first = get(start).decode("utf-8", "replace")
    sample_pages = sorted(l for l in links(first, start) if re.search(r"/joinpoint/[\w.-]+\.html$", l)) + [start]
except Exception as p:
    log["problems"].append(f"{start}: {type(p).__name__} {str(p)[:100]}"); sample_pages = []
wanted = set()
for url in sample_pages:
    try:
        text = get(url).decode("utf-8", "replace")
    except Exception as p:
        log["problems"].append(f"{url}: {type(p).__name__} {str(p)[:100]}"); continue
    name = url.rsplit("/", 1)[1].replace(".html", "")
    (pages / f"{name}.txt").write_text(plain(text))
    mine = sorted(l for l in links(text, url) if re.search(r"/joinpoint/.+\.(txt|jpo|jps|jpt|dic|ini|csv|zip|xlsx?)$", l, re.I))
    log["samples"][name] = mine; wanted.update(mine)
for url in sorted(wanted):
    try:
        body = get(url)
        if len(body) > 8_000_000: log["problems"].append(f"{url}: {len(body)} bytes, left out"); continue
        name = url.split("/joinpoint/", 1)[1].replace("/", "__")
        (files / name).write_bytes(body); log["files"][name] = [len(body), body[:8].hex()]
    except Exception as p:
        log["problems"].append(f"{url}: {type(p).__name__} {str(p)[:100]}")

# ---- the help pages, as plain text
start = BASE + "/help/joinpoint/sitemap"
try:
    listed = sorted(l for l in links(get(start).decode("utf-8", "replace"), start) if "/help/joinpoint" in l and not re.search(r"\.(png|gif|jpg|jpeg|pdf|zip|bmp)(/view)?$|/view$|@@", l, re.I))
except Exception as p:
    log["problems"].append(f"{start}: {type(p).__name__} {str(p)[:100]}"); listed = []
for url in listed[:420]:
    try:
        text = get(url).decode("utf-8", "replace")
    except Exception as p:
        log["problems"].append(f"{url}: {type(p).__name__} {str(p)[:100]}"); continue
    main = re.search(r'(?is)<main\b.*?</main>|<div[^>]+id="content"[^>]*>.*', text)
    name = (url.split("/help/joinpoint", 1)[1].strip("/") or "index").replace("/", "__")[:150]
    words = plain(main.group(0) if main else text)
    (helps / f"{name}.txt").write_text(url + "\n" + words); log["help"][name] = len(words)
pathlib.Path("log.json").write_text(json.dumps(log, indent=1))
print(len(log["samples"]), "sample pages,", len(log["files"]), "files,", len(log["help"]), "help pages,", len(log["problems"]), "problems")
for p in log["problems"][:30]: print("  ", p)
PY
