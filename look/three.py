# Two centers that the Census geocoder does not know by their postal address: other spellings, then OpenStreetMap
import csv, io, json, time, requests
URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress"
for a in ("875 Blake Wilbur Dr, Palo Alto, CA 94304", "300 Pasteur Dr, Palo Alto, CA 94304", "300 Pasteur Dr, Stanford, CA 94305", "1 Medical Center Dr, Lebanon, NH 03756", "1 Medical Center Dr, Hanover, NH 03755", "One Medical Center Drive, Lebanon, NH 03766"):
    r = requests.get(URL, params={"address": a, "benchmark": "Public_AR_Current", "format": "json"}, timeout=120); print(a, [(m["matchedAddress"], m["coordinates"]) for m in r.json()["result"]["addressMatches"]], flush=True)
for q in ("Stanford Cancer Center, Blake Wilbur Drive, Palo Alto", "Stanford Hospital, Pasteur Drive, Palo Alto", "Dartmouth Hitchcock Medical Center, Lebanon, New Hampshire", "Norris Cotton Cancer Center, Lebanon, New Hampshire"):
    r = requests.get("https://nominatim.openstreetmap.org/search", params={"q": q, "format": "jsonv2", "limit": 3}, headers={"User-Agent": "omar-rosales.github.io drive times to cancer care"}, timeout=60); print(q, r.status_code, [(m["display_name"][:90], m["lat"], m["lon"], m.get("type")) for m in r.json()] if r.ok else r.text[:200], flush=True); time.sleep(2)
