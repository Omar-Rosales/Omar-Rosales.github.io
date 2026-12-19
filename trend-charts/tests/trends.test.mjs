// Run with: node --test "trend-charts/tests/*.test.mjs"
// Checks the page's math against numbers that the National Cancer Institute publishes and against the Python version.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { average, chooseByShuffling, compare, describe, prepare, rateAt, roomFor, score, search, trend, usualMost } from '../trends.js';
import { readFiles } from '../read.js';
import { EXAMPLE } from '../example.js';

const open = name => readFiles([{ name, text: fs.readFileSync(new URL(name, import.meta.url), 'utf8') }]).groups;
const fit = (points, options) => trend({ years: points.map(p => p.year), rates: points.map(p => p.rate), errors: points.every(p => p.se > 0) ? points.map(p => p.se) : null }, options);
const near = (a, b, text) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1e-3, Math.abs(b)), `${text} ${a} is not ${b}`);

test('the same answers as the Python version', async () => {
  const saved = JSON.parse(fs.readFileSync(new URL('cases.json', import.meta.url)));
  assert.equal(saved.length, 70);
  let shuffled = 0;
  for (const [i, c] of saved.entries()) {
    const s = prepare(c.years, c.rates, c.errors), fits = score(s, search(s, c.most, c.least, c.least));
    assert.equal(fits.length, c.answer.models.length, `series ${i}`);
    fits.forEach((f, k) => {
      const { segments, df } = describe(s, f), want = c.answer.models[k], last = c.years.at(-1);
      [f.sse, f.weight, f.bic, f.bic3, f.wbic, f.mbic].forEach((v, j) => near(v, c.answer.scores[k][j], `series ${i}, ${k} joinpoints, score ${j}:`));
      assert.equal(segments.length, want.segments.length);
      segments.forEach((q, j) => [q.from, q.to, q.apc, q.low, q.high, q.p].forEach((v, m) => near(v, want.segments[j][m], `series ${i}, ${k} joinpoints, segment ${j}, number ${m}:`)));
      [average(segments, df), average(segments, df, last - 4, last)].forEach((a, j) => [a.from, a.to, a.aapc, a.low, a.high, a.p].forEach((v, m) => near(v, want.averages[j][m], `series ${i}, average ${j}, number ${m}:`)));
    });
    if (c.answer.shuffle) {
      const { k, tests } = await chooseByShuffling(s, fits, { ends: c.least, between: c.least, draws: 999 });
      assert.equal(k, c.answer.shuffle.k); tests.forEach((t, j) => [t.few, t.many, t.p, t.draws].forEach((v, m) => near(v, c.answer.shuffle.tests[j][m], `series ${i}, shuffle ${j}`))); shuffled++;
    }
  }
  assert.ok(shuffled > 5);
});

test('every option gives the same answers as the Python version', async () => {
  const saved = JSON.parse(fs.readFileSync(new URL('options.json', import.meta.url))); assert.ok(saved.length >= 25);
  for (const [i, c] of saved.entries()) {
    const r = await trend(c, c.options), name = `series ${i} with ${JSON.stringify(c.options)},`, same = (list, want, what) => { assert.equal(list.length, want.length, `${name} ${what}`); list.forEach((row, j) => row.forEach((v, m) => near(v, want[j][m], `${name} ${what} ${j}, number ${m}:`))); };
    same(r.segments.map(g => [g.from, g.to, g.apc, g.low, g.high, g.p]), c.answer.segments, 'segment');
    same([r.overall, ...r.ranges].map(a => [a.from, a.to, a.aapc, a.low, a.high, a.p]), c.answer.averages, 'average');
    same((r.places ?? []).map(p => [p.at, p.low, p.high]), c.answer.places, 'joinpoint');
    same([c.years.map(y => rateAt(r.segments, y, r.jump))], [c.answer.trend], 'trend');
    if (c.answer.jump) same([[r.jump.at, r.jump.ratio, r.jump.low, r.jump.high, r.jump.p]], [c.answer.jump], 'jump');
  }
});

test('comparing two groups gives the same answers as the Python version', async () => {
  const file = open('nci_sex_1975_2009.csv');
  for (const c of JSON.parse(fs.readFileSync(new URL('pairs.json', import.meta.url)))) {
    const [a, b] = c.names.map(name => { const p = file.find(g => g.name === name).points; return prepare(p.map(q => q.year), p.map(q => q.rate), p.map(q => q.se), { phi: c.phi }); });
    for (const [i, test] of ['same', 'parallel'].entries()) { const r = await compare(a, b, { test, k: c.joinpoints, draws: 499 }); assert.deepEqual(r.joins, c.answer.joins[i]); near(r.f, c.answer.f[i], 'F'); near(r.p, c.answer.p[i], 'p'); }
  }
});

