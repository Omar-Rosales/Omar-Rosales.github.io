"""Writes odd.json: codes, years and dates in every odd way that tables write them, and how the Python versions read them.
The pages have to read them the same way. It also checks that the Python versions keep the rows of a table as they came."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
for folder in ("smoke-days", "air-pollution", "pesticide-use", "light-at-night", "drive-times", "dialysis-drive-times", "tract-converter", "indice-de-marginacion", "heat-waves/model", "cold-waves/model"):
    sys.path.insert(0, str(ROOT / folder))
import air_pollution  # noqa: E402
import cold_exposure  # noqa: E402
import dialysis_drive_times  # noqa: E402
import pesticide_use  # noqa: E402
import drive_times  # noqa: E402
import heat_exposure  # noqa: E402
import indice_marginacion  # noqa: E402
import light_at_night  # noqa: E402
import smoke_days as s  # noqa: E402
import tract_converter  # noqa: E402

rng = np.random.default_rng(11)
areas = {c: s._areas(c, ROOT) for c in (2000, 2010, 2020)}
pick = lambda codes, n=12: [str(c) for c in rng.choice(np.array(codes), n, replace=False)]
of = lambda census, *states: [c for c in areas[census] if c.startswith(states)]
bare = lambda codes: [str(int(c)) for c in codes]
regions = [c for c in areas[2020] if c.startswith("091")]
counties = sorted({c[:5] for c in areas[2020] if not c.startswith("09")})
renamed = [*list(s.RENAMED)[:8], *list(s.RENAMED.values())[:4]]
zips = [f"{n:05d}" for n in np.cumsum(json.loads(s._get("places/data/zips.gz", ROOT))["zip"])]

# Columns of codes: a title and what is in it
columns = [
    ("FIPS", pick(of(2020, "08", "48"))), ("fips", bare(pick(of(2020, "01", "06")))), ("county", pick(of(2010, "08", "09"))), ("GEOID", ["1400000US" + c for c in pick(of(2020, "08"))]),
    ("GISJOIN", [f"G{c[:2]}0{c[2:5]}0{c[5:]}" for c in pick(of(2010, "08", "01"))]), ("tract", [f"{c[:2]}-{c[2:5]}-{c[5:9]}.{c[9:]}" for c in pick(of(2020, "06"))]), ("tract", [c + ".0" for c in bare(pick(of(2020, "04", "08")))]),
    ("geoid", [c + str(k % 4 + 1) for k, c in enumerate(pick(of(2020, "01", "02")))]), ("bg", bare([c + str(k % 4 + 1) for k, c in enumerate(pick(of(2010, "01", "06")))])), ("block", [c + f"{1000 + k}" for k, c in enumerate(pick(of(2020, "08", "48")))]),
    ("tract", pick(regions)), ("tract", renamed), ("tract", pick(of(2000, "08", "48"))), ("tract", ["8.03E+09", *pick(of(2020, "08"), 6), "", "x", "72001956300"]),
    ("county_fips", pick(counties)), ("where", bare(pick(counties))), ("FIPS", [*pick(counties, 8), "09110", "46113", "51515", "02270", "72001"]), ("geo_id", ["0500000US" + c for c in pick(counties)]), ("GISJOIN", [f"G{c[:2]}0{c[2:]}0" for c in pick(counties)]), ("GEO_ID", ["860Z200US" + z for z in pick(zips)]),
    ("zip", pick(zips)), ("ZCTA5", bare(pick(zips))), ("place", [z + "-1234" for z in pick(zips)]), ("code", pick(zips, 20)), ("postal code", [*pick(zips, 5), "80045-12", "n/a"]),
]
codes = []
for title, values in columns:
    column = pd.Series(values, name=title)
    kind, found, note = s._codes(column, None, ROOT)
    census = s._census(found, None, ROOT) if kind in ("tract", "block_group") else None
    if census:
        found = s._names_of(census, found, ROOT)
    codes.append(dict(title=title, values=values, kind=kind, census=census, rows=[[None if pd.isna(c) else c, n] for c, n in zip(found, note)]))

years = ["2015", "2015.0", "2015-03-01", "2015/3/1", "3/1/2015", "20150301", "20150301.0", "04JUL2018", "4-Jul-2018", "July 4, 2018", "07/04/18", "7-4-99", "2018-07-04 00:00:00", "2018-07-04T08:30:00Z", "7/4/2018 12:00 AM", "Q3 2012", "1850", "15", "", "x", "12/2014", "2014-12", "18"]
dates = ["2015-07-04", "2015/7/4", "2015.07.04", "20150704", "20150704.0", "7/4/2015", "07-04-2015", "13/4/2015", "4/13/2015", "7/4/15", "7/4/75", "04JUL2015", "4 Jul 2015", "4-Jul-15", "July 4, 2015", "Jul 4 2015", "Sept. 4, 2015", "2015-07-04 13:45", "2015-07-04T13:45:10.5Z",
         "7/4/2015 1:45 PM", "42189", "42189.0", "2015-02-30", "31/02/2015", "99999", "", "x", "2015", "July 2015"]
orders = [["4/7/2015", "13/7/2015", "25/12/2014", "1/2/2015"], ["4/7/2015", "7/13/2015", "12/25/2014", "1/2/2015"], ["13/7/2015", "7/13/2015", "1/2/2015"], ["2015-01-02", "13/7/2015"]]
iso = lambda t: None if pd.isna(t) else str(t.date())
book = dict(codes=codes, years=[[t, None if np.isnan(s._year(t)) else int(s._year(t))] for t in years], dates=[[t, iso(s._day(t, False)), iso(s._day(t, True))] for t in dates],
            orders=[[o, [iso(t) for t in s._dates(pd.Series(o))[0]]] for o in orders])
(HERE / "odd.json").write_text(json.dumps(book, separators=(",", ":"), ensure_ascii=False))
print(len(codes), "columns of codes,", len(years), "years,", len(dates), "dates")

# The four files that stand alone read years and dates in the same way
for t in years:
    assert np.array_equal(s._year(t), indice_marginacion._anio(t), equal_nan=True), t
for t in dates:
    assert all(iso(s._day(t, first)) == iso(heat_exposure._day(t, first)) == iso(cold_exposure._day(t, first)) for first in (False, True)), t

# A table whose index repeats, as after pd.concat, gets the same numbers as one with a clean index, and keeps its index
index = [0, 1, 2, 0, 1, 2]
t = pd.DataFrame({"fips": [pick(of(2020, c), 1)[0] for c in ("08031", "48201", "06037", "08123", "01001", "09110")], "dx": ["2018-07-04", "2020-09-10", "2021-01-02", "2019-08-01", "2015-06-30", "2020-07-20"], "n": ["1,200", "<16", "5", "7", "9", "11"]})
county = t.assign(fips=["08031", "48201", "06037", "08123", "01001", "09110"])
example = ROOT / "heat-waves/tests/example"
heat = pd.DataFrame({"fips": ["08001", "08005", "08031", "08013", "08001", "08031"], "dx": ["2019-07-04", "2020-07-10", "2021-06-02", "2019-08-01", "2020-06-30", "2021-07-20"], "days": range(6)})
cold = pd.DataFrame({"fips": ["08001", "08005", "08031", "08013", "08001", "08031"], "dx": ["2019-01-04", "2020-01-10", "2021-02-02", "2019-12-01", "2020-11-30", "2021-01-20"], "days": range(6)})
mexico = pd.DataFrame({"clave": ["19039", "07078", "20067", "14039", "12028", "02004"], "dx": ["2019", "2012-01-03", "03/02/2016", "2021", "2010", "2014"]})
for what, table, add in (("smoke", t, lambda d: s.add_smoke(d, "fips", "dx", (1, 30), source=ROOT)), ("smoke by county", county, lambda d: s.add_smoke(d, "fips", "dx", (0, 2), source=ROOT)),
                         ("light", t, lambda d: light_at_night.add_light(d, "fips", "dx", 5, source=ROOT)), ("fine particles", t, lambda d: air_pollution.add_pm25(d, "fips", "dx", 5, source=ROOT)), ("pesticides", t, lambda d: pesticide_use.add_pesticides(d, "fips", "dx", ["Glyphosate", "Atrazine"], 5, source=ROOT)), ("drive times", t, lambda d: drive_times.add_drive_time(d, "fips", "dx", source=ROOT)), ("dialysis drive times", t, lambda d: dialysis_drive_times.add_dialysis_drive_time(d, "fips", "dx", source=ROOT)),
                         ("tracts", t, lambda d: tract_converter.add_tract(d, "fips", 2010, source=ROOT)), ("heat", heat, lambda d: heat_exposure.add_heat(d, "fips", "dx", before=30, source=example)),
                         ("cold", cold, lambda d: cold_exposure.add_cold(d, "fips", "dx", before=30, source=ROOT / "cold-waves/data")),
                         ("marginación", mexico, lambda d: indice_marginacion.agregar_marginacion(d, "clave", "dx", fuente=ROOT))):
    clean, odd = add(table), add(table.set_axis(index))
    assert list(odd.index) == index and len(odd) == 6, what
    pd.testing.assert_frame_equal(odd.reset_index(drop=True), clean)
    pd.testing.assert_frame_equal(clean[list(table)], table)
    note = next(c for c in clean if c.endswith(("_note", "_nota")) or c == "tract_share")
    assert (clean[note].eq("") if clean[note].dtype != float else clean[note].gt(0)).all(), (what, clean[note].tolist())
print("rows stay as they came")
