// Run with: node --test "rate-calculator/tests/*.test.mjs"
// Tables the way they arrive from Excel, SEER*Stat, CDC WONDER, R, Python and PDFs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPEN } from '../rates.js';
import { readTable, toNumber } from '../table.js';

const read = text => { const t = readTable(text); return { ...t, names: t.groups.map(g => g.name), get: (name, what) => t.groups.find(g => g.name === name)[what].map(toNumber) }; };
const says = (text, message) => assert.throws(() => readTable(text), message);

test('a CSV file with a header', () => {
  const t = read('county,age,cases,population\nAspen,0-64,10,900\nAspen,65+,20,100\n"Pine, North",0-64,1,800\n"Pine, North",65+,2,200\n');
  assert.deepEqual(t.ages, [[0, 64], [65, OPEN]]);
  assert.deepEqual(t.names, ['Aspen', 'Pine, North']);
  assert.deepEqual(t.get('Pine, North', 'population'), [800, 200]);
  assert.equal(t.notes[0], 'Read 2 groups with 2 age groups, grouped by county.');
});

test('cells copied from Excel, with commas in the numbers and the columns in another order', () => {
  const t = read('Population\tAge Group\tNew Cases\r\n12,345\t0–4 years\t0\r\n1,234,567\t5–9 years\t1,002\r\n');
  assert.deepEqual([t.names, t.get('All', 'population'), t.get('All', 'cases')], [['All'], [12345, 1234567], [0, 1002]]);
});

test('no header, so the larger column is the population', () => {
  const t = read('Aspen\t0-64\t900\t10\nAspen\t65+\t100\t20\nPine\t0-64\t800\t1\nPine\t65+\t200\t2');
  assert.deepEqual([t.names, t.get('Aspen', 'cases'), t.get('Aspen', 'population')], [['Aspen', 'Pine'], [10, 20], [900, 100]]);
});

test('SEER*Stat output, with rates and standard errors to ignore and a footnote', () => {
  const t = read('"Lung, 2018-2022"\n"","Crude Rate","Standard Error","Count","Pop"\n"00 years","0.0","0.0","0","600100"\n"01-84 years","50.1","0.1","120","2400000"\n"85+ years","300.2","4.0","90","30000"\n"Rates are per 100,000."\n');
  assert.deepEqual([t.ages, t.get('All', 'cases'), t.get('All', 'population')], [[[0, 0], [1, 84], [85, OPEN]], [0, 120, 90], [600100, 2400000, 30000]]);
});

test('places on lines of their own, above their age groups', () => {
  const t = read('\tCount\tPop\nBoth sexes\t33\t2,100\n  0-64\t11\t1,800\n  65+\t22\t300\nFemale\t16\t1,050\n  0-64\t5\t900\n  65+\t11\t150');
  assert.deepEqual([t.names, t.get('Female', 'cases')], [['Both sexes', 'Female'], [5, 11]]);
});

test('a CDC WONDER export, with codes, totals, ages not stated and notes at the end', () => {
  const t = read(['"Notes"\t"County"\t"County Code"\t"Ten-Year Age Groups"\t"Ten-Year Age Groups Code"\tDeaths\tPopulation\tCrude Rate',
    '\t"Adams County, CO"\t"08001"\t"< 1 year"\t"1"\t12\t7200\t166.7', '\t"Adams County, CO"\t"08001"\t"1-84 years"\t"1-84"\t900\t500000\t180.0', '\t"Adams County, CO"\t"08001"\t"85+ years"\t"85+"\t700\t5100\t13725.5',
    '\t"Adams County, CO"\t"08001"\t"Not Stated"\t"NS"\t2\tNot Applicable\tNot Applicable', '"Total"\t"Adams County, CO"\t"08001"\t\t\t1614\t512300\t315.0',
    '\t"Baca County, CO"\t"08009"\t"< 1 year"\t"1"\tSuppressed\t38\tSuppressed', '\t"Baca County, CO"\t"08009"\t"1-84 years"\t"1-84"\t31\t3300\t939.4', '\t"Baca County, CO"\t"08009"\t"85+ years"\t"85+"\t20\t130\t15384.6',
    '"---"', '"Dataset: Underlying Cause of Death"', '"Query Parameters:"', '"States: Colorado (08)"'].join('\n'));
  assert.deepEqual(t.names, ['Adams County, CO', 'Baca County, CO']);
  assert.equal(t.groups[1].cases[0], 'Suppressed');
  assert.equal(t.notes[0], 'Read 2 groups with 3 age groups, grouped by county.');
  assert.equal(t.notes[1], 'Left out 1 row of totals and 1 row with an unknown age.');
});

