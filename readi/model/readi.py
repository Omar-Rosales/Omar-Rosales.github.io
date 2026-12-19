"""The Reproducible Area Deprivation Index (ReADI) for any release of the American Community Survey.

This is an independent implementation of the method that Gladish, Phillips and Rehkopf published in JAMA Network Open in 2026
(doi.org/10.1001/jamanetworkopen.2025.46800). It starts from the survey's estimates for every
tract or county and gives each one a score and a rank from 0 (least deprived) to 100 (most deprived).

1. Seventeen measures of income, education, work and housing are worked out.
2. Missing ones are filled in with the median of the neighbors in the same state, again and again until nothing changes. Then
   all are put on the same scale.
3. A factor analysis with one factor, where areas with more people count for more, finds how closely each measure follows
   deprivation. Regression turns that into the weight of each measure.
4. The score is the weighted sum, and the rank is the share of areas with a lower score.
"""
import numpy as np
import pandas as pd

MEASURES = ["MEDFI", "INCDIS", "BELPL", "PL150", "EDU9YR", "HSDPNHIGH", "EMPWC", "UNEMP", "MEDHV", "MEDRNT", "MEDMORT",
            "OWN", "SNGPNT", "NOVEH", "NOINT", "NOPLUM", "CROWD"]


def fill(values, neighbors):
    """Fills every missing value with the median of its neighbors. Filled values help their own neighbors in the next round.

    neighbors is (start, other): the neighbors of area i are other[start[i]:start[i + 1]].
    """
    values, (start, other) = np.array(values, float), neighbors
    while True:
        new = {}
        for i in np.flatnonzero(np.isnan(values)):
            near = values[other[start[i]:start[i + 1]]]
            near = near[~np.isnan(near)]
            if len(near):
                new[i] = np.median(near)
        if not new:
            return values
        values[list(new)] = list(new.values())


def measures(t):
    """The seventeen measures from the survey's estimates. A share of nothing counts as zero, and one of something unknown is unknown."""
    share = lambda part, whole: np.where(part.isna() | whole.isna(), np.nan, 100 * part / whole.where(whole > 0, np.inf))
    return pd.DataFrame({
        "MEDFI": t.median_income,
        "INCDIS": np.log(100 * (t.income_low + 1) / (t.income_high + 1)),
        "BELPL": share(t.poor_households, t.poverty_households),
        "PL150": share(t.poor_people, t.poverty_people),
        "EDU9YR": share(t.no_diploma, t.adults),
        "HSDPNHIGH": share(t.bachelors, t.adults),
        "EMPWC": share(t.white_collar, t.workers),
        "UNEMP": share(t.unemployed, t.labor_force),
        "MEDHV": t.median_value,
        "MEDRNT": t.median_rent,
        "MEDMORT": t.median_mortgage,
        "OWN": share(t.owners, t.homes),
        "SNGPNT": share(t.single_parents, t.households),
        "NOVEH": share(t.no_vehicle, t.vehicle_households),
        "NOINT": share(t.no_connection, t.connection_households),
        "NOPLUM": np.log(100 * (t.no_plumbing + 1) / (t.plumbing_homes + 1)),
        "CROWD": share(t.crowded, t.crowding_homes),
    })[MEASURES]


def one_factor(r, tolerance=.001, most=50):
    """Loadings of a single factor by principal axes, starting from how well the other measures predict each one."""
    r = r.copy()
    shared = 1 - 1 / np.diag(np.linalg.inv(r))
    total = shared.sum()
    for _ in range(most):
        np.fill_diagonal(r, shared)
        size, vectors = np.linalg.eigh(r)
        loadings = vectors[:, -1] * np.sqrt(size[-1])
        shared = loadings ** 2
        if abs(shared.sum() - total) <= tolerance:
            break
        total = shared.sum()
    return loadings


def score(x, people):
    """Scores, ranks, loadings and weights. x has one row for each area and one column for each measure."""
    z = ((x - x.mean()) / x.std()).to_numpy()
    w = np.log(np.asarray(people, float))
    w = w / w.sum()
    centered = z - w @ z
    cov = centered.T @ (centered * w[:, None])
    r = cov / np.sqrt(np.outer(np.diag(cov), np.diag(cov)))
    loadings = one_factor(r)
    loadings *= np.sign(loadings[MEASURES.index("PL150")])       # higher means more deprived
    weights = np.linalg.solve(np.corrcoef(z.T), loadings)        # here every area counts the same, as in the published index
    raw = pd.Series(z @ weights, x.index)
    rank = (100 * (raw.rank(method="min") - 1) / (len(raw) - 1)).round().astype(int)      # like percent_rank in R
    return raw, rank, pd.DataFrame({"loading": loadings, "weight": weights}, index=MEASURES)


GROUPS = {"quartile": 4, "quintile": 5, "decile": 10}


def ranks(score, states):
    """The rank from 0 to 100 and the quartile, quintile and decile of every area, in the country and in its state.

    In all of them a higher number means more deprived. The groups are those of the RANK command in SPSS with NTILES: the whole
    part of 1 + rank x groups / (areas + 1), where equal scores share the average of their ranks. A state with fewer areas than
    groups has no groups, and one with a single area has no rank.
    """
    out = pd.DataFrame(index=score.index)
    for name, g in (("us", score.groupby(np.zeros(len(score)))), ("state", score.groupby(states))):
        n, middle = g.transform("size"), g.rank(method="average")
        out[f"readi_{name}_rank"] = (100 * (g.rank(method="min") - 1) / (n - 1).where(n > 1)).round().astype("Int64")
        for group, k in GROUPS.items():
            out[f"readi_{name}_{group}"] = (1 + middle * k // (n + 1)).where(n >= k).astype("Int64")
        out[f"{name}_20"] = (middle * 20 // (n + 1)).astype(int)         # all three groups follow from this one, from 0 to 19
    return out
