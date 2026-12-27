// Every sentence that the chart maker makes itself, in English and in Spanish. The rest of the text is in the index.qmd of each page.
// A new sentence needs both languages. tests/words.test.mjs checks that neither one lacks anything.

// Mexico writes numbers the way the United States does, with a comma between thousands
export const count = (n, one, many = one + 's') => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
const few = (list, rest) => list.length > 6 ? [...list.slice(0, 5), `${list.length - 5} ${rest}`] : list;
const span = (list, to) => { const [a, b] = [Math.min(...list), Math.max(...list)].map(v => v < .005 ? '0' : v.toFixed(2)); return a === b ? a : `${a} ${to} ${b}`; };

// ---- time ----

// A table can count by year, quarter, month, week or day, or in plain numbers. time.js says which, and the sentences follow.
// unitNow is what one point in time is, paceNow what a change is measured over, and kindNow how a point in time is said.
let unitNow = 'year', paceNow = 'year', kindNow = 'year';
export const timed = (unit = 'year', pace = unit, kind = unit) => { unitNow = unit; paceNow = pace; kindNow = kind; };
const cap = s => s && s[0].toUpperCase() + s.slice(1);
// The forms of a word for a point in time that the sentences need. Spanish also needs to know whether the word is feminine.
const inEnglish = (one, many, csv, file, gap = `a ${one}`, a = `a ${one}`) => ({ one, many, a, single: `a single ${one}`, that: `that ${one}`, those: `those ${many}`, other: `other ${many}`, some: `some ${many}`, every: `every ${one}`, the: `the ${many}`, it: `the ${one}`, last: `the last`, first: `first ${one}`, high: `a high ${one}`, next: `from one ${one} to the next`, near: `neighboring ${many}`, gap, csv, file });
const inSpanish = (one, many, csv, file, she = false, gap = one) => ({ one, many, a: `${she ? 'una' : 'un'} ${one}`, single: `${she ? 'una sola' : 'un solo'} ${one}`, that: `${she ? 'esa' : 'ese'} ${one}`, those: `${she ? 'esas' : 'esos'} ${many}`, other: `${she ? 'otras' : 'otros'} ${many}`, some: `${she ? 'algunas' : 'algunos'} ${many}`, every: `${she ? 'todas las' : 'todos los'} ${many}`, the: `${she ? 'las' : 'los'} ${many}`, it: `${she ? 'la' : 'el'} ${one}`, last: she ? 'las últimas' : 'los últimos', first: `${she ? 'primera' : 'primer'} ${one}`, high: `${she ? 'una' : 'un'} ${one} ${she ? 'alta' : 'alto'}`, next: she ? `de una ${one} a la siguiente` : `de un ${one} al siguiente`, near: `${many} ${she ? 'vecinas' : 'vecinos'}`, gap, csv, file });
const eu = () => english.units[unitNow], ep = () => english.paces[paceNow], su = () => spanish.units[unitNow], sp = () => spanish.paces[paceNow];

