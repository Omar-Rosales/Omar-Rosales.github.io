// Run with: node --test smoke-days/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { american, loadRegions, toTracts } from '../../places/list.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { W } from '../../places/words.js';
import { addSmoke, count, yearsOf } from '../match.js';
import * as say from '../words.js';

const store = storeOf('smoke-days/data/'), book = await store.json('index.json'), counts = await store.pack('counties.gz'), day = iso => Date.parse(iso) / 864e5;

test('counts the days of a window', () => {
  const smoke = [0, 1, 2, 3, 3, 0, 255, 1], level = d => smoke[d];
  assert.deepEqual(count(5, [1, 3], level), { now: 0, any: 3, medium: 3, heavy: 2, known: 3, from: 2, to: 4 });
  assert.deepEqual(count(7, [0, 2], level), { now: 1, any: 1, medium: 0, heavy: 0, known: 2, from: 5, to: 7 });
  assert.equal(count(6, [0, 0], level).now, null);
  assert.deepEqual(yearsOf(day('2021-01-02'), [1, 7]), [2020, 2021]); assert.deepEqual(yearsOf(day('2021-01-02'), [3, 7]), [2020, 2021]);
});

test('gives the same as the Python version for every kind of code', async () => {
  const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))); await loadRegions(); let filled = 0;
  for (const c of cases) {
    const kind = c.way === 'county' || c.way === 'zip' ? { level: 'five' } : { level: 'tract', long: 11, from: 'tract' }, rows = c.codes.map((t, i) => ({ ...american.code(t, kind, c.way), day: day(c.dates[i]) }));
    await addSmoke({ rows, way: c.way, span: c.window, book, counts, store, toTracts });
    rows.forEach((r, i) => { const [level, medium, heavy, any, from, to, known, note] = c.rows[i]; if (note) { assert.equal(W.notes[r.note], note, `${c.codes[i]} ${c.dates[i]}`); return; } filled++; assert.deepEqual(r.cells, [level ?? '', medium, heavy, any, from, to, known, ''], `${c.way} ${c.codes[i]} ${c.dates[i]}`); });
  }
  assert.ok(filled > 250);
});

test('the files fit together', async () => {
  assert.equal(counts.ids.length, 3143); const l = counts.layers; assert.equal(l.medium.first, book.first); assert.equal(l.medium.last, book.last);
  for (const y of [2011, 2020, book.last]) { const b = await store.bytes(`days/counties/${y}.gz`), n = b.length / 3143; assert.ok(Number.isInteger(n)); for (const i of [0, 500, 3000]) { const d = b.subarray(i * n, i * n + n); assert.equal(d.filter(c => c === 2 || c === 3).length, l.medium.at(i, y)); assert.equal(d.filter(c => c === 3).length, l.heavy.at(i, y)); assert.equal(d.filter(c => c > 0 && c < 5).length, l.any.at(i, y)); } }
  const co = await store.pack('tracts/2020/08.gz'), b = await store.bytes('days/08/2020.gz'); assert.equal(b.length, co.ids.length * 366);
  // Days that everybody knows: New York on June 7, 2023, and Portland on September 11, 2020
  const on = async (fips, iso) => { const y = +iso.slice(0, 4), d = await store.bytes(`days/counties/${y}.gz`), n = d.length / 3143; return d[counts.find(fips) * n + day(iso) - day(`${y}-01-01`)]; };
  assert.equal(await on('36061', '2023-06-07'), 3); assert.equal(await on('41051', '2020-09-11'), 3); assert.equal(await on('12086', '2020-09-11'), 0);
});

test('says it in plain words', () => {
  assert.equal(say.answer('Denver County', 'medium', 2020, 41, null), '<b>41 days</b> of medium or heavy smoke over Denver County in 2020.');
  assert.equal(say.answer('Denver County', 'heavy', 2026, 1, '2026-12-18'), '<b>1 day</b> of heavy smoke over Denver County in 2026, through December 18.');
  assert.equal(say.yearText('Denver County', 2021, [0, 1, 2, 2, 3, 0], null, false), '3 days had medium or heavy smoke, all of them in January. The longest stretch was 3 days, from January 3.');
  assert.match(say.methods({ way: '2010', window: '0,2', through: '2026-12-18' }), /assigned the smoke of its 2010 census tract, matched to the 2020 tract where most of its residents live, on the date of the record and the 2 days before it\./);
  for (const text of [say.limit('any'), say.limit('medium'), say.methods({ way: 'zip', window: '1,30', through: '2026-12-18' })]) assert.doesNotMatch(text, /—|undefined/);
});
