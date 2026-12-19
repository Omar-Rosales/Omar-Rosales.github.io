import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DICTIONARY, everyForecast, forDownload } from '../table.js';
import { unzip } from '../../tools/tests/unzip.mjs';

const base = new URL('../', import.meta.url), get = async url => { try { const b = await fs.readFile(url); return { ok: true, json: async () => JSON.parse(b), text: async () => String(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; } catch { return { ok: false, status: 404 }; } };
const { rows, dictionary, book } = await everyForecast(base, get), at = name => rows[0].indexOf(name), col = Object.fromEntries(rows[0].map((n, i) => [n, i]));

test('every forecast is there, in the right week', () => {
  assert.deepEqual(rows[0], DICTIONARY.map(d => d.column)); assert.ok(rows.length > 20000); assert.ok(rows.slice(1).every(r => r.length === rows[0].length && r.slice(7).every(v => v !== '' && Number.isFinite(+v))));
  for (const r of rows.slice(1)) { assert.equal((Date.parse(r[col.week]) - Date.parse(r[col.made_from])) / 6048e5, +r[col.weeks_ahead]); assert.equal(new Date(r[col.week]).getUTCDay(), 6); }
  const live = rows.filter(r => r[0] === 'live'), files = new Set(live.map(r => r[col.made_from])); assert.equal(files.size, book.files.length); assert.equal(live.length, book.files.length * 4 * book.places.length);
  assert.ok(rows.slice(1).every(r => r[0] === 'live' || r[col.made_from] < book.files[0]));
});
test('the number that came is CDC’s count for that place and week', async () => {
  const one = JSON.parse(await fs.readFile(new URL('data/08.json', base))), first = Date.parse(one.weeks.first); let n = 0;
  for (const r of rows) if (r[col.place_code] === '08') { const v = one.weeks.counts[(Date.parse(r[col.week]) - first) / 6048e5]; assert.equal(r[col.admissions], v === undefined || v === null ? '' : String(v)); n += v !== undefined; }
  assert.ok(n > 300); assert.ok(rows.slice(1).every(r => r[col.admissions] === '' || r[col.week] <= book.through));
});
test('the dictionary and the zip file', async () => {
  assert.equal(dictionary[at('place')].example, 'Colorado'); assert.equal(dictionary[at('q0.5')].example !== '', true); assert.ok(dictionary.every(d => d.meaning && d.unit));
  const { name, file } = await forDownload(base, get), files = unzip(Buffer.from(await file.arrayBuffer())); assert.equal(name, 'flu-forecasts-by-state.zip');
  assert.deepEqual([...files.keys()], ['flu-forecasts-by-state.csv', 'data-dictionary.csv', 'read-me.txt']); assert.match(files.get('read-me.txt'), /December 19, 2026/); assert.ok(!/undefined|NaN|Invalid/.test(files.get('read-me.txt') + files.get('data-dictionary.csv')));
  console.log(`# zip file of ${(file.size / 1e6).toFixed(2)} MB with ${rows.length - 1} rows`);
});
