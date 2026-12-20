"""Adds the heat of census tracts to a table with places and dates, with the same numbers as the heat wave finder.

    import pandas as pd
    from heat_by_tract import add_heat

    births = pd.read_csv("births.csv", dtype={"tract": str})
    births = add_heat(births, place="tract", start="conception", end="birth")

The heat index comes from a grid of 1 km and covers May to September since 1980. Your table stays on your computer: only the heat
files of the counties in it are downloaded. How it was made: https://omar-rosales.github.io/heat-waves/tracts/
Please cite: Rosales O. Heat wave finder by census tract. 2026. https://omar-rosales.github.io/heat-waves/tracts/

Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
# ---- core ----
COLUMNS = ["tract_2020", "days", "summer_days", "heat_index_mean", "heat_index_max", "night_low_mean", "hot_days", "hot_nights", "heat_waves",
           "heat_wave_days", "longest_heat_wave", "days_90", "days_100", "heat_note"]
PAGE = "heat-waves/tracts/data/"
SUMMER = 153                                          # May 1 to September 30
# The marks that a summer day carries: (hot day, hot night) for each rule and level
MARKS = {"fixed": {5: (1, 4), 10: (2, 8)}, "summer": {5: (16, 64), 10: (32, 128)}}


def _book(source):
    return json.loads(_get(PAGE + "index.json", source))


def _state(state, source):
    """The tracts of a state, and for each one its file of days"""
    s = json.loads(_get(f"{PAGE}tracts/{state}.gz", source))
    ids = pd.Index([state + i for i in s["ids"].split(" ")])
    k = pd.Series(range(len(ids))).groupby(ids.str[:5]).cumcount()
    return ids, pd.Series(ids.str[:5] + "-" + (k // _book(source)["size"]).astype(str).to_numpy(), ids)


def _days(name, source):
    """One file of days: its tracts, and heat index, low and marks as tracts x days"""
    raw = _get(f"{PAGE}days/{name}.gz", source)
    _kept.pop((str(source), f"{PAGE}days/{name}.gz"))  # a long table needs many of these
    cut = raw.index(b"\n")
    head = json.loads(raw[:cut])
    ids, n = [name[:5] + i for i in head["ids"].split(" ")], len(head["order"])
    v = np.frombuffer(raw, "u1", offset=cut + 1).reshape(3, n, -1)
    out = np.zeros_like(v)
    for part in range(3):
        for row, c in zip(v[part], head["order"]):
            p = head["parent"][c]
            if part == 2:
                out[part, c] = row ^ (out[part, p] if p >= 0 else 0)
            else:
                out[part, c] = row + out[part, p] if p >= 0 else np.cumsum(row, dtype="u1")
    return pd.Index(ids), out[0] / 2 + 10, out[1] / 2 - 28, out[2]


def heat_waves(hot, shortest=2):
    """First and last day of every run of at least `shortest` hot days"""
    edge = np.flatnonzero(np.diff(np.r_[0, hot.astype("i1"), 0]))
    first, last = edge[::2], edge[1::2] - 1
    keep = last - first + 1 >= shortest
    return first[keep], last[keep]


def add_heat(df, place, start, end=None, before=0, rule="fixed", level=5, shortest=2, kind=None, census=None, source=SITE):
    """Returns the table with the heat of every row.

    place      the column with the codes: census tracts of 2000, 2010 or 2020, block groups or ZIP codes
    start, end columns with the first and last day. Without `end`, the period is `start` and the `before` days before it
    rule       "fixed": a hot day goes over a limit that stays the same, the hottest days of May to September from 1991 to 2020.
               "summer": the limit is new in each summer, and finds its hottest days from June to August
    level      a hot day is among the hottest 5 or 10 percent of days
    shortest   the fewest hot days in a row that make a heat wave
    kind       "tract", "block_group" or "zip". It is worked out from the codes if you leave it out
    census     2000, 2010 or 2020. It is worked out from the codes if you leave it out
    source     a folder with a copy of the website's files, for computers without internet

    Dates can look like 2015-07-04, 7/4/2015 or 04JUL2015. The month comes first, unless more of the dates make sense the other way around.
    Days outside of May to September have no numbers. The column summer_days says how many days of the period do.
    """
    hot, warm = MARKS[rule][level]
    book = _book(source)
    as_it_came, df = df.index, df.reset_index(drop=True)
    kind, codes, note = _codes(df[place], kind, source)
    if kind == "county":
        raise ValueError("These are county codes. For counties, use heat_exposure.py from the county version")
    ids = _tracts_2020(codes, kind, census, source)
    a, b = _dates(df[start], df[start if end is None else end])
    if end is None:
        a = a - pd.Timedelta(before, "D")
    out = pd.DataFrame(np.nan, df.index, COLUMNS[1:-1])
    free = lambda: note == ""
    note[ids.isna() & free()] = "code not found"
    note[~ids.str[:2].isin(book["states"]) & free()] = "not in the lower 48 states"
    note[(a.isna() | b.isna()) & free()] = "date not found"
    note[(b < a) & free()] = "ends before it starts"
    note[((a < pd.Timestamp(book["first"], 1, 1)) | (b > pd.Timestamp(book["last"], 12, 31))) & free()] = "no data for these years"
    note[((b - a).dt.days > 1830) & free()] = "longer than five years"
    good, file = df.index[free()], pd.Series(None, df.index, dtype=object)
    for state, rows in good.groupby(ids[good].str[:2]).items():
        file[rows] = ids[rows].map(_state(state, source)[1]).to_numpy()
    note[file.isna() & free()] = "code not found"
    may = np.array([np.datetime64(f"{y}-05-01") for y in range(book["first"], book["last"] + 1)]).astype("datetime64[D]").astype(int)
    for name, rows in df.index[free()].groupby(file[free()]).items():
        tracts, heat, low, marks = _days(name, source)
        for tract, mine in rows.groupby(ids[rows]).items():
            k = tracts.get_loc(tract)
            first, last = [], []
            for y in range(len(may)):                # a heat wave ends with its summer
                p, q = heat_waves(marks[k, y * SUMMER:(y + 1) * SUMMER] & hot > 0, shortest)
                first.append(p + y * SUMMER), last.append(q + y * SUMMER)
            first, last = np.concatenate(first), np.concatenate(last)
            # The days of all summers in a row: how many of them come before a date
            count = lambda d: np.clip(d - may[:, None], 0, SUMMER).sum(0)
            s, e = (count((d[mine].to_numpy().astype("datetime64[D]").astype(int) + more)) for d, more in ((a, 0), (b, 1)))
            for i, p, q in zip(mine, s, e):
                h, m = heat[k, p:q], marks[k, p:q]
                inside = np.minimum(last, q - 1) - np.maximum(first, p) + 1
                inside = inside[inside > 0]
                mean = lambda v: v.mean() if len(v) else np.nan
                out.loc[i] = ((b[i] - a[i]).days + 1, q - p, mean(h), h.max() if len(h) else np.nan, mean(low[k, p:q]), (m & hot > 0).sum(), (m & warm > 0).sum(), len(inside), inside.sum(),
                              inside.max() if len(inside) else 0, (h >= 90).sum(), (h >= 100).sum())
    whole = [c for c in out if "mean" not in c and "max" not in c]
    out[whole] = out[whole].astype("Int64")
    out = pd.concat([ids.where(note == "").rename("tract_2020"), out.round(1), note.rename("heat_note")], axis=1)
    return df.join(out.rename(columns=_free(df, COLUMNS))).set_axis(as_it_came)


def daily_heat(tracts, first, last=None, rule="fixed", level=5, source=SITE):
    """A table with one row for each census tract of 2020 and each day from May to September of the years `first` to `last`:
    the highest heat index and the lowest temperature in °F, and whether the day and the night were hot"""
    hot, warm = MARKS[rule][level]
    book, tracts, last = _book(source), pd.Index(tracts).astype(str).str.zfill(11).unique(), last or first
    if not book["first"] <= first <= last <= book["last"]:
        raise ValueError(f"There are numbers for {book['first']} to {book['last']}")
    parts, a, b = [], (first - book["first"]) * SUMMER, (last - book["first"] + 1) * SUMMER
    day = np.concatenate([pd.date_range(f"{y}-05-01", periods=SUMMER).to_numpy() for y in range(first, last + 1)])
    for state, mine in pd.Series(tracts).groupby(tracts.str[:2]):
        file = _state(state, source)[1].reindex(mine)
        if file.isna().any():
            raise ValueError(f"Not a census tract of 2020 with people in the lower 48 states: {file.index[file.isna()][0]}")
        for name, rows in file.groupby(file):
            names, heat, low, marks = _days(name, source)
            for tract in rows.index:
                k = names.get_loc(tract)
                parts.append(pd.DataFrame({"tract": tract, "date": day, "heat_index": heat[k, a:b], "night_low": low[k, a:b], "hot_day": marks[k, a:b] & hot > 0, "hot_night": marks[k, a:b] & warm > 0}))
    return pd.concat(parts, ignore_index=True)
