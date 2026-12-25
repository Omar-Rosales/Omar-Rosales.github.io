"""How good were the forecasts? The same measures that CDC's forecasting teams use."""
from pathlib import Path

import numpy as np
import pandas as pd

from forecast import SET, AHEAD, QUANTILES, WEEK, season

KEYS = ["reference_date", "horizon", "location"]


def wis(quantiles, happened):
    """The weighted interval score. It grows when a forecast is far off, and also when its ranges are wide."""
    miss = happened[:, None] - quantiles
    return 2 * np.maximum(QUANTILES * miss, (QUANTILES - 1) * miss).mean(axis=1)


def read_team(hub, team, dates):
    """One team's forecasts from CDC's folder, in the same shape as ours."""
    tables = []
    for date in dates:
        file = Path(hub) / f"model-output/{team}/{date:%Y-%m-%d}-{team}.csv"
        if file.exists():
            rows = pd.read_csv(file, dtype={"location": str, "output_type_id": str}, usecols=["target", "horizon", "location", "output_type", "output_type_id", "value"])
            rows = rows[(rows.target == f"wk inc {SET['target']} hosp") & (rows.output_type == "quantile") & rows.horizon.isin(range(AHEAD))]
            table = rows.assign(output_type_id=rows.output_type_id.astype(float).round(3), horizon=rows.horizon.astype(int)).pivot(index=["horizon", "location"], columns="output_type_id", values="value")
            tables.append(pd.concat({date: table[QUANTILES]}, names=["reference_date"]))
    return pd.concat(tables) if tables else pd.DataFrame(columns=QUANTILES, index=pd.MultiIndex.from_arrays([[]] * 3, names=KEYS), dtype=float)


def happened(forecasts, counts):
    """The number that came, for every row of a forecast table. counts holds weeks by places."""
    dates, ahead, places = (forecasts.index.get_level_values(k) for k in KEYS)
    long = counts.stack()
    return long.reindex(pd.MultiIndex.from_arrays([dates + pd.to_timedelta(7 * ahead.to_numpy(), unit="D"), places])).to_numpy(float)


def scores(ours, baseline, combined, counts, population):
    """One row for every forecast that has come due: three scores per 100,000 people, whether the likely range held,
    and how far off the best guess was, as a share of the real number."""
    came = happened(ours, counts)
    ours, came = ours[np.isfinite(came)], came[np.isfinite(came)]
    places = ours.index.get_level_values("location")
    per = 1e5 / population.reindex(places).to_numpy(float)
    out = pd.DataFrame({"came": came, "ours": wis(ours.to_numpy(), came) * per}, index=ours.index)
    for name, table in (("baseline", baseline), ("combined", combined)):
        out[name] = wis(table.reindex(ours.index).to_numpy(float), came) * per
    out["inside"] = (ours[.1].to_numpy() <= came) & (came <= ours[.9].to_numpy())
    out["off"] = np.abs(ours[.5].to_numpy() - came) / np.maximum(came, 1)
    out["season"] = [season(d - WEEK) for d in ours.index.get_level_values("reference_date")]
    return out.reset_index()


def against_baseline(rows):
    """Error as a share of the error of CDC's baseline, on the weeks and places that all three have."""
    rows = rows.dropna(subset=["ours", "baseline", "combined"])
    if not len(rows):
        return None
    mean = rows[["ours", "combined", "baseline"]].mean()
    return {"ours": round(float(mean.ours / mean.baseline), 4), "combined": round(float(mean.combined / mean.baseline), 4), "n": int(len(rows))}
