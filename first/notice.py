"""Counts WebKit's ResizeObserver notice on the tool pages: notice.py <site> <times>"""
import sys, urllib.request
from playwright.sync_api import sync_playwright
A, times = sys.argv[1], int(sys.argv[2])
for f in ("places/page.js", "heat-waves/page.js", "flu-forecast/page.js"):
    text = urllib.request.urlopen(A + f).read().decode()
    print(f, "redraws on the next frame:", "ResizeObserver(() => requestAnimationFrame" in text, flush=True)
TOOLS = ["smoke-days/", "drive-times/", "light-at-night/", "heat-waves/", "heat-waves/tracts/", "deprivation-index/", "tract-converter/", "hot-spots/", "indice-de-marginacion/", "flu-forecast/", "trend-charts/", "rate-calculator/", "index.html"]
with sync_playwright() as p:
    b = p.webkit.launch()
    for width in (1280, 390):
        for t in TOOLS:
            n, other = 0, []
            for k in range(times):
                c = b.new_context(viewport={"width": width, "height": 850}); page = c.new_page(); seen = []
                page.on("pageerror", lambda e: seen.append(str(e)[:120]))
                page.goto(A + t); page.wait_for_load_state("networkidle"); page.wait_for_timeout(2500)
                n += sum("ResizeObserver" in s for s in seen); other += [s for s in seen if "ResizeObserver" not in s]; c.close()
            print(width, t, "notice in", n, "of", times, "loads", other[:2], flush=True)
    b.close()
