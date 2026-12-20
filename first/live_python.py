"""Uses the Python version as the page tells people to: saves the file from GitHub and adds heat to a list"""
import tempfile, time, urllib.request, sys
from pathlib import Path
import pandas as pd
d = Path(tempfile.mkdtemp()); urllib.request.urlretrieve("https://raw.githubusercontent.com/Omar-Rosales/omar-rosales.github.io/main/heat-waves/tracts/heat_by_tract.py", d / "heat_by_tract.py"); sys.path.insert(0, str(d))
from heat_by_tract import add_heat, daily_heat
births = pd.DataFrame({"tract": ["08059009834", "08031004404", "48201310200", "06037207400", "04013107500", "80045"], "conception": ["2011-10-02", "2011-09-01", "2010-12-11", "2017-11-30", "2016-10-15", "2012-01-01"], "birth": ["2012-07-01", "2012-05-28", "2011-09-05", "2018-08-22", "2017-07-09", "2012-09-09"]})
t = time.time()
print(add_heat(births[:5], place="tract", start="conception", end="birth").drop(columns=["conception", "birth"]).to_string())
print(add_heat(births[:5], place="tract", start="conception", end="birth", rule="summer").drop(columns=["conception", "birth"]).to_string())
days = daily_heat(["08059009834", "08031004404"], 2010, 2012); print(len(days)); print(days.sort_values("heat_index").tail(3).to_string()); print(f"{time.time() - t:.0f} s")
try: daily_heat(["08059009834"], 2022, 2024)
except ValueError as e: print("2022 to 2024:", e)
