// Run with: node --test "trend-charts/tests/*.test.mjs"
// Checks the page's math against numbers that the National Cancer Institute publishes and against the Python version.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { average, bvalue, chooseByShuffling, compare, compareAverages, comparePair, describe, estimates, placeIntervals, prepare, rateAt, roomFor, score, search, trend, usualMost } from '../trends.js';
import { readFiles } from '../read.js';
import { EXAMPLE } from '../example.js';

const open = name => readFiles([{ name, text: fs.readFileSync(new URL(name, import.meta.url), 'utf8') }]).groups;
const fit = (points, options) => trend({ years: points.map(p => p.year), rates: points.map(p => p.rate), errors: points.every(p => p.se > 0) ? points.map(p => p.se) : null }, options);
const near = (a, b, text) => b === null ? assert.ok(a === null || a === undefined || Number.isNaN(a), `${text} ${a} should be no number`) : assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1e-3, Math.abs(b)), `${text} ${a} is not ${b}`);
// The model estimates of a segment in the order of the saved answers
const listed = e => [e.intercept, e.slope, e.change ?? {}].flatMap(v => [v.value, v.se, v.t, v.p]).concat(e.covariance);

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
      estimates(s, f).forEach((e, j) => listed(e).forEach((v, m) => near(v, want.estimates[j][m], `series ${i}, ${k} joinpoints, estimates of segment ${j}, number ${m}:`)));
    });
    if (c.answer.shuffle) {
      const { k, tests } = await chooseByShuffling(s, fits, { ends: c.least, between: c.least, draws: 999 });
      assert.equal(k, c.answer.shuffle.k); tests.forEach((t, j) => [t.few, t.many, t.p, t.draws].forEach((v, m) => near(v, c.answer.shuffle.tests[j][m], `series ${i}, shuffle ${j}`))); shuffled++;
    }
  }
  assert.ok(shuffled > 5);
});

test('every option gives the same answers as the Python version', async () => {
  const saved = JSON.parse(fs.readFileSync(new URL('options.json', import.meta.url))); assert.ok(saved.length >= 30); let flagged = 0, others = 0, early = 0, matrices = 0;
  for (const [i, c] of saved.entries()) {
    const r = await trend(c, c.options), name = `series ${i} with ${JSON.stringify(c.options)},`, same = (list, want, what) => { assert.equal(list.length, want.length, `${name} ${what}`); list.forEach((row, j) => row.forEach((v, m) => near(v, want[j][m], `${name} ${what} ${j}, number ${m}:`))); };
    same(r.segments.map(g => [g.from, g.to, g.apc, g.low, g.high, g.p]), c.answer.segments, 'segment');
    same([r.overall, ...r.ranges].map(a => [a.from, a.to, a.aapc, a.low, a.high, a.p]), c.answer.averages, 'average');
    same((r.places ?? []).map(p => [p.at, p.low, p.high]), c.answer.places, 'joinpoint');
    same([c.years.map(y => rateAt(r.segments, y, r.jump))], [c.answer.trend], 'trend');
    if (c.answer.jump) same([[r.jump.at, r.jump.ratio, r.jump.low, r.jump.high, r.jump.p, r.jump.valueSe, r.jump.se, r.jump.ratioLow, r.jump.ratioHigh, r.jump.ratioP]], [c.answer.jump], 'jump');
    if (c.answer.matrix) { same([[r.matrix.scatter, r.matrix.df, r.matrix.p, 1 / r.df]], [c.answer.matrix], 'matrix'); matrices++; }
    same(r.estimates.map(listed), c.answer.estimates, 'estimates of segment'); assert.equal(r.k, c.answer.chosen, `${name} joinpoints`);
    same([[r.check.lag1, r.check.limit, +r.check.flagged, r.check.other ?? NaN]], [c.answer.check], 'check'); assert.deepEqual(Object.values(r.choices ?? {}), c.answer.choices, `${name} choices`);
    same((r.tests ?? []).map(s => [s.few, s.many, s.p, s.level, s.draws]), c.answer.tests, 'step of the permutation test');
    flagged += r.check.flagged; others += r.check.other !== undefined; early += (r.tests ?? []).some(s => s.draws < (c.options.draws ?? 4499)); if (!c.options.early) assert.ok((r.tests ?? []).every(s => s.draws === (c.options.draws ?? 4499)), `${name} every permutation was used`);
  }
  assert.ok(flagged >= 2 && others >= 2, 'the check for errors that carry over was not tried'); assert.ok(early >= 1, 'no test stopped early'); assert.ok(matrices >= 10, 'the variance-covariance matrix was not tried');
});

