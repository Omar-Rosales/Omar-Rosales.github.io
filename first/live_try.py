"""Uses the live site the way a visitor would: live_try.py <address> <chromium, firefox or webkit>"""
import json, re, sys, tempfile, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE, KIND = sys.argv[1].rstrip("/") + "/", sys.argv[2]
TMP = Path(tempfile.mkdtemp())
urls = re.findall(r"<loc>(.*?)</loc>", urllib.request.urlopen(BASE + "sitemap.xml").read().decode())
out = lambda *a: print(f"[{KIND}]", *a, flush=True)
LOOK = """() => { const bad = [], w = innerWidth;
  if (document.documentElement.scrollWidth > w + 1) bad.push('wider than the screen: ' + document.documentElement.scrollWidth);
  for (const i of document.images) { if (i.complete && !i.naturalWidth && i.getAttribute('src')) bad.push('broken picture ' + i.src); if (!i.hasAttribute('alt')) bad.push('no alt ' + i.src); }
  const ids = [...document.querySelectorAll('[id]')].map(e => e.id), twice = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))]; if (twice.length) bad.push('same id twice: ' + twice.slice(0, 6));
  const h1 = document.querySelectorAll('h1').length; if (h1 !== 1) bad.push(h1 + ' h1');
  if (!document.querySelector('meta[name=description]')?.content) bad.push('no description'); if (!document.documentElement.lang) bad.push('no lang');
  for (const a of document.querySelectorAll('a[href^="#"]')) { const id = decodeURIComponent(a.getAttribute('href').slice(1)); if (id && !document.getElementById(id)) bad.push('link to nothing: #' + id); }
  return { bad, title: document.title, kb: Math.round(performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).reduce((s, e) => s + (e.transferSize || 0), 0) / 1024) }; }"""

def watch(page, problems):
    page.on("console", lambda m: m.type in ("error", "warning") and problems.append(f"{m.type}: {m.text[:220]}"))
    page.on("pageerror", lambda e: problems.append("uncaught " + str(e)[:400]))
    page.on("response", lambda r: r.status >= 400 and problems.append(f"{r.status} {r.url}"))

