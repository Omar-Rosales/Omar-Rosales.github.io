"""Is a summer that is read out of the middle of a piece the same as one from the whole piece, and how fast is it?"""
import sys, time
import numpy as np
sys.path.insert(0, "heat-waves/tracts/model")
import daymet as d
from numcodecs import blosc
c = d.OpenCopy()
for i, j, year in ((22, 8, 2012), (17, 7, 2011)):
    t = time.time(); raw = d.fetch(c.address("tmax", year, i, j)); whole = np.frombuffer(blosc.decompress(raw), "<f4").reshape(365, 284, 584); t1 = time.time()
    part = c.piece("tmax", year, i, j, d.may_first(year), 153); t2 = time.time()
    print(i, j, year, "same:", np.array_equal(whole[d.may_first(year):][:153], part, equal_nan=True), f"whole {len(raw) / 1e6:.0f} MB {t1 - t:.1f} s, summer {t2 - t1:.1f} s", "blocks", int(np.frombuffer(raw, '<u4', 1, 8)[0]))
    t = time.time(); one = c.piece("tmax", year, i, j, 182, 1); print("one day", one.shape, np.nanmin(one), np.nanmax(one), f"{time.time() - t:.1f} s")
