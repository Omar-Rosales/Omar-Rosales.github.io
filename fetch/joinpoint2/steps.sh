# The text of the help pages of NCI's Joinpoint program on Multi-Group Clustering and on the variance-covariance matrix.
# They are needed to build and check these two analyses in the joinpoint tool.
python - <<'PY'
import html, json, pathlib, re, time, urllib.request
A = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}
BASE = "https://surveillance.cancer.gov"
HELP = BASE + "/help/joinpoint/"
START = [HELP + "setting-parameters/advanced-analysis-tools-tab/clustering/overview",
         HELP + "setting-parameters/advanced-analysis-tools-tab/clustering/multi-group-clustering-steps",
         HELP + "setting-parameters/advanced-analysis-tools-tab/clustering/multi-group-clustering-results",
         HELP + "setting-parameters/input-file-tab/heteroscedastic-errors-option/variance-covariance-matrix",
         HELP + "setting-parameters/input-file-tab/independent-variable",
         HELP + "setting-parameters/advanced-analysis-tools-tab/pairwise-comparison",
         HELP + "setting-parameters/advanced-analysis-tools-tab/jump-model-comparability-ratio",
         HELP + "viewing-results/clustering-calculations", HELP + "viewing-results/final-clusters"]
def get(url, timeout=90):
    time.sleep(0.5)
    with urllib.request.urlopen(urllib.request.Request(url, headers=A), timeout=timeout) as a:
        return a.read()
def links(text, here):
    found = set()
    for h in re.findall(r'href="([^"#?]+)', text):
        h = html.unescape(h)
        if h.startswith("//"): continue
        if h.startswith("/"): h = BASE + h
        elif not h.startswith("http"): h = here.rsplit("/", 1)[0] + "/" + h
        if h.startswith(HELP) and "++" not in h and "@@" not in h: found.add(h.rstrip("/"))
    return found
def plain(text):
    """The words of a page, with the alternative text of pictures and the formulas that the page writes in TeX."""
    text = re.sub(r"(?is)<(script|style|nav|header|footer)\b.*?</\1>", " ", text)
    text = re.sub(r'(?is)<img[^>]*alt="([^"]*)"[^>]*>', r" [picture: \1] ", text)
    text = re.sub(r"(?i)<(br|/p|/div|/li|/tr|/h[1-6]|/table)\s*/?>", "\n", text)
    text = re.sub(r"(?i)</t[dh]>", " | ", text)
    text = html.unescape(re.sub(r"(?s)<[^>]+>", " ", text))
    return "\n".join(line for line in (re.sub(r"[ \t\xa0]+", " ", l).strip() for l in text.splitlines()) if line)
out, log, seen, todo = pathlib.Path("help"), {"pages": {}, "problems": []}, set(), [(u, 0) for u in START]
out.mkdir(exist_ok=True)
while todo and len(seen) < 60:
    url, depth = todo.pop(0)
    if url in seen: continue
    seen.add(url)
    try:
        page = get(url).decode("utf-8", "replace")
    except Exception as p:
        log["problems"].append(f"{url}: {type(p).__name__} {str(p)[:100]}"); continue
    body = re.search(r'(?is)<main\b.*?</main>|<div[^>]+id="content".*?</body>', page)
    name = url[len(HELP):].replace("/", "__") + ".txt"
    (out / name).write_text(url + "\n" + plain(body.group(0) if body else page), encoding="utf-8")
    log["pages"][name] = len(page)
    # pages one step below these, such as the parts of the clustering help
    if depth < 1:
        for l in sorted(links(body.group(0) if body else page, url)):
            if l.startswith(url + "/") or ("/clustering" in l and "/clustering" in url) or "/heteroscedastic-errors-option/" in l or "/independent-variable/" in l or "/jump-model-comparability-ratio/" in l or "/pairwise-comparison/" in l:
                todo.append((l, depth + 1))
pathlib.Path("log.json").write_text(json.dumps(log, indent=1))
print(len(log["pages"]), "pages,", len(log["problems"]), "problems")
PY
