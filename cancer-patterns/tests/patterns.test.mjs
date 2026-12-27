// The pattern analysis of the browser against cancer_patterns.py (cases.json), and what has to hold whatever the numbers are
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { findSpots, pattern } from '../../hot-spots/spots.js';
import { ageAdjust } from '../../rate-calculator/rates.js';
import { dice } from '../../trend-charts/trends.js';
import { unpack } from '../data.js';
import { analyze, changeAround, errorOf, HALF, LEAST, ownChange, shown } from '../patterns.js';

const here = new URL('.', import.meta.url), cases = JSON.parse(readFileSync(new URL('cases.json', here))), letters = Object.fromEntries(Object.entries(cases.codes).map(([k, v]) => [v, k]));
const near = JSON.parse(gunzipSync(readFileSync(new URL('../../hot-spots/data/neighbors.gz', here)))).near;
// A p value far from any cut-off is good to 7 digits here (the error function of the hot spot code), and everything else to 9
const flat = rows => Float64Array.from(rows.flat(), v => v ?? NaN), close = (a, b, what, within = 1e-9) => { if (b === null) assert.ok(Number.isNaN(a), `${what}: ${a} should be missing`); else assert.ok(Math.abs(a - b) <= within * Math.max(1, Math.abs(b)), `${what}: ${a} is not ${b}`); };
const spotText = s => Array.from(s, v => v === 9 ? 'x' : v === 1 ? 'h' : v === -1 ? 'c' : '.').join(''), levelText = s => Array.from(s, v => v === 9 ? 'x' : '0123'[Math.abs(v)]).join('');
const patternText = r => r.places.map(q => cases.codes[q.kind ? `${q.kind} ${q.pattern}` : q.few ? 'few' : '']).join('');
function compare(r, c, T, name) {
  close(r.cut, c.cut, `${name} cut`); close(r.own.cut, c.cut_change, `${name} cut of the change`); close(r.around.cut, c.cut_around, `${name} cut among the lasting spots`); assert.equal(r.around.tested, c.lasting);
  assert.equal(spotText(r.spot), c.spot, `${name} spots`); assert.equal(levelText(r.level), c.level, `${name} levels`); assert.equal(patternText(r), c.pattern, `${name} patterns`);
  assert.equal(Array.from(r.own.sign, v => v === 9 ? 'x' : v === 1 ? 'u' : v === -1 ? 'd' : '.').join(''), c.changed, `${name} changes beyond chance`);
  c.rows.forEach((i, k) => {
    c.z[k].forEach((v, t) => close(r.z[i * T + t], v, `${name} Gi* of place ${i}, period ${t}`));
    [r.own.percent[i], r.own.z[i], r.own.p[i], r.around.before[i], r.around.after[i], r.around.z[i], r.around.p[i]].forEach((v, j) => close(v, c.change[k][j], `${name} change of place ${i}, number ${j}`, j === 2 || j === 6 ? 1e-6 : 1e-9));
    assert.equal(r.around.size[i], c.size[k]);
  });
}

test('made-up tables give what cancer_patterns.py gives', () => {
  assert.equal(cases.made_up.length, 8);
  cases.made_up.forEach((c, k) => compare(analyze({ rate: flat(c.rate), low: flat(c.low), high: flat(c.high), n: c.n, T: c.T, near: c.near, us: c.us, alpha: c.alpha, correct: c.correct }), c, c.T, `table ${k + 1}`));
});

const read = file => unpack(new Uint8Array(gunzipSync(readFileSync(new URL('../data/' + file, here)))));
test('CDC\'s tables give what cancer_patterns.py gives', () => {
  assert.equal(cases.real.length, 4);
  for (const c of cases.real) { const d = read(c.file); compare(analyze({ ...d, near, us: Array.from(d.five.rate.subarray(0, d.T)), alpha: c.alpha, correct: c.correct }), c, d.T, c.file); }
});

