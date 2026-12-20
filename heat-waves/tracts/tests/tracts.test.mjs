// Run with: node --test heat-waves/tracts/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { get } from '../../../places/tests/disk.mjs';
import { toTracts, loadRegions } from '../../../places/list.js';
import { W } from '../../../places/words.js';
import { HOT, NIGHT, waves } from '../../exposure.js';
import { readDate } from '../../list.js';
import { fileOf, marksOf, mayFirst, SUMMER, TractHeat } from '../data.js';
import dictionary from '../dictionary.js';
import { addHeat, COLUMNS, dateText, exposure } from '../match.js';
import * as say from '../words.js';

const heat = new TractHeat(new URL('data/', import.meta.url), get), cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))), book = await heat.start(), read = f => readFile(new URL(f, import.meta.url), 'utf8');
await loadRegions();

test('gives every row the same numbers as the Python version', async () => {
  for (const [key, want] of Object.entries(cases.out)) {
    const alone = key === 'before', [rule, level, shortest] = alone ? ['fixed', 5, 2] : key.split(' ');
    const rows = cases.rows.map(([code, a, b]) => { const day = readDate(a), to = alone ? undefined : readDate(b); return Number.isNaN(day) || Number.isNaN(to) ? { note: 'date', code } : { code, day, to }; });
    await addHeat({ rows, way: '2020', rule, level: +level, shortest: +shortest, before: alone ? 6 : 0, heat, toTracts });
    rows.forEach((r, i) => {
      const w = want[i]; assert.equal(r.note ? W.notes[r.note] : '', w.at(-1), `${key}, row ${i}`); if (r.note) return;
      r.cells.slice(0, -1).forEach((c, k) => { if (!k || w[k] === null) assert.equal(c, w[k] ?? '', `${key}, row ${i}, ${COLUMNS[k][0]}`); else assert.ok(Math.abs(+c - w[k]) < .1001, `${key}, row ${i}, ${COLUMNS[k][0]}: ${c} and ${w[k]}`); });
    });
  }
});
test('reads the same days as the Python version', async () => {
  for (const [id, date, h, low, hot, warm] of cases.days) { const year = +date.slice(0, 4), d = readDate(date) - mayFirst(year), s = (await heat.days(id))(year), f = marksOf(s.marks, 'summer'); assert.deepEqual([s.heat[d], s.low[d], !!(f[d] & HOT[5]), !!(f[d] & NIGHT[5])], [h, low, hot, warm], `${id} ${date}`); }
});
// The numbers of a summer come from exact values, and the days are kept in half degrees. Both have to tell the same.
test('the summers agree with the days', async () => {
  const s = await heat.state('50'), all = new Map(), layer = async (m, o) => { const k = fileOf(m, o); if (!all.has(k)) all.set(k, await heat.layer('50', k)); return all.get(k); };
  for (const id of s.ids.filter(i => /^500(09|13)/.test(i))) {
    const i = s.find(id), days = await heat.days(id);
    for (let y = book.first; y <= book.last; y++) {
      const d = days(y), june = Array.from(d.heat).slice(31, 123); assert.ok(Math.abs(june.reduce((a, b) => a + b, 0) / 92 - (await layer('mean', {})).at(i, y)) < .12, `${id} ${y}`); assert.ok(Math.abs(Math.max(...d.heat) - (await layer('highest', {})).at(i, y)) <= .75);
      for (const rule of ['fixed', 'summer']) for (const level of [5, 10]) {
        const f = marksOf(d.marks, rule), count = b => f.reduce((a, x) => a + (x & b ? 1 : 0), 0), o = { rule, level }, limit = (await layer('limit', o)).at(i, y);
        if (rule === 'fixed') { assert.equal(count(HOT[level]), (await layer('hot', o)).at(i, y)); assert.equal(count(NIGHT[level]), (await layer('night', o)).at(i, y)); } else { assert.ok(Math.abs(count(HOT[level]) - (level === 5 ? 5 : 10)) <= 2, `${id} ${y}: ${count(HOT[level])} hot days`); assert.ok(f.slice(0, 31).every(x => !x) && f.slice(123).every(x => !x)); }
        for (let k = 0; k < SUMMER; k++) { if (f[k] & HOT[level]) assert.ok(d.heat[k] > limit - .31); else if (rule === 'fixed' || (k >= 31 && k < 123)) assert.ok(d.heat[k] < limit + .41, `${id} ${y} ${k}`); }
        for (const shortest of [2, 3]) { const runs = waves(f, HOT[level], shortest), p = { ...o, shortest }; assert.equal(runs.length, (await layer('waves', p)).at(i, y)); assert.equal(runs.reduce((a, [p, q]) => a + q - p + 1, 0), (await layer('days', p)).at(i, y)); if (shortest === 2) assert.equal(Math.max(0, ...runs.map(([p, q]) => q - p + 1)), (await layer('longest', p)).at(i, y)); }
      }
    }
  }
});
test('counts only the days that belong to the period', () => {
  const marks = new Uint8Array(SUMMER); marks.set([1, 1, 1], 10); marks[30] = 1; marks.set([16, 16], 60); const day = { heat: new Float32Array(SUMMER).fill(85), low: new Float32Array(SUMMER).fill(60), marks }; day.heat[11] = 101; const summer = () => day, may = mayFirst(2012);
  const a = exposure(summer, may + 11, may + 40); assert.deepEqual([a.days, a.summerDays, a.hotDays, a.waves, a.waveDays, a.longest, a.over90, a.over100, a.max], [30, 30, 3, 1, 2, 2, 1, 1, 101]);
  const b = exposure(summer, may + 11, may + 70, { rule: 'summer' }); assert.deepEqual([b.hotDays, b.waves, b.waveDays], [2, 1, 2]); const c = exposure(summer, may - 20, may - 5); assert.deepEqual([c.days, c.summerDays, c.hotDays], [16, 0, 0]); assert.ok(Number.isNaN(c.mean)); assert.equal(dateText(may), '2012-05-01');
});
test('a list without people or outside the lower 48 states says why', async () => {
  const rows = [{ code: '50009950100', day: readDate('2011-07-04') }, { code: '02020000101', day: readDate('2011-07-04') }, { code: '50009999999', day: readDate('2011-07-04') }, { code: '50009950100', day: readDate('1979-07-04') }]; await addHeat({ rows, way: '2020', rule: 'fixed', level: 5, shortest: 2, heat, toTracts }); assert.deepEqual(rows.map(r => r.note ?? ''), [rows[0].note ?? '', 'place', 'code', 'range']);
});
test('the sentences fit the numbers', () => {
  const spans = [[1980, 1999], [2006, 2025]], name = 'census tract 3102';
  assert.equal(say.answer(name, 'days', 'fixed', { then: 1.6, now: 6.5, spans }), 'In an average summer from 2006 to 2025, census tract 3102 had <b>7 days</b> in a heat wave. From 1980 to 1999 it had <b>2</b>.');
  assert.equal(say.answer(name, 'hot', 'fixed', { then: 0, now: .3, spans }), 'In an average summer from 2006 to 2025, census tract 3102 had <b>less than one hot day</b>. From 1980 to 1999 it had <b>none</b>.');
  assert.equal(say.answer(name, 'highest', 'fixed', { then: 97.2, now: 97.4, spans }), 'In an average summer from 2006 to 2025, the heat index in census tract 3102 peaked at <b>97 °F</b>, the same as from 1980 to 1999.');
  assert.match(say.answer(name, 'mean', 'fixed', { then: 84.2, now: 86.1, spans }), /^On an average day from June to August, 2006 to 2025, .* <b>86\.1 °F<\/b>\. From 1980 to 1999 it peaked at <b>84\.2 °F<\/b>\.$/);
  assert.match(say.answer(name, 'limit', 'fixed', { then: 109.2, now: 109.2, spans }), /goes over <b>109 °F<\/b>\. This limit is the same in every year\.$/);
  for (const rule of ['fixed', 'summer']) for (const m of say.ORDER[rule]) { const t = [say.answer(name, m, rule, { then: 3, now: 5, spans }), say.records(m, rule, [1, 5, 2], 1980, 1982), say.mapText('Harris County, TX', m, rule, 2011, [{ value: 1, people: 10 }, { value: 4, people: 30 }]), say.tractText('3102', m, 2), say.tractText('3102', m, null)].join(' '); assert.ok(!/undefined|NaN|null/.test(t), `${rule} ${m}: ${t}`); }
  for (const way of ['2000', '2010', '2020', 'zip']) for (const rule of ['fixed', 'summer']) { const t = say.methods({ way, rule, level: 5, shortest: 2, before: 6, periods: way === '2010', first: 1980, last: 2025, base: [1991, 2020] }); assert.ok(!/undefined|NaN/.test(t)); assert.match(t, rule === 'fixed' ? /1991 to 2020/ : /the same year/); }
});
test('the page has every part that the script asks for', async () => {
  const [page, script] = await Promise.all([read('../index.qmd'), read('../page.js')]), ids = new Set([...page.matchAll(/ id="([^"]+)"/g)].map(m => m[1])); for (const [, id] of script.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.has(id), id);
  for (const l of page.matchAll(/releases\/download\/heat-tracts\/([\w-]+)\.zip/g)) assert.match(l[1], /^heat-tracts-(by-summer|daily-\d{4})$/); assert.ok(dictionary.every(d => d.column && d.meaning && d.unit));
});
