# Omar Rosales, personal website

**[omar-rosales.github.io](https://omar-rosales.github.io)**

I'm Omar Rosales, MPH, MS, a biomedical informatician and epidemiologist in the Denver area. The site has my [projects](https://omar-rosales.github.io/projects.html), my [papers](https://omar-rosales.github.io/publications.html) and a set of [free tools and data for health research](https://omar-rosales.github.io/tools.html), among them a [heat wave finder](https://omar-rosales.github.io/heat-waves/), a [smoke day finder](https://omar-rosales.github.io/smoke-days/), a [deprivation index](https://omar-rosales.github.io/deprivation-index/), [drive times to cancer centers](https://omar-rosales.github.io/drive-times/), [joinpoint trend charts](https://omar-rosales.github.io/trend-charts/) and a weekly [flu forecast](https://omar-rosales.github.io/flu-forecast/).

[![Tests and publishing](https://github.com/Omar-Rosales/omar-rosales.github.io/actions/workflows/publish.yml/badge.svg)](https://github.com/Omar-Rosales/omar-rosales.github.io/actions/workflows/publish.yml)

Every tool is compared with a source that I did not make, and the tests run before each update. The page on [how the work is checked](https://omar-rosales.github.io/checks.html) has the results. To run the tests yourself, run `node --test` in this folder. It needs Node 22 and nothing else.

These are the source files for the site. It is built with [Quarto](https://quarto.org) and published to GitHub Pages. Every change saved to the `main` branch goes online in about two minutes.

## Where things are

| To change | Edit |
|---|---|
| Home and About pages | `index.qmd`, `about.qmd` |
| Jobs and education, on the Experience page and the CV | `_work.qmd` |
| Awards and memberships, on the Experience page and the CV | `_service.qmd` |
| Skills on the CV | `cv.qmd` |
| A project | its file in `projects/` |
| The page on how the work is checked | `checks.qmd`. A test compares every number on it with the project page that it points to, so change the project page first |
| The checks that run in a visitor's browser, at the top of that page | `assets/live-checks.js` has the checks and the published answers. After changing it, run `node tools/make_live_checks.mjs`, which writes the table in `templates/live-checks.html` |
| The page on KPIs | `kpis.qmd`. The scorecard on it is counted at each build by `tools/quality_report.mjs`, which also holds the targets. The KPIs of the projects come from the lines `kpi` and `kpi-use` at the top of each file in `projects/` |
| The page on inspections | `inspections.qmd`. Its sheet for each tool is counted from the files. Its record of runs comes from GitHub (`tools/run_record.mjs` writes `data/run-record.json`) |
| Audits that a person started, such as the accessibility scores | `data/audits.json`. Change it after a new audit |
| The four checks on the home page | The list under "How I know the numbers are right" in `index.qmd`. The same test covers them |
| Counts that pages state, such as the number of tests and how far each data set goes | Nothing to edit. `tools/site_facts.mjs` counts them at each build and writes `_variables.yml`. A page uses one as `{{< var tests >}}` |
| The skills with the projects behind them, on the Experience page | Nothing to edit. `templates/skills.ejs` makes the list from the `tools`, `methods` and `data` lines at the top of each file in `projects/` |
| The home page in Spanish | `es/index.qmd`. It is shorter than the English one and has its own text |
| The Tools page | `tools.qmd`. Each tool also has a file in `projects/` that tells how it was made |
| What search engines are told about me (job title, degrees, profiles elsewhere) | `assets/identity.html` |
| What search engines are told about each tool and data set | `tools/site-data.json`. A new tool has to be added there |
| The notice to Bing and other search engines when a page changes | `tools/tell_search_engines.mjs`. The file with the long name of letters and digits at the top level is its key, and it has to stay |
| Hidden text that holds the room for a tool's first answer, so the page does not jump while it loads | The `hold` spans near the top of each tool's `index.qmd`. When a tool's first place or wording changes, change that text too |
| The picture on the About page | `data/timeline.yml` for jobs and degrees. Papers are added by themselves |
| The dashboard that visitors can open | `dashboards/colorado-at-a-glance.html`. Its pictures are in `assets/img/` |
| The rate calculator | the folder `rate-calculator/`, described below |
| The exposure linker | the folder `exposures/`. `link.js` calls the code of the six tools, `county.js` puts the county table together, and `link_exposures.py` is the Python version. After changing it, run `python exposures/tests/make_cases.py` and the tests |
| The SIR calculator | the folder `sir-calculator/`. `sir.js` has the arithmetic, `sir_calculator.py` is the Python version, and `tests/make_cases.py` saves the answers that the tests compare. After changing the example, run `node tools/make_sir_chart.mjs` |
| The county population finder | the folder `populations/`. `pop.js` reads the files and adds up the people, `county_populations.py` is the Python version, and `data/` holds the populations as the job on the branch `new-tools` built them from the county file of NCI's SEER Program (`data/summary.json` has the comparison with the Census Bureau's file). `tests/make_cases.py` saves the answers that the tests compare. |
| The comorbidity calculator | the folder `comorbidity/`. `score.js` has the rules and the scores, `table.js` reads a pasted table, and `comorbidity.py` is the Python version. `tests/make_codes.py` holds the code lists with their sources and writes `codes.js`. `tests/make_cases.py` holds NCI's macro written out step by step and saves the answers that the tests compare with. Run both after changing a list or a rule, and `node tools/make_comorbidity_example.mjs`, which writes the example into the page |
| The lung screening eligibility checker | the folder `lung-screening/`. `rules.js` has the six sets of criteria and the rules, `table.js` reads a pasted table, and `lung_screening.py` is the Python version. `tests/make_cases.py` saves the answers that the tests compare. After changing the example, the sentences or the rules, run `node tools/make_lung_example.mjs`. |
| The rurality finder | the folder `rurality/`. `match.js` has the rule for the edition and the lookups, `rurality.py` is the Python version, and `data/` holds the codes as the job on the branch `new-tools` built them from the files of USDA and NCHS (`data/summary.json` lists the sources with their checksums). `tests/make_cases.py` saves the answers that the tests compare. |
| The social vulnerability finder | the folder `social-vulnerability/`. `match.js` has the three rules for the edition, `social_vulnerability.py` is the Python version, and `data/` holds the ranks of CDC's seven editions, built by the same job. |
| The joinpoint trend chart maker | the folder `trend-charts/`, described below |
| The flu forecast | the folder `flu-forecast/`, described below. It updates itself each week |
| The COVID-19 and RSV forecasts | the folders `covid-forecast/` and `rsv-forecast/`. They use the model, the page scripts and the weekly job of the flu forecast, which take the illness as a setting. `python flu-forecast/model/backtest.py HUB covid` tests one on past weeks, with a copy of its own folder of CDC |
| The heat wave finder | the folder `heat-waves/`, described below. It updates itself too |
| The cold wave finder | the folder `cold-waves/`, described below. It updates itself too |
| The deprivation index | the folder `deprivation-index/`, described below. It adds new years by itself |
| The smoke day finder | the folder `smoke-days/`, described below. It updates itself each week |
| The air pollution finder | the folder `air-pollution/`, described below with the tools about places |
| The pesticide use finder | the folder `pesticide-use/`, described below with the tools about places |
| The light at night finder | the folder `light-at-night/`, described below |
| The drive time finder | the folder `drive-times/`, described below |
| The dialysis drive time finder | the folder `dialysis-drive-times/`, described below |
| The hot spot tracker | the folder `hot-spots/`, described below |
| The cancer pattern explorer | the folder `cancer-patterns/`, described below |
| The census tract converter | the folder `tract-converter/`, described below |
| What these and other tools about places share | the folder `places/`, described below |
| The tools in Spanish | `calculadora-de-tasas/index.qmd`, `graficas-de-tendencias/index.qmd` and the folders `indice-de-marginacion/` and `mortalidad-por-cancer/`, described below |
| Papers | `data/publications.yml` |
| Conference presentations | `data/presentations.yml` |
| Name and credentials at the top of every page | `title` under `navbar` in `_quarto.yml`. The CV has its own copy at the top of `cv.qmd` |
| Email and links in the footer | `_quarto.yml`. The CV has its own copy at the top of `cv.qmd` |
| Colors and fonts | the top of `styles/site.scss`. The lines of the map on the home page take their eleven blues from `assets/site-script.html`. Charts of data keep their own color scales, which are set in each tool |
| Photo | replace `assets/img/omar-rosales.jpg` and keep the name |

You can edit any of these files on github.com. Open the file, choose the pencil, make the change and commit it.

## Add a project

Copy a file in `projects/`, rename it, and change the lines between the two `---` marks.

| Line | What it does |
|---|---|
| `title`, `description` | the heading and the sentence under it |
| `order` | position in the list, with 1 first |
| `featured: true` | makes its point larger and lighter on the home page map. With `number` and `number-label`, it also appears under Selected projects |
| `short` | its name on the home page map. Two or three short words fit best |
| `area` | the place on the small map, and the row it counts toward on the Projects page. Use `us`, a state such as `new-mexico`, a list such as `[arizona, texas]`, or `houston`, `harris`, `border` or `cities` |
| `place` | the same area in words |
| `themes` | the filters it appears under. Choose from Informatics, Modeling, Clinical data, Maps and Registries |
| `live`, `live-label` | adds a button that opens a working version. Put that page in `dashboards/` |
| `live-es` | adds a second button for the version in Spanish |
| `tool: true` | keeps it out of the list of projects, because it is on the Tools page. Its point on the home page map stays |
| `chart: true`, `trend-chart: true`, `flu-chart: true`, `heat-maps: true` | shows that picture at the top instead of a map. Only the tools use them |
| `still`, `still-alt` | shows this image at the top instead of a map, with its description |
| `org`, `data`, `methods`, `tools` | the facts under the heading. Leave one out and it does not appear. Together with `themes`, they decide where the project sits on the home page map |

A Jupyter notebook works too. Save it in `projects/` with its output, and put the same lines in a raw cell at the top.

## The rate calculator

Everything is in `rate-calculator/`.

| File | What it does |
|---|---|
| `index.qmd` | the words on the page |
| `age_adjusted_rates.py` | the Python version, shown in full on the page |
| `rates.js` | the same arithmetic for the page |
| `table.js` | reads a pasted table, finds its columns and explains mistakes |
| `page.js` | everything people see and press, and the example with four made-up counties |
| `words.js` | every sentence that the page makes itself, in English and in Spanish |
| `calculator.css` | how it looks. The chart is styled in `styles/site.scss`, because the home page shows it too |
| `tests/` | published answers, answers from the Python version, and tables in many layouts |

The tests run each time the site is published. If one fails, nothing goes online and GitHub sends an email. To run them on your computer, use `node --test rate-calculator/tests/*.test.mjs`.

After changing the Python, run `python rate-calculator/tests/make_cases.py` and make the same change in `rates.js` until the tests pass. After changing the example, run `node tools/make_rate_chart.mjs`, which redraws the chart on the home page.

## The joinpoint trend chart maker

Everything is in `trend-charts/`.

| File | What it does |
|---|---|
| `index.qmd` | the words on the page |
| `trend_charts.py` | the Python version, shown in full on the page. It also draws the figure with matplotlib |
| `trends.js` | the same math for the page |
| `figure.js` | draws the chart as one SVG, in any size |
| `read.js` | reads tables of rates or counts and the files that Joinpoint exports |
| `counts.js` | rates, proportions and percents from counts, with the standard errors of NCI's program |
| `time.js` | quarters, months, weeks, days and periods as numbers for the math, and as words for the chart and the tables |
| `save.js` | turns the drawing into PNG and SVG files |
| `page.js` | everything people see and press |
| `more.js` | the tables of models and estimates, the table of pairs of groups, and the settings written as Python code |
| `words.js` | every sentence that the page makes itself, in English and in Spanish |
| `example.js` | the rates that the page starts with, from NCI's sample data |
| `charts.css` | how the page looks |
| `tests/` | NCI's published answers and exported tables, answers from the Python version, tables in many layouts, and figures in every size |

These tests also run each time the site is published. To run them on your computer, use `node --test trend-charts/tests/*.test.mjs`.

After changing the math in the Python, run `python trend-charts/tests/make_cases.py` and make the same change in `trends.js` until the tests pass. After changing `figure.js` or the example, run `node tools/make_trend_chart.mjs`, which redraws the chart on the home page.

## The flu forecast

Everything is in `flu-forecast/`. A job on GitHub, `.github/workflows/flu-forecast.yml`, looks for CDC's new counts on Wednesdays and a few more times in the days after. When there is a new week it makes the forecast, saves it, rewrites the page's data and publishes the site. You can also start it by hand from the Actions tab, under Update the flu forecast.

The same run then makes the COVID-19 and RSV forecasts from CDC's folders for those illnesses. If one of them fails, its page stays as it was, the other forecasts still go online, and the run ends as failed so that the problem shows.

| File | What it does |
|---|---|
| `index.qmd` | the words on the page |
| `model/forecast.py` | the model, shown in full on the page |
| `model/older_records.py`, `model/older-records.csv.gz` | older flu records that the model also learns from, and how they are read. `model/build_older.py` made the file |
| `model/update.py` | the weekly job. It stops, and nothing changes online, if a forecast cannot be right |
| `model/score.py` | compares forecasts with what happened, and with CDC's baseline and combined forecast |
| `model/backtest.py` | remakes the forecast for every past week and scores it |
| `model/tested.csv.gz`, `model/tested-scores.json` | what the backtest found |
| `forecasts/` | one file for each live forecast, from the day it was made. Do not change these, they are the record |
| `data/` | what the page reads. The weekly job writes it |
| `figure.js`, `words.js`, `page.js`, `flu.css` | the chart, the sentences, what people press, and how it looks |
| `disease.js` | what differs between the flu, COVID-19 and RSV on the page, such as the months of a season and the names of the files |
| `_tool.qmd`, `_score.qmd`, `_download.qmd`, `others.css` | the parts of the page that the COVID-19 and RSV pages share |
| `tests/` | the model on made-up seasons, the chart and the sentences, and the data files. `tests/other.mjs` holds the checks of the COVID-19 and RSV pages |

After changing the model, run `python flu-forecast/model/backtest.py HUB`, where `HUB` is a copy of [CDC's folder](https://github.com/cdcepi/FluSight-forecast-hub). It takes about twenty minutes. Then update the numbers in the text of `flu-forecast/index.qmd` and `projects/flu-forecast.qmd`. After changing `figure.js` or `words.js`, run `node tools/make_flu_chart.mjs`, which redraws the parts on the home page.

From June to September there are no forecasts, and the page says so. The job starts again by itself in October. If CDC moves its files, the job fails and GitHub shows it in red under Actions.

## The heat wave finder

Everything is in `heat-waves/`. A job on GitHub, `.github/workflows/heat-waves.yml`, renews the current summer every Thursday from May to October and on the first Thursday of the other months. It checks the numbers, saves them and publishes the site. You can also start it by hand from the Actions tab, under Update the heat waves.

| File | What it does |
|---|---|
| `index.qmd` | the words on the page |
| `model/places.py` | finds the squares of the climate grids where people live. It ran once, and `model/places/` holds the result |
| `model/build.py` | gets the temperature and the humidity and works out the heat index of every county and day. In NOAA's files a high belongs to the day before, and a low to its own date |
| `model/moisture.py` | compares the humidity with airports. It ran once, for 2010 to 2026 |
| `model/finish.py` | finds the limits, the hot days and the heat waves, and writes `data/` |
| `model/update.py` | the weekly job |
| `model/heat_exposure.py` | the Python version, for adding heat to a table |
| `data/` | what the page and the Python version read. The job writes it |
| `data.js`, `exposure.js`, `list.js`, `add.js`, `table.js` | read the files, find the heat waves, understand a pasted list, add heat to it, and make the file with every county |
| `map.js`, `figure.js`, `words.js`, `page.js`, `heat.css` | the map, the charts, the sentences, what people press, and how it looks |
| `tests/` | the page against the Python version, lists in many layouts, and the numbers themselves |

After changing `heat_exposure.py`, run `python heat-waves/tests/make_example.py` and make the same change in `exposure.js` and `add.js` until the tests pass. To build every year again, follow the steps at the top of `model/places.py`, `model/build.py`, `model/moisture.py` and `model/finish.py`, in that order. It downloads about 60 GB in all.

### Census tracts

The version on a grid of 1 kilometer is in `heat-waves/tracts/`. Its files are too large for this repository. They are in the release `heat-tracts`, under Releases, and the job that publishes the site brings them along. A second job, `.github/workflows/heat-tracts.yml`, looks on the 6th of each month whether NASA has a new summer. If so, it works it out, checks everything and publishes the site.

**The job needs a token from NASA**, which is free. Sign in at https://urs.earthdata.nasa.gov, choose Generate Token, and save it in this repository as a secret with the name `EARTHDATA_TOKEN`, under Settings, Secrets and variables, Actions. It works for 60 days. Without it the site stays as it is and the job only leaves a note. NASA puts a year online in the first months of the next one, so one fresh token each spring is enough. After saving it, start the job by hand from the Actions tab, under Update the heat by census tract.

| File | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks, on top of the styles of the heat wave finder |
| `model/daymet.py` | reads the daily highs and lows of Daymet, from Microsoft's open copy up to 2019 and from NASA after that |
| `model/squares.py` | finds the squares of 1 kilometer where people live, and their tract. It ran once |
| `model/days.py` | works out every day of one summer, with the humidity of the county version, and writes the zip file of that year |
| `model/files.py` | finds the limits, the hot days and the heat waves, and writes the files of the page and the download with every summer |
| `model/plan.py` | says which summers are missing |
| `model/tool.py` | becomes `heat_by_tract.py`, the Python version, through `places/model/make_python.py` |
| `data.js`, `match.js`, `words.js`, `page.js`, `dictionary.js` | read the files, add heat to a pasted list, the sentences, what people press, and the data dictionary |
| `tests/` | the page against the Python version, and `whole.mjs`, which looks at all files before they go online |

To try the page on your own computer, download `heat-tracts-site.zip` from the release and unzip it into `heat-waves/tracts/data`.

## The cold wave finder

Everything is in `cold-waves/`. It is the winter counterpart of the heat wave finder and uses its map, its list reader and its styles. A job on GitHub, `.github/workflows/cold-waves.yml`, renews the current winter every Friday from November to May and on the first Friday of the other months. It checks the numbers, saves them and publishes the site. You can also start it by hand from the Actions tab, under Update the cold waves.

A winter runs from November 1 to March 31 and has the number of the year in which it ends, so the winter of 2025-26 is 2026.

| File | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks, on top of the styles of the heat wave finder |
| `model/cold.py` | what a winter and a cold wave are |
| `model/build.py` | gets NOAA's daily temperatures and works out the low and the high of every county and day. NOAA's day ends in the morning, so a high belongs to the day before, and a low is the average of the files of its own date and of the next one |
| `model/finish.py` | finds the limits, the cold days and the cold waves, and writes `data/` |
| `model/update.py` | the weekly job |
| `model/check.py`, `model/compare.py` | hold the numbers against the daily records of 183 airports and write `model/checks.json`, which the pages quote. They ran once, and `python check.py fetch` gets the airport records again |
| `model/cold_exposure.py` | the Python version, for adding cold to a table |
| `data/` | what the page and the Python version read. The job writes it |
| `data.js`, `exposure.js`, `add.js`, `table.js` | read the files, find the cold waves, add cold to a pasted list, and make the file with every county |
| `figure.js`, `words.js`, `page.js` | the charts, the sentences and what people press |
| `tests/` | the page against the Python version, the files against each other, and the numbers that the pages quote |

The places come from `heat-waves/model/places/`. After changing `cold_exposure.py`, run `python cold-waves/tests/make_cases.py` and make the same change in `exposure.js` and `add.js` until the tests pass. To build every winter again, run `python build.py 1952 2027` and `python finish.py` in `cold-waves/model/`, with the year after the current one as the second number. It downloads about 30 GB. The pages `cold-waves/index.qmd` and `projects/cold-waves.qmd` ask for `tools/winters.lua`, which keeps the two years of a winter, as in 1951-52, on one line.

## The deprivation index

Everything is in `deprivation-index/`. A job on GitHub, `.github/workflows/deprivation-index.yml`, looks every Friday whether the Census Bureau has published the next five years of the American Community Survey. If so, it builds them, checks them, updates the downloads and publishes the site.

| File | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks, on top of the styles of the heat wave finder |
| `model/acs.py` | gets the numbers from the files of the Census Bureau |
| `model/boundaries.py` | finds which areas are neighbors |
| `model/readi.py` | the index itself: the 17 measures, filling the gaps, the weights, the score and the rank |
| `model/build.py` | puts these three together for one release, such as `python build.py 2022 results` |
| `model/compare.py` | holds a release against the files of the authors of the method |
| `model/finish.py`, `model/downloads.py` | write `data/` for the page, and the zip files that people download |
| `model/shapes.py`, `model/mend.py` | make the outlines of the census tracts. They ran once |
| `model/deprivation.py` | the Python version, for adding the index to a table |
| `data.js`, `match.js` | read the files, and add the index to a list |
| `map.js`, `figure.js`, `words.js`, `page.js` | the map, the charts, the sentences and what people press |
| `tests/` | the page against the Python version, and the files against each other |

The downloads are too large for this repository. They are in the release `readi`, under Releases. The files there that begin with `build` hold what is behind each year, so that the job only has to make the new one. To build some years again after a change of the model, start the job by hand from the Actions tab and write the years, such as `2015 2022`, or `all`.

After changing `deprivation.py`, run `python deprivation-index/tests/make_example.py` and make the same change in `match.js` until the tests pass.

## The tools about places

The smoke day finder, the light at night finder and the two drive time finders look and work alike, so what they have in common is in `places/`. A fix there reaches all of them.

| File in `places/` | What it does |
|---|---|
| `page.js` | finding a county, its map of census tracts, the map of the country and the years |
| `list.js` | understands a pasted list: which census the codes are from, ZIP codes, dates and lost zeros |
| `chart.js`, `ui.js`, `files.js`, `words.js`, `places.css` | the charts, the buttons and notes, the files to download, the shared words and the looks |
| `store.js`, `pack.py` | read and write the small files that hold the numbers. `pack.py` explains how they are built |
| `core.py`, `share.py`, `entrega.py` | what the Python versions have in common, and the zip files with their data dictionary and read-me, in English and in Spanish |
| `data/` | the counties, the ZIP codes, and where the tracts of 2000 and 2010 lie in 2020 |
| `model/blocks.py`, `model/pairs.py`, `model/build.py` | get the people of every census block, work out how the tracts of three censuses fit together, and make `data/` from that. They ran once |
| `model/make_python.py` | puts `core.py` into the one Python file of each tool. Run it after changing `core.py` or a `model/tool.py` |
| `tests/` | codes, years and dates in odd forms, read by the page and by Python. `make_odd.py` renews the answers |

Each tool has its own folder with the same parts.

| File | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks |
| `page.js`, `words.js`, `match.js` | what is special about this tool, its sentences, and how numbers are added to a list |
| `dictionary.js` | the data dictionary that the page and the Tools page show |
| `smoke_days.py`, `air_pollution.py`, `pesticide_use.py`, `light_at_night.py`, `drive_times.py`, `dialysis_drive_times.py` | the Python versions, made by `places/model/make_python.py` from `model/tool.py` |
| `model/build.py`, `model/finish.py` | get the source files, work out the numbers, and write `data/` and the downloads |
| `tests/` | the page against the Python version. `make_cases.py` renews the answers after a change of the Python |

A job on GitHub, `.github/workflows/smoke-days.yml`, renews the current year of smoke every Monday and the downloads once a month. Light at night has no job. To add a year, run `light-at-night/model/build.py` and `finish.py` when the new pictures are published. The downloads are in the releases `smoke` and `light`.

`smoke-days/model/ground.py` compares the smoke with EPA's air monitors. It ran once, and the numbers are in the text of the page.

The air pollution finder has a job as well, `.github/workflows/air-pollution.yml`. It reads the yearly and monthly pictures of SatPM2.5 at every census block, which takes about an hour, writes `air-pollution/data/` and puts the downloads in the release `pm25`. It runs when `build.py`, `finish.py` or `check.py` in `air-pollution/model/` change, and you can start it by hand. When the authors add a year, change the last year in the job and the name of their summary file in `build.py`. `model/check.py` compares the numbers with EPA's monitors and with the state averages that the authors publish. Its results go into `data/index.json`, and a test fails if the page quotes a number that they no longer give. `figure.js` draws the chart of the months, which only this tool has.

The pesticide use finder has a job too, `.github/workflows/pesticide-use.yml`, which takes about ten minutes. `pesticide-use/model/build.py` reads the county tables of the U.S. Geological Survey for 1992 to 2019, writes `pesticide-use/data/` with one small file for each pesticide, and puts the downloads in the release `pesticides`. It also adds up the counties by state and compares the sums with the state tables that the agency publishes. The results go into `data/index.json`, and a test fails if the page quotes a number that they no longer give. `model/names.tsv` has every name as the agency writes it, in capitals, with the way the site writes it. A name that the table does not have yet stays in capitals. When the agency publishes new years, add their tables, the last year and the preliminary years in `build.py`, and read the new names. The estimates stop at the county, so this tool has no census tracts and its page does not use `places/page.js`.

## The drive time finder

`drive-times/` has the parts of a tool about places from the table above, and these.

| File in `drive-times/model/` | What it does |
|---|---|
| `centers.csv` | the cancer centers, where they are, and from when to when each was designated |
| `centers.py`, `geocode.py` | make that list from the grants in NIH RePORTER, and find the coordinates |
| `origins.py` | the middle of the people of every census tract and ZIP code |
| `roads.cpp` | the router: it reads the streets of OpenStreetMap and finds the fastest drive from every place to every center. For the dialysis drive time finder it looks for the closest of many places and follows rules for islands, which its first lines describe |
| `streets.sh` | gets the streets and runs the router. It takes up to three hours, nearly all of it for the download |
| `build.py` | picks the closest center of each year, and writes `data/` and the downloads, which are in the release `drive` |

When a new center is designated, or a designation ends, change `centers.csv` and, where a date does not come from the grant, the list in `centers.py`. If the center is at a new place, run `streets.sh` again. Otherwise the drives to every center are already in `drive-times-router.zip` in the release `drive`. Then run `build.py` with them, and `tests/make_cases.py`. To add a year, change `LAST` in `build.py`.

## The dialysis drive time finder

`dialysis-drive-times/` has the parts of a tool about places from the table above, and these. It uses the router and the population centers of the drive time finder.

| File in `dialysis-drive-times/model/` | What it does |
|---|---|
| `facilities.py` | makes the list of facilities from Medicare's public files: when each was certified, when that ended, where it was in each year, and what it offers. Its first lines say how to run it |
| `facilities.csv` | that list. A facility that moved has one row for each address |
| `geocodes.csv` | where each address was found, so that no address is asked twice |
| `checks.json`, `reports.csv.gz`, `second-geocoder.csv` | the comparisons of the list with other public sources, which the page quotes |
| `route.py`, `streets.sh` | get the streets and ask the router for the closest facility of every year. It takes half an hour to three hours, nearly all of it for the download |
| `islands.py` | tries the router's rules for islands on a made-up map before the real streets are routed |
| `osrm.sh`, `osrm.py`, `osrm.json` | the comparison of the drives with another routing engine in three states |
| `build.py` | writes `data/` and the downloads, which are in the release `dialysis` |

The job `.github/workflows/dialysis-drive-times.yml` runs `streets.sh` and `build.py` when one of these files changes. It does not run on a schedule, because the streets take hours to download and the web addresses of Medicare's yearly files change. The router's answer stays in the release as `dialysis-drive-times-router.zip`, and the job uses it again when only `build.py` has changed. When Medicare's files of a new year are complete, add the address of the new file to `facilities.py`, set the last year in `facilities.py` and `route.py`, run the steps in the first lines of `facilities.py`, and save the new `facilities.csv`.

## The hot spot tracker

Everything is in `hot-spots/`.

| File | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks |
| `spots.js` | the statistics: Gi*, the trend test, the 17 patterns and the smoothing of small counts |
| `map.js`, `figure.js`, `read.js`, `words.js`, `page.js` | the map, the pictures to save, reading a table, the sentences, and what people press |
| `hot_spots.py` | the Python version |
| `data/`, `model/build.mjs` | the outlines of the counties and which ones are neighbors |
| `tests/` | the page against the Python version, and every pattern |

## The cancer pattern explorer

Everything is in `cancer-patterns/`. It uses the Gi* statistic and the patterns of `hot-spots/spots.js`, the outlines and neighbors in `hot-spots/data/`, and the joinpoint code of `trend-charts/trends.js`.

| File | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks |
| `patterns.js` | the statistics: hot and cold spots of every period, the test of change between the first and the last period, and the pattern of every county |
| `data.js`, `stage.js`, `charts.js`, `page.js` | reading the files, the map and the space-time cube, the two charts, and what people press |
| `cancer_patterns.py` | the Python version |
| `make_data.py` | builds `data/` from the data tables of CDC's U.S. Cancer Statistics. `extract()` cuts the rows for all races out of CDC's zip files, which the job on the branch `new-tools` did for nine releases, and `build()` writes one file for each cancer, sex and measure |
| `data/` | CDC's rates by county and period, by state and year, and for the country. `index.json` lists the files. The rates are in the public domain, and CDC provides them for statistical reporting and analysis only |
| `tests/` | the files against rows of CDC's tables (`cdc_sample.csv`), the page against the Python version (`make_cases.py` writes `cases.json`), the rules of the patterns, and a simulation of the test of change |

## The census tract converter

Everything is in `tract-converter/`.

| File | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks |
| `convert.js` | the math: which tracts share people, and how counts and rates move |
| `read.js`, `figure.js`, `words.js`, `page.js` | reading a table, the picture with the bands, the sentences, and what people press |
| `tract_converter.py` | the Python version, made by `places/model/make_python.py` from `model/tool.py` |
| `model/build.py` | makes `data/` and the downloads from the files of `places/model/pairs.py`. The downloads are in the release `tracts` |
| `tests/` | the page against the Python version, there and back, and whether all people are still there |

After the next census, add its year to `places/model/blocks.py` and `pairs.py`, and to `PAIRS` in `model/build.py` and `convert.js`.

## The tools in Spanish

`calculadora-de-tasas/index.qmd` and `graficas-de-tendencias/index.qmd` hold the Spanish text and use the same scripts and styles as the English pages, so a fix in one language reaches the other. Sentences that the scripts make, such as messages and the methods paragraph, are side by side in `words.js`. If you add one in English and forget the Spanish, a test fails.

`indice-de-marginacion/` is only in Spanish.

| File in `indice-de-marginacion/` | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks |
| `claves.js` | reads the codes of INEGI and adds the index to a list |
| `page.js`, `palabras.js`, `figura.js`, `diccionario.js` | what people press, the sentences, the two charts, and the data dictionary |
| `indice_marginacion.py` | the Python version |
| `model/get.py`, `model/mapa.py`, `model/build.py` | get the tables from CONAPO and the outlines from INEGI, and write `data/` and the downloads, which are in the release `marginacion` |
| `tests/` | the page against the Python version. `hacer_casos.py` renews the answers after a change of the Python |

`mortalidad-por-cancer/` is only in Spanish as well. It compares the cancer deaths of every municipality of Mexico with the deaths that the country's rates by age and sex would give.

| File in `mortalidad-por-cancer/` | What it does |
|---|---|
| `index.qmd`, `index.css` | the words on the page and how it looks |
| `datos.js` | reads the deaths, the expected deaths and the rates from the files, and computes the ratio, its exact limits and the class of the map |
| `page.js`, `palabras.js`, `figura.js`, `diccionario.js` | what people press, the sentences, the two charts, and the data dictionary |
| `mortalidad_por_cancer.py` | the Python version. It starts from the yearly download, so it also works for other periods, ages and standard populations |
| `model/get.py` | reads INEGI's registered deaths of 1998 to 2025 and Mexico's rows of the WHO Mortality Database |
| `model/build.py` | does the calculation for 2000 to 2024, runs the checks, and writes `data/` and the downloads, which are in the release `mortalidad` |
| `model/poblacion.csv.gz`, `model/municipios.csv` | CONAPO's population by municipality, sex and age, and the names of the municipalities |
| `model/unidades.csv`, `model/origen.py`, `model/evidencia.csv` | the municipalities created since 2000, the municipality that each is counted with at first, and what the death records by town show about it |
| `model/LEEME.md` | the sources and their terms, the decisions, and what to do when INEGI publishes a new year |
| `tests/` | the page against the Python version. `hacer_casos.py` holds the Python version against every file of the page and renews the answers |

The job `.github/workflows/mortalidad-por-cancer.yml` runs `get.py`, `build.py` and the checks when one of the model files changes, which takes about ten minutes. It has no schedule. INEGI adds one year a year, and `model/LEEME.md` says what to look at first. The year 2025 is read and checked but not used, because several states registered far fewer deaths in it than in 2024.

The menu and the footer of the pages in Spanish are translated in `templates/menu-es.html`.

## How people cite the tools

Each tool page ends with a box that gives its reference. The box holds the title, the address and the year, and `assets/cite.js` writes the reference, the file for Zotero or EndNote and the copy buttons. `CITATION.cff` gives GitHub the reference for everything together. When a tool gets a DOI, add it in both places.

## Add a paper

Copy an entry in `data/publications.yml` to the top of the list and fill it in. The page, the chart, the filters and the totals update themselves. Add `home: true` to show the paper on the home page.

## See it on your computer first

Install Quarto from [quarto.org](https://quarto.org/docs/get-started/), open a terminal in this folder and run `quarto preview`.

## The CV

The download is made from `cv.qmd`, which reuses the text and lists above. It is rebuilt each time the site is published, so it stays in step with the site.

## License

| What | License |
|---|---|
| The code | [MIT](LICENSE). Anyone may use, change and share it, also in commercial work, as long as the copyright notice stays in it |
| The data in this repository and in its [releases](https://github.com/Omar-Rosales/omar-rosales.github.io/releases) | [CC BY 4.0](LICENSE-DATA). Anyone may use, change and share them, also in commercial work, with credit and a note of what changed. The read-me of each download says how to cite it |
| The drive times in `drive-times/data/` and in the release `drive` | [Open Database License](drive-times/LICENSE-DATA), because the streets come from OpenStreetMap. Credit goes to both, and whoever publishes a database made from them keeps the same license |
| The drive times in `dialysis-drive-times/data/` and in the release `dialysis` | the same [Open Database License](dialysis-drive-times/LICENSE-DATA), for the same reason |

These licenses do not cover the following.

- The texts and pictures about projects and experience, the photo, the CV and the papers
- The Colorado dashboard in `dashboards/`, which was made for the University of Colorado Cancer Center
- The marginalization index itself, which belongs to CONAPO. Only the quintiles and the way the files are put together are from here
- Mexico's registered deaths, which come from INEGI and follow its [terms of free use](https://www.inegi.org.mx/inegi/terminos.html), and CONAPO's population estimates, which CONAPO publishes under CC BY 4.0. The expected deaths, the ratios and the rates in `mortalidad-por-cancer/data/` and in the release `mortalidad` were calculated here and are under CC BY 4.0. INEGI and CONAPO did not make or review them
- What comes from others and keeps its own license, such as the fonts in `assets/fonts/` (SIL Open Font License) and the outlines of the counties from us-atlas (ISC, in `hot-spots/data/us-atlas-license.txt`)

## Credits

Fonts are Funnel Display and Funnel Sans from the [Funnel project](https://github.com/Dicotype/Funnel), under the SIL Open Font License. The Colorado dashboard uses [Source Sans](https://github.com/adobe-fonts/source-sans), under the same license. The greens, blues and yellow come from viridis, the default color scale in [Matplotlib](https://matplotlib.org). State and county lines in the map come from the U.S. Census Bureau through [us-atlas](https://github.com/topojson/us-atlas). Citation details come from [PubMed](https://pubmed.ncbi.nlm.nih.gov/). The flu forecast uses counts, the baseline and the combined forecast from CDC's [FluSight forecast hub](https://github.com/cdcepi/FluSight-forecast-hub). The smoke day finder uses the [Hazard Mapping System](https://www.ospo.noaa.gov/products/land/hms.html) of NOAA. The drive time finder uses streets from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the Open Database License, and grants from [NIH RePORTER](https://reporter.nih.gov/). The marginalization index is made by [CONAPO](https://www.gob.mx/conapo/documentos/indices-de-marginacion-2020-284372), and the outlines of the municipalities come from INEGI. The light at night finder uses [VIIRS Nighttime Lights](https://doi.org/10.3390/rs13050922) and [Harmonized Nighttime Lights](https://doi.org/10.5281/zenodo.20558766), both under CC BY 4.0. The heat wave finder uses temperatures from [NOAA](https://registry.opendata.aws/noaa-nclimgrid/), humidity from [gridMET](https://www.climatologylab.org/gridmet.html) and airport records from the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/).
