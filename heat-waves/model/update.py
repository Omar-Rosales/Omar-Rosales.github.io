"""Renews the summers that can still change. The job on GitHub runs this every week.

NOAA's numbers take their final form about two months after the fact, so the last year is renewed for a while too.

    python update.py
"""
from datetime import date, timedelta

from build import one_year
from finish import renew

if __name__ == "__main__":
    # The first days of January are not worth a new year yet
    today = date.today() - timedelta(days=9)
    for year in range((today - timedelta(days=70)).year, today.year + 1):
        print(one_year(year), flush=True)
        renew(year, closed=year < today.year)
