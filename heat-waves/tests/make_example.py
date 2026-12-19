"""Makes tests/example/, a small made-up state with the same files as data/, and what the Python version finds in it.
list.test.mjs and data.test.mjs check that the page reads the same numbers.

    python make_example.py
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "model"))
import finish
from heat_exposure import add_heat

rng = np.random.default_rng(7)
finish.OUT = HERE / "example"
counties, years = 5, range(2019, 2023)
place = rng.normal(0, 3, counties)


def year(y):
    n = 366 if y % 4 == 0 else 365
    n = 200 if y == 2022 else n                       # the last year is still open
    season = 25 * np.cos((np.arange(n) - 200) / n * 2 * np.pi)
    noise = np.zeros(n)
    for d in range(1, n):
        noise[d] = .75 * noise[d - 1] + rng.normal(0, 4)
    heat = 72 + season[:, None] + noise[:, None] + place + rng.normal(0, 1, (n, counties))
    low = heat - 20 - rng.gamma(4, 1, (n, counties))
    return np.rint(heat * 10).astype("i2"), np.rint(low * 10).astype("i2")


data = {y: year(y) for y in years}
finish.days = data.get
finish.BASE = range(2019, 2022)
limits = finish.find_limits()
order, parent = finish.likeness(np.arange(counties), (2019, 2020, 2021))
states = {"CO": dict(first=0, order=order, parent=parent)}
names = [["08001", "Adams County"], ["08005", "Arapahoe County"], ["08013", "Boulder County"], ["08014", "Broomfield County"], ["08031", "Denver County"]]
book = dict(first=2019, last=2021, baseline=[2019, 2021], measures=finish.MEASURES, states=states,
            counties=[[*n, "CO", 100000 * (i + 1), *map(int, l)] for i, (n, l) in enumerate(zip(names, limits))])
table = []
for y in range(2019, 2022):
    found, bits = finish.one_summer(finish.summer(data[y][0], y), finish.summer(data[y][1], y), limits)
    table.append(found)
    finish.write_days(y, *data[y], bits, states)
finish.write_summers(np.stack(table, 1), states)
finish.write_book(book)
finish.renew(2022, False)
zips = ["80010", "80020", "80205", "80301", "80640"]
(finish.OUT / "zips.json").write_text(json.dumps(dict(zip=np.diff([int(z) for z in zips], prepend=0).tolist(), county=np.diff([1, 3, 4, 2, 0], prepend=0).tolist())))

# Rows of every kind, with the answers of the Python version
start = pd.Timestamp("2018-12-01") + pd.to_timedelta(rng.integers(0, 1330, 60), "D")
rows = pd.DataFrame(dict(fips=rng.choice([n[0] for n in names] + ["48201"], 60), start=start, end=start + pd.to_timedelta(rng.integers(-5, 260, 60), "D")))
out = []
for level in (5, 10):
    for shortest in (2, 3):
        a = add_heat(rows, "fips", "start", "end", level=level, shortest=shortest, source=finish.OUT)
        out.append(dict(level=level, shortest=shortest, rows=json.loads(a.drop(columns=["fips", "start", "end", "county_fips", "county_name"]).to_json(orient="values"))))
one = add_heat(rows.assign(zip=rng.choice(zips, 60)), "zip", "start", before=6, zip_codes=True, source=finish.OUT)
text = lambda t: [d.strftime("%Y-%m-%d") for d in t]
(finish.OUT / "answers.json").write_text(json.dumps(dict(
    fips=rows.fips.tolist(), start=text(rows.start), end=text(rows.end), periods=out, zip=one.zip.tolist(),
    week=json.loads(one.drop(columns=["fips", "start", "end", "zip", "county_name"]).to_json(orient="values")),
    heat={str(y): (data[y][0][:, 2] / 10).tolist() for y in years}, table=[t.tolist() for t in table], now=finish.one_summer(finish.summer(data[2022][0], 2022), finish.summer(data[2022][1], 2022), limits)[0].tolist())))
print("wrote", finish.OUT)