with sync_playwright() as p:
    browser = getattr(p, KIND).launch()
    def context(w):
        phone = dict(is_mobile=True, has_touch=True, device_scale_factor=2) if w < 600 and KIND != "firefox" else {}
        return browser.new_context(viewport={"width": w, "height": 844 if w < 600 else 900}, accept_downloads=True, **phone)
    # 1. Every page
    for w in (1280, 390) if len(sys.argv) < 4 else ():
        c = context(w); heavy = []
        for u in urls:
            page = c.new_page(); problems = []; watch(page, problems)
            try:
                page.goto(u, wait_until="load", timeout=60000); page.wait_for_timeout(900)
                page.evaluate("async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 35)); } }"); page.wait_for_timeout(300)
                look = page.evaluate(LOOK); heavy.append((look["kb"], u.replace(BASE, "/")))
                if problems or look["bad"]: out(w, u.replace(BASE, "/"), json.dumps(problems + look["bad"], ensure_ascii=False)[:900])
            except Exception as e: out(w, u.replace(BASE, "/"), "FAILED", str(e)[:300])
            page.close()
        out(w, len(urls), "pages seen; heaviest", sorted(heavy, reverse=True)[:6]); c.close()

    # 2. Every tool
    def tool(path, w, steps):
        if len(sys.argv) > 3 and path not in sys.argv[3:]: return
        c = context(w); page = c.new_page(); problems = []; watch(page, problems); t0 = time.time(); said = []
        try:
            page.goto(BASE + path, timeout=60000); steps(page, lambda *a: said.append(" ".join(str(x).replace("\n", " / ") for x in a)[:420]))
        except Exception as e: said.append("FAILED " + str(e)[:600].replace("\n", " "))
        out(w, path, f"{time.time() - t0:.0f} s", "|", " || ".join(said), "| problems:", json.dumps(problems, ensure_ascii=False)[:700]); c.close()
    text = lambda page, i: page.inner_text("#" + i) if page.query_selector("#" + i) else ""
    def saved(page, i):
        with page.expect_download(timeout=40000) as d: page.click("#" + i)
        f = TMP / f"{i}-{time.time()}"; d.value.save_as(f); return d.value.suggested_filename, f
    def place(queries, shortcuts=("saveyears", "savedays", "savenumbers", "savesecond", "saveline", "saveprofile", "savesummers", "summernumbers", "daynumbers", "numbers", "savecounty")):
        def steps(page, say):
            page.wait_for_selector(".heat.ready", timeout=40000); page.wait_for_timeout(500); first = text(page, "answer"); say(first)
            for q in queries:
                page.fill("#county", ""); page.type("#county", q); page.wait_for_timeout(600); page.keyboard.press("Enter"); page.wait_for_timeout(1300); now = text(page, "answer"); say(q, "->", page.input_value("#county"), now[:150]); assert now and now != first, "the answer did not change"; first = now
            if page.query_selector("#view button[value=country]"): page.click("#view button[value=country]"); page.wait_for_timeout(900); say(text(page, "mapsay"))
            if page.query_selector("#year"): page.focus("#year"); page.keyboard.press("Home"); page.wait_for_timeout(400); say(text(page, "h-map"))
            if page.query_selector("#play"): page.click("#play"); page.wait_for_timeout(1500); page.click("#play"); say("played to", text(page, "h-map"))
            page.click("#example"); page.wait_for_timeout(1200); page.click("#go"); page.wait_for_selector("#result:not([hidden])", timeout=40000); page.wait_for_timeout(400); say(text(page, "resultsay"))
            name, f = saved(page, "take"); rows = f.read_text("utf-8-sig").splitlines(); say(name, len(rows), "rows", rows[0][:200])
            for i in shortcuts:
                e = page.query_selector("#" + i)
                if e and e.is_visible() and e.evaluate("e => e.tagName") == "BUTTON": say(i, saved(page, i)[0])
        return steps
    def tracts(page, say):
        page.wait_for_selector(".heat.ready", timeout=40000); page.wait_for_timeout(500); say(text(page, "answer"))
        for which in ("table", "list"):
            page.click(f'#examples button[value="{which}"]'); page.wait_for_timeout(900); page.click("#go"); page.wait_for_selector("#result:not([hidden])", timeout=20000); page.wait_for_timeout(300); say(which, text(page, "resultsay")); say(saved(page, "take")[0])
    def spots(page, say):
        page.wait_for_selector(".heat.ready", timeout=40000); page.wait_for_timeout(500); say(text(page, "now"), text(page, "mapsay"))
        page.click("#examples button[value=heat]"); page.wait_for_function("document.querySelector('#now').textContent.includes('heat waves')", timeout=40000); say(text(page, "now")); say(saved(page, "take")[0], saved(page, "savemap")[0], saved(page, "saveplace")[0])
    def rates(page, say):
        page.wait_for_timeout(1500); say(text(page, "setline")[:150], text(page, "methods")[:150])
        f = TMP / "rates.csv"; f.write_text("county,age,cases,population\n" + "\n".join(f"{n},{a},{k},{m}" for n, s in (("North", 1), ("South", 2)) for a, k, m in (("0-19", 3 * s, 25000), ("20-39", 12 * s, 27000), ("40-59", 60 * s, 24000), ("60-79", 190 * s, 15000), ("80+", 70 * s, 4000)))); page.set_input_files("#file", str(f)); page.wait_for_timeout(1500); say(text(page, "say")[:200], text(page, "forest")[:200]); say(saved(page, "save")[0])
    def trends(page, say):
        page.wait_for_timeout(2500); say(text(page, "table")[:160])
        f = TMP / "trend.csv"; f.write_text("sex,year,rate,se\n" + "\n".join(f"{g},{y},{100 * k * (.98 ** (y - 2000)) * (1.06 ** max(0, y - 2012)):.3f},{1.1 * k}" for g, k in (("Men", 1.5), ("Women", 1)) for y in range(2000, 2023))); page.set_input_files("#file", str(f)); page.wait_for_timeout(3500); say(text(page, "table")[:300])
        for i in ("png", "svg", "csv", "yearly"): say(saved(page, i)[0])
    def flu(page, say):
        page.wait_for_timeout(2500); say(text(page, "now")[:220]); page.select_option("#place", label="Texas"); page.wait_for_timeout(900); say(text(page, "now")[:220]); say(saved(page, "whole")[0] if page.query_selector("#whole") else "no whole")
    for w in (1280, 390):
        for path, q in (("heat-waves/", ("Maricopa", "80045")), ("heat-waves/tracts/", ("Harris tex", "80045", "06037207400")), ("smoke-days/", ("Harris tex", "80045")), ("light-at-night/", ("Harris tex", "80045")), ("deprivation-index/", ("Harris tex", "80045")), ("drive-times/", ("Harris tex", "80045")), ("indice-de-marginacion/", ("monterrey", "batopilas"))): tool(path, w, place(q))
        tool("tract-converter/", w, tracts); tool("hot-spots/", w, spots)
        for path in ("rate-calculator/", "calculadora-de-tasas/"): tool(path, w, rates)
        for path in ("trend-charts/", "graficas-de-tendencias/"): tool(path, w, trends)
        tool("flu-forecast/", w, flu)
    browser.close()
