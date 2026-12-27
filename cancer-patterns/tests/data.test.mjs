// The files of the cancer pattern explorer against CDC's own rows (cdc_sample.csv holds twelve rows of every file, cut from CDC's tables)
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { fileOf, short, span, unpack } from '../data.js';

const here = new URL('.', import.meta.url), index = JSON.parse(readFileSync(new URL('../data/index.json', here))), ids = JSON.parse(gunzipSync(readFileSync(new URL('../../hot-spots/data/neighbors.gz', here)))).ids;
const kept = new Map(), read = file => { if (!kept.has(file)) kept.set(file, unpack(new Uint8Array(gunzipSync(readFileSync(new URL('../data/' + file, here)))))); return kept.get(file); };
const keyOf = Object.fromEntries(index.cancers.map(c => [c.cdc, c.key])), number = v => /^\d+(\.\d+)?$/.test(v) ? +v : NaN, same = (a, b) => Number.isNaN(b) ? Number.isNaN(a) : Math.abs(a - b) < 1e-9;
const CHANGED = new Set(['02158', '02270', '46102', '46113', '51019', '51917', '02063', '02066', '02261']);

test('the list names every file, and every file is what the list says', () => {
  const files = readdirSync(new URL('../data/', here)).filter(f => f.endsWith('.gz')), listed = [];
  for (const c of index.cancers) for (const [event, sexes] of Object.entries(c.files)) for (const [sex, about] of Object.entries(sexes)) {
    const file = fileOf(event, c.key, sex), d = read(file); listed.push(file);
    assert.equal(d.head.cdc, c.cdc); assert.equal(d.head.event, event); assert.equal(d.head.sex, sex); assert.deepEqual(d.windows, index.events[event].windows); assert.equal(d.n, ids.length); assert.equal(d.T, 9);
    const have = t => { let k = 0; for (let i = 0; i < d.n; i++) if (!Number.isNaN(d.rate[i * d.T + t])) k++; return k; };
    assert.equal(have(d.T - 1), about.last); assert.deepEqual(d.windows.map((_, t) => have(t)), about.all); assert.ok(about.last >= index.least);
    for (let k = 0; k < d.rate.length; k++) { const there = !Number.isNaN(d.rate[k]); assert.equal(there, d.why[k] === 0); if (there) assert.ok(d.low[k] <= d.rate[k] && d.rate[k] <= d.high[k] && !(d.count[k] < 16), `${file} ${k}`); else assert.ok(Number.isNaN(d.low[k]) && Number.isNaN(d.high[k])); }
    assert.ok(d.five.rate[d.T - 1] > 0, `${file}: the country has a rate in the newest period`);
  }
  assert.deepEqual(files.sort(), listed.sort()); assert.equal(files.length, 103);
  assert.ok(files.reduce((a, f) => a + statSync(new URL('../data/' + f, here)).size, 0) < 9e6);
  assert.deepEqual(index.events.I.windows.at(-1), '2019-2023'); assert.deepEqual(index.events.M.windows.at(-1), '2020-2024'); assert.ok(!index.events.M.windows.includes('2017-2021'));
  assert.equal(span('2011-2015'), '2011 to 2015'); assert.equal(short('2011-2015'), '11\u201315');
});

