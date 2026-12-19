"""Changes its mind in the middle of things, on a slow connection, and checks that nothing of the old choice is left"""
import csv, io, os, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]
SLOW = "{ const real = fetch; globalThis.slow = 0; globalThis.fetch = async (...a) => { await new Promise(r => setTimeout(r, globalThis.slow)); return real(...a); }; }"
def put(page, text): page.evaluate("t => { const e = document.querySelector('#list'); e.value = t; e.dispatchEvent(new Event('input', { bubbles: true })); }", text)
with sync_playwright() as p:
    b = getattr(p, os.environ.get("KIND", "chromium")).launch()
    def open_(tool, w=1280):
        c = b.new_context(viewport={"width": w, "height": 900}, accept_downloads=True); page = c.new_page(); page.errors = []; page.on("pageerror", lambda e: page.errors.append(str(e)[:200])); page.on("console", lambda m: m.type == "error" and page.errors.append(m.text[:200])); page.add_init_script(SLOW); page.goto(BASE + tool); page.wait_for_timeout(2500); return page
    def taken(page, i, t=20000):
        with page.expect_download(timeout=t) as d: page.click("#" + i)
        raw = open(d.value.path(), "rb").read(); return d.value.suggested_filename, raw
    lists = {"heat-waves/": ("county,date\n48201,2015-07-01\n08001,2012-06-25\n06037,2020-09-05", "county,date\n53033,2021-06-27\n17031,1995-07-14\n04013,2023-07-20", "county_fips"),
             "deprivation-index/": ("tract,year\n48201312100,2012\n08001007801,2019\n06037207400,2021", "tract,year\n36061000700,2012\n17031839100,2013\n04013103601,2014", "readi_us_rank"),
             "smoke-days/": ("tract,date\n48201312100,2015-07-01\n08001007801,2021-08-07\n06037207400,2020-09-12", "tract,date\n36061000700,2023-06-07\n17031839100,2023-06-27\n27053000101,2023-06-14", "smoke_level"),
             "light-at-night/": ("tract,year\n48201312100,2015\n08001007801,2021\n06037207400,2020", "tract,year\n36061000700,2023\n17031839100,2023\n27053000101,2023", "light"),
             "drive-times/": ("tract,year\n48201312100,2015\n08001007801,2021\n06037207400,2020", "tract,year\n36061000700,2023\n17031839100,2023\n27053000101,2023", "drive_minutes"),
             "tract-converter/": ("tract,cases\n48201312100,5\n08001007801,7\n06037207400,9", "tract,cases\n36061000700,1\n17031839100,2\n27053000101,3", "estimated_share")}
    for tool, (a, z, column) in lists.items():
        clean = open_(tool); put(clean, z); clean.wait_for_timeout(1500); clean.click("#go"); clean.wait_for_selector("#result:not([hidden])", timeout=20000); right = taken(clean, "take")[1]
        page = open_(tool); page.evaluate("slow = 900"); put(page, a); page.wait_for_function("!document.querySelector('#go').disabled && !document.querySelector('#columns').hidden", timeout=20000); page.click("#go"); page.wait_for_timeout(150); put(page, z); page.wait_for_timeout(6500)
        early = page.eval_on_selector("#result", "e => !e.hidden"); page.wait_for_function("!document.querySelector('#go').disabled", timeout=20000); label = page.inner_text("#go"); page.click("#go"); page.wait_for_selector("#result:not([hidden])", timeout=30000); got = taken(page, "take")[1]
        print(tool, "| old answer shown:", early, "| button says:", label, "| same file as without the change of mind:", got == right, "|", len(got), "bytes |", page.errors[:3]); page.context.close(); clean.context.close()
    # The name on a saved file and the numbers in it
    page = open_("heat-waves/"); page.evaluate("slow = 1200"); page.fill("#county", ""); page.type("#county", "Cook"); page.wait_for_timeout(1500); page.keyboard.press("Enter"); page.wait_for_timeout(50); name, raw = taken(page, "summernumbers"); rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))); page2 = open_("heat-waves/#" + rows[0]["county_fips"]); again = taken(page2, "summernumbers"); print("heat summers:", name, rows[0]["county"], "same as when nothing was in a hurry:", raw == again[1]); page.wait_for_timeout(1500); page.evaluate("slow = 1200")
    page.focus("#year"); page.keyboard.press("Home"); name, raw = taken(page, "daynumbers"); rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))); print("heat days:", name, rows[0]["date"], rows[0]["county"], page.errors[:2])
    page = open_("deprivation-index/"); page.evaluate("slow = 1200"); page.fill("#county", ""); page.type("#county", "Cook"); page.wait_for_timeout(1500); page.keyboard.press("Enter"); page.wait_for_timeout(50); name, raw = taken(page, "savenumbers"); print("deprivation:", name, raw.decode("utf-8-sig").splitlines()[1][:80], page.errors[:2])
    page = open_("tract-converter/"); page.evaluate("slow = 1200"); page.fill("#county", ""); page.type("#county", "Cook"); page.wait_for_timeout(1500); page.keyboard.press("Enter"); page.wait_for_timeout(50); name, raw = taken(page, "savetracts"); print("tracts:", name, raw.decode("utf-8-sig").splitlines()[1][:60], page.errors[:2])
    for tool, i in (("smoke-days/", "savedays"), ("light-at-night/", "savesecond"), ("drive-times/", "savesecond")):
        page = open_(tool); page.evaluate("slow = 1200"); page.fill("#county", ""); page.type("#county", "Cook"); page.wait_for_timeout(1500); page.keyboard.press("Enter"); page.wait_for_timeout(50); name, raw = taken(page, i); open(f"/tmp/race-{tool[:5]}.png", "wb").write(raw); print(tool, name, len(raw), page.errors[:2])
    # A playing map whose years change
    page = open_("light-at-night/"); page.select_option("#measure", "long"); page.wait_for_timeout(600); page.click("#play"); page.wait_for_timeout(1200); was = page.inner_text("#h-map"); page.select_option("#measure", "light"); page.wait_for_timeout(1500); print("light while playing:", was, "->", page.inner_text("#h-map"), "|", page.inner_text("#answer")[:110], "| slider", page.input_value("#year"), page.errors[:2])
    page = open_("hot-spots/"); page.click("#play"); page.wait_for_timeout(1500); put(page, "fips," + ",".join(str(y) for y in range(1990, 2002)) + "\n" + "\n".join(f"{f}," + ",".join(str((int(f) * y) % 17) for y in range(1990, 2002)) for f in ("08001", "08005", "08013", "08014", "08031", "08035", "08047", "08059"))); page.wait_for_timeout(700); page.click("#go"); page.wait_for_timeout(1500); print("hot spots while playing:", page.inner_text("#h-map"), "|", page.inner_text("#now"), page.errors[:2])
    put(page, ""); page.wait_for_timeout(500); page.evaluate("document.querySelector('#lag').closest('details').open = true"); page.select_option("#lag", "0"); page.wait_for_timeout(800); print("hot spots, a setting without a table:", page.inner_text("#now"), "|", page.inner_text("#methods")[:150], page.errors[:2])
    # The sea
    page = open_("drive-times/"); box = page.query_selector("#country").bounding_box(); was = page.inner_text("#answer"); page.mouse.move(box["x"] + box["width"] * .5, box["y"] + box["height"] * .5); page.wait_for_timeout(200); one = page.eval_on_selector("#maptip", "e => e.hidden ? 'no note' : e.innerText"); page.mouse.move(box["x"] + box["width"] * .02, box["y"] + box["height"] * .97); page.wait_for_timeout(200); two = page.eval_on_selector("#maptip", "e => e.hidden ? 'no note' : e.innerText"); page.mouse.click(box["x"] + box["width"] * .02, box["y"] + box["height"] * .97); page.wait_for_timeout(500); print("sea:", repr(one), "->", repr(two), "| same county:", was == page.inner_text("#answer"), page.errors[:2])
    b.close()
