// Run with: node --test hot-spots/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { unpackOutlines } from '../../deprivation-index/map.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { counties, touching, tracts } from '../map.js';
import { grid, number, understand } from '../read.js';
import { cutOff, findSpots, pattern, pOf, smooth, trend } from '../spots.js';
import * as say from '../words.js';

const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))), close = (a, b, what, far = 1e-9) => { if (b === null) assert.ok(Number.isNaN(a), what); else assert.ok(Math.abs(a - b) <= far * Math.max(1, Math.abs(b)), `${what}: ${a} and ${b}`); }, NONE = v => v === null ? NaN : v;

test('gives the same as the Python version', () => {
  for (const c of cases.tables) {
    const n = c.near.length, r = findSpots({ values: Float64Array.from(c.x, NONE), n, T: c.years, near: c.near, lag: c.lag, all: c.all, alpha: c.alpha, correct: c.correct });
    c.z.forEach((z, k) => close(r.z[k], z, `z ${k}`)); close(r.cut, c.cut, 'cut');
    c.places.forEach(([name, z, p, tau], i) => { assert.equal(say.label(r.places[i]).toLowerCase(), name); close(r.places[i].trend.z, z, 'trend z'); close(r.places[i].trend.p, p, 'trend p', 1e-7); close(r.places[i].trend.tau, tau, 'tau'); });
  }
  const s = cases.smooth, got = smooth(Float64Array.from(s.counts, NONE), Float64Array.from(s.people), 40, 6); s.rates.forEach((v, k) => close(got[k], v, `smooth ${k}`));
});

test('a table as people bring it, with two rows for each place and year', async () => {
  const { csv, ...wanted } = cases.brought, n = await storeOf('hot-spots/data/').json('neighbors.gz'), seen = understand(csv, new Set(n.ids)), col = t => seen.titles.indexOf(t);
  for (const [key, want] of Object.entries(wanted)) {
    const counts = key === 'counts', g = grid(seen, { place: col('fips'), year: col('year'), value: col('rate'), count: col('deaths'), people: col('population'), counts }, 'county'), T = g.years.length, N = g.ids.length, place = new Map(g.ids.map((c, i) => [c, i]));
    const near = g.ids.map(c => n.near[n.ids.indexOf(c)].map(j => place.get(n.ids[j])).filter(j => j !== undefined)), values = counts ? smooth(g.values, g.people, N, T).map(v => v * 1e5) : g.values, r = findSpots({ values, n: N, T, near, all: !counts });
    assert.deepEqual(g.ids.map((c, i) => [c, say.label(r.places[i]).toLowerCase()]), want.places, key); want.value.forEach((v, k) => close(values[k], v, `${key} ${k}`)); want.z.forEach((v, k) => close(r.z[k], v, `${key} z ${k}`, 1e-8));
  }
});

test('says when the whole country moved, and whether a spot ever was there', () => {
  const years = [2001, 2002]; assert.equal(say.shifted([1, 1, 1, 0, 0, 1, 9, 1], 4, years, 'counties'), 'In 2002, 75% of the counties count as hot, because they are compared with all years. To see which ones are high or low for their time, choose “all places in the same years” in the settings.'); assert.equal(say.shifted([1, 0, 0, 0, 0, -1], 3, years, 'counties'), '');
  const s = places => say.summary({ places, years, what: '', unit: ['county', 'counties'] }); assert.equal(s([{ kind: null, hot: 1, cold: 0 }, { kind: null, hot: 0, cold: 0 }]), 'None of the 2 counties is in a hot or cold spot that lasted until 2002. 1 was part of one before.'); assert.match(s([{ kind: null, hot: 0, cold: 0 }]), /in any year\. Neighbors look no more alike than chance/);
});

