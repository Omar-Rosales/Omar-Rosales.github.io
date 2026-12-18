// Run with: node --test "rate-calculator/tests/*.test.mjs"
// Checks the page's arithmetic against published answers and against the Python version.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OPEN, STANDARDS, ageAdjust, ageProblem, parseAge, standardPopulation } from '../rates.js';
import { html } from '../../tools/make_rate_chart.mjs';

const near = (a, b, text) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${text || ''} ${a} is not ${b}`);
const five = [[0, 0], [1, 4], ...Array.from({ length: 16 }, (_, i) => [5 + 5 * i, 9 + 5 * i])];

test('the same answers as the Python version', () => {
  const saved = JSON.parse(fs.readFileSync(new URL('cases.json', import.meta.url)));
  assert.equal(saved.length, 120);
  saved.forEach((c, i) => {
    const r = ageAdjust(c.cases, c.population, standardPopulation(c.ages, c.standard), c.options);
    [r.cases, r.population, r.crude, r.adjusted, r.low, r.high, r.se].forEach((x, k) => near(x, c.answer[k], `table ${i}, answer ${k}:`));
  });
});

test('SEER’s worked example, with 20 and with 19 age groups', () => {
  // https://seer.cancer.gov/seerstat/tutorials/aarates/step3.html
  const cases = [0, 0, 0, 0, 4, 87, 542, 1359, 2454, 4305, 5751, 7249, 8900, 9716, 9524, 7655, 5036, 3233, 1707, 903];
  const people = [600100, 2448220, 3154386, 3333214, 3293630, 3409133, 3788166, 3638814, 3339743, 3133986, 3029696, 3069753, 3133644, 2845989, 2275834, 1694314, 1110105, 730514, 420278, 295130];
  const fold = list => [...list.slice(0, 18), list[18] + list[19]];
  assert.equal(ageAdjust(cases, people, standardPopulation([...five, [85, 89], [90, OPEN]], 'us2000')).adjusted.toFixed(3), '130.998');
  assert.equal(ageAdjust(fold(cases), fold(people), standardPopulation([...five, [85, OPEN]], 'us2000')).adjusted.toFixed(3), '130.934');
});

test('Table I of Fay and Feuer (1997)', () => {
  const cases = [[107, 141, 60, 40, 39, 25], [25, 150, 110, 84, 82, 39], [3, 71, 114, 103, 108, 75], [1, 26, 64, 89, 137, 96], [0, 8, 63, 112, 262, 295]];
  const births = [[230061, 329449, 114920, 39487, 14208, 3052], [72202, 326701, 208667, 83228, 28466, 5375], [15050, 175702, 207081, 117300, 45026, 8660], [2293, 68800, 132424, 98301, 46075, 9834], [327, 30666, 123419, 149919, 104088, 34392]];
  const all = births[0].map((_, i) => births.reduce((s, b) => s + b[i], 0));
  const table = cases.map((c, i) => { const r = ageAdjust(c, births[i], all, { method: 'fay-feuer' }); return [r.adjusted, r.low, r.high].map(x => +x.toFixed(1)); });
  assert.deepEqual(table, [[92.3, 80.4, 105.8], [91.2, 82.4, 100.9], [85.1, 77.2, 94.2], [92.7, 80, 114.7], [75.5, 67.7, 188.3]]);
});

test('standard populations add up to the published totals', () => {
  const totals = Object.entries(STANDARDS).map(([k, s]) => [k, s.starts.length === s.people.length, s.people.reduce((a, b) => a + b, 0)]);
  assert.deepEqual(totals, [['us2000', true, 274633642], ['who', true, 1000000], ['segi', true, 1000000]]);
  assert.deepEqual(standardPopulation([[18, 49]], 'segi'), [null]);
});

test('age labels', () => {
  const labels = { '00 years': [0, 0], '<1': [0, 0], 'Under 1 year': [0, 0], '01-04 years': [1, 4], '45–49': [45, 49], ' 45 to 49 yrs ': [45, 49], '85+': [85, OPEN], '85 years and over': [85, OPEN], '≥85': [85, OPEN], '>84': [85, OPEN], 'under 20': [0, 19], 37: [37, 37], '4-Jan': [1, 4], 'Oct-14': [10, 14] };
  for (const [k, v] of Object.entries(labels)) assert.deepEqual(parseAge(k), v, k);
  for (const bad of ['', 'All ages', 'Unknown', '49-45', '5-Jan', '<0', '1-4-9']) assert.equal(parseAge(bad), null, bad);
  assert.match(ageProblem([[0, 4], [1, 4]]), /overlap/);
  assert.match(ageProblem([[0, 4], [10, 14]]), /no age group between/);
});

test('the chart on the home page shows the calculator’s own example', () => {
  assert.equal(fs.readFileSync(new URL('../../templates/rate-chart.html', import.meta.url), 'utf8'), html, 'Run node tools/make_rate_chart.mjs');
});
