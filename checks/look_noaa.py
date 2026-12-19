import re, sys, os
sys.path.insert(0, "heat-waves/model")
from build import get, TEMP
import netCDF4, numpy as np
B = "https://noaa-nclimgrid-daily-pds.s3.amazonaws.com/"
for y in (1979, 2012, 2026):
    t = get(B + f"?list-type=2&prefix=access/grids/{y}/").decode()
    print(y, [(k.split('/')[-1], round(int(s) / 1e6, 1)) for k, s in zip(re.findall("<Key>(.*?)</Key>", t), re.findall("<Size>(\d+)</Size>", t))][:30])
for name in ("access/grids/2023/ncdd-202307-grd-scaled.nc",):
    p = TEMP / "g.nc"; p.write_bytes(get(B + name))
    f = netCDF4.Dataset(p); print({k: (v.shape, str(v.dtype), v.chunking() if v.ndim else None, getattr(v, 'units', ''), getattr(v, 'scale_factor', None), getattr(v, '_FillValue', None)) for k, v in f.variables.items()})
    print('lat', f['lat'][0], f['lat'][-1], 'lon', f['lon'][0], f['lon'][-1], 'time', f['time'][:3], f['time'].units)
    print({a: str(f.getncattr(a))[:300] for a in f.ncattrs()})
    m = ~np.ma.getmaskarray(f['tmax'][0]); la, lo = f['lat'][:], f['lon'][:]; r, c = np.nonzero(m); print('cells', m.sum(), 'southmost', la[r].min())
    for n, a, o in (("Key West", 24.5561, -81.7596), ("San Nicolas", 33.2557, -119.5036), ("Nantucket", 41.28, -70.08)):
        d = np.hypot(la[r] - a, (lo[c] - o) * np.cos(np.radians(a))); i = d.argmin(); print(n, round(float(d[i]) * 111, 1), 'km')
print(get(B + "access/grids/2026/ncdd-202607-version.txt").decode()[:500] if False else "")
