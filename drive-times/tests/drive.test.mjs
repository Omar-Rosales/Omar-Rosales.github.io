// Run with: node --test drive-times/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { american, loadRegions, old } from '../../places/list.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { W } from '../../places/words.js';
import { addDrive, changes, closest, yearOfCenters } from '../match.js';
import * as say from '../words.js';

const store = storeOf('drive-times/data/'), book = await store.json('index.json'), counts = await store.pack('counties.gz'), at = f => counts.find(f), named = n => book.places.findIndex(p => p.name.includes(n));

test('only the centers of that time count', async () => {
  assert.equal(yearOfCenters(2018, 'before'), 2017); assert.equal(yearOfCenters(2018, 'same'), 2018);
  // Oklahoma got its center in May 2018. A diagnosis of 2018 does not have it yet, and one of 2019 does.
  const ok = at('40109'), center = named('Stephenson'); assert.notEqual(closest(counts, ok, 2017, book).center, center); assert.equal(closest(counts, ok, 2018, book).center, center); assert.ok(closest(counts, ok, 2017, book).minutes > 100); assert.ok(closest(counts, ok, 2018, book).minutes < 30);
  // Kentucky lost its designation and got it back
  const ky = at('21067'), markey = named('Markey'), years = Array.from({ length: book.last - book.first + 1 }, (_, i) => book.first + i).filter(y => closest(counts, ky, y, book).center === markey); assert.ok(years.includes(1988) && !years.includes(2000) && years.includes(2020));
  // No center that only treats children, and no center outside of its time
  for (const layer of [counts]) for (let i = 0; i < layer.ids.length; i += 7) for (const y of [1985, 1999, 2012, 2026]) { const r = closest(layer, i, y, book); if (typeof r !== 'string') { const p = book.places[r.center]; assert.ok(!p.name.startsWith('St. Jude')); assert.ok(say.there(p, y), `${p.name} ${y}`); } }
  assert.equal(closest(counts, ok, 1984, book), 'range'); assert.equal(closest(counts, at('02020'), 2020, book), 'road');
});

test('gives the same as the Python version for every kind of code', async () => {
  const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))); await loadRegions(); let filled = 0;
  for (const c of cases) {
    const kind = c.way === 'county' || c.way === 'zip' ? { level: 'five' } : { level: 'tract', long: 11, from: 'tract' }, rows = c.codes.map((t, i) => ({ ...american.code(t, kind, c.way), year: c.years[i] }));
    await addDrive({ rows, way: c.way, rule: c.rule, book, counts, store, old });
    rows.forEach((r, i) => { const [minutes, miles, center, place, as, note] = c.rows[i], what = `${c.way} ${c.codes[i]} ${c.years[i]}`; if (note) { assert.equal(W.notes[r.note], note, what); return; } filled++; assert.ok(Math.abs(r.minutes - minutes) < 1e-6, what); assert.ok(Math.abs(r.miles - miles) < 1e-6, what); assert.deepEqual([r.cells[2], r.cells[3], r.as], [center, place, as], what); });
  }
  assert.ok(filled > 250);
});

test('the files fit together', async () => {
  assert.equal(counts.ids.length, 3143); assert.deepEqual([book.first, book.last], [1985, 2026]); const n = book.last - book.first + 1; for (const list of [book.national.minutes, book.national.miles, book.middle, book.bands, book.centers]) assert.equal(list.length, n);
  for (const b of book.bands) assert.ok(Math.abs(b.reduce((a, v) => a + v, 0) - 100) < .1); assert.ok(book.national.minutes[0] > book.national.minutes.at(-1)); assert.ok(book.places.length > 65 && book.places.every(p => p.lat > 20 && p.lon < -66 && (p.at || p.lat < 24)));
  // The people of the tracts give the number of the county
  const co = await store.pack('tracts/2020/08.gz'); for (const y of [1985, 2005, 2026]) { let sum = 0, people = 0; co.ids.forEach((id, i) => { if (id.startsWith('08123')) { sum += co.people[i] * co.layers.minutes.at(i, y); people += co.people[i]; } }); assert.ok(Math.abs(sum / people - counts.layers.minutes.at(at('08123'), y)) < .6, y); }
});

test('finds what changed', () => {
  const book = { first: 2000, last: 2003, places: [{ spans: [['', '']] }, { spans: [['2002-05-01', '']] }, { spans: [['', '2001-06-30']] }] }, list = changes([{ people: 60, at: y => y < 2002 ? 0 : 1, minutes: y => y < 2002 ? 200 : 20 }, { people: 40, at: y => y < 2001 ? 2 : 0, minutes: y => y < 2001 ? 30 : 90 }], book);
  assert.deepEqual(list.map(c => [c.year, c.came, c.place, c.share, Math.round(c.from), Math.round(c.to)]), [[2002, true, 1, 60, 156, 48], [2001, false, 2, 40, 132, 156]]);
});

test('says it in plain words', () => {
  const t = (people, value) => ({ people, value }); assert.equal(say.mapText('Weld County', 2017, [t(50, 30), t(30, 80), t(20, null)]), 'At the end of 2017, 50% of the people in Weld County lived more than an hour away, and 20% more than two hours.'); assert.equal(say.mapText('Denver County', 2017, [t(50, 30)]), 'At the end of 2017, nobody in Denver County lived more than an hour away.');
  assert.deepEqual([1, 58.4, 99.4, 120, 155.2, 61 * 24].map(say.time), ['1 minute', '58 minutes', '99 minutes', '2 hours', '2 hours 35 minutes', '24 hours 24 minutes']); assert.deepEqual([44, 120, 155].map(say.short), ['44 min', '2 h', '2 h 35 min']); assert.deepEqual([.4, 12.6, 1].map(say.distance), ['0.4 miles', '13 miles', '1.0 miles']);
  assert.equal(say.answer('Weld County', 'minutes', 2017, 58.2, false), 'At the end of 2017, the average person in Weld County lived <b>58 minutes by car</b> from the closest cancer center that the National Cancer Institute had designated.');
  assert.equal(say.answer('Weld County', 'miles', 2026, 52.2, true), 'The average person in Weld County lives <b>52 miles by road</b> from the closest cancer center designated by the National Cancer Institute.'); assert.match(say.answer('Nome Census Area', 'minutes', 2020, null), /no road inside the United States led from Nome Census Area/);
  const p = { name: 'University of Colorado Cancer Center', city: 'Aurora', state: 'CO', spans: [['1988-03-01', '']] }; assert.equal(say.since(p, 2020), 'designated in March 1988'); assert.equal(say.records([{ place: p, share: 100 }], 2020, 105, 'minutes'), 'For everybody there that is the University of Colorado Cancer Center in Aurora, CO, designated in March 1988. The national average is 1 hour 45 minutes.');
  assert.equal(say.changeText({ came: true, share: 100, from: 190.2, to: 14.8 }, { ...p, name: 'Stephenson Cancer Center, University of Oklahoma', city: 'Oklahoma City', state: 'OK' }), 'Stephenson Cancer Center, University of Oklahoma in Oklahoma City, OK, was designated. The average drive fell from 3 hours 10 minutes to 15 minutes.');
  for (const way of ['county', 'zip', '2010']) for (const rule of ['before', 'same']) assert.doesNotMatch(say.methods({ way, rule }), /—|undefined/);
});
