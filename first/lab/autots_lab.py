"""AutoTS on past flu weeks, with its list of models and every kind of ensemble.

    python autots_lab.py HUB SEASON OUT [MINUTES] [LIST] [GENERATIONS] [CAP] [DEADLINE]

For one flu season (the year in which it began), AutoTS searches for its best model or ensemble with only the
admissions that were known before the season's first forecast. That model is then fitted again each week on
the numbers known that week and gives the next four weeks. LIST is one of AutoTS's own lists ("all" has 50
kinds of model, "fast_parallel" 32, "fast" 25), or "cpu": the full list without the seven deep-learning kinds,
which did not finish a search in six hours on a machine without a graphics card. The search runs in a process
of its own and is stopped after CAP minutes, because AutoTS's own time limit only counts between rounds; a
search that is stopped leaves a note and no forecasts. All seven kinds of ensemble are tried unless LAB_ENSEMBLES
names fewer (with all seven, AutoTS builds thousands of ensembles, which takes most of the time). Two ranges (50% and 90%) and the middle give five
quantiles; the 23 that CDC asks for are read off straight lines through them on a normal scale. After DEADLINE
minutes no further week is started, so that what is done is saved. The numbers go in on the scale of the
fourth root of the rate, like the other models of the lab.
"""
import json
import os
import signal
import subprocess
import sys
import time
import warnings
from pathlib import Path
from statistics import NormalDist

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "flu-forecast/model")]
warnings.filterwarnings("ignore")

import forecast as fc      # noqa: E402

RANGES = [.9, .5]
DEEP = {"GluonTS", "MambaSSM", "NeuralForecast", "PytorchForecasting", "TiDE", "pMLP", "TVAModel"}       # need a graphics card to be practical
MONTHS = (10, 11, 12, 1, 2, 3, 4, 5)
EVERY_ENSEMBLE = ["simple", "distance", "horizontal", "horizontal-min", "horizontal-max", "mosaic", "subsample"]


def known(history, version):
    """The admissions as they stood at this version, on the fourth-root scale: weeks by places."""
    n = history.row[version] + 1
    counts = pd.DataFrame(history.counts[version][:n], index=history.weeks[:n], columns=history.places).ffill().fillna(0)
    return pd.DataFrame(fc.root(counts.to_numpy(), history.population), index=counts.index, columns=counts.columns)


def on_normal_scale(levels, z):
    """Values at the 23 quantiles from values at a few: straight lines between them on a normal scale, continued beyond the outermost."""
    x = np.array([NormalDist().inv_cdf(float(q)) for q in levels])
    want = np.array([NormalDist().inv_cdf(float(q)) for q in fc.QUANTILES])
    k = np.clip(np.searchsorted(x, want) - 1, 0, len(x) - 2)
    return z[..., k] + (z[..., k + 1] - z[..., k]) / (x[k + 1] - x[k]) * (want - x[k])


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
        z = np.sort(on_normal_scale(levels, z), axis=-1)
    counts = fc.unroot(z, history.population[None, :, None])
    index = pd.MultiIndex.from_product([range(fc.AHEAD), history.places], names=["horizon", "location"])
    return pd.DataFrame(counts.reshape(-1, len(fc.QUANTILES)), index=index, columns=fc.QUANTILES)


WEIGHTS = {"smape_weighting": 1, "mae_weighting": 2, "rmse_weighting": 1, "spl_weighting": 5, "containment_weighting": 1,
           "runtime_weighting": .01, "made_weighting": 0, "contour_weighting": 0}


def setup(hub, year):
    places = fc.read_places(hub)
    history = fc.History(fc.read_versions(hub, list(places.index)), places.population)
    versions = [v for v in history.versions if fc.season(v) == year and v + fc.WEEK >= pd.Timestamp("2023-10-14") and (v + fc.WEEK).month in MONTHS]
    return history, versions


