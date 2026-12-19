// Run with: node --test tract-converter/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { STATES } from '../../deprivation-index/data.js';
import { table } from '../../heat-waves/list.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { Crosswalk, family, history, kindOf, moveNumbers, PAIRS, unpackPairs } from '../convert.js';
import { isList, roles, toNumber } from '../read.js';
import * as say from '../words.js';

const store = storeOf('tract-converter/data/'), pieces = async (a, b, st) => unpackPairs(st, await store.json(`${a}-${b}/${st}.gz`)), near = (a, b, what) => assert.ok(a === b || Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${what}: ${a} and ${b}`);

test('a small example by hand', () => {
  const p = [['a', 'x', 60, 90], ['a', 'y', 40, 10], ['b', 'y', 100, 110], ['c', 'z', 0, 50]], there = new Crosswalk(p, true), back = new Crosswalk(p, false);
  assert.deepEqual(there.get('a').map(q => q.slice(0, 2)), [['x', .6], ['y', .4]]); assert.deepEqual(back.get('y').map(q => q.slice(0, 2)), [['a', 10 / 120], ['b', 110 / 120]]); assert.equal(there.get('c')[0][1], 1); assert.equal(there.main('a')[0], 'x'); assert.equal(there.get('q'), null);
  const { rows, missing } = moveNumbers([{ code: 'a', group: '', values: [10, 5] }, { code: 'b', group: '', values: [20, 12] }, { code: 'q', group: '', values: [1, 1] }], ['count', 'rate'], there);
  assert.deepEqual(missing, ['q']); assert.deepEqual(rows.map(r => r.code), ['x', 'y']); assert.deepEqual(rows[0].values, [6, 5]); near(rows[1].values[0], 24, 'count'); near(rows[1].values[1], (5 * 40 + 12 * 100) / 140, 'rate'); assert.equal(rows[0].estimated, 1); near(rows[1].estimated, 40 / 140, 'estimated'); assert.equal(rows[1].covered, 1);
  const half = moveNumbers([{ code: 'a', group: '1', values: [null, 5] }], ['count', 'rate'], there).rows; assert.equal(half[0].values[0], null); near(half[1].covered, 40 / 140, 'covered');
});

test('gives the same as the Python version, there and back', async () => {
  for (const c of JSON.parse(await readFile(new URL('cases.json', import.meta.url)))) {
    const [a, b] = [Math.min(c.from, c.to), Math.max(c.from, c.to)], states = [...new Set(c.table.map(r => r[0].slice(0, 2)))], walk = new Crosswalk((await Promise.all(states.map(st => pieces(a, b, st)))).flat(), c.from < c.to);
    const { rows, missing } = moveNumbers(c.table.map(([code, year, ...values]) => ({ code, group: String(year), values })), ['count', 'rate'], walk); assert.deepEqual(missing, ['08031999999']); assert.equal(rows.length, c.moved.length);
    rows.forEach((r, i) => { const [code, year, cases, poverty, estimated, covered] = c.moved[i], what = `${c.from} to ${c.to}, ${code} in ${year}`; assert.equal(r.code, code, what); assert.equal(+r.group, year, what); near(r.values[0], cases, what); near(r.values[1], poverty, what); near(r.estimated * 100, estimated, what); near(r.covered * 100, covered, what); });
    c.table.forEach(([code], i) => { const [to, share] = c.list[i], m = walk.main(code); if (!m) { assert.equal(to, null); return; } near(m[1] * 100, share, code); if (m[1] > .51) assert.equal(m[0], to, code); });
  }
});

test('nobody gets lost on the way', async () => {
  const book = await store.json('index.json'); assert.deepEqual(Object.keys(book).sort(), PAIRS.map(p => p.join('-')).sort());
  for (const [a, b] of PAIRS) {
    let then = 0, now = 0; const kinds = {};
    for (const st of Object.keys(STATES)) { const p = await pieces(a, b, st); for (const q of p) { then += q[2]; now += q[3]; assert.ok(q[0].startsWith(st) && q[1].startsWith(st)); } for (const forward of [true, false]) for (const list of new Crosswalk(p, forward).parts.values()) near(list.reduce((s, q) => s + q[1], 0), 1, 'shares'); if (st === '08' || st === '44') for (const t of history(p, st)) kinds[t.kind] = (kinds[t.kind] ?? 0) + 1; }
    const people = { 2000: 281421906, 2010: 308745538, 2020: 331449281 }; assert.ok(Math.abs(then / people[a] - 1) < 1e-4, `${then} in ${a}`); assert.ok(Math.abs(now / people[b] - 1) < 1e-4, `${now} in ${b}`); assert.ok(kinds.same > kinds.redrawn && kinds.split > 0);
  }
});

test('what happened to a tract', async () => {
  const p = await pieces(2010, 2020, '48'), list = history(p, '48201'), t = list.find(q => q.code === '48201311501'); assert.equal(t.kind, 'split'); assert.equal(say.tract(t, [2010, 2020], 2), 'Tract 3115.01 is one of 2 parts of tract 3115. 43% of the people of that tract lived here in 2010.');
  const f = family(p, '48201311501'); assert.deepEqual(f.old.map(q => q[0]), ['48201311500']); assert.deepEqual(f.now.map(q => q[0]), ['48201311501', '48201311502']); assert.equal(f.bands.length, 2);
  for (const c of ['48201', '08031', '48301', '06037']) for (const q of history(await pieces(2010, 2020, c.slice(0, 2)), c)) { near(q.from.reduce((s, x) => s + x[1], 0) > .94 ? 1 : 0, 1, q.code); assert.doesNotMatch(say.tract(q, [2010, 2020], 3), /undefined|NaN|—/); }
});

test('reads tables', () => {
  assert.deepEqual(['1,234', '12.5%', '$1,200', '<11', '*', '', '-3', '.5', '1e3', '1,2'].map(toNumber), [1234, 12.5, 1200, null, null, null, -3, .5, 1000, null]);
  const [titles, ...body] = table('GEOID\tNAME\tYear\tSex\tCases\tPopulation\tMedianIncome\tPctPoverty\tRate\tLAT\n08031001702\tTract 17.02\t2015\tF\t3\t3100\t51200\t18\t9.7\t39.7\n08031001702\tTract 17.02\t2015\tM\t4\t3000\t51200\t18\t9.7\t39.7\n08031004107\tTract 41.07\t2015\tF\t5\t3900\t61200\t11\t9.7\t39.7');
  const r = roles(titles, body, 0); assert.deepEqual(r, [null, 'leave', 'apart', 'apart', 'count', 'count', 'rate', 'rate', 'rate', 'leave']); assert.equal(isList(titles, body, 0, r), false);
  const [t2, ...b2] = table('patient_id,tract,dx_date,age\n1,08031001702,2015-01-02,67\n2,08031001702,2016-03-04,55\n3,08031001702,2016-05-04,71\n4,08031004107,2011-03-04,44'); assert.equal(isList(t2, b2, 1, roles(t2, b2, 1)), true); assert.equal(kindOf('deaths', [1, 2]), 'count'); assert.equal(kindOf('svi', [.2, .9]), 'rate');
  for (const list of [true, false]) assert.doesNotMatch(say.methods({ a: 2010, b: 2020, list, counts: true, rates: true }), /undefined|—/);
});
