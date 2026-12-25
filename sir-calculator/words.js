// Every sentence that the SIR calculator shows or writes. The page and the tests read them from here.
export const count = (n, one, many) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
const listed = items => items.length < 3 ? items.join(' and ') : items.slice(0, -1).join(', ') + ' and ' + items.at(-1);
export const fixed = (v, digits = 2) => v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const few = v => v >= 100 ? fixed(v, 0) : v >= 10 ? fixed(v, 1) : fixed(v, 2);

export const METHOD_NAMES = { exact: 'exact Poisson limits (Garwood, 1936)', midp: 'mid-P exact Poisson limits', byar: 'Byar’s approximation (Breslow and Day, 1987)', root: 'the square root approximation (Vandenbroucke, 1982)' };
export const EXAMPLE = `County\tAge\tObserved\tPopulation\tReference rate
Alder\t40-49\t50\t20000\t0.001
Alder\t50-59\t150\t23000\t0.007
Alder\t60-69\t200\t25000\t0.010
Alder\t70+\t250\t15000\t0.015
Birch\t40-49\t9\t4100\t0.001
Birch\t50-59\t44\t4600\t0.007
Birch\t60-69\t61\t4300\t0.010
Birch\t70+\t58\t2900\t0.015
Dogwood\t40-49\t0\t650\t0.001
Dogwood\t50-59\t2\t610\t0.007
Dogwood\t60-69\t1\t540\t0.010
Dogwood\t70+\t1\t330\t0.015`;

export const t = {
  everyone: 'All rows',
  example: 'This example uses three fictional counties. Paste your own table to replace it.',
  notATable: 'This does not look like a table for an SIR. It needs a header row that names the columns, such as Age, Observed, Population and Reference rate.',
  noObserved: 'There is no column with the observed cases. Name it Observed, Cases or Deaths.',
  noReference: 'There is no reference to compare with. Add a column named Reference rate, or two columns named Reference cases and Reference population, or a column named Expected.',
  noPopulation: 'There is no column with the population of the study group. Name it Population or Person-years.',
  halfReference: 'Reference cases need a reference population next to them, and the other way around.',
  badNumber: (row, what, value) => `Row ${row} says “${value}” where a number for ${what} should be.`,
  noPeople: (row) => `Row ${row} has reference cases but a reference population of 0.`,
  spreadsheet: 'That is a spreadsheet file. Save it as CSV first, or copy the cells and paste them.',
  what: { observed: 'the observed cases', population: 'the population', refCases: 'the reference cases', refPopulation: 'the reference population', refRate: 'the reference rate', expected: 'the expected cases' },
  didRead: (groups, rows, mode) => `Read ${count(groups, 'group', 'groups')} from ${count(rows, 'row', 'rows')}. ${mode === 'expected' ? 'The expected cases were taken from the table.' : mode === 'counts' ? 'The reference rates were worked out from the reference cases and population.' : 'The reference rates were taken from the table.'}`,
  didSkip: n => `Left out ${count(n, 'row of totals', 'rows of totals')}.`,
  perGuess: per => per === 1 ? 'The reference rates were read as cases per person, because none is above 1.' : `The reference rates were read as cases per ${per.toLocaleString('en-US')} people.`,
  limit: (from, to) => to === 0 ? '' : from ? `from ${from} to ${to}` : `under ${to + 1}`,
  settings: (percent, method, limit, hundred) => `${hundred ? 'SIR × 100' : 'SIR'} with ${percent} confidence intervals from ${METHOD_NAMES[method]}.${limit ? ` Observed counts ${limit} are flagged.` : ''}`,
  key: percent => `SIR and ${percent} interval`,
  under: (observed, expected) => `${count(observed, 'observed', 'observed')}, ${few(expected)} expected`,
  tooFew: 'Too few cases to publish',
  higher: 'Higher than expected', lower: 'Lower than expected',
  noExpected: 'No cases are expected, so there is no ratio.',
  empty: 'Your ratios will appear here once the table has its observed cases and a reference.',
  smallExpected: names => `${listed(names)} ${names.length === 1 ? 'has' : 'have'} fewer than 1 expected case. A ratio on so little is very unstable, however it is calculated.`,
  bigShare: 'If the study group is a large part of the reference population, the ratio is pulled toward 1. Leave the study group out of the reference where you can.',
  oneFlagged: name => `Only ${name} is flagged. If you also give a total, readers can subtract the other groups to find its count.`,
  methods: ({ percent, method, mode, strata, limit, hidden, p }) => `Standardized incidence ratios (SIRs) were calculated by indirect standardization as the ratio of observed to expected cases. ${mode === 'expected' ? 'Expected cases were supplied for each group.' : `Expected cases were the sum over ${strata} strata of the population of each stratum multiplied by the reference rate of that stratum.`} ${percent} confidence intervals were based on ${METHOD_NAMES[method]}${p ? `, and two-sided p-values on the ${method === 'midp' ? 'mid-P ' : ''}exact Poisson distribution` : ''}.${limit ? ` Ratios based on observed counts ${limit} were ${hidden ? 'suppressed' : 'flagged'}.` : ''} Calculations were made with the SIR calculator (Rosales, 2026, omar-rosales.github.io/sir-calculator).`,
  heads: (percent, hundred) => ['Group', 'Observed', 'Expected', hundred ? 'SIR x 100' : 'SIR', `${percent} CI low`, `${percent} CI high`, 'p-value', 'Note'],
  suppressed: 'Suppressed',
  file: 'standardized-incidence-ratios.csv',
  copied: 'Copied', noCopy: 'This browser blocked the copy', saved: 'Saved',
  spoken: (name, sir, range) => `${name}, SIR ${sir}, ${range}.`,
};
