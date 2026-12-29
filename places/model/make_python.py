"""Puts the code that all Python versions share into each of them, so that people only need to save one file."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TOOLS = {"heat-waves/tracts/heat_by_tract.py": "heat-waves/tracts/model/tool.py", "smoke-days/smoke_days.py": "smoke-days/model/tool.py", "light-at-night/light_at_night.py": "light-at-night/model/tool.py", "air-pollution/air_pollution.py": "air-pollution/model/tool.py", "pesticide-use/pesticide_use.py": "pesticide-use/model/tool.py", "tract-converter/tract_converter.py": "tract-converter/model/tool.py", "drive-times/drive_times.py": "drive-times/model/tool.py", "dialysis-drive-times/dialysis_drive_times.py": "dialysis-drive-times/model/tool.py"}

core = (ROOT / "places/core.py").read_text()
for target, tool in TOOLS.items():
    if (ROOT / tool).exists():
        before, after = (ROOT / tool).read_text().split("# ---- core ----\n")
        (ROOT / target).write_text(before + core + "\n\n" + after)
        print(target)