test('the statistics have the values of the textbooks', () => {
  close(pOf(1.959963984540054), .05, 'p'); close(pOf(0), 1, 'p'); close(pOf(-2.5758293035489004), .01, 'p'); close(pOf(6), 1.973175290075e-9, 'p', 1e-16); close(pOf(.3), .7641771556220949, 'p'); close(pOf(.71), .47770428, 'p', 1e-6);
  // The example in the paper of Benjamini and Hochberg
  assert.equal(cutOff([.0001, .0004, .0019, .0095, .0201, .0278, .0298, .0344, .0459, .324, .4262, .5719, .6528, .759, 1], .05), .0095); assert.equal(cutOff([.5, .9], .05), -1);
  const t = trend([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); assert.equal(t.tau, 1); close(t.z, 44 / Math.sqrt(125), 'z'); assert.equal(trend([3, 3, 3, 3, 3]).z, 0); assert.ok(Number.isNaN(trend([1, 2]).z));
});

// Esri's rules, one by one. h is hot, c is cold and a dot is neither.
test('every pattern follows its rule', () => {
  const of = (text, z = 0, p = 1) => { const r = pattern([...text].map(c => ({ h: 1, c: -1, '.': 0 })[c]), { z, p }, .05); return r ? `${r.pattern} ${r.kind}` : null; }, up = [3, .001], down = [-3, .001];
  assert.equal(of('..........'), null); assert.equal(of('.........h'), 'new hot'); assert.equal(of('........hh'), 'consecutive hot'); assert.equal(of('.hhhhhhhhh'.slice(0, 2) + 'hhhhhhhh', ...up), 'intensifying hot'); assert.equal(of('hhhhhhhhhh', ...up), 'intensifying hot'); assert.equal(of('hhhhhhhhhh', ...down), 'diminishing hot'); assert.equal(of('hhhhhhhhhh'), 'persistent hot');
  assert.equal(of('hhhhhhhhh.'), 'historical hot'); assert.equal(of('..h...h..h'), 'sporadic hot'); assert.equal(of('..hh....hh'), 'sporadic hot'); assert.equal(of('.c.......h'), 'oscillating hot'); assert.equal(of('cccc....hh'), 'oscillating hot'); assert.equal(of('..hh......'), null);
  assert.equal(of('.........c'), 'new cold'); assert.equal(of('.......ccc'), 'consecutive cold'); assert.equal(of('cccccccccc', ...down), 'intensifying cold'); assert.equal(of('cccccccccc', ...up), 'diminishing cold'); assert.equal(of('cccccccccc'), 'persistent cold'); assert.equal(of('ccccccccc.'), 'historical cold'); assert.equal(of('..c...c..c'), 'sporadic cold'); assert.equal(of('.h.......c'), 'oscillating cold');
});

const known = new Set(['08001', '08031', '48201', '06037']);
test('reads tables in many shapes', () => {
  assert.equal(number('1,234.5'), 1234.5); assert.equal(number('12%'), 12); assert.equal(number('-3e2'), -300); for (const t of ['', '~', '*', '<10', 'NA', '1,23']) assert.ok(Number.isNaN(number(t)), t);
  const long = understand('fips,county,year,deaths,population\n08001,Adams,2015,10,1000\n08031,Denver,2015,20,4000\n8001,Adams,2016,~,1000\n08031,Denver,2016,30,4000', known); assert.deepEqual([long.guess.place, long.guess.year, long.guess.count, long.guess.people, long.guess.counts], [0, 2, 3, 4, true]);
  const g = grid(long, { place: 0, year: 2, count: 3, people: 4, counts: true }, 'county'); assert.deepEqual(g.ids, ['08001', '08031']); assert.deepEqual(g.years, [2015, 2016]); assert.deepEqual(Array.from(g.values), [10, NaN, 20, 30]); assert.deepEqual(Array.from(g.people), [1000, NaN, 4000, 4000]); assert.equal(g.gaps, 1);
  const wide = understand('GEOID\tName\t2015\t2016\t2017\t2018\n08001\tAdams\t1.5\t2\t3\t4\n08031\tDenver\t5\t6\t7\t8', known); assert.equal(wide.wide.length, 4); assert.deepEqual(Array.from(grid(wide, { place: 0 }, 'county').values), [1.5, 2, 3, 4, 5, 6, 7, 8]);
  const twice = understand('tract;date;rate\n48201311500;2015-03-01;4\n48201311500;2015-09-01;6\n48201311600;2015-01-01;1', known), t = grid(twice, { place: 0, year: 1, value: 2 }, '2010'); assert.deepEqual(Array.from(t.values), [5, 1]); assert.equal(t.twice, 1);
});

test('neighbors on the map', async () => {
  const own = storeOf('hot-spots/data/'), other = storeOf('deprivation-index/data/'), n = await own.json('neighbors.gz'), of = c => n.near[n.ids.indexOf(c)].map(i => n.ids[i]); assert.equal(n.ids.length, 3143);
  assert.deepEqual(of('08031'), ['08001', '08005', '08059']); assert.ok(of('04001').includes('08083')); for (let i = 0; i < n.ids.length; i++) { assert.ok(n.near[i].length, n.ids[i]); for (const j of n.near[i]) assert.ok(n.near[j].includes(i)); }
  // The outlines of the page touch where the list says so, except for the islands
  const c = counties(await own.json('counties.gz')), t = touching(c), same = c.shapes.filter((s, i) => JSON.stringify(t[i].map(j => c.shapes[j].id)) === JSON.stringify(of(s.id))).length; assert.ok(same > 3110, same);
  const dc = tracts([['11', unpackOutlines(await other.json('shapes/2020/11.gz'))], ['24', unpackOutlines(await other.json('shapes/2020/24.gz'))]], new Set((await Promise.all(['11', '24'].map(async st => (await other.json(`shapes/2020/${st}.gz`)).shapes.map(s => st + s.i)))).flat())), near = touching(dc);
  let across = 0; near.forEach((l, i) => l.forEach(j => { across += dc.shapes[i].id.slice(0, 2) < dc.shapes[j].id.slice(0, 2); })); assert.ok(across > 50 && across < 110, across);
});

test('the words are whole sentences', () => {
  const r = { tested: 15, last: true, hot: 14, cold: 0, kind: 'hot', pattern: 'intensifying' }; assert.equal(say.placeText('Cass County, ND', r, 2025), '<b>Cass County, ND</b> is an intensifying hot spot. It was hot in 14 of 15 years, and more so as the years went by.');
  assert.equal(say.placeText('X', { tested: 15, last: true, hot: 0, cold: 0, kind: null, pattern: null }, 2025), '<b>X</b> shows no pattern. It was never part of a hot or cold spot.');
  const m = say.methods({ n: 254, years: [2010, 2011, 2012], unit: 'counties', counts: true, lag: 1, all: true, alpha: .05, correct: true, gaps: 0 }); assert.match(m, /for each county and year/); assert.doesNotMatch(m, /—|undefined|NaN/);
});
