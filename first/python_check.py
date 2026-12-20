"""Runs the examples of every Python file as the pages show them, in an empty folder"""
import numpy as np, pandas as pd, traceback
def part(name):
    def wrap(f):
        print(f"\n#### {name}")
        try: f()
        except Exception: traceback.print_exc(limit=3)
    return wrap
show = lambda d, n=4: print(d.head(n).to_string(max_colwidth=26)[:1500])
@part("heat")
def _():
    from heat_exposure import add_heat
    births = pd.DataFrame({"county": ["48201", "08001", "06037"], "conception": ["2015-11-02", "2018-01-15", "2022-12-20"], "birth": ["2016-08-01", "2018-10-10", "2023-09-21"]})
    show(add_heat(births, place="county", start="conception", end="birth"))
    visits = pd.DataFrame({"zip": ["77030", "80045", "60614", "99501"], "date": ["2023-08-20", "2012-06-25", "1995-07-15", "2020-07-01"]})
    show(add_heat(visits, place="zip", start="date", before=6, zip_codes=True))
@part("smoke")
def _():
    from smoke_days import add_smoke
    visits = pd.DataFrame({"tract": ["06037207400", "08001007801", "36061000100"], "zip": ["90012", "80045", "10004"], "admission_date": ["2020-09-12", "2021-08-07", "2023-06-07"]})
    show(add_smoke(visits, place="tract", date="admission_date", window=(0, 2))); show(add_smoke(visits, place="zip", date="admission_date", window=(1, 30)))
@part("light")
def _():
    from light_at_night import add_light
    cases = pd.DataFrame({"tract": ["48201312100", "08001007801", "46099000100"], "diagnosis_year": [2020, 2019, 2024]})
    show(add_light(cases, place="tract", year="diagnosis_year", years_before=5)); show(add_light(cases, place="tract", year="diagnosis_year", years_before=10, record="long"))
@part("deprivation")
def _():
    from deprivation import add_deprivation
    cases = pd.DataFrame({"tract": ["48201312100", "08001007801", "46099000100"], "diagnosis_year": [2012, 2019, 2024]}); show(add_deprivation(cases, place="tract", year="diagnosis_year"))
    births = pd.DataFrame({"block_group": ["482013121001", "080010078011"]}); show(add_deprivation(births, place="block_group", release=2022))
@part("tract converter")
def _():
    from tract_converter import add_tract, move_numbers
    rates = pd.DataFrame({"tract": ["48157673101", "48157673102", "48157673200"] * 2, "year": [2012] * 3 + [2013] * 3, "cases": [10, 4, 7, 12, 3, 8], "people": [5200, 4100, 6100, 5300, 4200, 6200], "poverty_pct": [8.1, 12.2, 5.4, 8.0, 12.0, 5.5]})
    moved = move_numbers(rates, tract="tract", to=2020, counts=["cases", "people"], rates=["poverty_pct"], by=["year"]); show(moved, 8)
    show(add_tract(pd.DataFrame({"id": [1, 2], "tract": ["48157673101", "48157673200"]}), tract="tract", to=2020))
@part("drive times")
def _():
    from drive_times import add_drive_time
    show(add_drive_time(pd.DataFrame({"tract": ["48201410200", "40143007637"], "diagnosis_year": [2005, 2019]}), place="tract", year="diagnosis_year"))
    show(add_drive_time(pd.DataFrame({"tract": ["48201410200", "40143007637"], "diagnosis_year": [2005, 2018]}), place="tract", year="diagnosis_year", same_year=True))
@part("rates")
def _():
    from age_adjusted_rates import adjusted_rates
    counts = pd.DataFrame([(n, a, k * s, m) for n, s in (("North", 1), ("South", 2)) for a, k, m in (("0-19", 3, 25000), ("20-39", 12, 27000), ("40-59", 60, 24000), ("60-79", 190, 15000), ("80+", 70, 4000))], columns=["county", "age", "cases", "population"])
    show(adjusted_rates(counts, by="county"))
@part("trends")
def _():
    from trend_charts import compare_trends, fit_trends, plot_trends
    rates = pd.DataFrame([(g, y, 100 * k * .98 ** (y - 2000) * 1.06 ** max(0, y - 2012) * (1 + .01 * np.sin(7 * y + k)), 1.1 * k) for g, k in (("Male", 1.5), ("Female", 1)) for y in range(1992, 2023)], columns=["sex", "year", "rate", "se"])
    t = fit_trends(rates, by="sex", leave_out=[2020]); show(t.segments, 8); plot_trends(t, title="Colorectal cancer", unit="New cases per 100,000 people").savefig("trends.png", dpi=200)
    show(fit_trends(rates, by="sex", jump=1999, intervals="resampled", periods=[(2010, 2019)]).segments, 8); print(compare_trends(rates, "sex", "Male", "Female", joinpoints=2))
@part("hot spots")
def _():
    from hot_spots import find_hot_spots, neighbors_of
    import geopandas as gpd; from shapely.geometry import box
    shapes = gpd.GeoDataFrame({"clave": [f"{x:02d}{y:02d}" for x in range(12) for y in range(12)]}, geometry=[box(x, y, x + 1, y + 1) for x in range(12) for y in range(12)]); rng = np.random.default_rng(1)
    d = pd.DataFrame([(f"{x:02d}{y:02d}", t, 10 + (6 + .5 * t if x < 3 and y < 3 else 0) + rng.normal(0, 1)) for x in range(12) for y in range(12) for t in range(2010, 2022)], columns=["clave", "year", "value"]); d["rate"] = d.value
    places, years = find_hot_spots(d, place="clave", time="year", value="rate", neighbors=neighbors_of(shapes, "clave")); show(places); print(places.iloc[:, 1:4].value_counts().head(6).to_string())
@part("Mexico")
def _():
    from indice_marginacion import agregar_marginacion
    show(agregar_marginacion(pd.DataFrame({"clave_municipio": ["19039", "20067", "08008"], "anio_dx": [2019, 2012, 2021]}), clave="clave_municipio", anio="anio_dx"))
@part("heat by tract")
def _():
    from heat_by_tract import add_heat, daily_heat
    births = pd.DataFrame({"tract": ["08059009834", "48201310200", "06037207400", "80045"], "conception": ["2021-10-02", "2022-12-11", "2017-11-30", "2012-01-01"], "birth": ["2022-07-01", "2023-09-05", "2018-08-22", "2012-09-09"]})
    show(add_heat(births, place="tract", start="conception", end="birth")); show(add_heat(births, place="tract", start="conception", end="birth", rule="summer", level=10, shortest=3)); show(daily_heat(["08059009834"], 2023, 2025).describe().T)
