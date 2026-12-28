"""First look at the public files for the air pollution finder: where they are, how large, and what is inside.

    python look.py

Nothing but a short listing is saved. The answers are in the log of the job.
"""
import gzip
import io
import re
import time
import urllib.parse
import urllib.request
import zipfile
import zlib

AGENT = {"User-Agent": "omar-rosales.github.io research tools (https://omar-rosales.github.io)"}


def get(url, n=None, timeout=180, more=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers={**AGENT, **(more or {})}), timeout=timeout) as a:
        return a.status, a.headers, (a.read(n) if n else a.read())


def listing(bucket, region, prefix="", delimiter="/"):
    """Folders and files of a public bucket under a prefix"""
    folders, files, token = [], [], None
    while True:
        q = {"list-type": "2", "prefix": prefix, "max-keys": "1000"}
        if delimiter:
            q["delimiter"] = delimiter
        if token:
            q["continuation-token"] = token
        _, _, body = get(f"https://s3.{region}.amazonaws.com/{bucket}/?{urllib.parse.urlencode(q)}")
        text = body.decode("utf-8", "replace")
        folders += re.findall(r"<CommonPrefixes><Prefix>(.*?)</Prefix>", text)
        files += [(k, int(s)) for k, s in re.findall(r"<Contents><Key>(.*?)</Key>.*?<Size>(\d+)</Size>", text)]
        token = (re.search(r"<NextContinuationToken>(.*?)</NextContinuationToken>", text) or [None, None])[1]
        if not token or len(files) > 20000:
            return folders, files


def walk(bucket, region, prefix="", depth=0, most=4, out=None):
    try:
        folders, files = listing(bucket, region, prefix)
    except Exception as p:
        print(f"{'  ' * depth}{bucket}/{prefix}: {type(p).__name__} {str(p)[:160]}")
        return
    total = sum(s for _, s in files)
    print(f"{'  ' * depth}{bucket}/{prefix}: {len(folders)} folders, {len(files)} files, {total / 1e9:.2f} GB", flush=True)
    for k, s in files[:6] + (files[-3:] if len(files) > 9 else files[6:9]):
        print(f"{'  ' * depth}   {k}  {s / 1e6:,.1f} MB")
    if out is not None:
        out += [f"{bucket}\t{region}\t{k}\t{s}" for k, s in files]
    if depth < most:
        for f in folders[:60]:
            walk(bucket, region, f, depth + 1, most, out)


def inside(url):
    """What a NetCDF file holds, read over the network piece by piece"""
    import fsspec
    import h5py
    import numpy as np
    began = time.time()
    with fsspec.open(url, "rb", block_size=4 * 1024 * 1024) as f, h5py.File(f, "r") as h:
        print("\n==", url)
        print("   attributes:", {k: (v.decode() if isinstance(v, bytes) else str(v))[:200] for k, v in h.attrs.items()})
        for name, d in h.items():
            if isinstance(d, h5py.Dataset):
                print(f"   {name}: shape {d.shape}, {d.dtype}, chunks {d.chunks}, {d.compression} {d.compression_opts}, fill {d.fillvalue},", {k: (v.decode() if isinstance(v, bytes) else str(v))[:120] for k, v in d.attrs.items() if k not in ("DIMENSION_LIST", "REFERENCE_LIST")})
        names = {n.lower(): n for n in h}
        lat, lon = h[names.get("lat", names.get("latitude"))][:], h[names.get("lon", names.get("longitude"))][:]
        print(f"   latitude {lat[0]:.4f} to {lat[-1]:.4f}, step {lat[1] - lat[0]:.5f}, {len(lat)}; longitude {lon[0]:.4f} to {lon[-1]:.4f}, step {lon[1] - lon[0]:.5f}, {len(lon)}")
        value = next(n for n, d in h.items() if isinstance(d, h5py.Dataset) and d.ndim == 2)
        d = h[value]
        rows, cols = np.flatnonzero((lat >= 24) & (lat <= 50)), np.flatnonzero((lon >= -125.5) & (lon <= -66))
        flip = d.shape[0] != len(lat)
        t = time.time()
        box = d[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1] if not flip else d[cols[0]:cols[-1] + 1, rows[0]:rows[-1] + 1].T
        print(f"   the lower 48 states: {box.shape}, read in {time.time() - t:.0f} s; values {np.nanmin(box):.2f} to {np.nanmax(box):.2f}, mean {np.nanmean(box):.2f}, missing {np.isnan(box).mean():.1%}, at or below zero {(box <= 0).mean():.2%}")
        for place, (a, b) in {"Denver": (39.74, -104.99), "Los Angeles": (34.05, -118.24), "Houston": (29.76, -95.37), "New York": (40.71, -74.01), "Fresno": (36.74, -119.79), "Bakersfield": (35.37, -119.02), "Honolulu": (21.31, -157.86), "Anchorage": (61.22, -149.90), "Fairbanks": (64.84, -147.72), "San Juan": (18.47, -66.11)}.items():
            i, j = int(np.argmin(np.abs(lat - a))), int(np.argmin(np.abs(lon - b)))
            print(f"      {place}: {float(d[i, j] if not flip else d[j, i]):.2f}")
        print(f"   all of it took {time.time() - began:.0f} s")


