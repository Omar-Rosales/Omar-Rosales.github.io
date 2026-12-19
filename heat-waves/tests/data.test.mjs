import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { addHeat, cells, periods, problems, result } from '../add.js';
import { fileOf, Store } from '../data.js';
import { firstDay, HOT, NIGHT, summerStart } from '../exposure.js';
import { finder, readDate } from '../list.js';

// The files in example/ come from make_example.py, which packs them the way finish.py does, and asks the Python version for the answers
const base = new URL('./example/', import.meta.url), file = async url => { try { const b = await fs.readFile(url); return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; } catch { return { ok: false, status: 404 }; } };
const store = new Store(base, file), want = JSON.parse(await fs.readFile(new URL('answers.json', base))), book = await store.index();

test('unpacks the days', async () => {
  for (const [y, days] of Object.entries(want.heat)) {
    const got = await store.days(book.counties[2], +y); assert.equal(got.heat.length, days.length);
    days.forEach((v, d) => assert.ok(Math.abs(got.heat[d] - v) <= .2501, `${y} ${d}: ${got.heat[d]} and ${v}`));
    assert.equal(got.flags.length, Math.min(153, days.length - 120));
    for (let d = 0; d < got.flags.length; d++) { const v = days[d + summerStart(+y) - firstDay(+y)]; assert.equal(!!(got.flags[d] & HOT[5]), v > book.counties[2].heat[5], `${y} ${d}`); assert.equal(!!(got.flags[d] & HOT[10]), v > book.counties[2].heat[10]); }
  }
});

test('puts the open year after the closed ones', async () => {
  assert.deepEqual([book.first, book.closed, book.last, book.years, book.through], [2019, 2021, 2022, 4, '2022-07-19']);
  for (const [m, name] of book.measures.entries()) {
    const all = await store.summers(name);
    for (const c of book.counties) { const one = (await store.county(c))(name), right = [...want.table.map(t => t[c.i][m]), want.now[c.i][m]]; assert.deepEqual(one, right, name); assert.deepEqual([...all.subarray(c.i * 4, c.i * 4 + 4)], right, name); }
  }
  assert.equal(fileOf('days', 5, 3), 'days-5-3'); assert.equal(fileOf('night', 10, 3), 'night-10'); assert.equal(fileOf('over-100', 5, 2), 'over-100');
});

const find = finder(book.counties, await store.zips()), span = { first: firstDay(book.first), last: readDate(book.through) }, load = (s, y) => store.daysFile(s, y).then(get => i => get(i - book.states[s].first));
const same = (got, right, what) => right.forEach((v, k) => typeof v === 'number' ? assert.ok(Math.abs(+got[k] - v) < (k < 4 ? .101 : .001) && got[k] !== '', `${what}, number ${k}: ${got[k]} and ${v}`) : assert.equal(got[k], v ?? '', what));

test('a list gets the same heat as in Python', async () => {
  const body = want.fips.map((f, i) => [f, want.start[i], want.end[i]]), options = { place: { kind: 'code', column: 0 }, start: 1, end: 2, dayFirst: false };
  for (const { level, shortest, rows } of want.periods) {
    const p = await addHeat(periods(body, find, options, span), book.counties, load, { level, shortest });
    rows.forEach((r, i) => same(cells(p[i], book.counties).slice(2), r, `row ${i}, ${level}%, ${shortest} days`));
  }
  const zip = want.zip.map((z, i) => [z, want.start[i]]), p = await addHeat(periods(zip, find, { place: { kind: 'zip', column: 0 }, start: 1, before: 6 }, span), book.counties, load, {});
  want.week.forEach((r, i) => same(cells(p[i], book.counties).filter((_, k) => k !== 1), r, `ZIP code row ${i}`));
  assert.ok(want.week.some(r => r.at(-1) === '') && want.week.some(r => r.at(-1)));
});

test('the new columns', async () => {
  const body = [['1', '08005', '2021-07-01'], ['2', '99999', '2021-07-01'], ['3', '08005', 'soon'], ['4', '08005', '2010-07-01'], ['5', '08005', '2022-07-19'], ['6', '08005', '2022-07-20']];
  const p = await addHeat(periods(body, find, { place: { kind: 'code', column: 1 }, start: 2 }, span), book.counties, load, {}), sheet = result(['id', 'days', 'when'], body, p, book.counties);
  assert.deepEqual(problems(p), { place: 1, date: 1, range: 2 });
  assert.equal(sheet.length, 7); assert.ok(sheet.every(r => r.length === sheet[0].length)); assert.equal(sheet[0][5], 'days_2'); assert.equal(sheet[1][5], '1'); assert.equal(sheet[5][5], '1');
  assert.ok(sheet.flat().every(v => v !== undefined && !/NaN|undefined/.test(v)));
});
