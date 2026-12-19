"""Writes the files that the tools about places read in the browser. store.js says how they are packed."""
import gzip
import json
from pathlib import Path

import numpy as np


def write_gz(path, data):
    """Always the same bytes for the same content, so that a file only changes when its numbers do"""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(data if isinstance(data, bytes) else json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode(), 9, mtime=0))


def pack(ids, layers, **more):
    """layers: {key: (first year, how much to multiply by, an array of places x years)}. Missing numbers become 255 or 65535."""
    start = ids[0][:2] if len({i[:2] for i in ids}) == 1 else ""
    head, body = [], []
    for key, (first, scale, values) in layers.items():
        v = np.asarray(values, float)
        whole = np.rint(np.where(np.isnan(v), 0, v) * scale)
        size = 1 if whole.max(initial=0) < 255 else 2
        assert whole.min(initial=0) >= 0 and whole.max(initial=0) < 65535, (key, whole.min(), whole.max())
        whole[np.isnan(v)] = 255 if size == 1 else 65535
        head.append({"key": key, "first": int(first), "count": v.shape[1], "scale": scale, "bytes": size})
        body.append(whole.astype("<u2" if size == 2 else "u1").tobytes())
    return json.dumps({"start": start, "ids": " ".join(i[len(start):] for i in ids), **more, "layers": head}, separators=(",", ":")).encode() + b"\n" + b"".join(body)


def unpack(raw):
    """The other way around: ids, {key: (first year, array)}, and the rest of the head"""
    raw = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
    cut = raw.index(b"\n")
    head = json.loads(raw[:cut])
    ids, at, out = [head["start"] + i for i in head["ids"].split(" ")], cut + 1, {}
    for layer in head["layers"]:
        n = len(ids) * layer["count"]
        v = np.frombuffer(raw, "<u2" if layer["bytes"] == 2 else "u1", n, at).reshape(len(ids), -1).astype(float)
        at += n * layer["bytes"]
        v[v == (65535 if layer["bytes"] == 2 else 255)] = np.nan
        out[layer["key"]] = layer["first"], v / layer["scale"]
    return ids, out, {k: v for k, v in head.items() if k not in ("ids", "layers", "start")}
