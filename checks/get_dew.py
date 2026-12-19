"""Summer dew points at one long-running airport in each state, 1979 to 2026, to see whether the moisture data jumps"""
import io, sys, time
sys.path.insert(0, "heat-waves/model")
import pandas as pd
from build import WORK, get
a = pd.read_csv(WORK / "airports.csv").sort_values("since").drop_duplicates("state")
out = []
for r in a.itertuples():
    t = get(f"https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?sts=1979-05-01&ets=2026-09-30&network={r.state}_ASOS&stations={r.station}&var=max_temp_f&var=min_temp_f&var=max_dewpoint_f&var=min_dewpoint_f&var=min_rh&var=max_feel&format=csv")
    out.append(pd.read_csv(io.BytesIO(t), na_values=["None", "M"])); time.sleep(6)
d = pd.concat(out); d = d[d.day.str[5:7].between("05", "09")].drop(columns="network")
d.to_csv(WORK / "airport_dew.csv.gz", index=False); print(len(a), "airports", len(d), "days")
