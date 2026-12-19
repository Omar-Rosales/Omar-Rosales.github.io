// Run with: node --test light-at-night/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { american, loadRegions, old } from '../../places/list.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { W } from '../../places/words.js';
import { addLight, average, fifth, rank, windowOf } from '../match.js';
import * as say from '../words.js';

const store = storeOf('light-at-night/data/'), book = await store.json('index.json'), counts = await store.pack('counties.gz');

test('ranks', () => {
  const steps = [0, 0, 1, 2, 4]; assert.equal(rank(0, steps), 12.5); assert.equal(rank(1, steps), 50); assert.equal(rank(3, steps), 87.5); assert.equal(rank(9, steps), 100); assert.equal(rank(.5, steps), 37.5); assert.deepEqual([0, 19.9, 20, 79, 80, 100].map(fifth), [1, 1, 2, 4, 5, 5]);
  assert.deepEqual(windowOf(2015, 'same'), [2015, 2015]); assert.deepEqual(windowOf(2015, '5'), [2010, 2014]); for (const s of book.steps) { assert.equal(s.length, 201); s.forEach((v, i) => assert.ok(!i || v >= s[i - 1])); }
});

test('gives the same as the Python version for every kind of code', async () => {
  const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))); await loadRegions(); let filled = 0;
  for (const c of cases) {
    const kind = c.way === 'county' || c.way === 'zip' ? { level: 'five' } : { level: 'tract', long: 11, from: 'tract' }, rows = c.codes.map((t, i) => ({ ...american.code(t, kind, c.way), year: c.years[i] }));
    await addLight({ rows, way: c.way, choice: c.before ? String(c.before) : 'same', record: c.record, book, counts, store, old });
    rows.forEach((r, i) => {
      const want = [...c.rows[i]], note = want.pop(), what = `${c.way} ${c.codes[i]} ${c.years[i]}`; if (note) { assert.equal(W.notes[r.note], note, what); return; } filled++; const light = c.record === 'light' ? want.shift() : null, [share, group, years, used] = want;
      if (light !== null) assert.ok(Math.abs(r.light - light) < 1e-6, what); assert.ok(Math.abs(r.rank - share) < 1e-6, `${what}: ${r.rank} and ${share}`); assert.equal(fifth(r.rank), group, what); assert.equal(r.used, used, what); assert.equal(r.from === r.to ? String(r.from) : `${r.from}-${r.to}`, years, what);
    });
  }
  assert.ok(filled > 250);
});

test('the files fit together', async () => {
  assert.equal(counts.ids.length, 3143); assert.deepEqual(book.measured, [2012, 2024]); const l = counts.layers.light, at = f => counts.find(f);
  // Las Vegas is brighter than Denver, and Denver than the plains. The people of Denver's tracts give the number of the county.
  assert.ok(l.at(at('32003'), 2024) > l.at(at('08031'), 2024)); assert.ok(l.at(at('08031'), 2024) > 4 * l.at(at('08011'), 2024));
  const co = await store.pack('tracts/2020/08.gz'); for (const y of [2012, 2021, 2022, 2024]) { let sum = 0, people = 0; co.ids.forEach((id, i) => { if (id.startsWith('08031')) { sum += co.people[i] * co.layers.light.at(i, y); people += co.people[i]; } }); assert.ok(Math.abs(sum / people - l.at(at('08031'), y)) < .1, y); }
  assert.equal(co.layers.long.at(0, 2009), null); assert.ok(average(counts, at('08031'), [2005, 2010], 'long').used === 5); const t = book.national.light; t.forEach((v, i) => assert.ok(!i || Math.abs(v / t[i - 1] - 1) < .12));
});

test('says it in plain words', () => {
  assert.equal(say.answer('Denver County', 'light', 2024, 49, 88.1), 'The average person in Denver County lives under <b>49 nanowatts</b> of light at night. It is brighter there than where 88% of Americans live.');
  assert.equal(say.answer('Kiowa County', 'light', 2012, .4, 3, false), 'In 2012, the average person in Kiowa County lived under <b>0.4 nanowatts</b> of light at night. It was darker there than where 97% of Americans lived.');
  for (const way of ['county', 'zip', '2010']) for (const record of ['light', 'long']) assert.doesNotMatch(say.methods({ way, choice: '5', record }), /—|undefined/);
});