def head(url, lines=4, n=400_000):
    try:
        s, h, body = get(url, n)
        print(f"\n== {url}: {s} {h.get('Content-Type')} {int(h.get('Content-Length') or 0) / 1e6:,.1f} MB, changed {h.get('Last-Modified')}")
        if body[:2] == b"\x1f\x8b":
            body = zlib.decompressobj(31).decompress(body)
        for line in body.decode("latin-1").splitlines()[:lines]:
            print("   " + line[:300])
    except Exception as p:
        print(f"\n== {url}: {type(p).__name__} {str(p)[:160]}")


if __name__ == "__main__":
    kept = []
    for bucket, region in (("v6.gl.02.04", "us-west-2"), ("satpmdata", "us-east-1"), ("v6.pm25.global", "us-west-2")):
        print(f"\n===== {bucket}")
        walk(bucket, region, out=kept)
    io.open("look/files.tsv", "w").write("\n".join(kept) + "\n")
    print(f"\n{len(kept):,} files listed")
    yearly = [r.split("\t") for r in kept if re.search(r"(2019|2016)01-\1?12|2019\D*annual|Annual.*2019", r, re.I) and r.split("\t")[2].endswith(".nc")]
    print("\nyearly files of 2019 or 2016:", len(yearly))
    for bucket, region, key, size in yearly[:40]:
        print("  ", bucket, key, f"{int(size) / 1e6:,.1f} MB")
    seen = set()
    for bucket, region, key, size in sorted(yearly, key=lambda r: int(r[3])):
        kind = (bucket, key.rsplit("/", 1)[0])
        if kind in seen or len(seen) >= 6:
            continue
        seen.add(kind)
        try:
            inside(f"https://s3.{region}.amazonaws.com/{bucket}/{urllib.parse.quote(key)}")
        except Exception as p:
            print("   could not be read:", type(p).__name__, str(p)[:300])
    # EPA's monitors, by year, and EPA's daily estimates by census tract
    for y in (1999, 2010, 2023, 2024, 2025):
        try:
            s, h, body = get(f"https://aqs.epa.gov/aqsweb/airdata/annual_conc_by_monitor_{y}.zip")
            z = zipfile.ZipFile(io.BytesIO(body))
            raw = z.read(z.namelist()[0]).decode("latin-1").splitlines()
            fine = [x for x in raw[1:] if ',"88101",' in x or ",88101," in x]
            print(f"\n== EPA monitors {y}: {len(body) / 1e6:.1f} MB, {len(raw) - 1:,} rows, {len(fine):,} of PM2.5 (88101), changed {h.get('Last-Modified')}")
            if y == 2023:
                print("   " + raw[0][:1500])
                for x in fine[:3]:
                    print("   " + x[:1500])
        except Exception as p:
            print(f"\n== EPA monitors {y}: {type(p).__name__} {str(p)[:160]}")
    for y in (2002, 2008, 2009, 2016, 2018, 2021, 2022):
        head(f"https://ofmpub.epa.gov/rsig/rsigserver?data/FAQSD/outputs/{y}_pm25_daily_average.txt.gz", 3)
