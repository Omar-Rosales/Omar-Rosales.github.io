"""Summer dew points of the other airports, to find out where and when the moisture data drifts"""
import io, sys, time
sys.path.insert(0, "heat-waves/model")
import pandas as pd
from build import WORK, get
a = pd.read_csv(WORK / "airports.csv")
have = set(pd.read_csv(WORK / "airport_dew.csv.gz").station)
a = a[~a.station.isin(have)]
out = []
for state, g in a.groupby("state"):
    names = "".join(f"&stations={s}" for s in g.station)
    for first, last in ((1979, 1994), (1995, 2010), (2011, 2026)):
        t = get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?sts={first}-05-01&ets={last}-09-30&network={state}_ASOS{names}&var=max_temp_f&var=min_temp_f&var=max_dewpoint_f&var=min_dewpoint_f&var=min_rh&var=max_feel&format=csv")
        d = pd.read_csv(io.BytesIO(t), na_values=["None", "M"])
        out.append(d[d.day.str[5:7].between("05", "09")].drop(columns="network"))
        time.sleep(6)
    print(state, len(g), sum(map(len, out)), flush=True)
d = pd.concat(out)
d.to_csv(WORK / "airport_dew_rest.csv.gz", index=False)
print(d.station.nunique(), "airports", len(d), "days")
