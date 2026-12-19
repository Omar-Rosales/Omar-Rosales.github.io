"""Tests of the forecast on made-up counts: python flu-forecast/tests/test_model.py"""
import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "model"))
import forecast as f  # noqa: E402
import score  # noqa: E402
import update  # noqa: E402

PLACES = ["US", *"ABCDEFGHIJK"]
POPULATION = pd.Series([0, *(5e5 * 1.5 ** np.arange(11))], index=PLACES)
POPULATION["US"] = POPULATION.sum()


def made_up(late=.9, seed=1):
    """Four winters of counts with one peak each. The newest count of every version only has part of the truth."""
    rng, weeks = np.random.default_rng(seed), pd.date_range("2022-02-05", "2026-01-03", freq="7D")
    peaks = {s: rng.normal(1, 4) for s in range(2021, 2026)}
    truth = pd.DataFrame(index=weeks, columns=PLACES, dtype=float)
    for place in PLACES[1:]:
        for s in range(2021, 2026):
            own, high = peaks[s] + rng.normal(0, 1), rng.uniform(4, 9)
            part = [w for w in weeks if f.season(w) == s]
            x = np.array([f.from_christmas(w) - own for w in part])
            truth.loc[part, place] = (.2 + high * np.exp(-.5 * (x / 4) ** 2)) * POPULATION[place] / 1e5 * rng.lognormal(0, .06, len(part))
    truth = truth.round()
    truth["US"] = truth[PLACES[1:]].sum(axis=1)
    versions = {}
    for week in weeks[weeks >= "2023-09-30"]:
        table = truth[:week].copy()
        table.iloc[-1] = (table.iloc[-1] * late).round()
        versions[week] = table
    return truth, versions


def visits_for(truth, versions, since="2024-10-05"):
    """The share of emergency visits moves a week before the admissions. The last place has none, as Puerto Rico."""
    share = (truth.shift(-1).ffill() / POPULATION * 1e5 / 300).drop(columns=PLACES[-1])
    return {v: share[:v] for v in versions if v >= pd.Timestamp(since)}


class Model(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.truth, cls.versions = made_up()
        cls.visits = visits_for(cls.truth, cls.versions)
        cls.history = f.History(cls.versions, POPULATION, cls.visits)
        cls.newest = cls.history.versions[-1]
        cls.table = f.forecast(f.Examples(cls.history), cls.newest, bags=2)

    def test_it_never_looks_ahead(self):
        week = pd.Timestamp("2025-01-04")
        before = lambda tables: {v: t for v, t in tables.items() if v <= week}
        then = f.History(before(self.versions), POPULATION, before(self.visits))
        a, b = (f.forecast(f.Examples(h), week, bags=1) for h in (self.history, then))
        np.testing.assert_allclose(a.to_numpy(), b.to_numpy(), rtol=1e-9)

    def test_emergency_visits_count_from_when_they_were_shared(self):
        without = f.History(self.versions, POPULATION)
        early, late = pd.Timestamp("2024-03-02"), pd.Timestamp("2025-01-04")
        a, b = (f.forecast(f.Examples(h), early, bags=1) for h in (self.history, without))
        np.testing.assert_allclose(a.to_numpy(), b.to_numpy(), rtol=1e-9)
        a, b = (f.forecast(f.Examples(h), late, bags=1)[.5] for h in (self.history, without))
        self.assertGreater(np.abs(a / b - 1).max(), .01)
        came = np.array([self.truth.loc[late + (ahead + 1) * f.WEEK, place] for ahead, place in a.index])
        self.assertLess(np.abs(np.log(a / came)).mean(), np.abs(np.log(b / came)).mean())

    def test_late_reports_are_made_up_for(self):
        true, seen, fixed = self.truth.loc[self.newest].to_numpy(), self.history.seen[self.newest][-1], self.history.counts[self.newest][-1]
        self.assertGreater(np.abs(seen / true - 1).mean(), .09)
        self.assertLess(np.abs(fixed / true - 1).mean(), .03)

    def test_a_state_that_did_not_report_keeps_its_last_count(self):
        versions = {v: t.copy() for v, t in self.versions.items()}
        versions[self.newest].loc[self.newest, "K"] = 3
        history = f.History(versions, POPULATION, self.visits)
        k = PLACES.index("K")
        self.assertGreater(self.history.seen[self.newest][-2, k], 100)
        self.assertAlmostEqual(history.counts[self.newest][-1, k], history.counts[self.newest][-2, k])
        middle = f.forecast(f.Examples(history), self.newest, bags=1).loc[(0, "K"), .5]
        self.assertGreater(middle, .4 * self.truth.loc[self.newest, "K"])

    def test_the_forecast_has_every_number_in_order(self):
        self.assertEqual(self.table.shape, (4 * len(PLACES), 23))
        self.assertTrue((np.diff(self.table.to_numpy(), axis=1) >= 0).all() and (self.table.to_numpy() >= 0).all())
        update.check(update.rounded(self.table), self.history)

    def test_wrong_forecasts_are_stopped(self):
        for spoil in (lambda t: t * 5, lambda t: t.iloc[1:], lambda t: t.mul(np.where(t.index.get_level_values("location") == "C", np.nan, 1), axis=0), lambda t: t.iloc[:, ::-1].set_axis(t.columns, axis=1)):
            with self.assertRaises(AssertionError):
                update.check(spoil(self.table.copy()), self.history)

    def test_it_learns_the_shape_of_a_season(self):
        ours, same, weeks = [], [], [w for w in self.history.versions if w.month in (12, 1, 2)][-18::3]
        examples = f.Examples(self.history)
        for week in weeks[:-1]:
            middle = f.forecast(examples, week, bags=1)[.5]
            for (ahead, place), value in middle.items():
                came = self.truth.loc[week + (ahead + 1) * f.WEEK, place] if week + (ahead + 1) * f.WEEK in self.truth.index else np.nan
                if np.isfinite(came):
                    ours.append(abs(np.log((value + 1) / (came + 1))))
                    same.append(abs(np.log((self.history.seen[week][self.history.row[week], PLACES.index(place)] + 1) / (came + 1))))
        self.assertLess(np.mean(ours), .7 * np.mean(same))


class Score(unittest.TestCase):
    def test_it_is_the_weighted_interval_score(self):
        rng = np.random.default_rng(3)
        q, y = np.sort(rng.gamma(2, 50, (40, 23)), axis=1), rng.gamma(2, 50, 40)
        total = .5 * np.abs(y - q[:, 11])
        for k in range(11):
            alpha, low, high = 2 * f.QUANTILES[k], q[:, k], q[:, 22 - k]
            total += alpha / 2 * ((high - low) + 2 / alpha * np.maximum(low - y, 0) + 2 / alpha * np.maximum(y - high, 0))
        np.testing.assert_allclose(score.wis(q, y), total / 11.5)

    def test_every_forecast_meets_the_week_it_was_for(self):
        weeks = pd.date_range("2025-01-04", periods=6, freq="7D")
        counts = pd.DataFrame({"US": range(100, 106), "A": range(10, 16)}, index=weeks).rename_axis(columns="location")
        index = pd.MultiIndex.from_product([[weeks[1]], range(4), ["US", "A"]], names=score.KEYS)
        came = score.happened(pd.DataFrame(index=index), counts)
        self.assertEqual(list(came), [101, 11, 102, 12, 103, 13, 104, 14])


if __name__ == "__main__":
    unittest.main()
