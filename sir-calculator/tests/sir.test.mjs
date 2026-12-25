// The page's arithmetic against the Python version (scipy) and against published examples.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { countLimits, expectedCases, pValue, ratio, zFor } from '../sir.js';
import { perOf, readTable, role } from '../table.js';
import { EXAMPLE, t } from '../words.js';
import { html } from '../../tools/make_sir_chart.mjs';

const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url)));
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-12) || Math.abs(a - b) < 1e-13;
const round = (v, d) => +v.toFixed(d);

test(`confidence limits match the Python version in ${cases.limits.length} cases to nine digits`, () => {
  for (const c of cases.limits) {
    const [low, high] = countLimits(c.observed, c.level, c.method);
    assert.ok(near(low, c.limits[0]) && near(high, c.limits[1]), `${c.method} ${c.level} for ${c.observed}: ${low}, ${high} against ${c.limits}`);
  }
});
test(`p-values match the Python version in ${cases.tests.length} cases to nine digits`, () => {
  for (const c of cases.tests) for (const m of ['exact', 'midp']) assert.ok(near(pValue(c.observed, c.expected, m), c[m]), `${m} p for ${c.observed} against ${c.expected}: ${pValue(c.observed, c.expected, m)} against ${c[m]}`);
});
const groupCount = cases.tables.reduce((s, c) => s + c.answer.length, 0);
test(`whole tables match the Python version: ${groupCount} groups in ${cases.tables.length} tables`, () => {
  let groups = 0;
  for (const c of cases.tables) {
    const text = 'group\tstratum\tobserved\tpopulation\trate\n' + c.rows.map(r => [r.group, r.stratum, r.observed, r.population, r.rate].join('\t')).join('\n');
    const data = readTable(text, 1);
    assert.equal(data.groups.length, c.answer.length);
    data.groups.forEach((g, i) => {
      const got = ratio(g.rows.reduce((s, r) => s + r.observed, 0), expectedCases(g.rows.map(r => r.population), g.rows.map(r => r.rate)), { level: c.level, method: c.method }), want = c.answer[i];
      for (const k of ['observed', 'expected', 'sir', 'low', 'high', 'p']) assert.ok(near(got[k], want[k]), `${g.name} ${k}: ${got[k]} against ${want[k]}`);
      groups++;
    });
  }
  assert.equal(groups, groupCount);
});

test('the worked example in CDC’s guidelines: 650 observed, 656 expected', () => {
  // CDC/ATSDR, Guidelines for Examining Unusual Patterns of Cancer and Environmental Concerns, Appendix A, Table 1
  const population = [20000, 23000, 25000, 15000], rates = [.001, .007, .010, .015];
  const expected = expectedCases(population, rates);
  assert.equal(round(expected, 6), 656);
  const r = ratio(650, expected, { method: 'root' });
  assert.deepEqual([round(r.sir, 2), round(r.low, 2), round(r.high, 2)], [0.99, 0.92, 1.07]);
  assert.equal(r.low < 1 && r.high > 1, true);
});
test('Bland’s example of cirrhosis deaths in male doctors, as StatsDirect prints it', () => {
  // Bland, An Introduction to Medical Statistics (2000); statsdirect.co.uk/help/rates/smr.htm
  const perMillion = [5.859, 13.050, 46.937, 161.503, 271.358], doctors = [1080, 12860, 11510, 10330, 7790];
  const expected = expectedCases(doctors, perMillion.map(v => v / 1e6));
  assert.equal(round(expected, 4), 4.4966);
  const r = ratio(14, expected);
  assert.deepEqual([round(r.sir, 6), round(r.low, 6), round(r.high, 6)], [3.113463, 1.702159, 5.223862]);
  assert.equal(round(r.p / 2, 4), 0.0002);   // the chance of 14 or more deaths
});
test('exact limits of a Poisson count as tabulated at the University of Washington', () => {
  // faculty.washington.edu/heagerty/Books/Biostatistics/TABLES/Poisson
  const at95 = { 0: [0.00, 3.69], 1: [0.03, 5.57], 2: [0.24, 7.22], 3: [0.62, 8.77], 5: [1.62, 11.67], 10: [4.80, 18.39], 20: [12.22, 30.89], 30: [20.24, 42.83], 50: [37.11, 65.92], 100: [81.36, 121.63] };
  const at99 = { 0: [0.00, 5.30], 1: [0.01, 7.43], 2: [0.10, 9.27], 3: [0.34, 10.98], 5: [1.08, 14.15], 10: [3.72, 21.40], 20: [10.35, 34.67], 30: [17.77, 47.21], 50: [33.66, 71.27], 100: [76.12, 128.76] };
  for (const [level, table] of [[.95, at95], [.99, at99]]) for (const [o, want] of Object.entries(table)) assert.deepEqual(countLimits(+o, level).map(v => round(v, 2)), want, `${o} at ${level}`);
});

