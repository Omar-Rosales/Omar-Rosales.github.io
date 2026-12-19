"""Makes the files that people download: the index and everything behind it, with a data dictionary and a read-me.

finish.py calls this. There is one zip file for counties, one for census tracts and one for block groups. Because the last two
are large, there is also one for each of their releases.
"""
import io
import json
import zipfile
from datetime import date
from pathlib import Path

import pandas as pd

import readi
from build import NAMES

PAGE = Path(__file__).resolve().parent.parent
STATES = dict(zip(
    "01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56".split(),
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split()))
WHAT = {"county": ("counties", "county", 5), "tract": ("tracts", "census tract", 11), "block_group": ("block-groups", "census block group", 12)}
ADDRESS = "https://omar-rosales.github.io/deprivation-index/"

# column, meaning, unit, possible values, name in Stanford's files, Census table
MEASURES = [
    ("median_income", "Half of the households have a higher income than this.", "dollars of the last year of the period", "up to 250,001, which means more than $250,000", "MEDFI", "B19013"),
    ("income_disparity", "Households with less than $20,000 a year compared with those with $100,000 or more: ln(100 x (low + 1) / (high + 1)). A higher value means more low incomes for every high one.", "logarithm", "", "INCDIS", "B19001"),
    ("poverty", "Households with an income below the poverty line.", "% of households", "0 to 100", "BELPL", "B17017"),
    ("poverty_150", "People with an income below 1.5 times the poverty line.", "% of people", "0 to 100", "PL150", "C17002"),
    ("no_diploma", "Adults of 25 or older without a high school diploma.", "% of adults", "0 to 100", "EDU9YR", "B15003, and B15002 through 2007-2011"),
    ("bachelors", "Adults of 25 or older with a bachelor's degree or more.", "% of adults", "0 to 100", "HSDPNHIGH", "B15003, and B15002 through 2007-2011"),
    ("white_collar", "Workers with a job in management, business, science, the arts, sales or an office.", "% of workers", "0 to 100", "EMPWC", "C24010"),
    ("unemployment", "People in the civilian labor force who are looking for work.", "% of the labor force", "0 to 100", "UNEMP", "B23025, and B23001 through 2006-2010"),
    ("median_home_value", "Half of the homes lived in by their owners are worth more than this.", "dollars of the last year of the period", "", "MEDHV", "B25077"),
    ("median_rent", "Half of the renters pay more than this a month, with utilities.", "dollars of the last year of the period", "", "MEDRNT", "B25064"),
    ("median_mortgage", "Half of the owners with a mortgage pay more than this a month for their home.", "dollars of the last year of the period", "", "MEDMORT", "B25088"),
    ("home_ownership", "Homes lived in by their owners.", "% of occupied homes", "0 to 100", "OWN", "B25003"),
    ("single_parents", "Households of one parent with children under 18. Through 2014-2018 they also count when the parent lives with a partner.", "% of households", "0 to 100", "SNGPNT", "B11012, and B11005 through 2014-2018"),
    ("no_vehicle", "Households without a car, truck or van.", "% of households", "0 to 100", "NOVEH", "B25044"),
    ("no_connection", "Households without internet at home. Through 2012-2016 it is households without a phone.", "% of households", "0 to 100", "NOINT", "B28002, and B25043 through 2012-2016"),
    ("no_plumbing", "Homes without complete plumbing, as ln(100 x (homes without + 1) / (all homes + 1)). A higher value means more of them.", "logarithm", "", "NOPLUM", "B25049"),
    ("crowding", "Homes with more than one person per room.", "% of occupied homes", "0 to 100", "CROWD", "B25014"),
]


GROUPS = [f"readi_{where}_{what}" for where in ("us", "state") for what in ("rank", *readi.GROUPS)]


def span(year):
    return f"{year - 4}-{year}"


