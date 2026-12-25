// Run with: node --test comorbidity/tests/*.test.mjs
// cases.json comes from make_cases.py, which holds NCI's SAS macro written out step by step and the results of comorbidipy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CODES } from '../codes.js';
import { FLAGS, SCORES, clean, conditionsOf, day, iso, isHospital, score, scoresOf, windowBefore } from '../score.js';
import { readClaims, readDate, roleOf } from '../table.js';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const cases = JSON.parse(read('cases.json'));
const NCI = ['nci_index', 'nci_charlson', ...Object.keys(CODES.nci.labels).map(name => `nci_${name}`)];
const claims = cases.claims.map(([id, index, from, thru, type, codes]) => { const [start, end] = windowBefore(index); return { id, codes: codes.split(' '), from, thru, hospital: isHospital(type), start, end }; });

for (const [name, confirm] of [['confirm', true], ['every', false]]) {
  test(`NCI's macro, step by step, gives the same index, score and 16 conditions ${confirm ? 'with its rule for outpatient claims' : 'when every claim counts'}`, () => {
    const { rows, leftOut } = score(claims, { confirm }), expected = cases.people[name];
    assert.equal(leftOut, 0);
    assert.deepEqual(rows.map(r => String(r.id)).sort(), Object.keys(expected.macro).sort());
    assert.ok(rows.length > 200);
    for (const row of rows) {
      assert.deepEqual(NCI.map(n => row[n]), expected.macro[row.id], `person ${row.id}`);
      assert.deepEqual(cases.rest_columns.map(n => row[n]), expected.rest[row.id], `person ${row.id}, Charlson and Elixhauser as the Python version has them`);
    }
  });
}

test('the rule for outpatient claims changes who has a condition, so the test above can tell the two apart', () => {
  const sum = name => Object.values(cases.people[name].macro).reduce((n, v) => n + v.slice(2).reduce((a, b) => a + b, 0), 0);
  assert.ok(sum('every') > sum('confirm') * 1.3, `${sum('every')} and ${sum('confirm')}`);
});

for (const version of ['9', '10']) {
  test(`comorbidipy finds the same Charlson and Elixhauser scores in ${Object.keys(cases.plain[version].scores).length} lists of ICD-${version} codes`, () => {
    const { rows } = score(cases.plain[version].rows.map(([id, code]) => ({ id, codes: [code] })), { version }), theirs = cases.plain[version].scores;
    assert.equal(rows.length, Object.keys(theirs).length);
    for (const row of rows) assert.deepEqual([row.cci_charlson, row.cci_quan, row.elix_van_walraven], theirs[row.id], `person ${row.id}`);
    assert.ok(rows.filter(r => r.cci_aids).length > 5 && rows.filter(r => r.elix_count > 2).length > 50);
  });
}