test('the exact interval and the exact p-value never disagree', () => {
  for (const level of [.9, .95, .99]) for (let o = 0; o <= 60; o++) for (const e of [.3, 1, 2.5, 7, 12, 20, 33, 48, 80]) {
    const r = ratio(o, e, { level }), outside = r.low > 1 || r.high < 1;
    if (Math.abs(r.p - (1 - level)) > 1e-9) assert.equal(outside, r.p < 1 - level, `${o} observed, ${e} expected, level ${level}`);
  }
});
test('the mid-P interval lies inside the exact one, and the approximations stay close to it', () => {
  for (const o of [1, 2, 5, 10, 25, 60, 150, 400]) {
    const [a, b] = countLimits(o), [c, d] = countLimits(o, .95, 'midp'), [e, f] = countLimits(o, .95, 'byar');
    assert.ok(c > a && d < b, `mid-P for ${o}`);
    assert.ok(Math.abs(e - a) / a < (o < 3 ? .5 : .02) && Math.abs(f - b) / b < .002, `Byar for ${o}: ${e}, ${f} against ${a}, ${b}`);
  }
  assert.ok(near(zFor(.95), 1.959963984540054, 1e-12));
});
test('no cases observed, and no cases expected', () => {
  const none = ratio(0, 2.5);
  assert.deepEqual([none.sir, none.low], [0, 0]);
  assert.ok(near(none.high, 3.6888794541139363 / 2.5) && near(none.p, Math.min(1, 2 * Math.exp(-2.5))));
  assert.ok(Number.isNaN(ratio(3, 0).sir));
  assert.ok(near(countLimits(0, .95, 'midp')[1], Math.log(20)));
});

test('reads the three kinds of table', () => {
  const rates = readTable(EXAMPLE);
  assert.deepEqual([rates.mode, rates.per, rates.groups.length, rates.rows, rates.strata], ['rates', 1, 3, 12, 4]);
  const counts = readTable('Age;Cases;Population;State cases;State population\n0-49;3;1,000;300;200,000\n50+;9;800;900;150,000\nTotal;12;1800;1200;350000');
  assert.deepEqual([counts.mode, counts.groups[0].rows.length, counts.groups[0].rows[1].rate], ['counts', 2, 900 / 150000]);
  assert.match(counts.notes.join(' '), /Left out 1 row of totals/);
  const given = readTable('Area,Observed,Expected\nNorth,12,8.4\nSouth,3,5.1\nNorth,2,1.1');
  assert.deepEqual([given.mode, given.groups.map(g => g.name), given.groups[0].rows.length], ['expected', ['North', 'South'], 2]);
});
test('works out which column is which, and what the rates are per', () => {
  const want = { 'Observed': 'observed', 'Cases': 'observed', 'Deaths': 'observed', 'Person-years': 'population', 'Population': 'population', 'Reference rate': 'refRate', 'State rate per 100,000': 'refRate', 'Reference cases': 'refCases', 'US deaths': 'refCases', 'Standard population': 'refPopulation', 'Reference person-years': 'refPopulation', 'Expected': 'expected', 'Age group': 'stratum', 'Sex': 'stratum', 'County': 'name' };
  for (const [title, is] of Object.entries(want)) assert.equal(role(title), is, title);
  assert.equal(perOf('State rate per 100,000', [412.5]), 100000);
  assert.equal(perOf('Rate per 1000', [4.1]), 1000);
  assert.equal(perOf('Reference rate', [.004, .02]), 1);
  assert.equal(perOf('Reference rate', [41.2, 380]), 100000);
  const table = readTable('Age\tObserved\tPopulation\tRate per 100,000\n40-49\t5\t20,000\t100\n50+\t9\t10,000\t700');
  assert.equal(table.per, 100000);
  assert.equal(expectedCases(table.groups[0].rows.map(r => r.population), table.groups[0].rows.map(r => r.rate)), 90);
});
test('says what is wrong with a table that cannot be used', () => {
  assert.throws(() => readTable('1,2,3\n4,5,6'), { message: t.notATable });
  assert.throws(() => readTable('Age,Population,Reference rate\n1,2,3'), { message: t.noObserved });
  assert.throws(() => readTable('Age,Observed,Population\n1,2,3'), { message: t.noReference });
  assert.throws(() => readTable('Age,Observed,Population,Reference cases\n1,2,3,4'), { message: t.halfReference });
  assert.throws(() => readTable('Age,Observed,Reference rate\n1,2,3'), { message: t.noPopulation });
  assert.throws(() => readTable('Age,Observed,Population,Reference rate\n40-49,few,200,0.1'), { message: t.badNumber(2, t.what.observed, 'few') });
});

test('the chart on the Tools page shows the example as the page calculates it', () => {
  assert.equal(readFileSync(new URL('../../templates/sir-chart.html', import.meta.url), 'utf8'), html, 'Run node tools/make_sir_chart.mjs');
});

test('how close the two approximations are to the exact limits, as the page states', () => {
  let byar = 0, at10 = 0, at20 = 0;
  for (const level of [.9, .95, .99]) for (let o = 10; o <= 2000; o++) {
    const [a, b] = countLimits(o, level), [c, d] = countLimits(o, level, 'byar'), [, f] = countLimits(o, level, 'root');
    byar = Math.max(byar, Math.abs(c - a) / a, Math.abs(d - b) / b); at10 = Math.max(at10, (b - f) / b); if (o >= 20) at20 = Math.max(at20, (b - f) / b);
  }
  assert.ok(byar < .01, `Byar is within ${byar}`);
  assert.ok(at10 > .07 && at10 < .075 && at20 > .04 && at20 < .045, `the square root method falls short by ${at10} and ${at20}`);
});
