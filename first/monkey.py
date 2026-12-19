"""Plays with every tool at random and reports whatever goes wrong: monkey.py <address> <actions> <seed> <tools...>"""
import json, os, random, re, sys, time
from playwright.sync_api import sync_playwright
BASE, N, SEED = sys.argv[1], int(sys.argv[2].split(".")[0]), int(sys.argv[3]); TOOLS = sys.argv[4:]
WORDS = ["Harris", "adams", "80045", "99999", "x", "", "St. Louis", "'", "<b>", "New York", "08031", "48201", "Doña", "zz zz", "Los Ángeles", "0", "oaxaca", "19039", "Connecticut", "09001", "02020", "15003"]
TABLES = ["", "county", "county,date\n", "fips,year,rate\n08001,2015,41.2\n08001,2016,39.8", "id;tract;year\n1;48201410200;2005\n2;;2010\n3;abc;x", "tract\tdate\n06037207400\t2020-09-12\n36061000100\t13/45/2020", "\ufeffZIP,Admission\n80045,2021-08-07\n00501,1/2/2021", "a,b\n\"un\"\"closed,1\n2,3", "age,cases,population\n0-19,3,25000\n20-39,x,27000\n40-59,60,0\n60+,-5,15000", "year,rate,se\n" + "\n".join(f"{y},{100 - y % 7},{1 + y % 3}" for y in range(1990, 2024)), "year,rate\n2000,0\n2001,0\n2002,5", "sex,year,rate\n" + "\n".join(f"{g},{y},{50 + (y * 7) % 11}" for g in "MF" for y in range(2000, 2020)), "clave,anio\n19039,2019\n20067,2012\n07059,\n,2020", "county,start,end\n48201,2015-11-02,2016-08-01\nHarris County TX,2020-01-01,2019-01-01", "fips," + ",".join(str(y) for y in range(2010, 2022)) + "\n" + "\n".join(f"{f}," + ",".join(str((int(f) * y) % 17) for y in range(2010, 2022)) for f in ("08001", "08005", "08013", "08014", "08031", "08035", "08047", "08059") * 5), "<script>alert(1)</script>,year\n<img src=x onerror=alert(1)>,2020", "\n\n\n", "1,2,3\n4,5,6\n7,8,9", "x" * 5000]
ODD = re.compile(r"\b(undefined|NaN|null|Infinity|\[object)\b")
with sync_playwright() as p:
    b = getattr(p, os.environ.get("KIND", "chromium")).launch()
    for tool in TOOLS:
        for width in (1280, 390):
            rnd = random.Random(f"{SEED}{tool}{width}"); c = b.new_context(permissions=[], viewport={"width": width, "height": 900}, accept_downloads=True); page = c.new_page(); found, last = {}, ["start"]
            def note(kind, text): found.setdefault(f"{kind}: {text[:260]}", list(last[-3:]))
            page.on("dialog", lambda d: (note("DIALOG", d.message), d.dismiss())); page.on("pageerror", lambda e: note("uncaught", str(e) + " " + (e.stack or "").split("\n")[1][:120] if len((e.stack or "").split("\n")) > 1 else str(e)))
            page.on("console", lambda m: m.type == "error" and note("console", m.text))
            SLOW = len(sys.argv[2].split(".")) > 1
            if SLOW: page.add_init_script("{ const real = fetch; globalThis.fetch = async (...a) => { await new Promise(r => setTimeout(r, Math.random() * 1800)); return real(...a); }; }")
            page.goto(BASE + tool); page.wait_for_timeout(5500 if SLOW else 2500); t0 = time.time(); done = 0
            for k in range(N):
                try:
                    kind = rnd.choice(["point", "point", "click", "click", "button", "button", "select", "type", "key", "range", "hash", "paste", "paste", "paste", "play"])
                    if kind in ("point", "click"):
                        e = rnd.choice(page.query_selector_all("main canvas:visible, main svg:visible") or [page.query_selector("main")]); box = e.bounding_box()
                        if not box or box["width"] < 20: continue
                        x, y = box["x"] + box["width"] * rnd.uniform(-.02, 1.02), box["y"] + box["height"] * rnd.uniform(-.02, 1.02); page.evaluate("y => scrollTo(0, scrollY + y - 400)", y); box = e.bounding_box(); x, y = box["x"] + box["width"] * rnd.uniform(-.02, 1.02), box["y"] + box["height"] * rnd.uniform(-.02, 1.02)
                        last.append(f"{kind} {e.get_attribute('id') or e.evaluate('e => e.closest(`[id]`)?.id')} {x:.0f},{y:.0f}"); page.mouse.move(x, y, steps=3)
                        if kind == "click": page.mouse.click(x, y)
                    elif kind == "button":
                        e = rnd.choice(page.query_selector_all("main button:visible, main summary:visible, main input[type=checkbox]:visible")); name = (e.inner_text() or e.get_attribute("id") or "")[:30]; last.append(f"button {name}"); e.click(timeout=2000, no_wait_after=True)
                        if rnd.random() < .25: e.click(timeout=2000, no_wait_after=True)
                    elif kind == "select":
                        s = page.query_selector_all("main select:visible")
                        if not s: continue
                        e = rnd.choice(s); o = rnd.choice(e.query_selector_all("option")).get_attribute("value"); last.append(f"select {e.get_attribute('id')} {o}"); e.select_option(o, timeout=2000)
                    elif kind == "type":
                        s = page.query_selector_all("main input[type=text]:visible, main input[type=search]:visible, main input:not([type]):visible, main input[type=number]:visible")
                        if not s: continue
                        e = rnd.choice(s); w = rnd.choice(WORDS); last.append(f"type {e.get_attribute('id')} {w!r}"); e.click(timeout=2000); page.keyboard.press("Control+A"); page.keyboard.type(w); page.wait_for_timeout(120); page.keyboard.press(rnd.choice(["Enter", "Escape", "Tab", "ArrowDown"]))
                    elif kind == "key": w = rnd.choice(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", "Escape", "Home", "End", "Tab"]); last.append("key " + w); page.keyboard.press(w)
                    elif kind == "range":
                        s = page.query_selector_all("main input[type=range]:visible")
                        if not s: continue
                        e = rnd.choice(s); last.append("range"); e.focus(); page.keyboard.press(rnd.choice(["Home", "End", "ArrowLeft", "ArrowRight", "PageUp"]))
                    elif kind == "paste":
                        s = [x for x in page.query_selector_all("main textarea:visible")]
                        if not s: continue
                        e = rnd.choice(s); w = rnd.choice(TABLES); last.append(f"paste {w[:40]!r}"); e.evaluate("(e, w) => { e.focus(); e.value = w; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }", w); page.wait_for_timeout(150)
                        g = page.query_selector("#go:visible, #run:visible, #find:visible")
                        if g and g.is_enabled(): last.append("go"); g.click(timeout=2000, no_wait_after=True); page.wait_for_timeout(250)
                    elif kind == "play":
                        e = page.query_selector("#play:visible")
                        if e: last.append("play"); e.click(timeout=2000, no_wait_after=True); page.wait_for_timeout(500)
                    elif kind == "hash": w = rnd.choice(["48201", "99999", "", "08031", "20067", "x%y"]); last.append("hash " + w); page.evaluate("w => { location.hash = w; }", w)
                    done += 1
                    if k % 10 == 9:
                        text = page.inner_text("main"); m = ODD.search(text.split("The same thing in Python")[0].split("Lo mismo en Python")[0])
                        if m: note("odd words", text[max(0, m.start() - 80):m.end() + 60].replace("\n", " / "))
                        if page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"): note("wide", "the page is wider than the screen")
                    page.wait_for_timeout(rnd.choice([0, 20, 60, 200]))
                except Exception as e:
                    if "Timeout" not in str(e) and "not attached" not in str(e) and "not visible" not in str(e): note("script", str(e)[:200].replace("\n", " "))
            page.wait_for_timeout(800); print(f"{tool} {width}: {done} actions in {time.time() - t0:.0f} s, {len(found)} findings", flush=True)
            for f, when in found.items(): print("   ", f, "| after", when, flush=True)
            c.close()
    b.close()