test('age groups that Excel turned into dates', () => {
  const t = read('Age,Cases,Population\n0,1,10\n4-Jan,2,20\n9-May,3,30\n14-Oct,4,40\n15+,5,50');
  assert.deepEqual(t.ages, [[0, 0], [1, 4], [5, 9], [10, 14], [15, OPEN]]);
  assert.match(t.notes.join(' '), /Excel had turned/);
});

test('several label columns, where codes and constant columns add nothing', () => {
  const rows = []; for (const [c, f] of [['Adams', 8001], ['Baca', 8009]]) for (const y of [2021, 2022]) for (const a of ['0-64', '65+']) rows.push(`Lung,${f},${c},${y},${a},1,10,${rows.length + 1}`);
  const t = read('Site,FIPS,County,Year,Age,Count,Pop,Row\n' + rows.join('\n'));
  assert.deepEqual(t.names, ['Adams, 2021', 'Adams, 2022', 'Baca, 2021', 'Baca, 2022']);
  assert.match(t.notes[0], /grouped by county and year/);
});

test('the year left out, so the years are added together', () => {
  const t = read('County,Age,Count,Pop\nA,0-64,1,10\nA,65+,2,5\nA,0-64,3,11\nA,65+,4,6\nB,0-64,0,9\nB,65+,1,4');
  assert.deepEqual([t.get('A', 'cases'), t.get('A', 'population')], [[4, 6], [21, 11]]);
  assert.match(t.notes.join(' '), /added together/);
});

test('one age group for many places', () => {
  const t = read('county,age,cases,pop\nAdams,50-74,10,900\nBaca,50-74,20,100\nClear Creek,50-74,20,100');
  assert.deepEqual([t.names, t.ages], [['Adams', 'Baca', 'Clear Creek'], [[50, 74]]]);
});

test('text copied from a PDF, with only spaces between the columns', () => {
  const t = read('Table 2. Cases by age\nAge Cases Population\nDistrict 5 45-49 12 34,567\nDistrict 5 50 and over 20 1,000\nDistrict 6 45-49 3 30,000\nDistrict 6 50 and over 7 900');
  assert.deepEqual([t.names, t.get('District 5', 'population')], [['District 5', 'District 6'], [34567, 1000]]);
  assert.deepEqual(read('Age   Cases   Population\n45-49   12   34,567\n50+   20   1,000').get('All', 'cases'), [12, 20]);
});

test('single years of age, and codes that look like them', () => {
  const ages = n => 'age;deaths;person-years\n' + Array.from({ length: n }, (_, i) => `${i};1;100`).join('\n');
  assert.equal(read(ages(85)).ages.length, 85);
  assert.equal(read(ages(85)).notes.length, 1);
  assert.match(read(ages(19)).notes.join(' '), /codes for age groups/);
});

test('names written the way programs write them', () => {
  for (const head of ['ageGroup,nCases,popTotal', 'age_group,n_cases,pop_total', 'AGEGRP,CASES,POP', 'Age at diagnosis,Deaths,Person-Years', 'age,n,N at risk', 'Age,Lung,Population'])
    assert.deepEqual(read(head + '\n0-64,1,900\n65+,2,100').get('All', 'cases'), [1, 2], head);
});

test('a row that is missing for one place stays empty', () => {
  const t = readTable('county,age,cases,population\nA,0-64,1,10\nA,65+,2,5\nB,0-64,3,11');
  assert.deepEqual(t.groups[1].cases, ['3', '']);
});

test('an age that cannot be read stops the table, wherever it stands', () => {
  const top = 'Age,Cases,Population\n', odd = /Row \d says “[^”]+” where an age group should be/;
  for (const rows of ['0-44,2,5000\n45-64,5,1000\n65-84,9,900\neighty five up,20,800', 'babies,2,500\n1-44,5,1000\n45-84,9,900\n85+,20,800',
    '0-44,2,5000\n45-64,5,1000\nmiddle,9,900\n65+,20,800', '65+,20,800\n45-64,5,1000\nyoung adults,1,3446\n0-14,0,1672', 'Children (0-17),2,5000\nAdults (18-64),5,1000\n65+,20,800',
    '0-44,2,5000\n45+,5,1000\nCombined,7,6000', '0-44,2,5000\n45-64,5,1000\nelderly,*,*', 'Alder,,\n0-64,2,5000\nelderly,5,1000\nBirch,,\n0-64,9,900\n65+,20,800'])
    says(top + rows, odd);
  says('County,Age,Cases,Population\nA,0-64,2,5000\nA,65+,5,1000\nB,0-64,9,900\nB,elderly,20,800', /Row 5 says “elderly”/);
  says('Age,Sex,Cases,Population\n0-64,Male,2,5000\n,Female,3,5100\n65+,Male,20,800\n,Female,22,900', /Row 3 has numbers but no age group/);
});

