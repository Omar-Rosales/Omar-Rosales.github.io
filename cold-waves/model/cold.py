"""What a winter and a cold wave are. build.py, finish.py and check.py share this."""
from datetime import date, timedelta

import numpy as np

FIRST = (11, 1)     # a winter starts on November 1
LAST = (3, 31)      # and ends on March 31 of the year that gives it its number
# The marks that each winter day carries. A cold day or night is among the coldest 5% or 10% for that county.
COLD, NIGHT, FROST, ICE, ZERO = {5: 1, 10: 2}, {5: 4, 10: 8}, 16, 32, 64


def first_day(winter):
    return date(winter - 1, *FIRST)


def length(winter):
    """151 days, or 152 with a February 29"""
    return (date(winter, *LAST) - first_day(winter)).days + 1


def winter_of(day):
    """The winter that a day belongs to, or the one that ended before it"""
    return day.year + 1 if day.month >= FIRST[0] else day.year


def name(winter):
    return f"{winter - 1}-{winter % 100:02d}"


def days_of(winter, n=None):
    return [first_day(winter) + timedelta(i) for i in range(length(winter) if n is None else n)]


def runs(cold):
    """The runs of cold days, as three lists: the place of each run, its first day and its length. cold: days x places"""
    edges = np.diff(np.pad(cold.T.astype("i1"), ((0, 0), (1, 1))), axis=1)
    place, first = np.nonzero(edges == 1)
    _, after = np.nonzero(edges == -1)
    return place, first, after - first


def cold_waves(cold, shortest=2):
    """Cold waves are runs of at least `shortest` cold days.

    Gives the number of cold waves, the days in them and the longest one for every place.
    """
    place, _, long = runs(cold)
    keep = long >= shortest
    place, long, n = place[keep], long[keep], cold.shape[1]
    longest = np.zeros(n, int)
    np.maximum.at(longest, place, long)
    return np.bincount(place, minlength=n), np.bincount(place, long, n).astype(int), longest
