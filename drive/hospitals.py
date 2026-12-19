"""Where the hospitals with radiation therapy are: their addresses of every year, with the geocoder of the Census Bureau.
python drive/hospitals.py <folder with blocks-2020.npz> -> drive/addresses.csv.gz
Every hospital that ever had radiation therapy with its own staff (codes 1 and 3), in the 50 states and D.C."""
import re, sys
import numpy as np, pandas as pd
sys.path.insert(0, "drive")
from geocode import batch

names = ["year", "number", "name", "street", "city", "state", "zip", "subtype", "radiation", "active"]
d = pd.concat([pd.read_csv(f"look/{f}.csv.gz", dtype=str)[names] for f in ("hospitals-old", "hospitals")], ignore_index=True)
d = d[d.active == "True"].copy()
d["number"] = d.number.str.strip().str.zfill(6)
d["radiation"] = d.radiation.str.replace(".0", "", regex=False)
d["zip"] = d.zip.str.replace(".0", "", regex=False).str.strip().str.zfill(5).str[:5]
for c in ("street", "city", "state", "name"):
    d[c] = d[c].fillna("").str.upper().str.replace(r"\s+", " ", regex=True).str.strip()
d = d[~d.state.isin(["PR", "VI", "GU", "AS", "MP", "CN", "MX", ""])]
ever = set(d.number[d.radiation.isin(["1", "3"])])
d = d[d.number.isin(ever)]
print(f"{len(ever):,} hospitals ever had their own radiation therapy, {len(d):,} rows")
clean = lambda s: re.sub(r"\bP\.? ?O\.? ?(BOX|DRAWER)\b.*$|\bBOX \d+.*$|\b(SUITE|STE|FLOOR|ROOM|BLDG|MAIL STOP)\b.*$", "", s).strip(" ,-")
a = d[["street", "city", "state", "zip"]].drop_duplicates().reset_index(drop=True)
rows = [(i, clean(r.street), r.city, r.state, r.zip) for i, r in enumerate(a.itertuples())]
print(f"{len(rows):,} addresses", flush=True)
found = {}
for k in range(0, len(rows), 900):
    found |= batch(rows[k:k + 900])
    print(k, len(found), flush=True)
a["lat"] = [found[i][0] if i in found else np.nan for i in range(len(a))]
a["lon"] = [found[i][1] if i in found else np.nan for i in range(len(a))]
a["matched"] = [found[i][3] if i in found else "" for i in range(len(a))]
# The middle of the people of the ZIP code, to check the address and to stand in for it
b = np.load(sys.argv[1] + "/blocks-2020.npz", allow_pickle=True)
print({k: b[k].shape for k in b.files})
if "zip" in b.files:
    z = pd.DataFrame({"zip": b["zips"][b["zip"]] if "zips" in b.files else b["zip"], "w": b["people"], "lat": b["lat"], "lon": b["lon"]})
    z = z.assign(a=z.lat * z.w, o=z.lon * z.w).groupby("zip")[["a", "o", "w"]].sum()
    mid = pd.DataFrame({"zlat": z.a / z.w, "zlon": z.o / z.w})
    mid.index = [str(i).zfill(5) for i in mid.index]
    a = a.join(mid, on="zip")
d.merge(a, on=["street", "city", "state", "zip"], how="left").to_csv("drive/addresses.csv.gz", index=False)
print(a[["lat", "zlat"]].notna().mean().to_dict() if "zlat" in a else a.lat.notna().mean())
