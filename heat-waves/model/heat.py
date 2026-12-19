"""Heat index, limits and heat waves.

Every function takes numpy arrays with one row per day and one column per place.
"""
import numpy as np


def heat_index(temperature, humidity):
    """Heat index in °F from the air temperature in °F and the relative humidity in percent.

    These are the steps of the National Weather Service: an average of the temperature and a simple formula first,
    then Rothfusz's equation when that reaches 80 °F, with its corrections for very dry and very humid air.
    At 40 °F and below it is the temperature, as in the weathermetrics package that heat studies often use.
    https://www.wpc.ncep.noaa.gov/html/heatindex_equation.shtml
    """
    t, r = np.broadcast_arrays(np.asarray(temperature, "f8"), np.clip(humidity, 0, 100))
    out = (t + 61 + 1.2 * (t - 68) + 0.094 * r) / 2
    hot = out >= 80
    a, b = t[hot], r[hot]
    full = (-42.379 + 2.04901523 * a + 10.14333127 * b - 0.22475541 * a * b - 6.83783e-3 * a**2
            - 5.481717e-2 * b**2 + 1.22874e-3 * a**2 * b + 8.5282e-4 * a * b**2 - 1.99e-6 * a**2 * b**2)
    dry = (b < 13) & (a >= 80) & (a <= 112)
    full[dry] -= (13 - b[dry]) / 4 * np.sqrt((17 - abs(a[dry] - 95)) / 17)
    wet = (b > 85) & (a >= 80) & (a <= 87)
    full[wet] += (b[wet] - 85) / 10 * (87 - a[wet]) / 5
    out[hot] = full
    return np.where(t <= 40, t, out)


def runs(hot):
    """The runs of hot days, as three lists: the place of each run, its first day and its length"""
    edges = np.diff(np.pad(hot.T.astype("i1"), ((0, 0), (1, 1))), axis=1)
    place, first = np.nonzero(edges == 1)
    _, after = np.nonzero(edges == -1)
    return place, first, after - first


def heat_waves(hot, shortest=2):
    """Heat waves are runs of at least `shortest` hot days.

    Gives the number of heat waves, the days in them and the longest one for every place.
    """
    place, _, length = runs(hot)
    keep = length >= shortest
    place, length, n = place[keep], length[keep], hot.shape[1]
    longest = np.zeros(n, int)
    np.maximum.at(longest, place, length)
    return np.bincount(place, minlength=n), np.bincount(place, length, n).astype(int), longest


def wave_days(hot, shortest=2):
    """True for every day that belongs to a heat wave"""
    place, first, length = runs(hot)
    keep = length >= shortest
    step = np.zeros((hot.shape[0] + 1, hot.shape[1]), "i1")
    step[first[keep], place[keep]] += 1
    step[(first + length)[keep], place[keep]] -= 1
    return step.cumsum(0)[:-1].astype(bool)
