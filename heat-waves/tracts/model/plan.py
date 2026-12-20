"""Says which summers the job on GitHub has to work out, as years=["2024", "2025"] for its next step.

    python plan.py 2019             the newest summer that is there already: looks whether NASA has newer ones
    python plan.py 2019 2020-2025   these years, whatever is there
"""
import json
import os
import sys
from datetime import date

from daymet import Nasa


def newer(last):
    """The summers after `last` that NASA has. It puts a year online in the first months of the next one."""
    if not os.environ.get("EARTHDATA_TOKEN", "").strip():
        print("::notice::No new summers: the secret EARTHDATA_TOKEN is missing", file=sys.stderr)
        return []
    found, nasa = [], Nasa()
    for year in range(last + 1, date.today().year):
        try:
            for variable in ("tmax", "tmin"):
                nasa.address(nasa.base.format(variable, year))
        except RuntimeError as problem:
            print(f"::notice::No summer of {year}: {problem}", file=sys.stderr)
            break
        found.append(year)
    return found


if __name__ == "__main__":
    last, wanted = int(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else ""
    a, _, b = wanted.partition("-")
    print("years=" + json.dumps([str(y) for y in (range(int(a), int(b or a) + 1) if wanted else newer(last))]))
