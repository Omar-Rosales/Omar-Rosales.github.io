"""AutoTS on past flu weeks, with its full list of models and every kind of ensemble.

    python autots_lab.py HUB SEASON OUT [MINUTES] [LIST] [SEARCHES]

For one flu season (the year in which it began), AutoTS searches for its best model or ensemble with only the
admissions that were known before the season's first forecast. That model is then fitted again each week on
the numbers known that week and gives the next four weeks. With SEARCHES above 1 the search is run again
later in the season, at even steps. Eleven ranges from 10% to 98% give the 23 quantiles that CDC asks for.
The numbers go in on the scale of the fourth root of the rate, like the other models of the lab.
"""
import json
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
from autots import AutoTS  # noqa: E402

RANGES = [.98, .95, .9, .8, .7, .6, .5, .4, .3, .2, .1]
MONTHS = (10, 11, 12, 1, 2, 3, 4, 5)
EVERY_ENSEMBLE = ["simple", "distance", "horizontal", "horizontal-min", "horizontal-max", "mosaic", "subsample"]


def known(history, version):
    """The admissions as they stood at this version, on the fourth-root scale: weeks by places."""
    n = history.row[version] + 1
    counts = pd.DataFrame(history.counts[version][:n], index=history.weeks[:n], columns=history.places).ffill().fillna(0)
    return pd.DataFrame(fc.root(counts.to_numpy(), history.population), index=counts.index, columns=counts.columns)


def quantiles(model, history, ranges=RANGES):
    """23 quantiles for the next four weeks from the fitted model, as counts. Quantiles between the ranges asked for are read off a line."""
    made = model.predict(prediction_interval=list(ranges), verbose=0)
    parts = {.5: next(iter(made.values())).forecast[history.places].to_numpy(float)}
    for c in ranges:
        p = made[str(c)]
        parts[round((1 - c) / 2, 3)], parts[round(1 - (1 - c) / 2, 3)] = (t[history.places].to_numpy(float) for t in (p.lower_forecast, p.upper_forecast))
    levels = sorted(parts)
    z = np.sort(np.stack([parts[q] for q in levels], axis=-1), axis=-1)                              # weeks ahead, places, quantiles asked for
    if len(levels) < len(fc.QUANTILES):
        z = np.apply_along_axis(lambda row: np.interp(fc.QUANTILES, levels, row), -1, z)
    counts = fc.unroot(z, history.population[None, :, None])
    index = pd.MultiIndex.from_product([range(fc.AHEAD), history.places], names=["horizon", "location"])
    return pd.DataFrame(counts.reshape(-1, len(fc.QUANTILES)), index=index, columns=fc.QUANTILES)


def main(hub, year, out, minutes=90, models="all", searches=1):
    places = fc.read_places(hub)
    history = fc.History(fc.read_versions(hub, list(places.index)), places.population)
    versions = [v for v in history.versions if fc.season(v) == year and v + fc.WEEK >= pd.Timestamp("2023-10-14") and (v + fc.WEEK).month in MONTHS]
    search_at = set(versions[::-(-len(versions) // searches)])
    tables, notes, model, ranges = {}, [], None, RANGES
    for version in versions:
        data = known(history, version)
        began = time.time()
        if version in search_at:
            model = AutoTS(forecast_length=fc.AHEAD, frequency="W-SAT", prediction_interval=.8, max_generations=200, generation_timeout=minutes,
                           ensemble=EVERY_ENSEMBLE, model_list=models, transformer_list="all", num_validations=3, validation_method="backwards",
                           models_to_validate=.15, no_negatives=True, random_seed=year, n_jobs="auto", verbose=0, model_interrupt=False,
                           metric_weighting={"smape_weighting": 1, "mae_weighting": 2, "rmse_weighting": 1, "spl_weighting": 5, "containment_weighting": 1,
                                             "runtime_weighting": .01, "made_weighting": 0, "contour_weighting": 0})
            model = model.fit(data)
            note = {"searched_with_data_to": f"{version:%Y-%m-%d}", "minutes": round((time.time() - began) / 60, 1), "best": str(getattr(model, "best_model_name", ""))}
            try:
                tried = model.results()
                ran = set(tried[tried.Exceptions.isna()].Model)
                note |= {"tried": int(len(tried)), "kinds_that_ran": sorted(ran), "kinds_that_never_ran": sorted(set(tried.Model) - ran),
                         "best_is_ensemble": int(getattr(model, "best_model_ensemble", -1)), "best_settings": str(getattr(model, "best_model_params", ""))[:3000]}
            except Exception as error:
                note["note"] = repr(error)[:300]
            notes.append(note)
            print(json.dumps(notes[-1])[:1500], flush=True)
            began = time.time()
        else:
            model.fit_data(data)
        tables[version + fc.WEEK] = quantiles(model, history, ranges).round(1)
        took = time.time() - began
        if took > 420 and len(ranges) > 5:          # too slow for one machine's time: fewer ranges, the rest read off a line
            ranges = [.98, .9, .8, .5, .2]
        print(f"{version + fc.WEEK:%Y-%m-%d} forecast in {took:.0f} s", flush=True)
        pd.concat(tables, names=["reference_date"]).reset_index().to_csv(out, index=False, float_format="%.7g")
        Path(out).with_suffix(".json").write_text(json.dumps(notes, indent=1))


if __name__ == "__main__":
    a = sys.argv
    main(a[1], int(a[2]), a[3], *(int(x) for x in a[4:5]), *a[5:6], *(int(x) for x in a[6:7]))