const english = {
  and: _next => ' and ',
  to: (a, b) => `${a} to ${b}`,
  everyone: 'All',
  noName: 'Unnamed group',
  newGroup: n => `Group ${n}`,
  tool: 'the Joinpoint Trend Chart Maker (Rosales, 2026, omar-rosales.github.io/trend-charts)',

  // time
  units: {
    year: inEnglish('year', 'years', 'Yearly CSV', '-by-year.csv'), quarter: inEnglish('quarter', 'quarters', 'Quarterly CSV', '-by-quarter.csv'), month: inEnglish('month', 'months', 'Monthly CSV', '-by-month.csv'),
    week: inEnglish('week', 'weeks', 'Weekly CSV', '-by-week.csv'), day: inEnglish('day', 'days', 'Daily CSV', '-by-day.csv'), other: inEnglish('observation', 'observations', 'Data CSV', '-data.csv', 'a step', 'an observation'),
  },
  paces: {
    year: { per: 'per year', each: 'annual', name: 'annual percent change', mean: 'average annual percent change', short: ['APC', 'AAPC'] },
    quarter: { per: 'per quarter', each: 'quarterly', name: 'quarterly percent change', mean: 'average quarterly percent change', short: ['QPC', 'AQPC'] },
    month: { per: 'per month', each: 'monthly', name: 'monthly percent change', mean: 'average monthly percent change', short: ['MPC', 'AMPC'] },
    week: { per: 'per week', each: 'weekly', name: 'weekly percent change', mean: 'average weekly percent change', short: ['WPC', 'AWPC'] },
    day: { per: 'per day', each: 'daily', name: 'daily percent change', mean: 'average daily percent change', short: ['DPC', 'ADPC'] },
    other: { per: 'per unit', each: 'per unit', name: 'percent change per unit', mean: 'average percent change per unit', short: ['PC', 'Average PC'] },
  },
  get unit() { return eu(); }, get pace() { return ep(); },
  moment: { year: x => `in ${x}`, quarter: x => `in ${x}`, month: x => `in ${x}`, week: x => `in week ${x}`, weekOf: x => `in the week of ${x}`, day: x => `on ${x}`, count: x => `in ${eu().one} ${x}`, other: x => `at ${x}` },
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  monthName: (month, year, long) => `${(long ? english.months : english.monthsShort)[month]} ${year}`, quarterName: (quarter, year) => `Q${quarter} ${year}`,
  didTime: () => unitNow === 'other' ? 'The time column holds plain numbers, so changes are per unit of them.' : `The table counts time by ${eu().one}, so changes are ${ep().per}.`,
  tookTime: title => `The column ${title} was taken as the time, because its numbers rise within each group.`,
  didTimeYearly: () => `The table counts time by ${eu().one}. Time is measured in years, so changes are per year.`,
  didSpan: (label, at) => `Each period stands at the middle of its years, so ${label} counts as ${at}.`,
  didShift: shift => `Every point stands ${shift} of ${eu().gap} later, as with the shift of data points in NCI’s program.`,
  dayOrder: (example, first) => `Dates such as ${example} were read with the ${first ? 'day' : 'month'} first.`,
  otherStep: () => `The time column holds ${eu().many}, so the page reads it that way.`,
  timeMethod: (yearly, shift) => `${unitNow === 'year' || unitNow === 'other' ? '' : ` The series had one value per ${eu().one}${yearly ? ', and time was measured in years' : ''}.`}${shift ? ` Each point was placed ${shift} of ${eu().gap} after the start of its ${unitNow === 'other' ? 'step' : eu().one}.` : ''}`,
  // the labels of the settings that speak of time
  labels: () => ({
    least: `Fewest ${eu().many} from a joinpoint to either end`, between: `Fewest ${eu().many} between two joinpoints`, betweenHelp: `${cap(eu().a)} that lies on a joinpoint is not counted, as in NCI’s program.`,
    weightsHelp: `They are used when the table has them. Without them ${eu().every} counts the same, which NCI’s program calls constant variance. Standard errors that the page works out from counts correspond to its Poisson variance.`,
    recent: ['The whole period', `The whole period and the last 5 ${eu().many}`, `The whole period and the last 10 ${eu().many}`, `The whole period and the last 5 and 10 ${eu().many}`, `The whole period and ${eu().many} that I choose`],
    span: `Which ${eu().many}`, spanHelp: `Up to seven stretches of ${eu().many}, separated by commas.`, scale: `Show the change ${ep().per} as`,
    jump: `${cap(eu().first)} with a new way of counting`, jumpHelp: unitNow === 'year' ? 'The trend can jump there. Causes of death in the United States changed to ICD-10 in 1999.' : 'The trend can jump there.',
    phiHelp: `For rates where ${eu().high} tends to follow ${eu().high}. The estimate is nearly always 0, even where the errors are correlated, because the joinpoints take that up. To see how much it would matter, choose a fixed correlation.`,
    worthHelp: `In percentage points ${ep().per}. With 0.5, a change from −2.0% to −2.3% does not count.`,
    finer: [`Only on ${eu().a}`, `Also halfway between two ${eu().many}`, `At every quarter of ${eu().gap}`, `At every tenth of ${eu().gap}`],
    chooseHelp: `This shuffles the rates 4,499 times. With more than 40 ${eu().many} it can take a minute.`, csv: eu().csv,
  }),

  // the example that the page starts with
  example: {
    groups: ['Male', 'Female'],
    title: 'Colorectal cancer has been falling more slowly since 2012',
    unit: 'New cases per 100,000 people, age-adjusted',
    source: 'Source: SEER registries, from the sample data for Joinpoint',
    say: 'This example shows colorectal cancer in the SEER registries. Paste your own rates to replace it.',
  },

  // the words inside the picture
  observed: 'Observed rate', fitted: 'Fitted trend', notSure: 'Not significant', get perYear() { return `Percent change ${ep().per}`; },
  get perYearBelow() { return `The numbers under each chart are the percent change ${ep().per}.`; },
  get slopePerYear() { return `Change in the rate ${ep().per}`; }, get slopePerYearBelow() { return `The numbers under each chart are the change in the rate ${ep().per}.`; },
  newWay: first => first ? `Counted in a new way from ${first}` : 'The way of counting changed',
  leftOut: years => `${years ?? cap(eu().some)}, left out of the trend`,

  // a table or a file that someone brings
  rate: 'Rate',
  unitOf: { crude: per => `Crude rate per ${per}`, adjusted: per => `Age-adjusted rate per ${per}`, delay: per => `Delay-adjusted rate per ${per}`, proportion: 'Proportion', percent: 'Percent', count: 'Count' },
  notATable: 'This does not look like a table of rates over time. It needs a year, or another point in time, and a rate in every row, and a standard error if you have it.',
  noYears: 'There is no column with years, such as 2005, or with quarters, months, weeks or days.',
  yearCodes: (title, code) => `The column “${title}” holds codes such as ${code} instead of years. Export it again with labels instead of numeric codes. If the numbers are meant as they are, choose the step of time under “How to read the table”.`,
  whichRate: 'It is not clear which column holds the rates. Give the table a header row with the words year, rate and standard error.',
  twice: (name, year) => `${name || 'The table'} has two rows for ${year}. Add the column that tells them apart, or leave one of them out.`,
  noRows: 'No row has both a point in time and a rate.',
  didRead: (groups, from, to) => `Read ${groups > 1 ? count(groups, 'group') + ', ' : ''}${from} to ${to}.`,
  didCrude: per => `The rates are crude rates per ${per}, worked out from the cases and the population.`,
  methodOf: {
    adjusted: (standard, per, delayed) => `Rates per ${per} were adjusted for age by the direct method with ${standard}${delayed ? ', after the counts were multiplied by their delay factors' : ''}. Their standard errors take the counts as Poisson counts.`,
    rate: per => `Crude rates per ${per} were calculated from the counts and the populations, with standard errors that take the counts as Poisson counts.`,
    proportion: 'Proportions were calculated from the counts and the sample sizes, with the standard error of a sample proportion.',
    percent: 'Percents were calculated from the counts and the sample sizes, with the standard error of a sample proportion.',
    count: 'The counts were analyzed with the standard error of a Poisson count.',
  },
  didAdjust: (standard, ages, per, delayed) => `The rates are age-adjusted rates per ${per}, worked out from the cases and the population of ${ages} age groups with ${standard}.${delayed ? ' The cases were first multiplied by their delay factors.' : ''}`,
  ownStandard: 'the standard population in the table',
  didKind: { proportion: 'The proportions were worked out from the two counts, with the standard error of a sample proportion.', percent: 'The percents were worked out from the two counts, with the standard error of a sample proportion.', count: 'The counts themselves are analyzed, with the standard error of a Poisson count.' },
  agesApart: 'Each age group is a group of its own. To put them together into one age-adjusted rate, choose a standard population under “How to read the table”.',
  halfCount: n => `${count(n, 'count')} of 0 ${n === 1 ? 'was' : 'were'} taken as 0.5, as NCI’s program does, because 0 has no logarithm and no standard error.`,
  needPeople: 'A rate, a proportion or a percent needs a second column with the population or the size of the sample.',
  badCount: (name, year) => `${name || 'The table'} has a count below 0 or no population in ${year}.`,
  badShare: (name, year) => `${name || 'The table'} has a count in ${year} that is below 0 or larger than its total, or the total is missing.`,
  notAnAge: label => `“${label}” does not read as an age group, so the standard population cannot be matched to it. Write age groups such as 0-4, 45-49 and 85+, or add a column with the standard population.`,
  cannotSplit: (standard, ages) => `The age group ${ages} does not fit ${standard}. Use the age groups of that standard, or add a column with the standard population.`,
  otherAges: (name, year) => `${name || 'The table'} does not have the same age groups in ${year} as in the first rows. Every group and ${eu().one} needs every age group, with 0 cases where there were none.`,
  cannotAdjust: {
    oneAge: (name, year) => `${name || 'The table'} has only one age group in ${year}, so there is nothing to adjust.`,
    standard: (name, year) => `${name || 'The table'} has an age group without a standard population in ${year}. Every age group needs one above 0.`,
    negative: (name, year) => `${name || 'The table'} has a missing or negative count or population in ${year}.`,
    delay: (name, year) => `${name || 'The table'} has a delay factor below 1 or above 20 in ${year}. NCI’s program accepts factors from 1 to 20.`,
    noPeople: (name, year) => `${name || 'The table'} has an age group with cases and no population in ${year}, so the delay-adjusted rate cannot be worked out.`,
  },
  errorsFromLimits: 'There is no standard error column, so it was worked out from the confidence limits.',
  errorsFromCases: 'There is no standard error column, so it was estimated from the number of cases.',
  get noErrors() { return `There are no standard errors, so ${eu().every} counts the same.`; },
  errorGaps: n => `${count(n, 'group has', 'groups have')} gaps in the standard errors. In those, ${eu().every} counts the same.`,
  didFillDown: 'Empty cells took the name from the row above.',
  noRate: n => `Skipped ${count(n, 'row')} without a rate.`,
  noYear: n => `Skipped ${count(n, 'row')} without ${eu().single}, such as totals.`,
  spreadsheet: 'That is a spreadsheet file. Save it as CSV first, or copy the cells and paste them.',
  oneTable: 'Open one table of rates at a time.',

  // Joinpoint's own files
  straight: 'This run used a straight line model. The chart shows percent changes, so run it again in Joinpoint with the log transformation.',
  needData: apc => `That is Joinpoint's ${apc ? 'APC' : 'results'} file. The chart also needs the one whose name ends in Export.Data.txt, which holds the rates. You can choose several files at once.`,
  manyModels: 'This Joinpoint file has a column for each model. Export it again with only the final selected model.',
  noColumns: 'This Joinpoint file does not have the columns for the observed rate, the model and the joinpoints. Export it again with those columns, or open the APC file with it.',
  manyRows: (name, year) => `${name || 'The file'} has more than one row for ${year}. If it holds several models, export only the final selected model.`,
  noRates: 'This Joinpoint file has no rates in it.',
  otherRun: name => `The modeled rates for ${name || 'this run'} do not follow the trends in the APC file. Check that the files come from the same run. This page cannot read the results of Joinpoint's jump model. Paste the rates instead and type the first year of the new way of counting under Options for special cases.`,
  jump: name => `The modeled rates for ${name || 'this run'} do not form one connected line, as happens with Joinpoint's jump model. If you used it, paste the rates instead and type the first year of the new way of counting under Options for special cases. If not, open the APC file too.`,
  didJoinpoint: (groups, from, to) => `Read Joinpoint's results for ${groups > 1 ? count(groups, 'group') + ', ' : ''}${from} to ${to}. The trends are Joinpoint's own.`,
  otherGroups: 'The APC file is for other groups, so there are no confidence intervals.',
  openBoth: 'To get the confidence intervals too, open the files that end in Export.Data.txt and Export.APC.txt together.',
  joinpointLeftOut: years => `Joinpoint left out ${listed(years)}.`,
  joinpointHid: n => `Joinpoint left out ${n === 1 ? eu().a : n + ' ' + eu().many}, but the files do not say which. Type ${n === 1 ? 'it' : 'them'} in the chart options, under ${cap(eu().many)} that Joinpoint left out.`,
  noObserved: n => `Skipped ${count(n, 'row')} without an observed rate.`,
  binary: 'That file only opens in Joinpoint. In its output window, choose Export and tick the data and the APC. Then open the text files it makes.',
  oneRun: 'Open the files of one Joinpoint run at a time.',
  firstOnes: (shown, all) => `The chart shows the first ${shown} of ${all} groups. Choose others in the chart options.`,

  // fitting
  tooShort: n => `It needs at least 4 ${eu().many} with a rate, and it has ${n}.`,
  zero: (years, more) => `The rate is 0 ${english.moment[kindNow](listed(more ? [...years, eu().other] : years))}. The fit works on the logarithm of the rate, and 0 has none. Combine ${eu().many} or areas, or leave ${more || years.length > 1 ? eu().those : eu().that} out.`,
  jumpEdge: first => `It needs at least 2 ${eu().many} before ${first} and 2 from then on for a jump there.`,
  matrixNone: 'The box for the variance-covariance matrix has no matrix for this group. Give one matrix for each group that is shown, or take this group off the chart.',
  matrixShape: (rows, columns) => `Its matrix has ${count(rows, 'row')} and ${count(columns, 'column')}. It needs as many rows as columns, with one row on each line.`,
  matrixNumber: 'Its matrix has a cell that is not a number.',
  matrixSize: (rows, every, used) => `Its matrix has ${count(rows, 'row')} and ${count(rows, 'column')}. It needs ${every}, one for every ${eu().one} with a rate${used !== every ? `, or ${used} for the ${eu().many} in the fit` : ''}.`,
  matrixErrors: 'Its matrix has ones on the diagonal, so it is read as correlations. Correlations need a standard error for every point in the table.',
  matrixDiagonal: 'The variances on the diagonal of its matrix have to be above zero.',
  matrixSymmetric: 'Its matrix has to hold the same number on both sides of the diagonal.',
  matrixDefinite: 'Its matrix cannot hold the variances and covariances of real estimates, because it is not positive definite. A copy with too few digits can cause that.',
  matrixSpare: n => `The box holds ${count(n, 'matrix', 'matrices')} more than the chart has groups, so ${n === 1 ? 'the last one was' : `the last ${n} were`} not used.`,
  fitting: (i, n, part) => `Fitting ${n > 1 ? `trend ${i} of ${n}` : 'the trend'}${part ? `, this test ${part}%` : ''}`,
  rules: {
    wbic: ['the weighted BIC', 'the weighted Bayesian information criterion'],
    shuffle: ['a permutation test', 'a permutation test with 4,499 permutations and an overall significance level of 0.05'],
    bic: ['BIC', 'the Bayesian information criterion'],
    bic3: ['BIC3', 'the BIC3 criterion'],
    mbic: ['the modified BIC', 'the modified Bayesian information criterion'],
    data: ['the data-driven choice between BIC and BIC3', 'the data-driven choice between BIC and BIC3'],
  },

  // the chart on the page
  onPaper: (width, height, dots, points, tall) => `${+width.toFixed(1)} by ${+height.toFixed(1)} inches at ${dots} dots per inch, with ${points}-point text.${tall ? ' That is taller than a journal page, so show fewer groups.' : ''}`,
  onScreen: (width, height, shape, full) => `${width} by ${height} dots. ${full ? `So many groups do not fit ${shape}, so show fewer of them.` : `It fills ${shape}.`}`,
  slide: 'a slide', post: 'a square post', thisScreen: 'Drawn to fit this screen.', smaller: 'It is shown smaller here.',
  noTrend: 'No group has a trend to draw yet. The reason is listed below.', noGroup: 'Choose at least one group to draw.',
  picture: (title, unit, from, to, names, more) => `${title || 'Trend chart'}. ${unit || 'Rate'} from ${from} to ${to} for ${listed(more ? [...names, `${more} other groups`] : names)}. The table below has the same trends in numbers.`,
  allSame: 'All the same',
  tipObserved: v => `Observed ${v}`, tipTrend: v => `Trend ${v}`, tipBeyond: v => `The trend, continued ${v}`, tipOut: 'Left out of the trend',
  tipChange: v => `${v}% ${ep().per}`, tipSlope: v => `${v} ${ep().per}`, tipRange: v => `95% interval ${v}`,
  groupsTitle: 'Choose or rename the groups', groupsShown: (n, all) => ` (${n} of ${all})`, showGroup: name => `Show ${name}`, nameOf: name => `Name of ${name}`,
  get outTitle() { return `${cap(eu().many)} to leave out of the trend`; }, outHelp: example => unitNow === 'year' ? 'SEER and CDC leave 2020 out of cancer incidence trends.' : `Write them as the table of trends shows them, such as ${example}.`,
  get outTitleJoinpoint() { return `${cap(eu().many)} that Joinpoint left out`; }, outHelpJoinpoint: 'They show as open circles. The trends do not change.',

  // the trends in numbers
  changed: years => `The trend changed ${english.moment[kindNow](listed(years))}`, changedWithin: list => `The trend changed ${english.moment[kindNow](listed(list.map(([at, low, high], i) => `${at} (${i ? '' : '95% interval '}${low === high ? `only ${at}` : `${low} to ${high}`})`)))}`, steady: 'One steady trend', mean: years => `Average, ${years}`, notSignificant: 'not significant',
  jumpOnce: first => `Jump ${english.moment[kindNow](first)}, only once`, get columns() { return [cap(eu().many), `Change ${ep().per}`, '95% interval', 'p']; }, allGroups: n => `Show all ${n} groups`,
  closeMany: (n, name) => `For ${n} groups, such as ${name}, another number of joinpoints fits almost as well. Small changes in the rates could move the joinpoints.`,
  close: list => `${listed(list.map(([name, a, b]) => `${name} fits almost as well with ${a} as with ${count(b, 'joinpoint')}`))}. Small changes in the rates could tip the choice.`,
  tangled: names => `In ${listed(names)}, the trend also changed within 2 ${eu().many} of the jump. There the two cannot be told apart well, so read the size of the jump with care.`,
  noSpan: example => `The average over your own ${eu().many} is missing, because they have to lie within ${eu().the} of the data. Write them like ${example}.`,
  comparing: part => `Comparing the two, ${part}%`, twoGroups: 'Choose two different groups.',
  pairsTooLong: k => `These series are too long for this comparison with ${k} joinpoints. Each test fits thousands of shuffled series and has to try every set of joinpoints for each of them. With fewer joinpoints, which you can set as the number of joinpoints, or with fewer permutations it comes within reach.`,
  codeLong: 'The comparison of groups is left out here, because it would take hours for series this long',
  verdict: (a, b, line, slopes, pLine, pSlopes, ks, draws) => [
    slopes ? `The rates of ${a} and ${b} change at different speeds (test of parallel trends, p ${pSlopes}).` : `The data do not show that the rates of ${a} and ${b} change at different speeds (test of parallel trends, p ${pSlopes}).`,
    line ? `They do not follow the same line (test of coincident trends, p ${pLine}).` : `One and the same line could describe both (test of coincident trends, p ${pLine}).`,
    `${ks[0] === ks[1] ? `Both tests give each group ${count(ks[0], 'joinpoint')}` : `The test of coincident trends gives each group ${count(ks[0], 'joinpoint')} and the test of parallel trends gives each ${ks[1]}`}, the largest number that either group gets alone or that both get together, as in NCI’s program. They shuffle what the shared trend leaves ${draws} times.`,
  ],
  apartLine: (d, low, high, p, pct, linear) => `Their average change ${ep().per} differs by ${d}${linear ? '' : ' percentage points'} (${pct}% CI ${low} to ${high}, p ${p}), with the two groups treated as independent.`,
  fromData: 'The number of joinpoints in these tests comes from the same rates, so the tests reject a true assumption somewhat more often than their level says. A number of joinpoints that you set in advance avoids this.',
  comparingAll: (done, total) => `Comparing pair ${done} of ${total}`,
  pairOf: (a, b) => `${a} and ${b}`, pairColumns: ['Groups', 'Same line', 'Parallel', 'Difference in average change'],
  pairsNote: (draws, pct, linear, alpha) => `Each p of the two tests comes from ${draws} permutations, and an asterisk marks one below the significance level of ${alpha}. A small p for the same line means that the two trends differ, and a small p for parallel means that they change at different speeds. The last column is the difference in the average ${linear ? 'change' : 'percent change'} ${ep().per} over the whole period, with its ${pct}% interval, and it treats the groups as independent.`,
  testNames: { same: 'same line', parallel: 'parallel' },
  pairHeads: ['First group', 'Second group', 'Test', 'Joinpoints of the first group', 'Joinpoints of the second group', 'Joinpoints of both together', 'Joinpoints in the test', 'F', 'p', 'Difference in average change', 'Low', 'High', 'p of the difference'],

  // the tables behind the trends
  ruleNames: { wbic: 'weighted BIC', bic: 'BIC', bic3: 'BIC3', mbic: 'modified BIC', data: 'data-driven choice', shuffle: 'permutation test' },
  modelColumns: ['Joinpoints', 'SSE', 'BIC', 'BIC3', 'Weight', 'Weighted BIC', 'Modified BIC'], estimateColumns: ['Segment', 'Intercept', 'Slope', 'Change of slope'],
  modelsOf: name => `Models for ${name}`, estimatesOf: name => `Estimates for ${name}`, withError: (value, se, p) => `${value} (SE ${se}, p ${p})`,
  rulesAgree: k => `Every rule chooses ${count(k, 'joinpoint')}.`, everyRule: list => `The rules do not agree on the number of joinpoints. They choose ${list}.`,
  step: (few, many, p, level, after) => `${few} against ${many} joinpoints gave p ${p} at a level of ${level}${after ? ` after ${after} permutations` : ''}`, steps: list => `The permutation test took these steps. ${list.join('. ')}.`,
  carries: (name, r, k, other) => `The errors of ${name} carry over ${eu().next}, with a correlation of ${r}. ${other === undefined ? 'The options for special cases can allow for that.' : other === k ? `With that allowed for, the rule still chooses ${count(k, 'joinpoint')}.` : `With that allowed for, the rule would choose ${count(other, 'joinpoint')} instead of ${k}.`}`,
  get noCarry() { return `No group shows errors that carry over ${eu().next}.`; },
  scatterSaid: (name, ratio, p, more, given) => `The scatter of ${name} around its trend is ${ratio} times what the matrix says to expect. ${more > 0 ? `A chi-square test finds more scatter than chance explains (p ${p}), so intervals that take the matrix as it is ${given ? 'are probably' : 'would be'} too narrow.` : more < 0 ? `A chi-square test finds less scatter than chance explains (p ${p}), so the matrix may overstate the errors.` : `A chi-square test finds that within the reach of chance (p ${p}).`}`,
  modelHeads: ['Group', 'Joinpoints', 'Observations', 'Parameters', 'Degrees of freedom', 'SSE', 'MSE', 'BIC', 'BIC3', 'Weight', 'Weighted BIC', 'Modified BIC', 'Chosen'],
  jumpHeads: ['Group', 'Jump location', 'Degrees of freedom', 'Jump', 'Jump SE', 'Jump lower limit', 'Jump upper limit', 'Jump t', 'Jump p', 'Comparability ratio', 'Ratio SE', 'Ratio lower limit', 'Ratio upper limit', 'Ratio t', 'Ratio p'],
  jumpSaid: (value, se, p, ratio, ratioSe, low, high, df) => `The jump is ${value} on the logarithmic scale (standard error ${se}, p ${p}, ${Number.isFinite(df) ? `${df} degrees of freedom` : 'normal distribution'}). That is a comparability ratio of ${ratio}, with a standard error of ${ratioSe} and an interval from ${low} to ${high} by the delta method, which is how NCI’s program reports it.`,
  estimateHeads: ['Group', 'Segment', 'From', 'To', 'Degrees of freedom', 'Intercept', 'Intercept SE', 'Intercept t', 'Intercept p', 'Slope', 'Slope SE', 'Slope t', 'Slope p', 'Change of slope', 'Change SE', 'Change t', 'Change p', 'Covariance of intercept and slope'],
  get codeCounts() { return `The page worked these rates out from your counts. They are in the ${eu().csv}, and rates_from_counts does the same in Python.`; },
  codeTable: column => `one row for each group and ${eu().one}, with the columns group, ${column}, rate and se`, codeTime: (example, number) => `${example} becomes ${number}`, codeShift: 'every point moved by the shift', codeModels: 'every number of joinpoints that was tried', codeEstimates: 'the chosen model',
  get codeMatrix() { return `The variance-covariance matrix, with one row and one column for each ${eu().one} in the fit`; },
  codePairs: 'Every pair of groups, tested for the same line and for parallel lines', codeAverages: 'Is the average change of two groups different?',
  shuffled: (draws, alpha) => `a permutation test with ${draws} permutations and an overall significance level of ${alpha}`,
  short: (names, many, used) => `${listed(names)} ${many ? 'have' : 'has'} too few ${eu().many} for that many joinpoints, so the fit uses ${listed(used)}.`,
  capped: k => `The permutation test, resampled intervals, a jump of unknown size, joinpoints between observations and a variance-covariance matrix have to try every possible set of joinpoints. A series this long has too many of them, so the fit allows up to ${k}.`,

  // the words for a paper
  gone: (years, many) => `${years ? listed(years) : cap(eu().some)} ${!years || years.length > 1 ? 'were' : 'was'} left out of the ${many ? 'trends' : 'trend'}.`,
  byJoinpoint: version => `These are the trends that Joinpoint${version ? ' ' + version : ''} found.`,
  chosen: (rule, most) => `Joinpoints chosen by ${rule}, up to ${most}.`,
  fixed: n => `Fitted with ${count(n, 'joinpoint')}.`, carried: list => `The estimated correlation of the errors is ${span(list, 'to')}.`,
  caption: (unit, from, to, bars, star, hollow, rings, many, linear, jump, alpha = 0.05) => `${unit}, ${from} to ${to}. Dots are observed rates and lines are joinpoint trends.${jump ? ` The dashed line marks the change in the way of counting ${english.moment[kindNow](jump)}.` : ''}${bars ? ` The numbers below the chart are the ${linear ? 'change in the rate' : 'percent change'} ${ep().per} in each period${star ? `, and an asterisk marks those that differ from zero (p < ${alpha})` : ''}${hollow ? star ? '. Hollow bars mark the others' : '. None of them differ from zero' : ''}.` : ''}${rings ? ` Open circles were left out of the ${many ? 'trends' : 'trend'}.` : ''}`,
  methodsJoinpoint: version => `Trends were fitted with the Joinpoint Regression Program${version ? `, version ${version}` : ''} (National Cancer Institute). The figure was drawn with ${english.tool}.`,
  nouns: { rate: { the: 'the rates', same: 'themselves', some: 'some of the rates', ofOne: 'in the rate' }, count: { the: 'the counts', same: 'themselves', some: 'some of the counts', ofOne: 'in the count' }, proportion: { the: 'the proportions', same: 'themselves', some: 'some of the proportions', ofOne: 'in the proportion' }, percent: { the: 'the percents', same: 'themselves', some: 'some of the percents', ofOne: 'in the percent' } },
  methods: (weighted, rule, most, set, least, spans, gone, x = {}, n = english.nouns[x.kind] ?? english.nouns.rate) => `Trends were fitted by joinpoint regression on ${x.scale === 'linear' ? `${n.the} ${n.same}` : `the logarithm of ${n.the}`}${x.matrix ? `, weighted by the inverse of the variance-covariance matrix of ${n.the}${x.scale === 'linear' ? '' : ', which the delta method carried over to the logarithmic scale'}, so that errors shared between ${eu().many} are allowed for` : weighted === true ? ', weighted by their standard errors' : weighted ? `, weighted by their standard errors. ${cap(eu().every)} of ${listed(few(weighted, 'other groups'))} got the same weight, because ${n.some} have no standard error` : `, with ${eu().every} weighted equally`}. ${rule ? `Up to ${most.length > 1 ? `${Math.min(...most)} to ${Math.max(...most)} joinpoints` : count(most[0], 'joinpoint')} ${most.length === 1 && most[0] === 1 ? 'was' : 'were'} allowed, and the number was chosen with ${rule}` : `The number of joinpoints was set to ${set}`}. ${x.between && x.between !== least ? `At least ${least} observations were required from a joinpoint to either end of the series and ${x.between} between two joinpoints` : `At least ${least} observations were required before, between and after joinpoints`}.${x.fewest ? ` The model had to have at least ${count(x.fewest, 'joinpoint')}.` : ''} The results are the ${x.scale === 'linear' ? `change ${n.ofOne} ${ep().per} in each segment and its average` : `${ep().name} (${ep().short[0]}) in each segment and the ${ep().mean} (${ep().short[1]})`} over ${listed(spans)}, with ${x.intervals === 'resampled' ? `${english.percent(x)}% confidence intervals from the empirical quantile method with ${x.draws.toLocaleString('en-US')} resamples` : `parametric ${english.percent(x)}% confidence intervals`}.${english.ownLevels(x)}${english.timeMethod(x.yearly, x.shift)}${english.special(x)}${gone ? ' ' + gone : ''} The calculations follow the methods that the National Cancer Institute documents for its Joinpoint program and were done with ${english.tool}.`,

  percent: x => +(100 * (x.level ?? .95)).toFixed(1),
  ownLevels: x => { const parts = [['places', 'the joinpoints'], ['means', 'the averages'], ['jump', 'the jump']].filter(([k]) => x.levels?.[k] !== undefined).map(([k, what]) => `${+(100 * x.levels[k]).toFixed(1)}% for ${what}`); return parts.length ? ` The level is ${listed(parts)}.` : ''; },
  ownLevel: (label, pct) => `${label} (${pct}% interval)`, levelHead: 'Level of the interval',
  special: x => `${!x.jump ? '' : x.ratio ? ` The rates before ${x.jump} were multiplied by a comparability ratio of ${x.ratio}${x.spread ? ` (standard error ${x.spread})` : ''}, because the way of counting changed ${eu().that}.` : ` The trend could jump ${english.moment[kindNow](x.jump)}, when the way of counting changed. ${x.found ? `The jump corresponds to a comparability ratio of ${x.found.ratio.toFixed(3)} (95% CI ${x.found.low.toFixed(3)} to ${x.found.high.toFixed(3)}).` : 'The size of the jump was estimated for each group.'}${x.jumpAs ? ' Standard errors, the weighted BIC and the permutation test were computed as in NCI’s Joinpoint program, which leaves the jump out of them.' : ''}`}${!x.phi ? '' : x.phi !== 'estimate' ? ` The errors of ${eu().near} were modeled as correlated, with a correlation of ${x.phi}.` : Math.max(...x.phiFound) < .005 ? ` The correlation between the errors of ${eu().near} was estimated at 0${x.phiFound.length > 1 ? ' in every group' : ''}, so they were treated as independent.` : ` The errors of ${eu().near} were modeled as correlated, with ${x.phiFound.length > 1 ? 'correlations' : 'a correlation'} estimated from the data (${span(x.phiFound, 'to')}).`}${x.matrix && x.errorsAs ? ` The standard errors of the results were taken from the matrix as given${x.intervals === 'resampled' ? '' : `, with intervals from ${x.designDf ? `the t distribution with the ${x.designDf} degrees of freedom of the survey design` : 'the normal distribution'}`}.` : ''}${x.finer ? ` Joinpoints could also fall between two ${eu().many}, in steps of ${1 / (x.finer + 1)} ${eu().many}.` : ''}${x.worth ? ` A joinpoint had to change the trend by at least ${x.worth}${x.scale === 'linear' ? '' : ' percentage points'} ${ep().per}.` : ''}`,

  // what people take with them
  saved: 'Saved', notSaved: 'Not saved', copied: 'Copied', blocked: 'Blocked by this browser', undo: 'Undo',
  noPicture: 'The picture could not be drawn.', noPng: 'This browser could not make the picture.',
  get heads() { return ['Group', cap(eu().many), 'From', 'To', 'Measure', `Percent change ${ep().per}`, '95% CI', '95% CI low', '95% CI high', 'p']; },
  joinpoint: 'Joinpoint', jumpRatio: 'Jump, as new counts per old one', get slopes() { return [`Change ${ep().per}`, `Average change ${ep().per}`]; }, timeHead: 'Time as a number',
  get yearly() { return ['Group', cap(eu().one), 'Observed rate', 'Standard error', 'Trend', 'Left out']; }, yes: 'yes',
  file: 'trend-chart', trendsFile: '-trends.csv', get yearlyFile() { return eu().file; }, modelsFile: '-models.csv', estimatesFile: '-estimates.csv', pairsFile: '-pairs.csv', jumpFile: '-jump.csv',
};