test('a place on a line of its own, above its ages', () => {
  const block = (name, a, b, c) => `${name}\n0-44,${a},5000\n45-64,${b},1000\n65+,${c},800\n`, want = [['Alder', 'Birch'], [3, 6, 22]];
  const layouts = {
    'nothing beside it': ['Alder,,', 'Birch,,'], 'its totals': ['Alder,27,6800', 'Birch,31,6800'], 'only its population': ['Alder,,6800', 'Birch,,6800'],
    'totals that count unknown ages too': ['Alder,30,6900', 'Birch,40,7000'], 'dashes': ['Alder,-,-', 'Birch,-,-'], 'the titles again': ['Alder,,\nAge,Cases,Population', 'Birch,,\nAge,Cases,Population'],
  };
  for (const [what, [one, two]] of Object.entries(layouts)) {
    const t = read('Age,Cases,Population\n' + block(one, 2, 5, 20) + block(two, 3, 6, 22));
    assert.deepEqual([t.names, t.get('Birch', 'cases')], want, what);
  }
  const old = read('Age,Cases,Population\nAlder,27,6800\n65+,20,800\n45-64,5,1000\n0-44,2,5000\nBirch,31,6800\n65+,22,800\n45-64,6,1000\n0-44,3,5000');
  assert.deepEqual([old.names, old.get('Birch', 'cases')], want);
});

test('merged cells, where the name is only on the first row', () => {
  const t = read('County,Age,Cases,Population\nAlder,0-64,2,5000\n,65+,20,800\nBirch,0-64,3,5200\n,65+,22,700');
  assert.deepEqual([t.names, t.get('Birch', 'cases')], [['Alder', 'Birch'], [3, 22]]);
  assert.match(t.notes.join(' '), /took the name from the row above/);
  const both = read('County,Sex,Age,Cases,Population\nAlder,Male,0-64,2,50\n,,65+,20,8\n,Female,0-64,3,51\n,,65+,21,9\nBirch,Male,0-64,4,52\n,,65+,22,7\n,Female,0-64,5,53\n,,65+,23,6');
  assert.deepEqual([both.names, both.get('Birch, Female', 'cases')], [['Alder, Male', 'Alder, Female', 'Birch, Male', 'Birch, Female'], [5, 23]]);
  // Here the empty cell is a place without a name, because its ages come twice otherwise
  assert.deepEqual(readTable('County,Age,Cases,Population\nAlder,0-64,2,5000\nAlder,65+,20,800\n,0-64,3,5200\n,65+,22,700').groups.map(g => g.name), ['Alder', '']);
});

test('rows of totals without an age', () => {
  const t = read('County,Age,Cases,Population\nAlder,0-64,2,5000\nAlder,65+,20,800\nAlder,,22,5800\nBirch,0-64,3,5200\nBirch,65+,22,700\nBirch,,25,5900\n,,47,11700');
  assert.deepEqual([t.names, t.get('Alder', 'cases')], [['Alder', 'Birch'], [2, 20]]);
  assert.match(t.notes.join(' '), /Left out 3 rows of totals/);
});

test('mistakes get an explanation', () => {
  says('hello', /does not look like a table/);
  says('', /does not look like a table/);
  says('County,Age,Cases,Population\nA,0-64,1,10\nA,5-Jan,2,5', /Row 3 says “5-Jan”/);
  says('Age,Cases,Population\n0-64,1,10\n60+,2,5', /0–64 and 60\+ overlap/);
  says('Age,Cases,Population\n0-44,1,10\n65+,2,5', /no age group between 0–44 and 65\+/);
  says('Age,Cases,Population\n0-64,1,1,234\n65+,2,5,678', /more columns than the header/);
  says('0-64,1,10,50.1\n65+,2,5,60.2', /Add a header row/);
  says('Age,Cases,Rate\n0-64,1,10\n65+,2,5', /no column with a population/);
  says('Place,Cases,Population\nAdams,1,10\nBaca,2,5', /does not look like a table|no column with age groups/);
});

test('numbers', () => {
  assert.deepEqual(['1,234', '1 234 567', '12', '1234.5', '1.2e6', '.5'].map(toNumber), [1234, 1234567, 12, 1234.5, 1200000, .5]);
  for (const bad of ['', '-', '<11', '12,34', '-5', '5%', 'n/a', '1-4', '*']) assert.ok(Number.isNaN(toNumber(bad)), bad);
});
