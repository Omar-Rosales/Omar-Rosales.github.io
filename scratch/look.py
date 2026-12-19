"""Prints what the Census Bureau's files look like in each release, so that the real job reads the right columns."""
import io, re, sys, zipfile
import requests
S = requests.Session(); S.headers["User-Agent"] = "omar-rosales.github.io ReADI"
BASE = "https://www2.census.gov/programs-surveys/acs/summary_file/"
NEED = "B01003 B19013 B19001 B17017 C17002 B15002 B15003 C24010 B23001 C23001 C23002 B23025 B25077 B25064 B25088 B25003 B11005 B11012 B25044 B25043 B28002 B25049 B25014".split()
def get(u):
    try:
        r = S.get(u, timeout=120); return r if r.status_code == 200 else None
    except Exception as e:
        print("  error", str(e)[:120]); return None
def listing(u):
    r = get(u); return [] if r is None else re.findall(r'href="([^"?/][^"]*)"', r.text)
for y in range(2009, 2022):
    found = None
    folders = ([f"{y}/documentation/5_year/user_tools/", f"{y}/documentation/user_tools/"] if y < 2021 else ["2021/sequence-based-SF/documentation/user_tools/"])
    for f in folders:
        names = [n for n in listing(BASE + f) if n.lower().endswith(".txt") and "look" in n.lower() and "1yr" not in n.lower()]
        if names: found = f + names[0]; break
    print("=====", y, found)
    if not found: 
        for f in folders: print("   ", f, listing(BASE + f)[:12])
        continue
    r = get(BASE + found); lines = r.content.decode("latin-1").splitlines()
    if y in (2009, 2015, 2020): print(lines[0]); print("\n".join(lines[1:4]))
    import csv
    rows = list(csv.reader(lines))
    seen = {}
    for row in rows[1:]:
        if len(row) > 7 and row[1] in NEED:
            t = seen.setdefault(row[1], []); t.append(row)
    for t in NEED:
        if t in seen:
            h = seen[t][0]; print(" ", t, "seq", h[2], "start", h[4], "cells", h[5], "|", h[7][:60])
    if y in (2009, 2010, 2011, 2012, 2019):
        for t in ("C24010", "B15002", "B23025", "B11005", "B25043", "C23001", "C23002"):
            if t in seen and (t != "C23001" or y == 2009) and (t != "B25043" or y in (2009, 2012)) and (t != "B11005" or y in (2009, 2019)) and (t != "B15002" or y in (2009, 2012)):
                print("   --", t); print("     ", " / ".join(f"{q[3]}:{q[7][:42]}" for q in seen[t] if q[3].strip())[:3800])