const spanish = {
  // "y" turns into "e" before the same sound, as in "Puebla e Hidalgo"
  and: next => /^h?[ií](?![aeouáéóú])/i.test(next) ? ' e ' : ' y ',
  to: (a, b) => `${a} a ${b}`,
  everyone: 'Total',
  noName: 'Grupo sin nombre',
  newGroup: n => `Grupo ${n}`,
  tool: 'el Generador de gráficas de tendencias joinpoint (Rosales, 2026, omar-rosales.github.io/graficas-de-tendencias)',

  units: {
    year: inSpanish('año', 'años', 'CSV anual', '-datos-anuales.csv'), quarter: inSpanish('trimestre', 'trimestres', 'CSV trimestral', '-datos-trimestrales.csv'), month: inSpanish('mes', 'meses', 'CSV mensual', '-datos-mensuales.csv'),
    week: inSpanish('semana', 'semanas', 'CSV semanal', '-datos-semanales.csv', true), day: inSpanish('día', 'días', 'CSV diario', '-datos-diarios.csv'), other: inSpanish('observación', 'observaciones', 'CSV de los datos', '-datos.csv', true, 'paso'),
  },
  paces: {
    year: { per: 'por año', each: 'anual', name: 'cambio porcentual anual', mean: 'cambio porcentual anual promedio', short: ['APC', 'AAPC'] },
    quarter: { per: 'por trimestre', each: 'trimestral', name: 'cambio porcentual trimestral', mean: 'cambio porcentual trimestral promedio', short: ['QPC', 'AQPC'] },
    month: { per: 'por mes', each: 'mensual', name: 'cambio porcentual mensual', mean: 'cambio porcentual mensual promedio', short: ['MPC', 'AMPC'] },
    week: { per: 'por semana', each: 'semanal', name: 'cambio porcentual semanal', mean: 'cambio porcentual semanal promedio', short: ['WPC', 'AWPC'] },
    day: { per: 'por día', each: 'diario', name: 'cambio porcentual diario', mean: 'cambio porcentual diario promedio', short: ['DPC', 'ADPC'] },
    other: { per: 'por unidad', each: 'por unidad', name: 'cambio porcentual por unidad', mean: 'cambio porcentual promedio por unidad', short: ['PC', 'PC promedio'] },
  },
  get unit() { return su(); }, get pace() { return sp(); },
  moment: { year: x => `en ${x}`, quarter: x => `en ${x}`, month: x => `en ${x}`, week: x => `en la semana ${x}`, weekOf: x => `en la semana del ${x}`, day: x => `el ${x}`, count: x => `en ${su().it} ${x}`, other: x => `en ${x}` },
  months: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], monthsShort: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  monthName: (month, year, long) => long ? `${spanish.months[month]} de ${year}` : `${spanish.monthsShort[month]} ${year}`, quarterName: (quarter, year) => `T${quarter} ${year}`,
  didTime: () => unitNow === 'other' ? 'La columna de tiempo tiene números simples, así que los cambios son por unidad.' : `La tabla cuenta el tiempo por ${su().one}, así que los cambios son ${sp().per}.`,
  tookTime: title => `La columna ${title} se tomó como el tiempo, porque sus números suben dentro de cada grupo.`,
  didTimeYearly: () => `La tabla cuenta el tiempo por ${su().one}. El tiempo se mide en años, así que los cambios son por año.`,
  didSpan: (label, at) => `Cada periodo se coloca a la mitad de sus años, así que ${label} cuenta como ${at}.`,
  didShift: shift => `Cada punto se coloca ${shift} de ${su().gap} después, como con el desplazamiento de los datos en el programa del NCI.`,
  dayOrder: (example, first) => `Las fechas como ${example} se leyeron con el ${first ? 'día' : 'mes'} primero.`,
  otherStep: () => `La columna de tiempo tiene ${su().many}, así que la página la lee así.`,
  timeMethod: (yearly, shift) => `${unitNow === 'year' || unitNow === 'other' ? '' : ` La serie tenía un valor por ${su().one}${yearly ? ', y el tiempo se midió en años' : ''}.`}${shift ? ` Cada punto se colocó ${shift} de ${su().gap} después del inicio de su ${unitNow === 'other' ? 'paso' : su().one}.` : ''}`,
  labels: () => ({
    least: `Mínimo de ${su().many} de un punto de inflexión a cada extremo`, between: `Mínimo de ${su().many} entre dos puntos de inflexión`, betweenHelp: `${cap(su().it)} que cae en un punto de inflexión no se cuenta, igual que en el programa del NCI.`,
    weightsHelp: `Se usan cuando la tabla los trae. Sin ellos ${su().every} cuentan igual, lo que el programa del NCI llama constant variance. Los errores estándar que la página calcula a partir de los casos corresponden a su Poisson variance.`,
    recent: ['Todo el periodo', `Todo y ${su().last} 5 ${su().many}`, `Todo y ${su().last} 10 ${su().many}`, `Todo y ${su().last} 5 y 10 ${su().many}`, `Todo y ${su().the} que yo elija`],
    span: `Qué ${su().many}`, spanHelp: 'Hasta siete periodos, separados por comas.', scale: `Mostrar el cambio ${sp().per} como`,
    jump: `${cap(su().first)} con otra forma de contar`, jumpHelp: unitNow === 'year' ? 'Ahí la tendencia puede dar un salto, como cuando un país cambia de la CIE-9 a la CIE-10 para las causas de muerte.' : 'Ahí la tendencia puede dar un salto.',
    phiHelp: `Para tasas en las que a ${su().high} le suele seguir otr${su().high.startsWith('una') ? 'a' : 'o'} ${su().high.split(' ').slice(1).join(' ')}. La estimación casi siempre da 0, aunque los errores sí estén correlacionados, porque los puntos de inflexión la absorben. Para ver cuánto cambiaría el resultado, elige una correlación fija.`,
    worthHelp: `En puntos porcentuales ${sp().per}. Con 0.5, pasar de −2.0% a −2.3% no cuenta.`,
    finer: [`Solo en ${su().a}`, `También a la mitad entre dos ${su().many}`, `En cada cuarto de ${su().gap}`, `En cada décima de ${su().gap}`],
    chooseHelp: `Permuta las tasas 4,499 veces. Con más de 40 ${su().many} puede tardar un minuto.`, csv: su().csv,
  }),

  example: {
    groups: ['Hombres', 'Mujeres'],
    title: 'El cáncer colorrectal baja más despacio desde 2012',
    unit: 'Casos nuevos por 100,000 habitantes, ajustados por edad',
    source: 'Fuente: registros SEER de Estados Unidos, datos de ejemplo de Joinpoint',
    say: 'Este es un ejemplo con el cáncer colorrectal en los registros SEER de Estados Unidos. Trae tus propias tasas para reemplazarlo.',
  },

  observed: 'Tasa observada', fitted: 'Tendencia estimada', notSure: 'No significativo', get perYear() { return `Cambio porcentual ${sp().each}`; },
  get perYearBelow() { return `Los números debajo de cada gráfica son el cambio porcentual ${sp().each}.`; },
  get slopePerYear() { return `Cambio de la tasa ${sp().per}`; }, get slopePerYearBelow() { return `Los números debajo de cada gráfica son el cambio de la tasa ${sp().per}.`; },
  newWay: first => first ? `Otra forma de contar desde ${first}` : 'Cambió la forma de contar',
  leftOut: years => `${years ?? cap(su().some)}, fuera de la tendencia`,

  rate: 'Tasa',
  unitOf: { crude: per => `Tasa cruda por ${per} habitantes`, adjusted: per => `Tasa ajustada por edad por ${per} habitantes`, delay: per => `Tasa ajustada por retraso por ${per} habitantes`, proportion: 'Proporción', percent: 'Porcentaje', count: 'Casos' },
  notATable: 'Esto no parece una tabla de tasas a lo largo del tiempo. Necesita un año, u otro punto en el tiempo, y una tasa en cada fila, y el error estándar si lo tienes.',
  noYears: 'No hay una columna con años, como 2005, ni con trimestres, meses, semanas o días.',
  yearCodes: (title, code) => `La columna “${title}” tiene códigos como ${code} en lugar de años. Expórtala otra vez con etiquetas en lugar de códigos numéricos. Si los números valen tal como están, elige el paso del tiempo en “Cómo leer la tabla”.`,
  whichRate: 'No queda claro qué columna tiene las tasas. Ponle a la tabla un encabezado con las palabras año, tasa y error estándar.',
  twice: (name, year) => `Hay dos filas para ${year}${name ? ` en ${name}` : ''}. Agrega la columna que las distingue o quita una de ellas.`,
  noRows: 'Ninguna fila tiene un punto en el tiempo y una tasa.',
  didRead: (groups, from, to) => `Se leyeron ${groups > 1 ? count(groups, 'grupo') + ', de ' : 'las tasas de '}${from} a ${to}.`,
  didCrude: per => `Son tasas crudas por ${per} habitantes, calculadas con los casos y la población.`,
  methodOf: {
    adjusted: (standard, per, delayed) => `Las tasas por ${per} habitantes se ajustaron por edad con el método directo y con ${standard}${delayed ? ', después de multiplicar los casos por sus factores de retraso' : ''}. Sus errores estándar tratan los casos como conteos de Poisson.`,
    rate: per => `Las tasas crudas por ${per} habitantes se calcularon con los casos y las poblaciones, con errores estándar que tratan los casos como conteos de Poisson.`,
    proportion: 'Las proporciones se calcularon con los conteos y los tamaños de muestra, con el error estándar de una proporción muestral.',
    percent: 'Los porcentajes se calcularon con los conteos y los tamaños de muestra, con el error estándar de una proporción muestral.',
    count: 'Los conteos se analizaron con el error estándar de un conteo de Poisson.',
  },
  didAdjust: (standard, ages, per, delayed) => `Son tasas ajustadas por edad por ${per} habitantes, calculadas con los casos y la población de ${ages} grupos de edad y con ${standard}.${delayed ? ' Antes se multiplicaron los casos por sus factores de retraso.' : ''}`,
  ownStandard: 'la población estándar de la tabla',
  didKind: { proportion: 'Las proporciones se calcularon con los dos conteos, con el error estándar de una proporción muestral.', percent: 'Los porcentajes se calcularon con los dos conteos, con el error estándar de una proporción muestral.', count: 'Se analizan los conteos mismos, con el error estándar de un conteo de Poisson.' },
  agesApart: 'Cada grupo de edad es un grupo aparte. Para reunirlos en una sola tasa ajustada por edad, elige una población estándar en “Cómo leer la tabla”.',
  halfCount: n => `${n === 1 ? 'Un conteo de 0 se tomó' : `${n.toLocaleString('en-US')} conteos de 0 se tomaron`} como 0.5, igual que en el programa del NCI, porque el 0 no tiene logaritmo ni error estándar.`,
  needPeople: 'Una tasa, una proporción o un porcentaje necesitan otra columna con la población o el tamaño de la muestra.',
  badCount: (name, year) => `${name ? `En ${name} hay` : 'Hay'} un conteo menor que 0 o falta la población en ${year}.`,
  badShare: (name, year) => `${name ? `En ${name} hay` : 'Hay'} un conteo en ${year} que es menor que 0 o mayor que su total, o falta el total.`,
  notAnAge: label => `“${label}” no se lee como un grupo de edad, así que no se le puede asignar la población estándar. Escribe grupos como 0-4, 45-49 y 85+, o agrega una columna con la población estándar.`,
  cannotSplit: (standard, ages) => `El grupo de edad ${ages} no encaja en ${standard}. Usa los grupos de edad de ese estándar, o agrega una columna con la población estándar.`,
  otherAges: (name, year) => `${name ? `En ${name}, ` : ''}${year} no tiene los mismos grupos de edad que las primeras filas. Cada grupo y cada ${su().one} necesitan todos los grupos de edad, con 0 casos donde no hubo.`,
  cannotAdjust: {
    oneAge: (name, year) => `${name ? `En ${name} hay` : 'Hay'} un solo grupo de edad en ${year}, así que no hay nada que ajustar.`,
    standard: (name, year) => `${name ? `En ${name} hay` : 'Hay'} un grupo de edad sin población estándar en ${year}. Cada grupo de edad necesita una mayor que 0.`,
    negative: (name, year) => `${name ? `En ${name} falta` : 'Falta'} un conteo o una población en ${year}, o es negativo.`,
    delay: (name, year) => `${name ? `En ${name} hay` : 'Hay'} un factor de retraso menor que 1 o mayor que 20 en ${year}. El programa del NCI acepta factores de 1 a 20.`,
    noPeople: (name, year) => `${name ? `En ${name} hay` : 'Hay'} un grupo de edad con casos y sin población en ${year}, así que la tasa ajustada por retraso no se puede calcular.`,
  },
  errorsFromLimits: 'No hay columna de error estándar, así que se calculó con los límites de confianza.',
  errorsFromCases: 'No hay columna de error estándar, así que se estimó con el número de casos.',
  get noErrors() { return `No hay errores estándar, así que ${su().every} pesan lo mismo.`; },
  errorGaps: n => `${n === 1 ? 'A 1 grupo le' : `A ${n} grupos les`} faltan algunos errores estándar. Ahí ${su().every} pesan lo mismo.`,
  didFillDown: 'Las celdas vacías tomaron el nombre de la fila de arriba.',
  noRate: n => `Se ${n === 1 ? 'omitió' : 'omitieron'} ${count(n, 'fila')} sin tasa.`,
  noYear: n => `Se ${n === 1 ? 'omitió' : 'omitieron'} ${count(n, 'fila')} sin ${su().single}, como los totales.`,
  spreadsheet: 'Ese es un archivo de Excel o de otra hoja de cálculo. Guárdalo primero como CSV, o copia las celdas y pégalas.',
  oneTable: 'Abre una sola tabla de tasas a la vez.',

  straight: 'Este análisis usó un modelo de línea recta. La gráfica muestra cambios porcentuales, así que repítelo en Joinpoint con la transformación logarítmica.',
  needData: apc => `Ese es el archivo de ${apc ? 'APC' : 'resultados'} de Joinpoint. La gráfica también necesita el que termina en Export.Data.txt, que tiene las tasas. Puedes elegir varios archivos a la vez.`,
  manyModels: 'Este archivo de Joinpoint tiene una columna para cada modelo. Expórtalo otra vez solo con el modelo final.',
  noColumns: 'Este archivo de Joinpoint no tiene las columnas de la tasa observada, el modelo y los joinpoints. Expórtalo otra vez con esas columnas, o abre también el archivo de APC.',
  manyRows: (name, year) => `Hay más de una fila para ${year}${name ? ` en ${name}` : ''}. Si el archivo tiene varios modelos, exporta solo el modelo final.`,
  noRates: 'Este archivo de Joinpoint no tiene tasas.',
  otherRun: name => `Las tasas del modelo${name ? ` en ${name}` : ''} no siguen las tendencias del archivo de APC. Revisa que los archivos sean del mismo análisis. Esta página no puede leer los resultados del modelo de salto (jump model) de Joinpoint. Pega mejor las tasas y escribe el primer año de la nueva forma de contar en Opciones para casos especiales.`,
  jump: name => `Las tasas del modelo${name ? ` en ${name}` : ''} no forman una sola línea continua, como pasa con el modelo de salto (jump model) de Joinpoint. Si lo usaste, pega mejor las tasas y escribe el primer año de la nueva forma de contar en Opciones para casos especiales. Si no, abre también el archivo de APC.`,
  didJoinpoint: (groups, from, to) => `Se leyeron los resultados de Joinpoint${groups > 1 ? ` para ${count(groups, 'grupo')}` : ''}, de ${from} a ${to}. Las tendencias son las que calculó Joinpoint.`,
  otherGroups: 'El archivo de APC es de otros grupos, así que no hay intervalos de confianza.',
  openBoth: 'Para tener también los intervalos de confianza, abre juntos los archivos que terminan en Export.Data.txt y Export.APC.txt.',
  joinpointLeftOut: years => `Joinpoint excluyó ${listed(years)}.`,
  joinpointHid: n => `Joinpoint excluyó ${n === 1 ? su().a : n + ' ' + su().many}, pero los archivos no dicen ${n === 1 ? 'cuál' : 'cuáles'}. Escribe ${n === 1 ? 'cuál es' : 'cuáles son'} en las opciones de la gráfica, en ${cap(su().many)} que Joinpoint excluyó.`,
  noObserved: n => `Se ${n === 1 ? 'omitió' : 'omitieron'} ${count(n, 'fila')} sin tasa observada.`,
  binary: 'Ese archivo solo se abre en Joinpoint. En su ventana de resultados elige Export y marca los datos (Data) y el APC. Después abre aquí los archivos de texto.',
  oneRun: 'Abre los archivos de un solo análisis de Joinpoint a la vez.',
  firstOnes: (shown, all) => `La gráfica muestra los primeros ${shown} de ${all} grupos. Elige otros en las opciones de la gráfica.`,

  tooShort: n => `Necesita al menos 4 ${su().many} con tasa, y tiene ${n}.`,
  zero: (years, more) => `La tasa es 0 ${spanish.moment[kindNow](listed(more ? [...years, su().other] : years))}. El ajuste usa el logaritmo de la tasa, y el 0 no tiene logaritmo. Combina ${su().many} o zonas, o excluye ${more || years.length > 1 ? su().those : su().that}.`,
  jumpEdge: first => `Para un salto ${spanish.moment[kindNow](first)} necesita al menos 2 ${su().many} antes y 2 a partir de ${su().that}.`,
  matrixNone: 'El recuadro de la matriz de varianzas y covarianzas no tiene una matriz para este grupo. Pon una matriz por cada grupo de la gráfica, o quita este grupo de la gráfica.',
  matrixShape: (rows, columns) => `Su matriz tiene ${count(rows, 'fila')} y ${count(columns, 'columna')}. Necesita tantas filas como columnas, con una fila por renglón.`,
  matrixNumber: 'Su matriz tiene una celda que no es un número.',
  matrixSize: (rows, every, used) => `Su matriz tiene ${count(rows, 'fila')} y ${count(rows, 'columna')}. Necesita ${every}, una por cada ${su().one} con tasa${used !== every ? `, o ${used} por ${su().the} del ajuste` : ''}.`,
  matrixErrors: 'Su matriz tiene unos en la diagonal, así que se lee como correlaciones. Las correlaciones necesitan un error estándar para cada punto de la tabla.',
  matrixDiagonal: 'Las varianzas en la diagonal de su matriz tienen que ser mayores que cero.',
  matrixSymmetric: 'Su matriz debe tener el mismo número a ambos lados de la diagonal.',
  matrixDefinite: 'Su matriz no puede contener las varianzas y covarianzas de estimaciones reales, porque no es definida positiva. Una copia con muy pocos dígitos puede causarlo.',
  matrixSpare: n => `El recuadro tiene ${count(n, 'matriz', 'matrices')} más que los grupos de la gráfica, así que ${n === 1 ? 'la última no se usó' : `las últimas ${n} no se usaron`}.`,
  fitting: (i, n, part) => `Ajustando ${n > 1 ? `la tendencia ${i} de ${n}` : 'la tendencia'}${part ? `, avance de la prueba, ${part}%` : ''}`,
  rules: {
    wbic: ['el BIC ponderado', 'el criterio de información bayesiano ponderado'],
    shuffle: ['una prueba de permutación', 'una prueba de permutación con 4,499 permutaciones y un nivel de significancia global de 0.05'],
    bic: ['el BIC', 'el criterio de información bayesiano'],
    bic3: ['el BIC3', 'el criterio BIC3'],
    mbic: ['el BIC modificado', 'el criterio de información bayesiano modificado'],
    data: ['la elección entre BIC y BIC3 según los datos', 'la elección entre BIC y BIC3 según los datos'],
  },

  onPaper: (width, height, dots, points, tall) => `${+(width * 2.54).toFixed(1)} por ${+(height * 2.54).toFixed(1)} cm a ${dots} puntos por pulgada, con letra de ${points} puntos.${tall ? ' Es más alta que una página de revista, así que muestra menos grupos.' : ''}`,
  onScreen: (width, height, shape, full) => `${width} por ${height} pixeles. ${full ? `Tantos grupos no caben en ${shape}, así que muestra menos.` : `Llena ${shape}.`}`,
  slide: 'una diapositiva', post: 'una publicación cuadrada', thisScreen: 'Dibujada para esta pantalla.', smaller: 'Aquí se ve más pequeña.',
  noTrend: 'Todavía no hay una tendencia que dibujar. La razón está abajo.', noGroup: 'Elige al menos un grupo.',
  picture: (title, unit, from, to, names, more) => `${title || 'Gráfica de tendencias'}. ${unit || 'Tasa'}, de ${from} a ${to}, para ${listed(more ? [...names, `${more} grupos más`] : names)}. La tabla de abajo tiene las mismas tendencias en números.`,
  allSame: 'Todos iguales',
  tipObserved: v => `Observada ${v}`, tipTrend: v => `Tendencia ${v}`, tipBeyond: v => `Tendencia prolongada ${v}`, tipOut: 'Fuera de la tendencia',
  tipChange: v => `${v}% ${sp().each}`, tipSlope: v => `${v} ${sp().per}`, tipRange: v => `Intervalo de 95%, ${v}`,
  groupsTitle: 'Elegir o renombrar los grupos', groupsShown: (n, all) => ` (${n} de ${all})`, showGroup: name => `Mostrar ${name}`, nameOf: name => `Nombre de ${name}`,
  get outTitle() { return `${cap(su().many)} que quieres excluir de la tendencia`; }, outHelp: example => unitNow === 'year' ? 'SEER y los CDC excluyen 2020 de sus tendencias de incidencia de cáncer.' : `Escribe cada uno como aparece en la tabla de tendencias, por ejemplo ${example}.`,
  get outTitleJoinpoint() { return `${cap(su().many)} que Joinpoint excluyó`; }, outHelpJoinpoint: 'Se ven como círculos vacíos. Las tendencias no cambian.',

  changed: years => `La tendencia cambió ${spanish.moment[kindNow](listed(years))}`, changedWithin: list => `La tendencia cambió ${spanish.moment[kindNow](listed(list.map(([at, low, high], i) => `${at} (${i ? '' : 'intervalo de 95%, '}${low === high ? `solo ${at}` : `${low} a ${high}`})`)))}`, steady: 'Una sola tendencia constante', mean: years => `Promedio, ${years}`, notSignificant: 'no significativo',
  jumpOnce: first => `Salto ${spanish.moment[kindNow](first)}, una sola vez`, get columns() { return [cap(su().many), `Cambio ${sp().each}`, 'Intervalo de 95%', 'p']; }, allGroups: n => `Mostrar los ${n} grupos`,
  closeMany: (n, name) => `En ${n} grupos, como ${name}, otro número de puntos de inflexión se ajusta casi igual de bien. Cambios pequeños en las tasas podrían mover esos puntos.`,
  close: list => `${listed(list.map(([name, a, b], i) => `${i ? 'en' : 'En'} ${name}, ${a} y ${b} puntos de inflexión se ajustan casi igual de bien`))}. Cambios pequeños en las tasas podrían inclinar la elección.`,
  tangled: names => `En ${listed(names)}, la tendencia también cambió a menos de 2 ${su().many} del salto. Ahí no se pueden separar bien las dos cosas, así que toma con cautela el tamaño del salto.`,
  noSpan: example => `Falta el promedio de ${su().the} que elegiste, porque tienen que estar dentro de ${su().the} de los datos. Escribe, por ejemplo, ${example}.`,
  comparing: part => `Comparando los dos grupos, ${part}%`, twoGroups: 'Elige dos grupos distintos.',
  pairsTooLong: k => `Estas series son demasiado largas para esta comparación con ${k} puntos de inflexión. Cada prueba ajusta miles de series permutadas y tiene que probar todos los conjuntos de puntos de inflexión en cada una. Con menos puntos de inflexión, que puedes fijar como número de puntos de inflexión, o con menos permutaciones se vuelve posible.`,
  codeLong: 'La comparación de grupos se omite aquí, porque tardaría horas con series tan largas',
  verdict: (a, b, line, slopes, pLine, pSlopes, ks, draws) => [
    slopes ? `Las tasas de ${listed([a, b])} cambian a ritmos distintos (prueba de tendencias paralelas, p ${pSlopes}).` : `Los datos no muestran que las tasas de ${listed([a, b])} cambien a ritmos distintos (prueba de tendencias paralelas, p ${pSlopes}).`,
    line ? `No siguen la misma línea (prueba de tendencias coincidentes, p ${pLine}).` : `Una misma línea podría describir a los dos grupos (prueba de tendencias coincidentes, p ${pLine}).`,
    `${ks[0] === ks[1] ? `Las dos pruebas usan ${count(ks[0], 'punto', 'puntos')} de inflexión en cada grupo` : `La prueba de tendencias coincidentes usa ${count(ks[0], 'punto', 'puntos')} de inflexión en cada grupo y la de tendencias paralelas usa ${ks[1]}`}, el mayor número que obtiene cada grupo por separado o los dos juntos, igual que en el programa del NCI. Permutan ${draws} veces lo que la tendencia común no explica.`,
  ],
  apartLine: (d, low, high, p, pct, linear) => `Su cambio promedio ${sp().per} difiere en ${d}${linear ? '' : ' puntos porcentuales'} (IC${pct}%, ${low} a ${high}, p ${p}), con los dos grupos tratados como independientes.`,
  fromData: 'El número de puntos de inflexión de estas pruebas sale de las mismas tasas, por lo que las pruebas rechazan un supuesto verdadero algo más a menudo de lo que indica su nivel. Un número fijado de antemano lo evita.',
  comparingAll: (done, total) => `Comparando el par ${done} de ${total}`,
  pairOf: (a, b) => `${a} y ${b}`, pairColumns: ['Grupos', 'Misma línea', 'Paralelas', 'Diferencia del cambio promedio'],
  pairsNote: (draws, pct, linear, alpha) => `Cada p de las dos pruebas viene de ${draws} permutaciones, y el asterisco marca las que son menores que el nivel de significancia de ${alpha}. Una p pequeña en la misma línea indica que las dos tendencias difieren, y una p pequeña en paralelas indica que cambian a ritmos distintos. La última columna es la diferencia del ${linear ? 'cambio' : 'cambio porcentual'} promedio ${sp().per} en todo el periodo, con su intervalo de ${pct}%, y trata a los grupos como independientes.`,
  testNames: { same: 'misma línea', parallel: 'paralelas' },
  pairHeads: ['Primer grupo', 'Segundo grupo', 'Prueba', 'Puntos de inflexión del primer grupo', 'Puntos de inflexión del segundo grupo', 'Puntos de inflexión de los dos juntos', 'Puntos de inflexión en la prueba', 'F', 'p', 'Diferencia del cambio promedio', 'Inferior', 'Superior', 'p de la diferencia'],

  ruleNames: { wbic: 'BIC ponderado', bic: 'BIC', bic3: 'BIC3', mbic: 'BIC modificado', data: 'elección según los datos', shuffle: 'prueba de permutaciones' },
  modelColumns: ['Puntos de inflexión', 'SCE', 'BIC', 'BIC3', 'Peso', 'BIC ponderado', 'BIC modificado'], estimateColumns: ['Segmento', 'Intercepto', 'Pendiente', 'Cambio de pendiente'],
  modelsOf: name => `Modelos de ${name}`, estimatesOf: name => `Estimados de ${name}`, withError: (value, se, p) => `${value} (EE ${se}, p ${p})`,
  rulesAgree: k => `Todas las reglas eligen ${count(k, 'punto', 'puntos')} de inflexión.`, everyRule: list => `Las reglas no coinciden en el número de puntos de inflexión. Eligen ${list}.`,
  step: (few, many, p, level, after) => `${few} contra ${many} puntos de inflexión dio p ${p} con un nivel de ${level}${after ? ` tras ${after} permutaciones` : ''}`, steps: list => `La prueba de permutaciones siguió estos pasos. ${list.join('. ')}.`,
  carries: (name, r, k, other) => `Los errores de ${name} se arrastran ${su().next}, con una correlación de ${r}. ${other === undefined ? 'Las opciones para casos especiales permiten tomarlo en cuenta.' : other === k ? `Al tomarlo en cuenta, la regla sigue eligiendo ${count(k, 'punto', 'puntos')} de inflexión.` : `Al tomarlo en cuenta, la regla elegiría ${count(other, 'punto', 'puntos')} de inflexión en lugar de ${k}.`}`,
  get noCarry() { return `Ningún grupo muestra errores que se arrastren ${su().next}.`; },
  scatterSaid: (name, ratio, p, more, given) => `La dispersión de ${name} alrededor de su tendencia es ${ratio} veces la que la matriz hace esperar. ${more > 0 ? `Una prueba de ji cuadrada encuentra más dispersión de la que explica el azar (p ${p}), así que los intervalos que toman la matriz tal como está ${given ? 'probablemente son' : 'serían'} demasiado estrechos.` : more < 0 ? `Una prueba de ji cuadrada encuentra menos dispersión de la que explica el azar (p ${p}), así que la matriz quizá exagera los errores.` : `Una prueba de ji cuadrada encuentra que eso cabe dentro del azar (p ${p}).`}`,
  modelHeads: ['Grupo', 'Puntos de inflexión', 'Observaciones', 'Parámetros', 'Grados de libertad', 'SCE', 'CME', 'BIC', 'BIC3', 'Peso', 'BIC ponderado', 'BIC modificado', 'Elegido'],
  jumpHeads: ['Grupo', 'Lugar del salto', 'Grados de libertad', 'Salto', 'EE del salto', 'Límite inferior del salto', 'Límite superior del salto', 't del salto', 'p del salto', 'Razón de comparabilidad', 'EE de la razón', 'Límite inferior de la razón', 'Límite superior de la razón', 't de la razón', 'p de la razón'],
  jumpSaid: (value, se, p, ratio, ratioSe, low, high, df) => `El salto es de ${value} en la escala logarítmica (error estándar ${se}, p ${p}, ${Number.isFinite(df) ? `${df} grados de libertad` : 'distribución normal'}). Eso equivale a una razón de comparabilidad de ${ratio}, con un error estándar de ${ratioSe} y un intervalo de ${low} a ${high} por el método delta, que es como la presenta el programa del NCI.`,
  estimateHeads: ['Grupo', 'Segmento', 'Desde', 'Hasta', 'Grados de libertad', 'Intercepto', 'EE del intercepto', 't del intercepto', 'p del intercepto', 'Pendiente', 'EE de la pendiente', 't de la pendiente', 'p de la pendiente', 'Cambio de pendiente', 'EE del cambio', 't del cambio', 'p del cambio', 'Covarianza de intercepto y pendiente'],
  get codeCounts() { return `La página calculó estas tasas con tus conteos. Están en el ${su().csv}, y rates_from_counts hace lo mismo en Python.`; },
  codeTable: column => `una fila por grupo y ${su().one}, con las columnas group, ${column}, rate y se`, codeTime: (example, number) => `${example} se convierte en ${number}`, codeShift: 'cada punto con su desplazamiento', codeModels: 'cada número de puntos de inflexión que se probó', codeEstimates: 'el modelo elegido',
  get codeMatrix() { return `La matriz de varianzas y covarianzas, con una fila y una columna por cada ${su().one} del ajuste`; },
  codePairs: 'Cada par de grupos, con las pruebas de misma línea y de líneas paralelas', codeAverages: '¿Difiere el cambio promedio de dos grupos?',
  shuffled: (draws, alpha) => `una prueba de permutaciones con ${draws} permutaciones y un nivel de significancia global de ${alpha}`,
  short: (names, many, used) => `${listed(names)} no ${many ? 'tienen' : 'tiene'} suficientes ${su().many} para tantos puntos de inflexión, así que el ajuste usa ${listed(used)}.`,
  capped: k => `La prueba de permutación, los intervalos por remuestreo, un salto de tamaño desconocido, los puntos de inflexión entre observaciones y una matriz de varianzas y covarianzas tienen que probar todos los conjuntos posibles de puntos de inflexión. Una serie tan larga tiene demasiados, así que el ajuste permite hasta ${k}.`,

  gone: (years, many) => `Se ${!years || years.length > 1 ? 'excluyeron' : 'excluyó'} ${years ? listed(years) : su().some} de ${many ? 'las tendencias' : 'la tendencia'}.`,
  byJoinpoint: version => `Estas son las tendencias que encontró Joinpoint${version ? ' ' + version : ''}.`,
  chosen: (rule, most) => `Puntos de inflexión elegidos con ${rule}, hasta ${most}.`,
  fixed: n => `Ajuste con ${count(n, 'punto', 'puntos')} de inflexión.`, carried: list => `La correlación estimada de los errores es ${span(list, 'a')}.`,
  caption: (unit, from, to, bars, star, hollow, rings, many, linear, jump, alpha = 0.05) => `${unit}, ${from} a ${to}. Los puntos son las tasas observadas y las líneas son las tendencias de la regresión joinpoint.${jump ? ` La línea vertical punteada marca el cambio en la forma de contar ${spanish.moment[kindNow](jump)}.` : ''}${bars ? ` Los números debajo de la gráfica son el ${linear ? `cambio de la tasa ${sp().per}` : `cambio porcentual ${sp().each}`} en cada periodo${star ? `, y el asterisco marca los que difieren de cero (p < ${alpha})` : ''}${hollow ? star ? '. Las barras huecas marcan los demás' : '. Ninguno difiere de cero' : ''}.` : ''}${rings ? ` Los círculos vacíos quedaron fuera de ${many ? 'las tendencias' : 'la tendencia'}.` : ''}`,
  methodsJoinpoint: version => `Las tendencias se ajustaron con el programa Joinpoint Regression Program${version ? `, versión ${version}` : ''} (National Cancer Institute, Estados Unidos). La figura se hizo con ${spanish.tool}.`,
  nouns: { rate: { the: 'las tasas', same: 'mismas', some: 'algunas de las tasas', ofOne: 'de la tasa' }, count: { the: 'los conteos', same: 'mismos', some: 'algunos de los conteos', ofOne: 'del conteo' }, proportion: { the: 'las proporciones', same: 'mismas', some: 'algunas de las proporciones', ofOne: 'de la proporción' }, percent: { the: 'los porcentajes', same: 'mismos', some: 'algunos de los porcentajes', ofOne: 'del porcentaje' } },
  methods: (weighted, rule, most, set, least, spans, gone, x = {}, n = spanish.nouns[x.kind] ?? spanish.nouns.rate) => `Las tendencias se ajustaron con regresión joinpoint sobre ${x.scale === 'linear' ? `${n.the} ${n.same}` : `el logaritmo de ${n.the}`}${x.matrix ? `, ponderada por la inversa de la matriz de varianzas y covarianzas de ${n.the}${x.scale === 'linear' ? '' : ', que el método delta llevó a la escala logarítmica'}, de modo que se toman en cuenta los errores compartidos entre ${su().many}` : weighted === true ? ', ponderada por sus errores estándar' : weighted ? `, ponderada por sus errores estándar. ${cap(su().every)} de ${listed(few(weighted, 'otros grupos'))} tuvieron el mismo peso, porque ${n.some} no tienen error estándar` : `, con el mismo peso para ${su().every}`}. ${rule ? `${most.length > 1 ? `Se permitieron hasta ${Math.min(...most)} a ${Math.max(...most)} puntos de inflexión` : most[0] === 1 ? 'Se permitió hasta 1 punto de inflexión' : `Se permitieron hasta ${most[0]} puntos de inflexión`} (joinpoints), y el número se eligió con ${rule}` : `El número de puntos de inflexión (joinpoints) se fijó en ${set}`}. ${x.between && x.between !== least ? `Se requirieron al menos ${least} observaciones de un punto de inflexión a cada extremo de la serie y ${x.between} entre dos puntos de inflexión` : `Se requirieron al menos ${least} observaciones antes, entre y después de los puntos de inflexión`}.${x.fewest ? ` El modelo debía tener al menos ${count(x.fewest, 'punto', 'puntos')} de inflexión.` : ''} Los resultados son el ${x.scale === 'linear' ? `cambio ${n.ofOne} ${sp().per} en cada segmento y su promedio` : `${sp().name} (${sp().short[0]}) de cada segmento y el ${sp().mean} (${sp().short[1]})`} de ${listed(spans)}, con intervalos de confianza ${x.intervals === 'resampled' ? `de ${spanish.percent(x)}% por el método de cuantiles empíricos con ${x.draws.toLocaleString('en-US')} remuestreos` : `paramétricos de ${spanish.percent(x)}%`}.${spanish.ownLevels(x)}${spanish.timeMethod(x.yearly, x.shift)}${spanish.special(x)}${gone ? ' ' + gone : ''} Los cálculos siguen los métodos que el National Cancer Institute documenta para su programa Joinpoint y se hicieron con ${spanish.tool}.`,

  percent: x => +(100 * (x.level ?? .95)).toFixed(1),
  ownLevels: x => { const parts = [['places', 'los puntos de inflexión'], ['means', 'los promedios'], ['jump', 'el salto']].filter(([k]) => x.levels?.[k] !== undefined).map(([k, what]) => `de ${+(100 * x.levels[k]).toFixed(1)}% para ${what}`); return parts.length ? ` El nivel es ${listed(parts)}.` : ''; },
  ownLevel: (label, pct) => `${label} (intervalo de ${pct}%)`, levelHead: 'Nivel del intervalo',
  special: x => `${!x.jump ? '' : x.ratio ? ` Las tasas anteriores a ${x.jump} se multiplicaron por una razón de comparabilidad de ${x.ratio}${x.spread ? ` (error estándar ${x.spread})` : ''}, porque ${su().that} cambió la forma de contar.` : ` La tendencia podía tener un salto ${spanish.moment[kindNow](x.jump)}, cuando cambió la forma de contar. ${x.found ? `El salto equivale a una razón de comparabilidad de ${x.found.ratio.toFixed(3)} (IC95%, ${x.found.low.toFixed(3)} a ${x.found.high.toFixed(3)}).` : 'El tamaño del salto se estimó para cada grupo.'}${x.jumpAs ? ' Los errores estándar, el BIC ponderado y la prueba de permutación se calcularon como en el programa Joinpoint del NCI, que deja el salto fuera de ellos.' : ''}`}${!x.phi ? '' : x.phi !== 'estimate' ? ` Los errores de ${su().near} se modelaron como correlacionados, con una correlación de ${x.phi}.` : Math.max(...x.phiFound) < .005 ? ` La correlación entre los errores de ${su().near} se estimó en 0${x.phiFound.length > 1 ? ' en todos los grupos' : ''}, así que se trataron como independientes.` : ` Los errores de ${su().near} se modelaron como correlacionados, con ${x.phiFound.length > 1 ? 'correlaciones estimadas' : 'una correlación estimada'} con los datos (${span(x.phiFound, 'a')}).`}${x.matrix && x.errorsAs ? ` Los errores estándar de los resultados se tomaron de la matriz tal como se dio${x.intervals === 'resampled' ? '' : `, con intervalos de ${x.designDf ? `la distribución t con los ${x.designDf} grados de libertad del diseño de la encuesta` : 'la distribución normal'}`}.` : ''}${x.finer ? ` Los puntos de inflexión también podían caer entre dos ${su().many}, en pasos de ${1 / (x.finer + 1)} ${su().many}.` : ''}${x.worth ? ` Cada punto de inflexión tenía que cambiar la tendencia al menos ${x.worth}${x.scale === 'linear' ? '' : ' puntos porcentuales'} ${sp().per}.` : ''}`,

  saved: 'Guardado', notSaved: 'No se guardó', copied: 'Copiado', blocked: 'El navegador lo bloqueó', undo: 'Deshacer',
  noPicture: 'No se pudo dibujar la imagen.', noPng: 'Este navegador no pudo crear la imagen.',
  get heads() { return ['Grupo', cap(su().many), 'Desde', 'Hasta', 'Medida', `Cambio porcentual ${sp().each}`, 'IC95%', 'IC95% inferior', 'IC95% superior', 'p']; },
  joinpoint: 'Punto de inflexión', jumpRatio: 'Salto, conteo nuevo entre conteo anterior', get slopes() { return [`Cambio ${sp().per}`, `Cambio promedio ${sp().per}`]; }, timeHead: 'Tiempo como número',
  get yearly() { return ['Grupo', cap(su().one), 'Tasa observada', 'Error estándar', 'Tendencia', 'Excluido']; }, yes: 'sí',
  file: 'grafica-de-tendencias', trendsFile: '-tendencias.csv', get yearlyFile() { return su().file; }, modelsFile: '-modelos.csv', estimatesFile: '-estimados.csv', pairsFile: '-pares.csv', jumpFile: '-salto.csv',
};

