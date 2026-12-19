import subprocess, sys
print(subprocess.run([sys.executable, "drive/geocode.py", "drive/centers.csv", "drive/centers-found.csv"], capture_output=True, text=True).stdout)
# again