test('the files hold CDC\'s numbers', () => {
  const rows = readFileSync(new URL('cdc_sample.csv', here), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')));
  let county = 0, marks = 0, years = 0, fives = 0;
  for (const [table, event, site, sex, period, place, rate, low, high, count] of rows) {
    const d = read(fileOf(event, keyOf[site], sex)), r = number(rate);
    if (table === 'county') {
      if (CHANGED.has(place)) continue; const i = ids.indexOf(place), t = d.windows.indexOf(period); assert.ok(i >= 0 && t >= 0, `${place} ${period}`); const k = i * d.T + t; county++;
      assert.ok(same(d.rate[k], r) && same(d.low[k], number(low)) && same(d.high[k], number(high)), `${site} ${sex} ${event} ${place} ${period}: ${d.rate[k]} is not ${rate}`);
      if (Number.isNaN(r)) { marks++; assert.equal(d.why[k], rate === '~' ? 1 : 2); } else assert.ok(same(d.count[k], number(count)));
    } else if (table === 'year') {
      const a = d.areas.indexOf(place), y = +period - d.first; assert.ok(a >= 0 && y >= 0 && y < d.Y); const k = a * d.Y + y; years++;
      assert.ok(same(d.year.rate[k], r) && same(d.year.low[k], number(low)) && same(d.year.high[k], number(high)), `${site} ${sex} ${event} ${place} ${period}`); if (!Number.isNaN(r)) assert.ok(same(d.year.count[k], number(count)));
    } else {
      const a = d.areas.indexOf(place), t = d.windows.indexOf(period); assert.ok(a >= 0 && t >= 0); const k = a * d.T + t; fives++;
      assert.ok(same(d.five.rate[k], r) && same(d.five.low[k], number(low)) && same(d.five.high[k], number(high)), `${site} ${sex} ${event} ${place} ${period}`); if (!Number.isNaN(r)) assert.ok(same(d.five.count[k], number(count)));
    }
  }
  assert.ok(county > 550 && marks > 150 && years > 290 && fives > 290, `${county} ${marks} ${years} ${fives}`);
});

test('counties whose code changed show the numbers that CDC gives under the older code', () => {
  const d = read('m-all-b.gz'), at = (code, period) => d.rate[ids.indexOf(code) * d.T + d.windows.indexOf(period)];
  // The Valdez-Cordova Census Area of Alaska was split in 2019. CDC still reports it whole, and both parts show its rate.
  assert.equal(at('02063', '2011-2015'), 183.3); assert.equal(at('02066', '2011-2015'), 183.3); assert.equal(at('02063', '2020-2024'), 100.5);
  assert.equal(at('02158', '2011-2015'), 250.8); assert.equal(at('02158', '2020-2024'), 227.8);       // Kusilvak, once Wade Hampton
  assert.equal(at('46102', '2011-2015'), 241.8); assert.equal(at('46102', '2020-2024'), 224.2);       // Oglala Lakota, once Shannon
  assert.equal(at('51019', '2011-2015'), 165.6); assert.equal(at('51019', '2020-2024'), 152.6);       // Bedford, Virginia
  const i = read('i-all-b.gz'); assert.equal(i.rate[ids.indexOf('08014') * i.T + 8], 391.1);
  // Connecticut does not publish deaths by county for the newest periods, and Kansas has new cases by county only in the newest one
  for (const c of ids.filter(c => c.startsWith('09'))) { assert.ok(Number.isNaN(at(c, '2020-2024'))); assert.equal(d.why[ids.indexOf(c) * d.T + 8], 2); assert.ok(at(c, '2016-2020') > 0); }
  const kansas = ids.map((c, k) => [c, k]).filter(([c]) => c.startsWith('20')); assert.ok(kansas.every(([, k]) => Number.isNaN(i.rate[k * i.T]))); assert.ok(kansas.filter(([, k]) => i.rate[k * i.T + 8] > 0).length > 100);
});

test('the states and the country are there year by year', () => {
  const d = read('m-lung-b.gz'), us = y => d.year.rate[y - d.first], ky = d.areas.indexOf('21'), co = d.areas.indexOf('08');
  assert.equal(us(1999), 55.4); assert.equal(us(2024), 27.9); assert.equal(d.year.rate[ky * d.Y + 2024 - d.first], 46.5); assert.equal(d.year.rate[co * d.Y + 2010 - d.first], 35.2); assert.equal(d.year.count[co * d.Y + 2010 - d.first], 1635);
  assert.equal(d.five.rate[8], 30.2); assert.equal(d.five.rate[0], 43.4); assert.equal(d.five.rate[ky * d.T + 8], 48.8); assert.equal(d.five.count[8], 662721);
  const i = read('i-lung-b.gz'); assert.equal(i.year.rate[2023 - i.first], 50.1); assert.ok(Number.isNaN(i.year.rate[2024 - i.first])); assert.equal(i.five.rate[8], 51.8); assert.equal(i.five.rate[i.areas.indexOf('21') * i.T + 8], 83.6);
});
