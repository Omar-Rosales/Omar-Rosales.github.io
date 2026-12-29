"""Renews the winters that can still change. The job on GitHub runs this every week.

NOAA's numbers take their final form about two months after the fact, so a winter is renewed for a while after its end.

    python update.py
"""
from datetime import date, timedelta

from build import one_winter
from cold import winter_of
from finish import renew

if __name__ == "__main__":
    today = date.today()
    for winter in sorted({winter_of(today - timedelta(days=75)), winter_of(today)}):
        line = one_winter(winter)
        print(line, flush=True)
        if "nothing yet" not in line:
            renew(winter)
