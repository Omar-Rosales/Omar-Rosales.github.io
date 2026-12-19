// Run with: node --test places/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { yearOf } from '../../deprivation-index/match.js';
import { readDate } from '../../heat-waves/list.js';
import './disk.mjs';
import { american, loadRegions, old } from '../list.js';
import { counties } from '../store.js';
import { W } from '../words.js';

const odd = JSON.parse(await readFile(new URL('odd.json', import.meta.url))), iso = n => Number.isNaN(n) ? null : new Date(n * 864e5).toISOString().slice(0, 10);

test('reads odd codes as the Python versions do', async () => {
  await loadRegions(); const known = new Set((await counties()).ids);
  for (const c of odd.codes) {
    const kind = american.kind(c.title, c.values, known), what = `${c.title}: ${c.values[0]}`; assert.ok(kind, what); assert.equal(kind.level === 'tract' ? kind.from : kind.ways[0], c.kind, what);
    const way = kind.level === 'tract' ? (await american.census(c.values.map(v => american.code(v, kind, '2020').code).filter(Boolean))).best : kind.ways[0]; if (c.census) assert.equal(+way, c.census, what);
    c.values.forEach((v, i) => { const r = american.code(v, kind, way); assert.deepEqual([r.note ? null : c.census ? old(r.code, way) : r.code, r.note ? W.notes[r.note] : ''], c.rows[i], `${c.title}: ${v}`); });
  }
});
test('reads odd years and dates as the Python versions do', () => {
  for (const [t, year] of odd.years) { const y = yearOf(t); assert.equal(Number.isNaN(y) ? null : y, year, t); }
  for (const [t, month, day] of odd.dates) assert.deepEqual([iso(readDate(t)), iso(readDate(t, true))], [month, day], t);
});
