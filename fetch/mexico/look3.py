"""All deaths by town of residence in the states that got new municipalities, to see from which municipality the people of each
new municipality came. Small counts only, saved to this side branch."""
import io
import re
import zipfile

import pandas as pd

from look import BASE, FILES, LAST, OUT, dbf, get, members, part, safely, year_of

STATES = ["02", "04", "07", "12", "14", "15", "17", "23", "24", "25", "30", "32"]


def towns(y, body):
    d, cols = dbf(body, ["ent_resid", "mun_resid", "loc_resid"])
    assert "loc_resid" in d.columns, cols
    d = pd.DataFrame({"ent": d.ent_resid.str.zfill(2), "mun": d.mun_resid.str.zfill(3), "loc": d.loc_resid.str.zfill(4)})
    t = d[d.ent.isin(STATES)].value_counts().rename("n").reset_index().sort_values(["ent", "mun", "loc"])
    t.to_csv(OUT / f"porloc-{y}.csv.gz", index=False)
    print(f"{y}: {int(t.n.sum()):,} deaths in {len(t):,} towns of {len(STATES)} states", flush=True)


if __name__ == "__main__":
    part("INEGI: all deaths by town of residence")
    for f in FILES:
        raw, note = get(BASE + f, wait=1800)
        print(f"\n{f} | {note} | {len(raw):,} bytes", flush=True)
        if raw[:2] != b"PK":
            continue
        for z, i in members(zipfile.ZipFile(io.BytesIO(raw))):
            low = i.filename.lower().rsplit("/", 1)[-1]
            y = year_of(low)
            if y is not None and 1998 <= y <= LAST and re.match(r"defun", low):
                safely(towns, y, z.read(i))
        del raw
    print("\ndone", flush=True)
