"""Counts how often each browser asks for the same file when it opens a tool: twice.py <folder of the site>"""
import re, sys, threading, time
from collections import Counter
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT, seen, how = Path(sys.argv[1]), [], {"pages": "as they are"}
class Server(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "max-age=600"); super().end_headers()
    def do_GET(self):
        seen.append(self.path); time.sleep(.12); f = ROOT / self.path.split("?")[0].lstrip("/"); f = f / "index.html" if f.is_dir() else f
        if f.suffix == ".html" and f.exists():
            h = f.read_text()
            if how["pages"] == "no crossorigin": h = re.sub(r'(rel="preload" href="[^"]+" as="fetch") crossorigin', r"\1", h)
            if how["pages"] == "no preload": h = re.sub(r'<link rel="preload" href="[^"]+" as="fetch" crossorigin[^>]*>', "", h)
            if how["pages"] == "early":
                files = re.findall(r'<link rel="preload" href="([^"]+)" as="fetch" crossorigin[^>]*>', h); h = re.sub(r'<link rel="preload" href="[^"]+" as="fetch" crossorigin[^>]*>', "@@", h)
                h = h.replace("@@", "<script>var early = new Map([" + ", ".join(f"'{x}'" for x in files) + "].map(f => [new URL(f, document.baseURI).href, fetch(f).catch(() => null)]))</script>", 1).replace("@@", "")
            b = h.encode(); self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b); return
        if how["pages"] == "early" and self.path.endswith("/assets/ask.js"):
            b = Path("first/in/ask.js").read_bytes(); self.send_response(200); self.send_header("Content-Type", "text/javascript"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b); return
        super().do_GET()
server = ThreadingHTTPServer(("127.0.0.1", 8799), partial(Server, directory=str(ROOT))); threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as p:
    for kind in ("chromium", "firefox", "webkit"):
        b = getattr(p, kind).launch()
        for way in ("as they are", "early", "no preload", "early"):
            how["pages"] = way; total = []
            for t in ("smoke-days", "drive-times", "light-at-night", "deprivation-index", "heat-waves", "indice-de-marginacion", "hot-spots", "tract-converter"):
                c = b.new_context(); page = c.new_page(); warn = []; page.on("console", lambda m: "preload" in m.text and warn.append(m.text)); seen.clear(); t0 = time.time(); page.goto(f"http://127.0.0.1:8799/{t}/")
                page.on("pageerror", lambda e: warn.append("ERROR " + str(e)[:200]))
                try: page.wait_for_selector(".heat.ready", timeout=15000)
                except Exception: pass
                ready = time.time() - t0; page.wait_for_timeout(4500); twice = {k: n for k, n in Counter(seen).items() if n > 1}
                kb = sum((n - 1) * (ROOT / k.split("?")[0].lstrip("/")).stat().st_size for k, n in twice.items() if (ROOT / k.split("?")[0].lstrip("/")).is_file()) / 1024
                total.append(f"{t} {ready:.1f} s, {len(seen)} asked, twice {list(twice)} {kb:.0f} KB, {len(warn)} warnings {[w for w in warn if w[:5] == chr(69) + "RROR"]}"); c.close()
            print(f"## {kind}, pages {way}\n  " + "\n  ".join(total), flush=True)
        b.close()
