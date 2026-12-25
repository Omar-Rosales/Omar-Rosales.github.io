// The sentences of the comorbidity calculator, the names of its columns and the example.
import { CODES } from './codes.js';
import { PREFIX, SCORES } from './score.js';

export const NAMES = {
  nci_index: 'NCI Comorbidity Index', nci_charlson: 'Charlson score without cancer, as NCI computes it', cci_charlson: 'Charlson score, weights of 1987',
  cci_quan: 'Charlson score, Quan’s weights of 2011', elix_van_walraven: 'van Walraven score', elix_count: 'Number of Elixhauser conditions',
};
export const SHORT = { nci_index: 'NCI index', nci_charlson: 'Charlson, no cancer', cci_charlson: 'Charlson', cci_quan: 'Charlson, Quan', elix_van_walraven: 'van Walraven', elix_count: 'Elixhauser conditions' };
export const INDEX = {
  nci: { name: 'NCI index', scores: ['nci_index', 'nci_charlson'], main: 'nci_index' },
  charlson: { name: 'Charlson', scores: ['cci_charlson', 'cci_quan'], main: 'cci_charlson' },
  elixhauser: { name: 'Elixhauser', scores: ['elix_count', 'elix_van_walraven'], main: 'elix_count' },
};
export const labelOf = flag => { const [prefix, ...rest] = flag.split('_'), index = Object.keys(PREFIX).find(i => PREFIX[i] === prefix); return CODES[index].labels[rest.join('_')]; };

const MEANING = {
  nci_index: 'The NCI Comorbidity Index. It is the sum of the weights of NCI’s macro of 2021 over the conditions found. Any diabetes counts once, and so does any liver disease.',
  nci_charlson: 'The Charlson score as NCI’s macro computes it, from the same 16 conditions. Cancer is not part of it.',
  cci_charlson: 'The Charlson score with the weights of Charlson and colleagues (1987), over the 17 conditions of Quan and colleagues (2005). Cancer is part of it. A milder form does not count beside the severe one.',
  cci_quan: 'The same with the updated weights of Quan and colleagues (2011).',
  elix_van_walraven: 'The score of van Walraven and colleagues (2009) over the Elixhauser conditions. It can be negative.',
  elix_count: 'The number of Elixhauser conditions, of 31. Uncomplicated hypertension and diabetes do not count beside the complicated forms, and a solid tumor does not count beside metastatic cancer.',
};
const FAMILY = { nci: 'NCI’s macro', cci: 'the Charlson list of Quan and colleagues', elix: 'the Elixhauser list of Quan and colleagues' };
export const DICTIONARY = [
  { column: 'id', meaning: 'The person, as in your table.', unit: 'text', values: '', example: 'A' },
  ...SCORES.map(name => ({ column: name, meaning: MEANING[name], unit: name === 'nci_index' ? 'number' : 'whole number', values: name === 'nci_index' ? '0 to 5.41746' : '', example: name === 'nci_index' ? '0.93849' : '2' })),
  ...Object.entries(PREFIX).flatMap(([index, prefix]) => Object.entries(CODES[index].labels).map(([name, label]) => (
    { column: `${prefix}_${name}`, meaning: `${label}, by ${FAMILY[prefix]}.`, unit: '1 or 0', values: '1 if the condition counts, 0 if not', example: '0' }))),
];

const months = n => (n === 12 ? '12 calendar months' : `${n} calendar month${n === 1 ? '' : 's'}`);

/** One or two sentences that say how the table was read, for the line above the results. */
export function setLine({ version, confirm, has, months: n }) {
  const codes = version === 'date' ? 'Claims that end before October 1, 2015 are read as ICD-9-CM and later ones as ICD-10-CM.' : `All codes are read as ICD-${version}-CM.`;
  const window = has.index ? ` Claims count when they start in the ${months(n)} before the month of the index date.` : has.window ? ' Claims count when they start inside the window of each row.' : '';
  const rule = confirm ? ' A condition counts when it is on a hospital claim or on two claims more than 30 days apart.' : ' Every claim counts.';
  return codes + window + rule;
}

