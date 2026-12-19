"""Mends the outlines after the releases are put together: python mend.py

A few tracts of the first releases are not in the file of their census, because a code was corrected later. They are copied from
the file of the next or the last census. Two counties that only got another code have the new one everywhere.
"""
import gzip
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
RENAMED = {"46": ("113", "102"), "02": ("270", "158")}            # Shannon County is now Oglala Lakota, and Wade Hampton is Kusilvak


def read(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def lines(t):
    """The lines of a file as longitudes and latitudes"""
    (sx, sy), (tx, ty) = t["k"]["scale"], t["k"]["translate"]
    for a in t["arcs"]:
        x = y = 0
        out = []
        for i in range(0, len(a), 2):
            x, y = x + a[i], y + a[i + 1]
            out.append((x * sx + tx, y * sy + ty))
        yield out


def borrow(to, source, wanted):
    """Copies the tracts with the wanted codes, with lines of their own."""
    (sx, sy), (tx, ty) = to["k"]["scale"], to["k"]["translate"]
    points, new = list(lines(source)), {}

    def copy(arc):
        n = ~arc if arc < 0 else arc
        if n not in new:
            flat, px, py = [], 0, 0
            for lon, lat in points[n]:
                x, y = round((lon - tx) / sx), round((lat - ty) / sy)
                if not flat or (x, y) != (px, py):
                    flat += [x - px, y - py]
                    px, py = x, y
            to["arcs"].append(flat)
            new[n] = len(to["arcs"]) - 1
        return ~new[n] if arc < 0 else new[n]

    deep = lambda a: [deep(x) for x in a] if isinstance(a, list) else copy(a)
    mine = [s for s in source["shapes"] if s["i"] in wanted]
    to["shapes"] += [{"i": s["i"], "t": s["t"], "a": deep(s["a"])} for s in mine]
    return [s["i"] for s in mine]


if __name__ == "__main__":
    for path in sorted((DATA / "states").glob("*.gz")):
        st, tracts = path.stem, read(path)
        for census, other in (("2000", "2010"), ("2010", "2000")):
            file = DATA / f"shapes/{census}/{st}.gz"
            if census not in tracts or not file.exists():
                continue
            t = read(file)
            before = json.dumps(t)
            if st in RENAMED:
                for s in t["shapes"]:
                    if s["i"][:3] == RENAMED[st][0]:
                        s["i"] = RENAMED[st][1] + s["i"][3:]
            gone = set(tracts[census]["ids"].split()) - {s["i"] for s in t["shapes"]}
            got = borrow(t, read(DATA / f"shapes/{other}/{st}.gz"), gone) if gone else []
            if gone:
                print(census, st, "without an outline:", len(gone), "copied:", len(got), "left:", sorted(gone - set(got))[:12])
            if json.dumps(t) != before:
                file.write_bytes(gzip.compress(json.dumps(t, separators=(",", ":")).encode(), 9, mtime=0))