// zlib's CRC-32, as make_cases.py uses it
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = text => { let c = 0xFFFFFFFF; for (let i = 0; i < text.length; i++) c = TABLE[(c ^ text.charCodeAt(i)) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

test('every string that has the form of a code belongs to the same conditions as in the Python version', () => {
  const digits = '0123456789', more = digits + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const grow = (heads, n, alphabet = digits) => { let all = heads; for (let i = 0; i < n; i++) all = all.flatMap(h => [...alphabet].map(ch => h + ch)); return all; };
  const spaces = {
    9: [...[3, 4, 5].flatMap(n => grow([''], n)), ...[2, 3, 4].flatMap(n => grow(['V'], n)), ...[3, 4].flatMap(n => grow(['E'], n))],
    10: grow(grow([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], 1), 1, more).flatMap(h => [h, ...[...more].map(ch => h + ch)]),
  };
  for (const [version, strings] of Object.entries(spaces)) {
    const tally = {};
    for (const code of strings) for (const name of conditionsOf(code, version)) { const t = tally[name] ??= [0, 0]; t[0]++; t[1] = (t[1] + crc(code)) % 2 ** 32; }
    assert.equal(strings.length, cases.codes[version].strings);
    assert.deepEqual(tally, cases.codes[version].found, `ICD-${version}`);
    assert.equal(Object.keys(tally).length, 64);
  }
});

test('the Python file holds the same lists and weights', () => {
  const text = read('../comorbidity.py'), a = text.indexOf("CODES = json.loads(r'''") + 23, b = text.indexOf("''')", a);
  assert.deepEqual(JSON.parse(text.slice(a, b)), CODES);
});

test('the weights are the published ones', () => {
  const all = Object.fromEntries(FLAGS.map(name => [name, 1])), s = scoresOf(all);
  // NCI's macro: the 14 terms of the index and the Charlson score without cancer
  assert.equal(s.nci_index, 5.41746);
  assert.equal(s.nci_charlson, 1 + 1 + 1 + 1 + 1 + 1 + 2 + 2 + 2 + 3 + 1 + 1 + 6);
  // Charlson 1987 has at most 29 points here, because the milder forms do not count beside the severe ones. Quan 2011 has at most 24.
  assert.equal(s.cci_charlson, 29);
  assert.equal(s.cci_quan, 24);
  assert.equal(CODES.charlson.weights.quan.aids, 4);
  assert.deepEqual(Object.entries(CODES.charlson.weights.quan).filter(([, w]) => w === 0).map(([name]) => name), ['mi', 'pvd', 'cevd', 'pud', 'diab']);
  assert.equal(Object.values(CODES.elixhauser.weights.van_walraven).filter(w => w !== 0).length, 21);
  assert.equal(scoresOf({ nci_diabetes: 1, nci_diabetes_comp: 1, nci_mild_liver_disease: 1, nci_liver_disease: 1 }).nci_charlson, 5);
  assert.equal(scoresOf({ nci_diabetes: 1, nci_diabetes_comp: 1 }).nci_index, 0.29408);
  assert.deepEqual(SCORES.map(name => scoresOf({})[name]), [0, 0, 0, 0, 0, 0]);
});

test('codes are read without dots, blanks and small letters, and NCI leaves three of Quan\'s codes out', () => {
  assert.equal(clean(' i50.9 '), 'I509');
  assert.deepEqual(conditionsOf(clean('428.0'), '9'), ['nci_chf', 'cci_chf', 'elix_chf']);
  assert.deepEqual(conditionsOf('4373', '9'), ['nci_cvd', 'cci_pvd', 'cci_cevd', 'elix_pvd']);     // 437.3 is vascular disease in Quan's list and not in NCI's
  assert.deepEqual(conditionsOf('E149', '10'), ['cci_diab', 'elix_diabunc']);           // E14 as well
  assert.deepEqual(conditionsOf('I252', '10'), ['nci_history_mi', 'cci_mi']);
  assert.deepEqual(conditionsOf('425', '9'), []);                                       // 425.4 to 425.9 count, 425 alone does not
  assert.deepEqual(conditionsOf('V434', '9'), ['nci_pvd', 'cci_pvd', 'elix_pvd']);
  assert.deepEqual(conditionsOf('V434', '10'), []);                                     // the same letters are an accident code in ICD-10
});

test('one outpatient claim does not count, two that are 31 days apart do, and a hospital claim counts alone', () => {
  const d = day(2018, 3, 1), claim = (from, hospital = false, codes = ['I509']) => ({ id: 'a', codes, from, thru: from, hospital, start: day(2018, 1, 1), end: day(2018, 12, 31) });
  const chf = list => score(list, { confirm: true }).rows[0]?.nci_chf;
  assert.equal(chf([claim(d)]), 0);
  assert.equal(chf([claim(d), claim(d + 30)]), 0);
  assert.equal(chf([claim(d), claim(d + 31)]), 1);
  assert.equal(chf([claim(d, true)]), 1);
  assert.equal(chf([claim(d), claim(d + 5, true, ['Z000'])]), 0);                       // the hospital claim has to name the condition
  // A claim up to 30 days outside the window can confirm one inside it, but does not count alone
  assert.equal(chf([claim(day(2018, 1, 10)), claim(day(2017, 12, 5))]), 1);
  assert.equal(chf([claim(day(2017, 12, 5)), claim(day(2017, 12, 20), true)]), undefined);
  assert.equal(score([claim(d)], { confirm: false }).rows[0].nci_chf, 1);
  // Before October 2015 the same letters are read as ICD-9-CM, by the day on which the claim ends
  const early = { id: 'b', codes: ['4280'], from: day(2015, 9, 28), thru: day(2015, 9, 30), hospital: true };
  assert.equal(score([early]).rows[0].cci_chf, 1);
  assert.equal(score([{ ...early, thru: day(2015, 10, 1) }]).rows[0].cci_chf, 0);
  assert.deepEqual(score([{ id: 'c', codes: ['I509'], from: null }], { confirm: true }), { rows: [], leftOut: 1 });
});

test('the window is the calendar months before the month of the date', () => {
  const w = (y, m, d, months) => windowBefore(day(y, m, d), months).map(iso).join(' ');
  assert.equal(w(2019, 6, 17), '2018-06-01 2019-05-31');
  assert.equal(w(2019, 1, 1), '2018-01-01 2018-12-31');
  assert.equal(w(2020, 3, 31), '2019-03-01 2020-02-29');
  assert.equal(w(2019, 6, 17, 6), '2018-12-01 2019-05-31');
});

test('a pasted table is read by the names of its columns', () => {
  assert.deepEqual(['patient_id', 'DX1', 'ICD_DGNS_CD12', 'CLM_FROM_DT', 'clm_thru_dt', 'FILETYPE', 'dx_date', 'Diagnosis date', 'window_start', 'end_date', 'age'].map(roleOf),
    ['id', 'code', 'code', 'from', 'thru', 'type', 'index', 'index', 'windowStart', 'windowEnd', null]);
  assert.deepEqual([readDate('2019-06-17'), readDate('20190617'), readDate('6/17/2019'), readDate('2019-02-30'), readDate('soon')], [day(2019, 6, 17), day(2019, 6, 17), day(2019, 6, 17), null, null]);
  const text = 'patient_id\tfrom_date\tthru_date\tclaim_type\tdx1\tdx2\tdiagnosis_date\nA\t2018-08-02\t2018-08-06\tM\tI50.9\tE11.22\t2019-06-17\nA\t2019-06-20\t2019-06-20\tO\tJ44.9\t\t2019-06-17\nB\t2018-09-01\t2018-09-01\tO\tJ44.9 N18.3\t\t2019-06-17\nB\t2018-10-15\t2018-10-15\tN\tJ449\t\t2019-06-17\nC\tnever\t\tO\tI509\t\t2019-06-17\n';
  const table = readClaims(text);
  assert.equal(table.error, null);
  assert.deepEqual(table.has, { dates: true, type: true, window: true, index: true });
  assert.deepEqual([...table.types], [['M', true], ['O', false], ['N', false]]);
  assert.equal(table.badDates, 1);
  const { rows, leftOut } = score(table.claims, { confirm: true });
  assert.equal(leftOut, 1);
  assert.deepEqual(rows.map(r => [r.id, r.nci_index, r.nci_chf, r.nci_diabetes_comp, r.nci_copd, r.nci_renal_disease]), [['A', 0.93849, 1, 1, 0, 0], ['B', 0.52487, 0, 0, 1, 0]]);
  // Commas and quotation marks, a single code column and no dates
  const plain = readClaims('id,code\n1,"I21.4"\n1,E11.9\n2,C78.00\n');
  assert.deepEqual(plain.has, { dates: false, type: false, window: false, index: false });
  assert.deepEqual(score(plain.claims, { version: '10' }).rows.map(r => [r.id, r.cci_charlson, r.elix_van_walraven]), [['1', 2, 0], ['2', 6, 12]]);
  assert.equal(readClaims('name,code\nx,I21\n').error, 'id');
  assert.equal(readClaims('id,age\n1,70\n').error, 'code');
});

test('the example that the page shows before its script starts is the one that the script draws', async () => {
  const { fill, parts } = await import('../../tools/make_comorbidity_example.mjs'), text = read('../index.qmd');
  assert.equal(fill(text), text, 'run node tools/make_comorbidity_example.mjs');
  assert.match(parts().sum, /^6 people have a claim in the window\. 67% have at least one of the 16 conditions, and the median NCI index is 0\.78\.$/);
  assert.match(parts().people, /<th scope="row">A<\/th><td class="on">1\.41<\/td><td class="on">5<\/td><td>5<\/td><td>4<\/td><td>12<\/td><td>3<\/td>/);
});
