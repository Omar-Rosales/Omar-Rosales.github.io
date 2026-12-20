"""Reads the summers of Daymet, the 1 km grid of daily temperatures (Version 4 R1), without getting whole files.

Two places have it. Microsoft's Planetary Computer keeps an open copy of 1980 to 2020. NASA has every year, and asks for
a free Earthdata login: its token has to be in the environment variable EARTHDATA_TOKEN. When Version 4 R1 came out in
2022, only 2020 and 2021 changed, so the open copy is good for 1980 to 2019.

Daymet's days go from midnight to midnight, local time. It has 365 days in every year: a leap year has no December 31.
"""
import json
import os
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import numpy as np

SUMMER = 153                                             # May 1 to September 30
ROWS, COLS, TOP, LEFT = 8075, 7814, 4984000.0, -4560250.0   # the grid: 1 km squares, and the middle of the first one
PROJECTION = "+proj=lcc +lat_1=25 +lat_2=60 +lat_0=42.5 +lon_0=-100 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs"
COPY = "https://daymeteuwest.blob.core.windows.net/daymet-zarr/daily/na.zarr/"
COPY_KEY = "https://planetarycomputer.microsoft.com/api/sas/v1/token/daymet-daily-na"
DAYS, HIGH, WIDE = 365, 284, 584                         # the size of its pieces
AGENT = {"User-Agent": "omar-rosales.github.io heat tool"}


def may_first(year):
    """The place of May 1 in Daymet's year, counted from zero"""
    return (date(year, 5, 1) - date(year, 1, 1)).days


def fetch(address, first=None, last=None, head=(), tries=6):
    """The bytes of a web address, or only those from first to last"""
    more = {} if first is None else {"Range": f"bytes={first}-{last}"}
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(address, headers={**AGENT, **more, **dict(head)}), timeout=180) as answer:
                raw = answer.read()
            if first is None or len(raw) == last - first + 1 or answer.headers.get("Content-Range", "").endswith(f"/{first + len(raw)}"):
                return raw
            problem = f"{len(raw)} bytes instead of {last - first + 1}"
        except urllib.error.HTTPError as error:
            if error.code in (401, 403, 404) and k > 1:
                raise RuntimeError(f"{address.split('?')[0]}: {error.code}") from None
            problem = error.code
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as error:
            problem = type(error).__name__
        time.sleep(3 * 2**k)
    raise RuntimeError(f"{address.split('?')[0]}: {problem}")


class OpenCopy:
    """The copy on the Planetary Computer. It is cut into pieces of a year by 284 by 584 squares, each packed by Blosc in
    blocks that can be read one by one. The blocks of a piece follow the days, so a summer is a part of it."""
    def __init__(self):
        self.lock, self.until = threading.Lock(), 0

    def address(self, variable, year, i, j):
        with self.lock:                                  # a key that anyone gets, for some hours
            if time.time() > self.until:
                self.key, self.until = json.loads(fetch(COPY_KEY))["token"], time.time() + 1800
        return f"{COPY}{variable}/{year - 1980}.{i}.{j}?{self.key}"

    def piece(self, variable, year, i, j, first, n):
        """n days from the day `first` on, as days x 284 x 584 in °C"""
        from numcodecs import blosc
        address, day = self.address(variable, year, i, j), HIGH * WIDE * 4
        head = fetch(address, 0, 65535)
        _, _, flags, _ = head[:4]
        whole, block, packed = np.frombuffer(head, "<u4", 3, 4).astype(int)
        assert whole == DAYS * day and not flags & 2, (whole, flags)
        count = -(-whole // block)
        starts = np.frombuffer(head, "<i4", count, 16).astype(int)
        a, b = first * day // block, -(-(first + n) * day // block)
        ends = np.r_[np.sort(starts), packed][np.searchsorted(np.sort(starts), starts) + 1]
        low, top = starts[a:b].min(), ends[a:b].max()
        raw = fetch(address, low, top - 1)
        size = min(b * block, whole) - a * block
        mine = np.array([size, block, 16 + 4 * (b - a) + len(raw)], "<u4").tobytes()
        frame = head[:4] + mine + (starts[a:b] - low + 16 + 4 * (b - a)).astype("<i4").tobytes() + raw
        values = np.frombuffer(blosc.decompress(frame), "<f4")
        begin = (first * day - a * block) // 4
        return values[begin:begin + n * HIGH * WIDE].reshape(n, HIGH, WIDE)

    def squares(self, variable, year, row, col, first=None, n=SUMMER, threads=8):
        """The days of the squares at these rows and columns, days x squares in hundredths of °C. -32768 where there is none."""
        first = may_first(year) if first is None else first
        out = np.full((n, len(row)), -32768, "i2")
        tile = row // HIGH * 100 + col // WIDE
        order = np.argsort(tile, kind="stable")
        groups = np.split(order, np.flatnonzero(np.diff(tile[order])) + 1)

        def one(k):
            i, j = divmod(int(tile[k[0]]), 100)
            v = self.piece(variable, year, i, j, first, n)[:, row[k] % HIGH, col[k] % WIDE]
            out[:, k] = np.where(np.isfinite(v), np.rint(v * 100), -32768)
        with ThreadPoolExecutor(threads) as pool:
            list(pool.map(one, groups))
        return out
