import subprocess, sys
print(subprocess.run([sys.executable, "drive/geocode.py", "drive/centers.csv", "drive/centers-found.csv"], capture_output=True, text=True).stdout)
import pandas as pd; d = pd.read_csv("drive/centers-found.csv", dtype=str); print(d[["name", "street", "city", "matched", "lat", "lon"]].to_string())