def dictionary(level, example):
    _, one, digits = WHAT[level]
    all_of, few = one.replace("county", "countie") + "s", " It is empty where the state has fewer counties than groups." if level == "county" else ""
    head = [
        ("geoid", f"The Census code of the {one}. Use it to join this table to other data." + (" The first five digits are the county." if level != "county" else " The first two digits are the state."), f"text with {digits} digits", "", "GEOID", ""),
        ("state", "The state, in two letters.", "text", "the 50 states and DC", "State", ""),
        ("county", "The name of the county.", "text", "", "County", ""),
        ("years", "The five years of surveys that the row is made from.", "text", "2005-2009 to the newest release", "", ""),
        ("population", "People who live there.", "people", "1 or more", "", "B01003"),
        ("readi_us_rank", f"The index. It is the share of all {all_of} in the country that are less deprived in the same five years. 0 is the least deprived and 100 the most.", "national percentile", "0 to 100", "ReADI_NR", ""),
        ("readi_us_quartile", f"All {all_of} of the country in 4 equal groups.", "quarter of the country", "1 (least deprived) to 4", "", ""),
        ("readi_us_quintile", f"All {all_of} of the country in 5 equal groups.", "fifth of the country", "1 (least deprived) to 5", "", ""),
        ("readi_us_decile", f"All {all_of} of the country in 10 equal groups.", "tenth of the country", "1 (least deprived) to 10", "", ""),
        ("readi_state_rank", f"The rank within the state: the share of the {all_of} of the same state that are less deprived. DC counts as a state.", "state percentile", "0 to 100", "", ""),
        ("readi_state_quartile", f"All {all_of} of the state in 4 equal groups.{few}", "quarter of the state", "1 (least deprived) to 4", "", ""),
        ("readi_state_quintile", f"All {all_of} of the state in 5 equal groups.{few}", "fifth of the state", "1 (least deprived) to 5", "", ""),
        ("readi_state_decile", f"All {all_of} of the state in 10 equal groups.{few}", "tenth of the state", "1 (least deprived) to 10", "", ""),
        ("readi_score", "The score that the rank comes from. A higher score means more deprived. Compare scores only within the same five years.", "standard deviations", "about -3 to 5", "ReADI_Raw", ""),
        ("filled", "How many of the numbers from the Census were missing and came from the neighbors instead.", "count", "0 or more", "", ""),
    ]
    rows = [(c, m, u, v, example.get(c, ""), s, t) for c, m, u, v, s, t in [*head, *MEASURES]]
    return pd.DataFrame(rows, columns=["column", "what_it_means", "unit_or_type", "possible_values", "example", "name_in_stanfords_files", "census_table"])


def table(level, year, t, names):
    d = pd.DataFrame({"geoid": t.GEOID, "state": t.GEOID.str[:2].map(STATES), "county": t.GEOID.str[:5].map(names), "years": span(year), "population": t.population,
                      **{c: t[c].astype("Int64") for c in GROUPS}, "readi_score": t.readi_score.round(4), "filled": t.filled})
    for c in NAMES.values():
        d[c] = t[c].round().astype("Int64") if c.startswith("median_") else t[c].round(3)
    return d


