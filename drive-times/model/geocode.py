"""Finds the coordinates of addresses with the geocoder of the Census Bureau: python geocode.py <in.csv> <out.csv>
The file needs the columns street, city, state and zip. What the geocoder does not find gets the middle of its ZIP code later."""
import csv, io, sys, time
import pandas as pd, requests
URL = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch"
def batch(rows):
    f = io.StringIO(); w = csv.writer(f); [w.writerow(r) for r in rows]
    for k in range(6):
        try:
            a = requests.post(URL, files={"addressFile": ("a.csv", f.getvalue(), "text/csv")}, data={"benchmark": "Public_AR_Current"}, timeout=900)
            a.raise_for_status(); out = {}
            for r in csv.reader(io.StringIO(a.text)):
                if len(r) > 5 and r[2] == "Match": lon, lat = r[5].split(","); out[int(r[0])] = (float(lat), float(lon), r[3], r[4])
            return out
        except Exception as e: print("again", type(e).__name__, str(e)[:120], flush=True); time.sleep(20 * (k + 1))
    return {}
if __name__ == "__main__":
    d = pd.read_csv(sys.argv[1], dtype=str).fillna(""); found = {}
    rows = [(i, r.street, r.city, r.state, r.zip[:5]) for i, r in enumerate(d.itertuples())]
    for k in range(0, len(rows), 900): found |= batch(rows[k:k + 900]); print(k, len(found), flush=True)
    for j, c in enumerate(("lat", "lon", "match", "matched")): d[c] = [found[i][j] if i in found else "" for i in range(len(d))]
    d.to_csv(sys.argv[2], index=False); print(f"{len(found)} of {len(d)} found"); print(d.loc[d.lat == "", [c for c in ("name", "street", "city", "state") if c in d]].head(60).to_string())
