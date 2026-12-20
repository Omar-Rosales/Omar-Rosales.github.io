"""A pretrained forecasting model (Chronos-2) on past flu weeks, without any training on flu.

    python chronos_lab.py HUB RAW OUT [long]

Each week it reads the admissions known that week, on the fourth-root scale, and gives 23 quantiles for the
next four weeks. With "long", each state's series is lengthened backward with its older record of outpatient
flu visits (ILI+), rescaled to the level of its admissions, so that the model sees a dozen earlier seasons.
"""
import inspect
import sys
import time
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "flu-forecast/model")]
warnings.filterwarnings("ignore")

import forecast as fc      # noqa: E402
import older               # noqa: E402
from autots_lab import known, MONTHS      # noqa: E402


def earlier(raw, places, history):
    """ILI+ by place before the admissions began, on the fourth-root scale: weeks by places. Odd seasons are empty."""
    table = older.read_ili(raw, dict(zip(places.location_name, places.index))).sort_index().asfreq("7D")
    table[[fc.season(d) in older.SKIP for d in table.index]] = np.nan
    z = ((table + older.FLOOR) ** .25).reindex(columns=history.places)
    return z[z.index < history.weeks[0]]


def main(hub, raw, out, how="short"):
    import torch
    from chronos import Chronos2Pipeline
    torch.set_num_threads(4)
    pipe = Chronos2Pipeline.from_pretrained("amazon/chronos-2", device_map="cpu")
    print("predict_quantiles", inspect.signature(pipe.predict_quantiles), flush=True)
    places = fc.read_places(hub)
    history = fc.History(fc.read_versions(hub, list(places.index)), places.population)
    before = earlier(raw, places, history) if how == "long" else None
    versions = [v for v in history.versions if v + fc.WEEK >= pd.Timestamp("2023-10-14") and (v + fc.WEEK).month in MONTHS]
    tables = {}
    for version in versions:
        began = time.time()
        now = known(history, version)
        if before is not None:
            winter = (now.index.month >= 10) | (now.index.month <= 4)
            old_winter = (before.index.month >= 10) | (before.index.month <= 4)
            scale = now[winter].quantile(.95) / before[old_winter].quantile(.95)          # each place's usual peak, now over then
            now = pd.concat([before * scale.fillna(1.), now])
        series = [now[place].to_numpy(np.float32) for place in history.places]
        made, _ = pipe.predict_quantiles(inputs=series, prediction_length=fc.AHEAD, quantile_levels=[float(q) for q in fc.QUANTILES])
        z = np.stack([np.asarray(m, dtype=float).reshape(-1, fc.AHEAD, len(fc.QUANTILES))[0] for m in made], axis=1)     # weeks ahead, places, quantiles
        counts = fc.unroot(np.sort(z, axis=-1), history.population[None, :, None])
        index = pd.MultiIndex.from_product([range(fc.AHEAD), history.places], names=["horizon", "location"])
        tables[version + fc.WEEK] = pd.DataFrame(counts.reshape(-1, len(fc.QUANTILES)), index=index, columns=fc.QUANTILES).round(1)
        print(f"{version + fc.WEEK:%Y-%m-%d} {time.time() - began:.0f} s", flush=True)
    pd.concat(tables, names=["reference_date"]).reset_index().to_csv(out, index=False, float_format="%.7g")


if __name__ == "__main__":
    main(*sys.argv[1:5])