def searcher(year, minutes=90, models="all", generations=200):
    from autots import AutoTS
    from autots.models.model_list import model_lists
    if models == "cpu":
        models = [m for m in model_lists["all"] if m not in DEEP]
    return AutoTS(forecast_length=fc.AHEAD, frequency="W-SAT", prediction_interval=.8, max_generations=generations, generation_timeout=minutes,
                  ensemble=os.environ.get("LAB_ENSEMBLES", ",".join(EVERY_ENSEMBLE)).split(","), model_list=models, transformer_list="all", num_validations=2, validation_method="backwards",
                  models_to_validate=.1, no_negatives=True, random_seed=year, n_jobs="auto", verbose=int(os.environ.get("LAB_VERBOSE", 0)), model_interrupt=False, metric_weighting=WEIGHTS)


def search(hub, year, target, minutes, models, generations):
    """The search alone, with what was known before the season's first forecast. Saves the best model and a note."""
    history, versions = setup(hub, year)
    began = time.time()
    model = searcher(year, minutes, models, generations).fit(known(history, versions[0]))
    note = {"searched_with_data_to": f"{versions[0]:%Y-%m-%d}", "list": models, "minutes": round((time.time() - began) / 60, 1), "best": str(getattr(model, "best_model_name", ""))}
    try:
        tried = model.results()
        ran = set(tried[tried.Exceptions.isna()].Model)
        note |= {"tried": int(len(tried)), "kinds_that_ran": sorted(ran), "kinds_that_never_ran": sorted(set(tried.Model) - ran),
                 "best_is_ensemble": int(getattr(model, "best_model_ensemble", -1)), "best_settings": str(getattr(model, "best_model_params", ""))[:3000]}
    except Exception as error:
        note["note"] = repr(error)[:300]
    model.export_best_model(target + ".model.json")
    Path(target + ".note.json").write_text(json.dumps(note))


def main(hub, year, out, minutes=90, models="all", generations=200, cap=10 ** 6, deadline=10 ** 6):
    started = time.time()
    target = str(Path(out).with_suffix(""))
    child = subprocess.Popen([sys.executable, __file__, "--search", hub, str(year), target, str(minutes), models, str(generations)], start_new_session=True)
    try:
        child.wait(timeout=60 * cap)
    except subprocess.TimeoutExpired:
        os.killpg(child.pid, signal.SIGKILL)
    if not Path(target + ".model.json").exists():
        note = {"list": models, "search": f"did not finish: stopped after {(time.time() - started) / 60:.0f} minutes (cap {cap}), exit {child.poll()}"}
        Path(out).with_suffix(".json").write_text(json.dumps([note], indent=1))
        print(json.dumps(note), flush=True)
        return
    notes = [json.loads(Path(target + ".note.json").read_text())]
    print(json.dumps(notes[0])[:1500], flush=True)
    history, versions = setup(hub, year)
    model = searcher(year, minutes, models, 0)
    model.import_best_model(target + ".model.json")
    tables = {}
    for version in versions:
        began = time.time()
        model.fit_data(known(history, version))
        tables[version + fc.WEEK] = quantiles(model, history).round(1)
        print(f"{version + fc.WEEK:%Y-%m-%d} forecast in {time.time() - began:.0f} s", flush=True)
        pd.concat(tables, names=["reference_date"]).reset_index().to_csv(out, index=False, float_format="%.7g")
        notes[0]["weeks_made"] = f"{len(tables)} of {len(versions)}"
        Path(out).with_suffix(".json").write_text(json.dumps(notes, indent=1))
        if time.time() - started > 60 * deadline:
            print(f"stopped at the deadline after {len(tables)} of {len(versions)} weeks", flush=True)
            break
    for scrap in (".model.json", ".note.json"):
        Path(target + scrap).unlink(missing_ok=True)


if __name__ == "__main__":
    a = sys.argv
    if a[1] == "--search":
        search(a[2], int(a[3]), a[4], int(a[5]), a[6], int(a[7]))
    else:
        main(a[1], int(a[2]), a[3], *(int(x) for x in a[4:5]), *a[5:6], *(int(x) for x in a[6:9]))
