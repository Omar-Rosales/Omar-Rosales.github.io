"""Reads the summers of Daymet, the 1 km grid of daily temperatures (Version 4 R1), without getting whole files.

Two places have it. Microsoft's Planetary Computer keeps an open copy of 1980 to 2020. NASA has every year, and asks for
a free Earthdata login: its token has to be in the environment variable EARTHDATA_TOKEN. When Version 4 R1 came out in
2022, only 2020 and 2021 changed, so the open copy is good for 1980 to 2019.

Daymet's days go from midnight to midnight, local time. It has 365 days in every year: a leap year has no December 31.
"""
import io
import json
import os
import threading
import time
import urllib.error
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from urllib.parse import urlsplit

import numpy as np

SUMMER = 153                                             # May 1 to September 30
ROWS, COLS, TOP, LEFT = 8075, 7814, 4984000.0, -4560250.0   # the grid: 1 km squares, and the middle of the first one
PROJECTION = "+proj=lcc +lat_1=25 +lat_2=60 +lat_0=42.5 +lon_0=-100 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs"
COPY = "https://daymeteuwest.blob.core.windows.net/daymet-zarr/daily/na.zarr/"
COPY_KEY = "https://planetarycomputer.microsoft.com/api/sas/v1/token/daymet-daily-na"
DAYS, HIGH, WIDE = 365, 284, 584                         # the size of its pieces
NASA = "https://data.ornldaac.earthdata.nasa.gov/protected/daymet/Daymet_Daily_V4R1/data/daymet_v4_daily_na_{}_{}.nc"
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


class Remote(io.RawIOBase):
    """A file on the web that can be read like one on the disk, half a megabyte at a time. ask(first, last) gives its bytes."""
    STEP = 1 << 19

    def __init__(self, ask, size):
        self.ask, self.size, self.at, self.kept = ask, size, 0, {}

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, offset, whence=0):
        self.at = offset + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, target):
        out, n = memoryview(target).cast("B"), 0
        while n < len(out) and self.at < self.size:
            k = self.at // self.STEP
            if k not in self.kept:
                self.kept[k] = self.ask(k * self.STEP, min((k + 1) * self.STEP, self.size) - 1)
            part = self.kept[k][self.at % self.STEP:][:len(out) - n]
            out[n:n + len(part)] = part
            n, self.at = n + len(part), self.at + len(part)
        return n


class Nasa:
    """NASA's own files: one for each variable and year, for all of North America, cut into pieces of some days by some
    squares. Only the pieces with the squares and the summer are read, about a seventh of a file."""
    def __init__(self, base=NASA, token=None):
        self.base, self.token, self.lock, self.signed = base, token or os.environ.get("EARTHDATA_TOKEN", "").strip(), threading.Lock(), {}

    def address(self, file, old=None):
        """The address that NASA gives to people who are signed in. It works for about an hour. The token goes to NASA and to nobody else."""
        with self.lock:
            if file in self.signed and self.signed[file] != old:
                return self.signed[file]
            if not self.token:
                raise RuntimeError("EARTHDATA_TOKEN is missing. Daymet after 2019 needs the token of a free Earthdata login.")

            class Stay(urllib.request.HTTPRedirectHandler):
                def redirect_request(self, *more):
                    return None
            for k in range(6):
                try:
                    with urllib.request.build_opener(Stay).open(urllib.request.Request(file, headers={**AGENT, "Authorization": f"Bearer {self.token}", "Range": "bytes=0-0"}), timeout=120):
                        raise RuntimeError("NASA did not send a signed address")
                except urllib.error.HTTPError as answer:
                    to = answer.headers.get("Location", "")
                    if answer.code in (301, 302, 303, 307) and to and urlsplit(to).hostname != "urs.earthdata.nasa.gov":
                        self.signed[file] = to
                        return to
                    if answer.code in (301, 302, 303, 307):
                        raise RuntimeError("NASA asks to sign in again: the token is not valid any more, or the account has not allowed ORNL DAAC yet") from None
                    if answer.code in (401, 403, 404):
                        raise RuntimeError(f"NASA answered {answer.code} for {file.rsplit('/', 1)[-1]}") from None
                except (urllib.error.URLError, TimeoutError, ConnectionError):
                    pass
                time.sleep(5 * 2**k)
            raise RuntimeError("NASA's server does not answer")

    def bytes(self, file, first, last):
        address = self.address(file)
        for _ in range(2):
            try:
                return fetch(address, first, last)
            except RuntimeError:                         # an address that ran out
                address = self.address(file, address)
        return fetch(address, first, last)

    def size(self, file):
        with urllib.request.urlopen(urllib.request.Request(self.address(file), headers={**AGENT, "Range": "bytes=0-0"}), timeout=120) as answer:
            return int(answer.headers["Content-Range"].rsplit("/", 1)[1])

    def squares(self, variable, year, row, col, first=None, n=SUMMER, threads=12):
        """The same as in OpenCopy"""
        import h5py
        first, file = may_first(year) if first is None else first, self.base.format(variable, year)
        out = np.full((n, len(row)), -32768, "i2")
        with h5py.File(Remote(lambda a, b: self.bytes(file, a, b), self.size(file)), "r") as f:
            v, x, y, when = f[variable], f["x"][:], f["y"][:], f["yearday"][:].astype(int)
            assert v.shape == (DAYS, ROWS, COLS) and abs(x[0] - LEFT) < 1 and abs(y[0] - TOP) < 1 and (when == np.arange(1, DAYS + 1)).all(), (v.shape, x[0], y[0], when[[0, -1]])
            deep, high, wide = v.chunks                  # 10 days by 300 by 300 squares in 2020
            steps = [v.id.get_create_plist().get_filter(k)[0] for k in range(v.id.get_create_plist().get_nfilters())]
            assert v.dtype == np.dtype("<f4") and set(steps) <= {1, 2}, (v.chunks, v.dtype, steps)
            none, tile = float(v.fillvalue), row // high * 1000 + col // wide
            order = np.argsort(tile, kind="stable")
            groups = np.split(order, np.flatnonzero(np.diff(tile[order])) + 1)
            jobs = []
            for start in range(first // deep * deep, first + n, deep):
                for k in groups:
                    i, j = divmod(int(tile[k[0]]), 1000)
                    at = v.id.get_chunk_info_by_coord((start, i * high, j * wide))
                    assert at.filter_mask == 0 and at.size
                    jobs.append((start, k, at.byte_offset, at.size))

        def one(job):
            start, k, place, size = job
            raw = self.bytes(file, place, place + size - 1)
            for step in reversed(steps):
                raw = zlib.decompress(raw) if step == 1 else np.frombuffer(raw, "u1").reshape(4, -1).T.tobytes()
            a, b = max(start, first), min(start + deep, first + n)                     # the days of the piece that are wanted
            t = np.frombuffer(raw, "<f4").reshape(deep, high, wide)[a - start:b - start, row[k] % high, col[k] % wide]
            out[a - first:b - first, k] = np.where(np.isfinite(t) & (t != none) & (t > -200), np.rint(t * 100), -32768)
        with ThreadPoolExecutor(threads) as pool:
            list(pool.map(one, jobs))
        return out


def source(year):
    """The place to read a year from"""
    return OpenCopy() if year <= 2019 else Nasa()