/** A paragraph for the methods section of a paper. */
export function methods({ version, confirm, has, months: n }) {
  return [
    `Comorbid conditions were identified from ${version === 'date' ? 'ICD-9-CM and ICD-10-CM' : `ICD-${version}-CM`} diagnosis codes with the coding algorithms of Quan et al. (2005)${version === 'date' ? ', and claims that ended before October 1, 2015 were read as ICD-9-CM' : ''}.`,
    has.index ? `Conditions were sought on claims in the ${months(n)} before the month of the index date.` : has.window ? 'Conditions were sought on claims inside a window defined for each person.' : '',
    confirm ? 'A condition was counted when it appeared on a hospital claim or on two claims more than 30 days apart, following the rule-out algorithm of the comorbidity macro of the National Cancer Institute (2021 version).' : '',
    'The NCI Comorbidity Index was computed with the weights of that macro, the Charlson score with the weights of Charlson et al. (1987) and of Quan et al. (2011), and the Elixhauser conditions were summarized with the score of van Walraven et al. (2009).',
    'The calculation was done with the comorbidity calculator of Omar Rosales (omar-rosales.github.io/comorbidity).',
  ].filter(Boolean).join(' ');
}

const median = values => { const s = [...values].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const people = n => `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`;
export const shown = (name, value) => (name === 'nci_index' ? value.toFixed(2) : String(value));

/** What came out, in a sentence. */
export function summary(rows, index) {
  if (!rows.length) return 'No one has a claim in the window.';
  const flags = Object.keys(CODES[index].labels).map(name => `${PREFIX[index]}_${name}`), none = rows.filter(r => !flags.some(f => r[f])).length;
  const main = INDEX[index].main, mid = median(rows.map(r => r[main]));
  return `${people(rows.length)} ${rows.length === 1 ? 'has' : 'have'} a claim in the window. ${none === rows.length ? 'None of them has' : `${Math.round(100 * (1 - none / rows.length))}% have`} at least one of the ${flags.length} conditions, and the median ${index === 'elixhauser' ? 'number of conditions' : index === 'nci' ? 'NCI index' : 'Charlson score'} is ${shown(main, mid)}.`;
}

// Six fictional people around a cancer diagnosis. A is confirmed in the hospital, B by two visits, C has one visit only,
// D has codes from before and after October 2015, E has nothing, and F has a hospital claim after the window, which does not count alone.
export const EXAMPLE = `patient_id\tfrom_date\tthru_date\tclaim_type\tdx1\tdx2\tdx3\tdiagnosis_date
A\t2018-08-02\t2018-08-06\tinpatient\tI50.9\tE11.22\tN18.3\t2019-06-17
A\t2018-11-14\t2018-11-14\toutpatient\tE11.22\tI10\t\t2019-06-17
A\t2019-02-20\t2019-02-20\tphysician\tN18.3\tD63.1\t\t2019-06-17
B\t2018-09-01\t2018-09-01\toutpatient\tJ44.9\tE11.9\t\t2019-06-17
B\t2018-10-15\t2018-10-15\tphysician\tJ44.9\tF32.9\t\t2019-06-17
B\t2019-01-08\t2019-01-08\tphysician\tF32.9\tE66.9\tE11.9\t2019-06-17
C\t2018-03-05\t2018-03-05\tphysician\tI25.2\tI10\t\t2018-07-09
C\t2018-05-22\t2018-05-22\tphysician\tK21.9\t\t\t2018-07-09
D\t2015-07-10\t2015-07-10\tphysician\t250.00\t401.9\t\t2016-03-21
D\t2015-11-19\t2015-11-19\tphysician\tE11.9\tI10\t\t2016-03-21
D\t2016-01-12\t2016-01-15\tinpatient\tI63.9\tI48.91\tG81.94\t2016-03-21
E\t2019-03-03\t2019-03-03\tphysician\tZ00.00\t\t\t2019-09-30
E\t2019-06-11\t2019-06-11\toutpatient\tM54.5\t\t\t2019-09-30
F\t2017-10-02\t2017-10-02\tphysician\tM06.9\tJ44.9\t\t2018-04-12
F\t2017-12-11\t2017-12-11\tphysician\tM06.9\tM81.0\tJ44.9\t2018-04-12
F\t2018-04-20\t2018-04-25\tinpatient\tC34.11\tJ44.1\t\t2018-04-12
`;
