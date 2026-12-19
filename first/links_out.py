"""Opens every outside address that the built site links to: links_out.py <folder of the site>"""
import re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from pathlib import Path
where = {}
for f in Path(sys.argv[1]).rglob("*.html"):
    for u in re.findall(r'href="(https?://[^"]+)"', f.read_text(errors="replace")):
        u = unescape(u)
        if "omar-rosales.github.io/" in u and "github.com" not in u: continue
        where.setdefault(u.split("#")[0], set()).add(str(f.relative_to(sys.argv[1])))
def ask(u):
    for k in range(2):
        r = subprocess.run(["curl", "-sSL", "-m", "40", "-o", "/dev/null", "-w", "%{http_code} %{url_effective}", "--compressed", u], capture_output=True, text=True)
        if r.stdout[:1] in "23": break
    return u, r.stdout or "000", r.stderr.strip()[:100]
bad = 0
with ThreadPoolExecutor(6) as pool:
    for u, r, e in pool.map(ask, sorted(where)):
        if not r.startswith("2"): bad += 1; print(r[:3], u, "<-", sorted(where[u])[:3], e)
print(len(where), "addresses,", bad, "without a good answer")