test('the rules of the patterns are those of cancer_patterns.py', () => {
  assert.ok(cases.rules.length >= 26); const seen = new Set();
  for (const c of cases.rules) { const q = pattern(c.spots, { z: c.z, p: c.p }, c.alpha); assert.deepEqual([q?.kind ?? null, q?.pattern ?? null], c.is, JSON.stringify(c.spots)); if (q) seen.add(`${q.kind} ${q.pattern}`); }
  assert.equal(seen.size, 16, 'every pattern of hot and cold spots is among the rules');
  assert.equal(Object.keys(letters).length, 18);
});

test('the hot spot tracker finds the same hot and cold spots in the same table', () => {
  const d = read('m-lung-b.gz'), r = analyze({ ...d, near, us: Array.from(d.five.rate.subarray(0, d.T)) }), other = findSpots({ values: d.rate, n: d.n, T: d.T, near, lag: 0, all: false, alpha: .05, correct: true });
  assert.deepEqual(Array.from(other.spot), Array.from(r.spot)); assert.equal(other.cut, r.cut);
});

test('a change of the whole country alone changes nothing', () => {
  const d = read('m-lung-b.gz'), us = Array.from(d.five.rate.subarray(0, d.T)), first = changeAround({ ...d, near, us }), k = 1.37, rate = d.rate.slice(), low = d.low.slice(), high = d.high.slice(), us2 = us.slice();
  // The rates and limits of the last period, and the country's rate, all 37% higher: the counties did not move against the country
  for (let i = 0; i < d.n; i++) { const at = i * d.T + d.T - 1; rate[at] *= k; low[at] *= k; high[at] *= k; } us2[d.T - 1] *= k;
  const second = changeAround({ rate, low, high, n: d.n, T: d.T, near, us: us2 }); let tested = 0;
  for (let i = 0; i < d.n; i++) if (!Number.isNaN(first.z[i])) { tested++; assert.ok(Math.abs(first.after[i] - second.after[i]) < 1e-12); assert.ok(Math.abs(first.z[i] - second.z[i]) < .02 * Math.max(1, Math.abs(first.z[i])), `${first.z[i]} ${second.z[i]}`); }
  assert.ok(tested > 2500);
  // Gi* does not move at all when every rate of a period is multiplied
  const a = analyze({ ...d, near, us }), b = analyze({ rate, low, high, n: d.n, T: d.T, near, us: us2 }); for (let q = 0; q < a.z.length; q++) if (!Number.isNaN(a.z[q])) assert.ok(Math.abs(a.z[q] - b.z[q]) < 1e-9);
});

test('what needs a first and a last period, or enough periods, says so', () => {
  const d = read('i-lung-b.gz'), us = Array.from(d.five.rate.subarray(0, d.T)), r = analyze({ ...d, near, us }), ids = JSON.parse(gunzipSync(readFileSync(new URL('../../hot-spots/data/neighbors.gz', here)))).ids;
  // Kansas has county rates of new cases only in the newest period, and Minnesota in the newest three
  for (const [state, periods] of [['20', 1], ['27', 3]]) {
    const mine = ids.map((c, i) => [c, i]).filter(([c]) => c.startsWith(state)); assert.ok(mine.length > 80);
    for (const [, i] of mine) { assert.ok(r.places[i].tested <= periods); assert.equal(r.places[i].pattern, null); assert.ok(r.places[i].few || !r.places[i].tested); assert.ok(Number.isNaN(r.own.z[i]) && Number.isNaN(r.around.z[i])); }
  }
  assert.equal(LEAST, 5); for (const q of r.places) if (q.kind) assert.ok(q.tested >= LEAST);
  assert.ok(shown(d.rate, d.n, d.T) > HALF); assert.ok(shown(read('i-liver-b.gz').rate, d.n, d.T) > HALF); assert.ok(shown(read('m-liver-b.gz').rate, d.n, d.T) < HALF);
});

test('the standard error comes from the published limits', () => {
  assert.ok(Math.abs(errorOf(40, 60) - Math.sqrt((20 / 3.92) ** 2 + .01 / 12)) < 1e-15); assert.ok(errorOf(51.8, 51.8) > 0);
  const o = ownChange({ rate: Float64Array.of(50, 40), low: Float64Array.of(45, 36), high: Float64Array.of(55.5, 44.4), n: 1, T: 2 });
  assert.ok(Math.abs(o.percent[0] + 20) < 1e-12); assert.ok(Math.abs(o.z[0] - Math.log(.8) / Math.hypot(Math.log(55.5 / 45) / 3.92, Math.log(44.4 / 36) / 3.92)) < 1e-12);
});