test('NCI’s sample analyses', async () => {
  // https://surveillance.cancer.gov/joinpoint/example.html and userdatafile.html, with Joinpoint 5.3
  const both = await fit(open('nci_sex_2000_2021.csv').find(g => g.name === 'Male and female').points), black = await fit(open('nci_race_sex_2000_2021.csv').find(g => g.name === 'Black, Female').points);
  assert.deepEqual(both.segments.map(q => [q.from, q.to, q.apc.toFixed(2)]), [[2000, 2012, '-2.79'], [2012, 2021, '-1.44']]);
  assert.deepEqual(black.segments.map(q => [q.from, q.to, q.apc.toFixed(2)]), [[2000, 2003, '0.65'], [2003, 2021, '-2.74']]);
});

test('the intervals of the joinpoints are those of Joinpoint', async () => {
  const { series } = JSON.parse(fs.readFileSync(new URL('official.json', import.meta.url))); assert.ok(series.length > 3);
  for (const s of series) { const r = await trend(s, { choose: s.places.length }); assert.deepEqual(r.places.map(p => [p.at, p.low, p.high]), s.places, s.name); }
});

test('rates that lie exactly on a line', async () => {
  const years = Array.from({ length: 20 }, (_, i) => 2000 + i), made = f => ({ years, rates: years.map(f) });
  for (const options of [{}, { choose: 'shuffle', draws: 99 }, { intervals: 'resampled', draws: 99 }, { phi: 'estimate' }, { scale: 'linear' }, { choose: 'data' }]) {
    const flat = await trend(made(() => 5), options); assert.equal(flat.k, 0); assert.equal(flat.most, 3); assert.ok(Math.abs(flat.overall.aapc) < 1e-9 && flat.overall.low <= flat.overall.aapc && flat.overall.p > .99, JSON.stringify(options)); if (options.phi) assert.equal(flat.phi, 0);
    if (options.scale === 'linear') continue; const down = await trend(made(y => 80 * .98 ** (y - 2000)), options); assert.equal(down.k, 0); near(down.overall.aapc, -2, 'slope'); near(down.overall.low, -2, 'low'); assert.ok(down.overall.p < 1e-9);
  }
  const bent = await trend(made(y => Math.exp(3 + .02 * (y - 2000) - .05 * Math.max(0, y - 2010)))); assert.deepEqual(bent.places, [{ at: 2010, low: 2009, high: 2011 }]);
  const a = prepare(years, years.map(() => 5)), b = prepare(years, years.map(() => 7)), c = prepare(years, years.map((y, i) => 5 * Math.exp(.03 * i)));
  assert.equal((await compare(a, b, { k: 0, draws: 99 })).p, 1); assert.ok((await compare(a, b, { test: 'same', k: 0, draws: 99 })).p < .05); assert.ok((await compare(a, c, { k: 0, draws: 99 })).p < .05);
});

test('the example on the page says what its title says', async () => {
  for (const g of EXAMPLE) {
    const { segments } = await fit(g.points.filter(p => p.year !== 2020));
    assert.equal(segments.at(-1).from, 2012); assert.ok(segments.slice(0, -1).every(q => q.apc < segments.at(-1).apc) && segments.at(-1).apc < 0, g.name);
  }
});

test('a perfect bend is found exactly', async () => {
  const points = Array.from({ length: 20 }, (_, i) => ({ year: 2000 + i, rate: 50 * Math.exp(i < 9 ? .03 * i : .27 - .02 * (i - 9)) * (1 + (i % 2 ? 1e-5 : -1e-5)) }));
  const t = await fit(points);
  assert.deepEqual(t.segments.map(q => [q.from, q.to]), [[2000, 2009], [2009, 2019]]); assert.ok(Math.abs(t.segments[0].apc - 100 * Math.expm1(.03)) < .01);
  for (const p of points) assert.ok(Math.abs(rateAt(t.segments, p.year) / p.rate - 1) < 1e-4);
});

test('the usual limits', () => {
  assert.deepEqual([6, 7, 11, 12, 16, 17, 21, 22, 27, 32, 36, 37, 60].map(usualMost), [0, 1, 1, 2, 2, 3, 3, 4, 5, 6, 6, 7, 7]);
  assert.equal(roomFor(5), 1); assert.equal(roomFor(4), 0); assert.equal(roomFor(8), 2);
});
