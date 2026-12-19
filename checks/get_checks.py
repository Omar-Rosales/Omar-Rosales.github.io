"""Data for the checks: airport weather stations and NOAA's own county temperatures. Used once, on the side branch."""
import io, json, sys, time
from concurrent.futures import ThreadPoolExecutor
import netCDF4, numpy as np, pandas as pd
sys.path.insert(0, "heat-waves/model")
from build import WORK, get, grid_file, nearest_cell, make_counties

STATES = "AL AZ AR CA CO CT DE FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split()

def airports():
    rows = []
    for s in STATES:
        for f in json.loads(get(f"https://mesonet.agron.iastate.edu/geojson/network/{s}_ASOS.geojson"))["features"]:
            p = f["properties"]
            if p["online"] and p.get("archive_begin") and p["archive_begin"] < "1973-01-02":
                rows.append(dict(station=p["sid"], name=p["sname"], state=s, elevation=p["elevation"], since=p["archive_begin"], lon=f["geometry"]["coordinates"][0], lat=f["geometry"]["coordinates"][1]))
    a = pd.DataFrame(rows).sort_values(["state", "since", "station"])
    keep = []
    for s, g in a.groupby("state"):        # up to 4 in a state, at least 60 km apart
        picked = []
        for r in g.itertuples():
            if all(np.hypot((r.lat - q.lat) * 111, (r.lon - q.lon) * 111 * np.cos(np.radians(r.lat))) > 60 for q in picked) and len(picked) < 4:
                picked.append(r)
        keep += [q.Index for q in picked]
    a = a.loc[keep].reset_index(drop=True)
    path = grid_file("tmmx", 2024)
    with netCDF4.Dataset(path) as f:
        a["row"], a["col"] = nearest_cell(a.lat.values, a.lon.values, ~np.ma.getmaskarray(f["air_temperature"][0]), f["lat"][:].data, f["lon"][:].data)
    path.unlink()
    print("Outside the grid:", a.station[a.row < 0].tolist()); a = a[a.row >= 0].reset_index(drop=True)
    a.to_csv(WORK / "airports.csv", index=False)
    print(len(a), "airports of", len(rows))

def airport_days():
    a = pd.read_csv(WORK / "airports.csv")
    def days(s):
        ids = "".join(f"&stations={k}" for k in a.station[a.state == s])
        t = get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?sts=2016-05-01&ets=2025-09-30&network={s}_ASOS{ids}&var=max_temp_f&var=min_temp_f&var=min_rh&var=max_feel&format=csv")
        return pd.read_csv(io.BytesIO(t), na_values=["None", "M"])
    tables = []
    for s in a.state.unique():       # one at a time and slowly, because their server asks for that
        tables.append(days(s)); time.sleep(6)
    d = pd.concat(tables)
    d = d[d.day.str[5:7].between("05", "09")]
    d.drop(columns="network").to_csv(WORK / "airport_days.csv.gz", index=False)
    print(len(d), "summer days at airports")

def noaa():
    def month(job):
        y, m, v = job
        t = get(f"https://noaa-nclimgrid-daily-pds.s3.amazonaws.com/access/averages/{y}/{v}-{y}{m:02d}-cty-scaled.csv")
        return pd.read_csv(io.BytesIO(t), header=None, dtype={0: str, 1: str, 2: str})
    codes = None
    for v in ("tmax", "tmin"):
        jobs = [(y, m, v) for y in range(1979, 2027) for m in range(5, 10)]
        with ThreadPoolExecutor(8) as pool:
            tables = list(pool.map(month, jobs))
        if v == "tmax": print(tables[0].iloc[:2].to_string()); print(tables[-1].shape)
        out = []
        for (y, m, _), t in zip(jobs, tables):
            t = t.set_index(1); codes = t.index if codes is None else codes
            if list(t.index) != list(codes): t = t.reindex(codes)
            out.append(t.iloc[:, -31:].iloc[:, :pd.Period(f"{y}-{m:02d}").days_in_month].values.T.astype("f8"))
        np.savez_compressed(WORK / f"noaa_{v}.npz", values=np.rint(np.concatenate(out) * 100).astype("i2"), codes=np.array(codes, str), names=np.array(tables[-1].set_index(1)[2].reindex(codes), str))
        print("NOAA", v, len(out), "months")

WORK.mkdir(parents=True, exist_ok=True)
if not (WORK / "airports.csv").exists():
    airports()
if len(sys.argv) > 1:
    airport_days(); noaa()