test('comparing two groups gives the same answers as the Python version', async () => {
  const file = open('nci_sex_1975_2009.csv');
  for (const c of JSON.parse(fs.readFileSync(new URL('pairs.json', import.meta.url)))) {
    const [a, b] = c.names.map(name => { const p = file.find(g => g.name === name).points, cov = c.shared ? p.map((q, i) => p.map((r, j) => q.se * r.se * (i === j ? 1 : c.shared))) : undefined; return prepare(p.map(q => q.year), p.map(q => q.rate), p.map(q => q.se), { phi: c.phi, cov }); });
    for (const [i, test] of ['same', 'parallel'].entries()) { const r = await compare(a, b, { test, k: c.joinpoints, draws: 499 }); assert.deepEqual(r.joins, c.answer.joins[i]); near(r.f, c.answer.f[i], 'F'); near(r.p, c.answer.p[i], 'p'); }
  }
});

test('every pair of groups gives the same answers as the Python version', async () => {
  const file = open('nci_sex_1975_2009.csv'), saved = JSON.parse(fs.readFileSync(new URL('groups.json', import.meta.url))); assert.ok(saved.length >= 6 && saved.some(c => c.options.selectDraws));
  const ready = g => prepare(g.points.map(q => q.year), g.points.map(q => q.rate), g.points.map(q => q.se)), pairs = file.flatMap((a, i) => file.slice(i + 1).map(b => [a, b]));
  for (const c of saved) {
    const { least = 2, ...o } = c.options, rules = { ...o, ends: least, between: least, draws: 299 }, tests = [], apart = [];
    const fitted = new Map(); for (const g of file) fitted.set(g.name, await fit(g.points, { ...rules, ...o.selectAlpha ? { alpha: o.selectAlpha } : {}, ...o.selectDraws ? { draws: o.selectDraws } : {}, level: .9, ranges: [[2000, 2009]] }));
    for (const [a, b] of pairs) {
      for (const r of await comparePair(ready(a), ready(b), rules)) tests.push([...r.alone, r.together, r.k, ...r.joins, r.f, r.p, +r.different]);
      const [one, two] = [a, b].map(g => fitted.get(g.name)); [[one.overall, two.overall], [one.ranges[0], two.ranges[0]]].forEach(([x, y]) => { const d = compareAverages(x, y, .9); apart.push([d.from, d.to, d.first, d.second, d.difference, d.low, d.high, d.z, d.p]); });
    }
    assert.equal(tests.length, c.answer.tests.length); tests.forEach((row, i) => { assert.equal(row.length, c.answer.tests[i].length, `pair ${i} with ${JSON.stringify(c.options)}`); row.forEach((v, m) => near(v, c.answer.tests[i][m], `pair ${i} with ${JSON.stringify(c.options)}, number ${m}:`)); });
    assert.equal(apart.length, c.answer.averages.length); apart.forEach((row, i) => row.forEach((v, m) => near(v, c.answer.averages[i][m], `averages ${i} with ${JSON.stringify(c.options)}, number ${m}:`)));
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

test('the model estimates and the permutation tests are those of Joinpoint', async () => {
  // Joinpoint prints six decimals, so the last digit may differ by half a unit. A p from 4,499 random permutations differs from another
  // such p by chance, by about the root of 2 p (1 - p) / 4,500, so four of those are allowed.
  const { states } = JSON.parse(fs.readFileSync(new URL('nci_estimates.json', import.meta.url))); assert.ok(states.length >= 8);
  let rows = 0, steps = 0;
  for (const s of states) {
    const input = { years: s.years, rates: s.rates, errors: s.errors }, r = await trend(input, { choose: s.joinpoints }), chosen = r.fits.find(f => f.k === s.joinpoints);
    assert.equal(r.estimates.length, s.estimates.length, s.name); assert.equal(s.years.length - 2 - 2 * s.joinpoints, s.df, `${s.name} degrees of freedom of the model`);
    assert.ok(Math.abs(chosen.sse - s.sse) <= 6e-7, `${s.name} SSE ${chosen.sse} is not ${s.sse}`); assert.ok(Math.abs(chosen.sse / s.df - s.mse) <= 6e-7, `${s.name} MSE`);
    r.estimates.forEach((e, j) => listed(e).slice(0, 12).forEach((v, m) => { const want = s.estimates[j][m]; rows++;
      if (want === null) assert.ok(v === undefined || v === null || Number.isNaN(v), `${s.name} segment ${j} number ${m} should be empty`);
      else assert.ok(Math.abs(v - want) <= 6e-7, `${s.name} segment ${j} number ${m}: ${v} is not ${want}`); }));
    const tested = await trend(input, { choose: 'shuffle', most: Math.max(...s.tests.map(t => t[1])) });
    assert.deepEqual(tested.tests.map(t => [t.few, t.many]), s.tests.map(t => [t[0], t[1]]), `${s.name} steps`); assert.equal(tested.k, s.permutation, `${s.name} joinpoints by permutation`);
    tested.tests.forEach((t, i) => { const [, , p, level] = s.tests[i], mid = (t.p + p) / 2, chance = Math.sqrt(2 * mid * (1 - mid) / 4500); steps++;
      assert.equal(t.draws, 4499, `${s.name} step ${i} uses every permutation`); assert.ok(Math.abs(t.level - level) <= 1e-6, `${s.name} step ${i} level`);
      assert.ok(Math.abs(t.p - p) <= 4 * chance + 1e-9, `${s.name} step ${i}: p ${t.p} is not within chance of ${p}`); });
  }
  assert.ok(rows >= 200 && steps >= 20, `${rows} numbers and ${steps} steps were compared`);
});

// NCI's program saved these numbers for its own sample of the jump model, the comparability ratio model and the standard model,
// each with 0 to 5 joinpoints. With jumpAs "program" the jump is left out of the standard errors of the trend, the weighted BIC
// and the count of parameters, which is how the program computes them.
test('the saved numbers of NCI’s program for its jump model sample', () => {
  const saved = JSON.parse(fs.readFileSync(new URL('nci_jump_sample.json', import.meta.url))), n = saved.years.length; assert.equal(saved.models.length, 18);
  const how = { jump: { jump: saved.jump, jumpAs: 'program' }, ratio: { jump: saved.jump, ratio: saved.ratio, spread: saved.spread }, standard: {} };
  for (const kind of Object.keys(how)) {
    const s = prepare(saved.years, saved.rates, saved.errors, how[kind]), fits = score(s, search(s, 5));
    for (const m of saved.models.filter(m => m.kind === kind)) {
      const f = fits[m.k], name = `${kind} model with ${m.k} joinpoints,`, d = describe(s, f), e = estimates(s, f);
      [[f.sse, m.sse], [f.sse / (n - 2 - 2 * m.k), m.mse], [f.bic, m.bic], [f.bic3, m.bic3], [f.wbic, m.wbic], [f.weight, m.weight]].forEach(([mine, theirs], i) => near(mine, theirs, `${name} score ${i}:`));
      assert.equal(d.segments.length, m.segments.length, name);
      m.segments.forEach((g, i) => {
        const q = d.segments[i], v = e[i];
        [[q.from, g.from], [q.to, g.to], [q.apc, g.apc], [q.low, g.apcLow], [q.high, g.apcHigh], [v.intercept.value, g.intercept], [v.intercept.se, g.interceptSe], [v.intercept.t, g.interceptT], [v.intercept.p, g.interceptP],
          [v.slope.value, g.slope], [v.slope.se, g.slopeSe], [v.slope.t, g.slopeT], [v.slope.p, g.slopeP]].forEach(([mine, theirs], j) => near(mine, theirs, `${name} segment ${i}, number ${j}:`));
      });
      if (m.leap) {
        const j = d.jump, w = m.leap;
        [[j.value, w.value], [j.valueSe, w.se], [j.value / j.valueSe, w.t], [j.p, w.p], [Math.log(j.low), w.low], [Math.log(j.high), w.high], [j.ratio, w.ratio], [j.se, w.ratioSe], [(j.ratio - 1) / j.se, w.ratioT], [j.ratioP, w.ratioP], [j.ratioLow, w.ratioLow], [j.ratioHigh, w.ratioHigh]]
          .forEach(([mine, theirs], i) => near(mine, theirs, `${name} jump, number ${i}:`));
      }
    }
  }
  // Without jumpAs the jump counts everywhere, as the paper of the jump model says. The fit and the error of the jump are the same.
  const s = prepare(saved.years, saved.rates, saved.errors, { jump: saved.jump }), fits = score(s, search(s, 5));
  for (const m of saved.models.filter(m => m.kind === 'jump')) {
    const d = describe(s, fits[m.k]); near(fits[m.k].sse, m.sse, 'sse'); near(d.jump.valueSe, m.leap.se, 'the error of the jump'); d.segments.forEach((q, i) => near(q.apc, m.segments[i].apc, 'apc'));
    near(fits[m.k].bic, m.bic + Math.log(n) / n, 'a BIC that counts the jump');
  }
  // The segment that holds the jump is less sure of its slope once the jump is in its line
  const one = describe(s, fits[1]).segments[0], theirs = saved.models.find(m => m.kind === 'jump' && m.k === 1).segments[0];
  assert.ok(one.se > 1.5 * theirs.slopeSe && one.low < 0 && theirs.apcLow > 0, 'the interval with the jump in the line is wider');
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

test('the B-value rule stops a permutation test only at points with a valid p', () => {
  for (const [draws, level] of [[199, .1], [999, .025], [4499, .05 / 3]]) {
    const d = bvalue(draws, level), stops = new Map(); let open = [0];
    for (let n = 1; n <= draws && open.length; n++) { const next = new Set(); for (const w of open) for (const v of [w, w + 1]) { if (d.verdict(v, n)) stops.set(v + ',' + n, [v, n, d.p(v, n)]); else next.add(v); } open = [...next]; }
    const list = [...stops.values()].sort((a, b) => a[0] * b[1] - b[0] * a[1]);
    assert.equal(open.length, 0, 'every test has stopped by the last draw'); assert.equal(list.length, draws + 1);
    // The p of a point is the chance of stopping at a share that is no larger, so it grows with the share and ends at 1
    list.forEach((s, i) => { assert.ok(s[2] > 0 && s[2] <= 1); if (i) assert.ok(s[2] >= list[i - 1][2]); });
    near(list.at(-1)[2], 1, 'the chances of all stopping points add up to');
    // With no draw as extreme as the data, the test stops well before the end with a p below its level
    const none = list.find(s => s[0] === 0); assert.ok(none[1] < .6 * draws && none[2] < level, `stopped after ${none[1]} of ${draws} with p ${none[2]}`);
    // With every draw as extreme as the data, it stops within a few dozen draws as not significant
    const all = list.find(s => s[0] === s[1]); assert.ok(all[1] < 60 && Math.abs(all[2] - 1) < 1e-9 && d.verdict(all[0], all[1]) === 1, `stopped after ${all[1]} with p ${all[2]}`);
  }
});

test('the joinpoints, the averages and the jump can have a level of their own', async () => {
  const saved = JSON.parse(fs.readFileSync(new URL('options.json', import.meta.url))), c = saved.find(q => !q.options.levels && !q.options.jump && q.answer.places.length && q.options.intervals !== 'resampled' && q.options.choose !== 'shuffle');
  const { levels, ...plain } = { ...c.options, levels: { places: .99, means: .8 } }, usual = await trend(c, plain), own = await trend(c, { ...plain, levels });
  assert.deepEqual(own.segments, usual.segments, 'the percent changes keep the main level'); assert.deepEqual(own.levels, { places: .99, means: .8, jump: plain.level ?? .95 });
  assert.ok(own.overall.high - own.overall.low < usual.overall.high - usual.overall.low, 'an 80% interval of the average is narrower'); near(own.overall.aapc, usual.overall.aapc, 'the average itself');
  own.places.forEach((p, i) => { assert.ok(p.low <= usual.places[i].low && p.high >= usual.places[i].high, 'a 99% interval of a joinpoint is at least as wide'); assert.equal(p.at, usual.places[i].at); });
});

// ---- long series ----

test('building a series knot by knot finds the sets and the intervals that trying every set finds', () => {
  let seed = 2024; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, normal = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  let sets = 0, models = 0;
  for (let run = 0; run < 240; run++) {
    // Pure noise, clear bends, exact lines, steps and rounded rates, with and without standard errors and errors that carry over
    const kind = ['noise', 'bends', 'perfect', 'steps', 'rounded'][run % 5], n = 12 + Math.floor(rnd() * 24), years = Array.from({ length: n }, (_, i) => 2000 + (run % 7 === 6 ? i * .25 + (i > n / 2 ? 2 : 0) : i));
    const cuts = [.25, .5, .75].map(f => Math.floor(f * n + 3 * (rnd() - .5))), slopes = [normal(), normal(), normal(), normal()].map(v => v * .06);
    let level = 2 + rnd(); const rates = years.map((y, i) => { level += kind === 'noise' ? 0 : slopes[cuts.filter(c => i > c).length]; const v = Math.exp(level + (kind === 'perfect' ? 0 : kind === 'steps' ? .2 * (i % 7 === 0) : .02 * normal()) * (kind === 'noise' ? 5 : 1)); return kind === 'rounded' ? Math.round(v * 10) / 10 : v; });
    const errors = run % 4 === 1 ? rates.map(r => r * (.01 + .05 * rnd())) : null, ends = 2 + run % 3, between = 1 + run % 4, s = prepare(years, rates, errors, { phi: run % 6 === 2 && run % 7 !== 6 ? .4 : 0, scale: run % 8 === 3 ? 'linear' : 'log' });
    const every = search(s, 6, ends, between), built = search(s, 6, ends, between, 'always'), what = `series ${run} (${kind}, ${n} points, at least ${ends} and ${between} observations)`;
    assert.deepEqual(built.map(f => f.joins), every.map(f => f.joins), what); sets += every.length;
    for (const fit of every.slice(1, 5)) if (fit.sse > s.floor) { models++; assert.deepEqual(placeIntervals(s, fit, { ends, between, level: [.95, .9, .99][run % 3], quick: 'always' }), placeIntervals(s, fit, { ends, between, level: [.95, .9, .99][run % 3] }), `${what}, intervals with ${fit.k} joinpoints`); }
  }
  assert.ok(sets > 1200 && models > 700, `${sets} sets and ${models} models were compared`);
});

test('a long series can have as many joinpoints as a short one, and agrees with the Python version', async () => {
  const saved = JSON.parse(fs.readFileSync(new URL('long.json', import.meta.url))); assert.ok(saved.length >= 6);
  for (const [i, c] of saved.entries()) {
    const r = await trend(c, c.options), name = `long series ${i} with ${c.years.length} points and ${JSON.stringify(c.options)},`, same = (list, want, what) => { assert.equal(list.length, want.length, `${name} ${what}`); list.forEach((row, j) => row.forEach((v, m) => near(v, want[j][m], `${name} ${what} ${j}, number ${m}:`))); };
    same(r.fits.map(f => [f.k, f.sse]), c.answer.models, 'model'); assert.equal(r.k, c.answer.chosen, `${name} joinpoints`);
    same(r.segments.map(g => [g.from, g.to, g.apc, g.low, g.high, g.p]), c.answer.segments, 'segment'); same([r.overall].map(a => [a.from, a.to, a.aapc, a.low, a.high, a.p]), c.answer.averages, 'average');
    same((r.places ?? []).map(p => [p.at, p.low, p.high]), c.answer.places, 'joinpoint'); same(r.estimates.map(listed), c.answer.estimates, 'estimates of segment');
    if (typeof c.options.choose !== 'number') assert.equal(r.most, c.options.most ?? usualMost(c.years.length), `${name} the limit is not lowered`);
  }
  // Trying every set stops at 6 joinpoints for 60 points. The permutation test and resampling still need that, so they keep the lower limit
  const c = saved[0], s = prepare(c.years, c.rates, c.errors, {}); assert.equal(search(s, 7).length - 1, 6); assert.equal(search(s, 7, 2, 2, true).length - 1, 7);
  assert.deepEqual(search(s, 7, 2, 2, true).slice(0, 7).map(f => f.joins), search(s, 7).map(f => f.joins), 'the first six sets are those of trying every set');
});