export const LANGUAGES = { english, spanish };
export let t = english;
export const speak = language => { t = /^es/i.test(language || '') ? spanish : english; };
speak(globalThis.document?.documentElement.lang);

export const listed = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + t.and(String(words.at(-1))) + words.at(-1);

// ---- the person's own word for one step ----

// Plain numbers can stand for decades, waves of a survey or anything else. With a word for one step, such as decade, the page says
// percent change per decade, and the short names take its first letter, as NCI's program does with its interval name: DPC and
// ADPC. A plural that the usual rule gets wrong can follow after a comma. Without a word, a step is an observation again.
const plainStep = { english: [english.units.other, english.paces.other], spanish: [spanish.units.other, spanish.paces.other] };
const manyOf = { english: s => /(s|x|z|ch|sh)$/.test(s) ? s + 'es' : /[^aeiou]y$/.test(s) ? s.slice(0, -1) + 'ies' : s + 's', spanish: s => /[aeiouáéó]$/.test(s) ? s + 's' : /z$/.test(s) ? s.slice(0, -1) + 'ces' : /ión$/.test(s) ? s.slice(0, -3) + 'iones' : s + 'es' };
export function stepName(text = '') {
  const [one, many] = String(text).split(/[,;/]/).map(s => s.trim().toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 24)).filter(Boolean);
  [english.units.other, english.paces.other] = plainStep.english; [spanish.units.other, spanish.paces.other] = plainStep.spanish;
  if (!one) return '';
  const letter = one[0].toUpperCase(), short = [letter + 'PC', 'A' + letter + 'PC'], a = /^[aeiou]/.test(one) ? 'an' : 'a', she = /(a|ción|sión|dad|tud)$/.test(one);
  english.units.other = inEnglish(one, many ?? manyOf.english(one), 'Data CSV', '-data.csv', `${a} ${one}`, `${a} ${one}`);
  english.paces.other = { per: `per ${one}`, each: `per ${one}`, name: `percent change per ${one}`, mean: `average percent change per ${one}`, short };
  spanish.units.other = inSpanish(one, many ?? manyOf.spanish(one), 'CSV de los datos', '-datos.csv', she, one);
  spanish.paces.other = { per: `por ${one}`, each: `por ${one}`, name: `cambio porcentual por ${one}`, mean: `cambio porcentual promedio por ${one}`, short };
  return one;
}
