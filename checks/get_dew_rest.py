"""Summer dew points of the other airports since 2005, to find out where and when the moisture data drifts.
A state that does not answer is tried again at the end, and whatever came in is saved."""
import io, sys, time
sys.path.insert(0, "heat-waves/model")
import pandas as pd
from build import WORK, get
a = pd.read_csv(WORK / "airports.csv")
have = set(pd.read_csv(WORK / "airport_dew.csv.gz").station)
a = a[~a.station.isin(have)]
out, todo = [], list(a.groupby("state"))
for turn in range(4):
    missing = []
    for state, g in todo:
        names = "".join(f"&stations={s}" for s in g.station)
        try:
            t = get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?sts=2005-05-01&ets=2026-09-30&network={state}_ASOS{names}&var=max_temp_f&var=min_temp_f&var=max_dewpoint_f&var=min_dewpoint_f&var=min_rh&var=max_feel&format=csv", 2)
        except RuntimeError as problem:
            print("later:", state, str(problem)[-60:], flush=True)
            missing.append((state, g)); time.sleep(30); continue
        d = pd.read_csv(io.BytesIO(t), na_values=["None", "M"])
        out.append(d[d.day.str[5:7].between("05", "09")].drop(columns="network"))
        pd.concat(out).to_csv(WORK / "airport_dew_rest.csv.gz", index=False)
        time.sleep(6)
    todo = missing
    if not todo:
        break
d = pd.concat(out)
print(d.station.nunique(), "airports", len(d), "days; without an answer:", [s for s, _ in todo])