// What CDC would print for made-up counts: rates and limits by the rate calculator of this site, one decimal, nothing below 16 cases
test('when nothing changes against the country, the test of change stays below its level', () => {
  const random = dice(20261227), poisson = mean => { if (mean > 40) { const u = Math.max(random(), 1e-12), v = random(); return Math.max(0, Math.round(mean + Math.sqrt(mean) * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v))); } let k = 0, p = Math.exp(-mean), s = p; const u = random(); while (u > s && k < 400) { k++; p *= mean / k; s += p; } return k; };
  const weights = [13818, 55317, 72533, 73032, 72169, 66478, 64529, 71044, 80762, 81851, 72118, 62716, 48454, 38793, 34264, 31773, 27000, 17842, 15508];
  const share = [.012, .049, .063, .064, .065, .07, .069, .067, .063, .064, .066, .068, .061, .051, .037, .027, .019, .013, .019], shape = [0, 0, 0, 0, 0, 0, .2, .5, 1.5, 5, 12, 30, 60, 110, 170, 240, 300, 340, 300];
  const n = 160, ring = Array.from({ length: n }, (_, i) => [(i + n - 1) % n, (i + 1) % n, (i + 2) % n, (i + n - 2) % n]), people = Array.from({ length: n }, (_, i) => 4000 * 1.035 ** i), risk = Array.from({ length: n }, (_, i) => 1 + .4 * Math.sin(i / n * 6 * Math.PI));
  const base = shape.reduce((a, s, k) => a + s * share[k], 0), usRate = crude => weights.reduce((a, w, k) => a + w / 1e6 * crude / base * shape[k], 0);
  const published = (i, crude) => { const population = share.map(s => 5 * people[i] * s), cases = population.map((m, k) => poisson(m * crude / 1e5 / base * shape[k] * risk[i])), total = cases.reduce((a, b) => a + b, 0); if (total < 16) return [NaN, NaN, NaN]; const r = ageAdjust(cases, population, weights); return [r.adjusted, r.low, r.high].map(v => Math.round(v * 10) / 10); };
  let tests = 0, beyond = 0, sum = 0, ownTests = 0, ownBeyond = 0; const crudes = [48, 36];
  for (let run = 0; run < 24; run++) {
    const rate = new Float64Array(n * 2), low = new Float64Array(n * 2), high = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) for (let t = 0; t < 2; t++) [rate[i * 2 + t], low[i * 2 + t], high[i * 2 + t]] = published(i, crudes[t]);
    const r = changeAround({ rate, low, high, n, T: 2, near: ring, us: crudes.map(usRate) }); for (const z of r.z) if (!Number.isNaN(z)) { tests++; sum += z; if (Math.abs(z) > 1.959964) beyond++; }
    const same = new Float64Array(n * 2), sl = new Float64Array(n * 2), sh = new Float64Array(n * 2); for (let i = 0; i < n; i++) for (let t = 0; t < 2; t++) [same[i * 2 + t], sl[i * 2 + t], sh[i * 2 + t]] = published(i, 48);
    for (const z of ownChange({ rate: same, low: sl, high: sh, n, T: 2 }).z) if (!Number.isNaN(z)) { ownTests++; if (Math.abs(z) > 1.959964) ownBeyond++; }
  }
  assert.ok(tests > 3000 && ownTests > 3000, `${tests} ${ownTests}`);
  assert.ok(beyond / tests < .055 && beyond / tests > .005, `the change against the country was called in ${(beyond / tests * 100).toFixed(1)}% of ${tests} tests`);
  assert.ok(Math.abs(sum / tests) < .25, `the mean z is ${(sum / tests).toFixed(3)}`);
  assert.ok(ownBeyond / ownTests < .055 && ownBeyond / ownTests > .005, `a county's own change was called in ${(ownBeyond / ownTests * 100).toFixed(1)}% of ${ownTests} tests`);
});