def read_me(level, files, years):
    many, one, digits = WHAT[level]
    first, last, day = span(min(years)), span(max(years)), date.today()
    title = f"Area deprivation index (ReADI) for U.S. {'census ' if level != 'county' else ''}{many.replace('-', ' ')}, {first}" + ("" if first == last else f" to {last}")
    today = f"{day:%B} {day.day}, {day.year}"
    lines = [title.upper(), "", f"How deprived every {one} of the 50 states and D.C. is compared with the rest of the country, {'in every five-year release of the American Community Survey' if first != last else f'from the {first} release of the American Community Survey'}. One row is one {one}{' in one release' if first != last else ''}.", "",
             "THE FILES", *(f"- {f}: the data{'' if len(files) == 1 else ' for ' + f[-13:-4].replace('-', ' to ')}" for f in files), "- data-dictionary.csv: what every column means, with its unit, its possible values, an example, its name in Stanford's files and its Census table", "- read-me.txt: this page", "",
             "GOOD TO KNOW",
             "- The index describes places, not people. Not everyone in a deprived neighborhood is deprived.",
             "- Ranks compare places within the same five years. A place can move up because others moved down.",
             "- In the quartiles, quintiles and deciles, 1 is the least deprived group. They are cut like the RANK command in SPSS does with NTILES: the whole part of 1 + rank x groups / (areas + 1).",
             "- Columns with us in their name compare a place with the whole country, and columns with state compare it with its own state.",
             "- The releases overlap. 2018-2022 and 2019-2023 share four of their five years. For change over time, compare periods that do not overlap, such as 2010-2014, 2015-2019 and 2020-2024.",
             "- Tract and block group codes change with every census. The release for 2005-2009 uses the tracts of 2000, the releases that end in 2010 to 2019 use those of 2010, and the newer ones use those of 2020.",
             "- Connecticut has planning regions instead of counties from 2018-2022 on, so its codes changed.",
             "- Phones stand in for internet through 2012-2016, because the survey had not asked about internet for five years yet. The question about single parents changed with 2015-2019.",
             "- A missing number is filled in with the median of the neighbors. The column filled says how many of the 17 were. A median that is not larger than its own margin of error counts as missing, as in the tables of the Census Bureau.",
             *(["- For block groups the survey gave no unemployment before 2007-2011, and no internet in 2013-2017. There they have the number of their census tract."] if level == "block_group" else []),
             "- Puerto Rico is not ranked. Places where nobody lives have no row.", "",
             "HOW TO OPEN IT", "- Excel: choose Data, then From Text/CSV, and set geoid to Text. Otherwise the codes lose a zero at the start.",
             f'- Python: pd.read_csv("{files[0]}", dtype={{"geoid": str}})', f'- R: readr::read_csv("{files[0]}", col_types = readr::cols(geoid = "c"))', "",
             "WHERE IT COMES FROM", "- Data: the summary files of the American Community Survey, U.S. Census Bureau. The Census Bureau has not reviewed this index.",
             "- Method: the Reproducible Area Deprivation Index of Gladish, Phillips and Rehkopf, which Stanford University hosts. They posted two releases, 2011-2015 and 2018-2022. These files were made from the Census data with new code that follows their method. They did not make or review these files.",
             f"- How it was made and checked: {ADDRESS}", "",
             "LICENSE", "- These files are under Creative Commons Attribution 4.0 International (CC BY 4.0). You may use, change and share them, also in commercial work, if you give credit as below and say what you changed. https://creativecommons.org/licenses/by/4.0/", "",
             "HOW TO CITE IT", "Please cite the method and these files:",
             "- Gladish N, Phillips RL, Rehkopf DH. Estimation of mortality via the Neighborhood Atlas and reproducible area deprivation indices. JAMA Netw Open. 2026;9(1):e2546800. https://doi.org/10.1001/jamanetworkopen.2025.46800",
             f"- Rosales O. {title}. {day.year}. Accessed {today}. {ADDRESS}", "",
             "QUESTIONS", "Omar Rosales, omar.rosales@cuanschutz.edu", ""]
    return "\ufeff" + "\r\n".join(lines)


def write(path, level, files, years, book):
    """files: {name: the table as CSV}"""
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, raw in files.items():
            z.writestr(name, raw)
        z.writestr("data-dictionary.csv", as_csv(book))
        z.writestr("read-me.txt", read_me(level, list(files), years).encode("utf-8"))
    return path.stat().st_size


def as_csv(d):
    return d.to_csv(index=False, lineterminator="\r\n").encode("utf-8-sig")


def main(tables, facts, folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    names = json.loads((PAGE / "data/names.json").read_text())
    sizes = {}
    for level, years in tables.items():
        many = WHAT[level][0]
        parts = {y: table(level, y, t, names) for y, t in sorted(years.items())}
        newest = parts[max(parts)]
        example = newest[newest.geoid.str.startswith("08031")].iloc[0].to_dict()                       # the first one in Denver
        book = dictionary(level, example)
        assert list(book.column) == list(newest.columns), "The dictionary does not have the same columns as the data"
        files = {f"readi-{many}.csv": as_csv(pd.concat(parts.values()))} if level == "county" else {f"readi-{many}-{span(y)}.csv": as_csv(d) for y, d in parts.items()}
        sizes[level] = {"rows": sum(len(d) for d in parts.values()), "all": write(folder / f"readi-{many}.zip", level, files, years, book)}
        if level != "county":
            for y, (name, raw) in zip(parts, files.items()):
                sizes[level][y] = write(folder / f"{name[:-4]}.zip", level, {name: raw}, [y], book)
        if level == "tract":
            (PAGE / "data/dictionary.json").write_text(json.dumps([{"column": r.column, "meaning": r.what_it_means, "unit": r.unit_or_type, "values": r.possible_values,
                                                                   "example": str(r.example), "table": r.census_table} for r in book.itertuples()], ensure_ascii=False, separators=(",", ":")) + "\n")
    (PAGE / "data/downloads.json").write_text(json.dumps(sizes, separators=(",", ":")) + "\n")
    print("\nDownloads:", sizes)
