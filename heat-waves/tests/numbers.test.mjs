import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Store } from '../data.js';
import { HOT, NIGHT, SUMMER, waves } from '../exposure.js';
import { finder } from '../list.js';
import { COLUMNS, everyCounty, forDownload } from '../table.js';
import { unzip } from '../../tools/tests/unzip.mjs';

// Looks at the numbers that are online, so that a broken update never gets there
const store = new Store(new URL('../data/', import.meta.url), async url => { try { const b = await fs.readFile(url); return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; } catch { return { ok: false, status: 404 }; } });
const book = await store.index(), n = book.counties.length, mean = v => v.reduce((a, b) => a + b, 0) / v.length;

test('the list of counties', async () => {
  assert.equal(n, 3108); assert.equal(Object.keys(book.states).length, 49); assert.equal(book.first, 1979); assert.ok(book.last >= 2026);
  for (const c of book.counties) { assert.match(c.fips, /^\d{5}$/); assert.ok(c.people > 0 && c.name); assert.ok(c.heat[5] > c.heat[10] && c.heat[10] > 60 && c.heat[5] < 125, `${c.name}: ${c.heat[5]}`); assert.ok(c.low[5] > c.low[10] && c.low[5] < 95 && c.low[10] > 35, `${c.name}: ${c.low[5]}`); }
  for (const [s, { first, order, parent }] of Object.entries(book.states)) { assert.deepEqual([...order].sort((a, b) => a - b), order.map((_, i) => i)); assert.ok(order.every((c, i) => parent[c] < 0 ? i === 0 : order.indexOf(parent[c]) < i)); assert.ok(order.every((_, i) => book.counties[first + i].state === s)); }
  const zips = await store.zips(), find = finder(book.counties, zips); assert.ok(zips.size > 33000); for (const [zip, fips] of [['77030', '48201'], ['80010', '08001'], ['02139', '25017'], ['90012', '06037'], ['33040', '12087']]) assert.equal(book.counties[find.zip(zip)].fips, fips);
});

test('the limits fit the years that they come from', async () => {
  const [a, b] = book.baseline;
  for (const [file, share] of [['hot-5', .05], ['hot-10', .1], ['night-5', .05], ['night-10', .1]]) {
    const all = await store.summers(file), got = []; for (let i = 0; i < n; i++) for (let y = a; y <= b; y++) got.push(all[i * book.years + y - book.first]);
    assert.ok(Math.abs(mean(got) / SUMMER - share) < .004, `${file}: ${mean(got) / SUMMER}`);
  }
});

test('every summer is there and makes sense', async () => {
  const get = async m => store.summers(m), [hot, two, three, count, longest] = await Promise.all(['hot-5', 'days-5-2', 'days-5-3', 'waves-5-2', 'longest-5'].map(get));
  for (let k = 0; k < n * book.years; k++) assert.ok(hot[k] >= two[k] && two[k] >= three[k] && two[k] >= 2 * count[k] && longest[k] <= two[k] && hot[k] <= SUMMER);
  for (let y = 0; y < book.years - book.open; y++) { let s = 0; for (let i = 0; i < n; i++) s += hot[i * book.years + y]; assert.ok(s > n / 2, `${book.first + y} has almost no hot days`); }
});

test('the newest days fit the newest summer', async () => {
  const year = book.last, expected = (Date.parse(book.through) - Date.UTC(year, 0, 1)) / 864e5 + 1;
  for (const s of Object.keys(book.states)) for (const c of book.counties.filter(c => c.state === s).slice(0, 4)) {
    const d = await store.days(c, year), get = await store.county(c), last = m => get(m).at(-1), runs = waves(d.flags, HOT[5]), has = bit => d.flags.reduce((a, f) => a + !!(f & bit), 0);
    assert.equal(d.heat.length, expected, `${c.name}, ${s}`); assert.ok(d.heat.every(v => v > 9 && v < 137), c.name);
    // Behind a cold front, an afternoon can be colder than the morning was. That is rare.
    assert.ok(d.heat.filter((v, i) => v < d.low[i] - 1).length <= 5, c.name);
    assert.deepEqual([last('hot-5'), last('night-10'), last('waves-5-2'), last('days-5-2'), last('over-100')], [has(HOT[5]), has(NIGHT[10]), runs.length, runs.reduce((a, [p, q]) => a + q - p + 1, 0), last('over-100')], c.name);
    if (expected > 280) assert.ok(Math.abs(last('highest') - Math.max(...d.heat.subarray(120, 274))) <= .76, c.name);
  }
});

test('the file with every county', async () => {
  const { name, csv, rows, dictionary } = await everyCounty(store), [head, ...all] = rows; assert.match(name, /^heat-waves-by-county-1979-20\d\d$/);
  assert.equal(all.length, n * book.years); assert.ok(all.every(r => r.length === head.length && r.every(v => v && v !== 'undefined' && v !== 'NaN')));
  const c = find48(book.counties), row = all.find(r => r[0] === c.fips && r[3] === '2011'), get = await store.county(c);
  for (const [title, measure] of COLUMNS) assert.equal(+row[head.indexOf(title)], get(measure)[2011 - book.first], title);
  const text = await csv.text(); assert.equal(text.split('\r\n').length, rows.length + 1); assert.ok(text.includes(`${c.fips},"${c.name}"`) || text.includes(`${c.fips},${c.name},`));
  // The dictionary explains every column, in the same order, with a real example
  assert.deepEqual(dictionary.map(d => d.column), head); assert.ok(dictionary.every(d => d.meaning.length > 20 && d.unit && d.example));
  const example = all.find(r => r[0] === dictionary[0].example && r[3] === dictionary[3].example); assert.deepEqual(dictionary.map(d => d.example), example);
  const pack = await forDownload(store), files = unzip(Buffer.from(await pack.file.arrayBuffer())); assert.equal(pack.name, `${name}.zip`);
  assert.deepEqual([...files.keys()], [`${name}.csv`, 'data-dictionary.csv', 'read-me.txt']); assert.equal(files.get(`${name}.csv`).replace(/^\uFEFF/, ''), text.replace(/^\uFEFF/, ''));
  assert.equal(files.get('data-dictionary.csv').trim().split('\r\n').length, head.length + 1); assert.match(files.get('read-me.txt'), /HOW TO CITE IT\r\nRosales O\. Heat waves by county, 1979 to 20\d\d\. 20\d\d\. Accessed/);
});
const find48 = list => list.find(c => c.fips === '48201');
