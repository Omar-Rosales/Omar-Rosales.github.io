// Points in time that are not whole years: quarters, months, weeks, days, periods of several years and plain numbers.
// Run with: node --test trend-charts/tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clock, dateOf, dayOf, moment, monthOf, readColumn, time, useTime, weekOf, weeksIn, weekStart } from '../time.js';
import { readFiles, toNumber } from '../read.js';
import { rateAt, trend } from '../trends.js';
import { draw } from '../figure.js';
import { pythonCode } from '../more.js';
import { LANGUAGES, speak, stepName, t } from '../words.js';

const saved = JSON.parse(fs.readFileSync(new URL('times.json', import.meta.url)));
const near = (a, b, what, loose = 1e-7) => assert.ok(Number.isNaN(a) && (b === null || Number.isNaN(b)) || Math.abs(a - b) <= loose * Math.max(1, Math.abs(b)) + 1e-10, `${what}: ${a} is not ${b}`);
const rows = (head, n, make) => [head.join('\t'), ...Array.from({ length: n }, (_, i) => make(i).join('\t'))].join('\n');
const pad = v => String(v).padStart(2, '0'), read = (text, options) => readFiles([{ name: '', text }], null, options);
const english = (name, body) => test(name, async () => { speak('en'); useTime(); try { await body(); } finally { speak('en'); useTime(); } });

// What the page makes of a column: the count of each cell in steps, and the clock that turns it into a number and into words
function column(c) {
  const o = c.options, found = readColumn(c.values.map(String), { dayFirst: !!o.day_first, number: toNumber });
  const spec = found ? { unit: found.unit, calendar: found.calendar, weeks: found.weeks } : { unit: o.step || 'year', calendar: false };
  const made = clock({ ...spec, per: o.per || 'step', shift: o.shift || 0 }), n = found ? found.n : c.values.map(Number);
  return { made, spec, n, x: n.map(v => Number.isNaN(v) ? NaN : made.x(v)) };
}

english('every way of writing a point in time gives the very same number as the Python version', () => {
  assert.ok(saved.length >= 35);
  for (const c of saved) {
    const { made, spec, x } = column(c), what = `${JSON.stringify(c.values.slice(0, 3))} with ${JSON.stringify(c.options)}`;
    // The Python code that the page writes names points and lets to_time count them, so the numbers have to be the same to the last digit
    assert.deepEqual(x.map(String), c.exact.map(v => String(Number(v))), what);
    assert.equal(made.dated ? made.unit : made.unit === 'year' ? 'year' : 'other', c.attrs.step, what); assert.equal(made.dated, c.attrs.dated, what);
    if (made.unit === 'week' && made.dated) assert.equal(spec.weeks, c.attrs.weeks, what);
    if (!c.names) continue;
    assert.deepEqual(x.map(v => Number.isNaN(v) ? null : made.name(v)), c.names, what);
    assert.deepEqual(x.map(v => Number.isNaN(v) ? null : made.name(v, true)), c.long, what);
    speak('es'); try { assert.deepEqual(x.map(v => Number.isNaN(v) ? null : made.name(v, true)), c.spanish, what); } finally { speak('en'); }
    // The name that goes into the Python code reads back to the same number
    for (const v of x.filter(Number.isFinite)) if (made.dated) { const [[a, b]] = made.periods(made.code(v)); assert.ok(made.within([[a, b]], v), `${what}: ${made.code(v)}`); if (made.unit !== 'week' || spec.weeks === 'date') assert.equal(a, v, `${what}: ${made.code(v)}`); }
  }
});

english('trends through quarters, months, weeks and days are the ones of the Python version', async () => {
  const fits = saved.filter(c => c.fit); assert.ok(fits.length >= 10);
  for (const c of fits) {
    const { made, x } = column(c), f = c.fit, what = `${JSON.stringify(c.values.slice(0, 2))} with ${JSON.stringify(c.options)} and ${JSON.stringify({ ...f, rates: 0, errors: 0 })}`;
    // The settings name points as a person would type them, and the clock finds their numbers
    const years = x.filter(Number.isFinite), out = made.periods((f.leave_out || []).join(', ')), use = years.map((v, i) => i).filter(i => !made.within(out, years[i])), last = years.at(-1);
    const ranges = [...(f.recent === undefined ? [] : [f.recent].flat()).map(n => [last - (n - 1) * made.size, last]).filter(([a]) => a > years[use[0]] + 1e-6 * made.size), ...(f.periods || []).map(p => made.snap(made.periods(p.join(' to '))[0], use.map(i => years[i])))];
    if (f.spacing !== undefined) near(made.size, f.spacing, `${what}, spacing`, 1e-12);
    const r = await trend({ years: use.map(i => years[i]), rates: use.map(i => f.rates[i]), errors: f.errors && use.map(i => f.errors[i]) },
      { choose: f.choose ?? 'wbic', most: f.most, ranges, ...f.phi ? { phi: f.phi, spacing: made.size } : {}, ...f.jump ? { jump: made.periods(f.jump)[0][0] } : {}, ...f.finer ? { finer: f.finer } : {}, ...f.intervals ? { intervals: f.intervals } : {}, ...f.resamples ? { resamples: f.resamples } : {}, ...f.draws ? { draws: f.draws } : {} });
    const same = (list, want, name) => { assert.equal(list.length, want.length, `${what}, ${name}`); list.forEach((row, j) => row.forEach((v, m) => near(v, want[j][m], `${what}, ${name} ${j}`))); };
    assert.equal(r.k, c.answer.chosen, what);
    same(r.segments.map(g => [g.from, g.to, g.apc, g.low, g.high, g.p]), c.answer.segments, 'segment');
    same([r.overall, ...r.ranges ?? []].map(a => [a.from, a.to, a.aapc, a.low, a.high, a.p]), c.answer.averages, 'average');
    same((r.places ?? []).map(p => [p.at, p.low, p.high]), c.answer.places, 'joinpoint');
    same([years.map(v => rateAt(r.segments, v, r.jump))], [c.answer.trend], 'trend');
    if (c.answer.jump) same([[r.jump.at, r.jump.ratio, r.jump.low, r.jump.high, r.jump.p, r.jump.valueSe, r.jump.se, r.jump.ratioLow, r.jump.ratioHigh, r.jump.ratioP]], [c.answer.jump], 'jump');
  }
});

english('counting in years changes the size of a change and nothing else', async () => {
  const text = rows(['Month', 'Rate', 'SE'], 48, i => [`${2015 + Math.floor(i / 12)}-${pad(i % 12 + 1)}`, (50 * Math.exp(-.01 * Math.min(i, 25) + .015 * Math.max(0, i - 25)) * (1 + .01 * Math.sin(i * 7))).toFixed(4), .5]);
  const fit = async (options, how = {}) => { const g = read(text, options).groups[0], c = time(); return { c, r: await trend({ years: g.points.map(p => p.year), rates: g.points.map(p => p.rate), errors: g.points.map(p => p.se) }, { most: 3, ...how, ...how.phi ? { spacing: c.size } : {} }) }; };
  const month = await fit({}), year = await fit({ pace: 'year' }), shifted = await fit({ pace: 'year', shift: .5 });
  // Errors that carry over from one month to the next do so by the month, however time is counted
  const carried = await fit({}, { phi: .4 }), carriedYear = await fit({ pace: 'year' }, { phi: .4 }); assert.equal(carriedYear.r.k, carried.r.k); carried.r.segments.forEach((q, i) => { near(carriedYear.r.segments[i].slope, 12 * q.slope, 'slope with carried errors', 1e-9); near(carriedYear.r.segments[i].p, q.p, 'p with carried errors', 1e-9); }); assert.ok(Math.abs(carried.r.segments[0].se - month.r.segments[0].se) > 1e-6 * month.r.segments[0].se);
  assert.equal(month.c.pace, 'month'); assert.equal(year.c.pace, 'year'); assert.ok(month.r.k >= 1);
  for (const other of [year, shifted]) {
    assert.equal(other.r.k, month.r.k);
    month.r.segments.forEach((q, i) => {
      const o = other.r.segments[i];
      // The same months, twelve times the slope, and the same test
      assert.equal(other.c.name(o.from), month.c.name(q.from)); assert.equal(other.c.name(o.to), month.c.name(q.to));
      near(o.slope, 12 * q.slope, 'slope', 1e-9); near(o.se, 12 * q.se, 'standard error', 1e-9); near(o.p, q.p, 'p', 1e-9); near(o.apc, 100 * Math.expm1(12 * q.slope), 'percent change', 1e-9);
    });
    month.r.fits.forEach((m, i) => { near(other.r.fits[i].sse, m.sse, 'sse', 1e-9); near(other.r.fits[i].wbic, m.wbic, 'weighted BIC', 1e-9); });
    near(other.r.overall.slope, 12 * month.r.overall.slope, 'average', 1e-9);
  }
});

english('a table can write time in many ways', () => {
  const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const check = (text, options, want) => {
    const r = read(text, options), c = time(), g = r.groups[0];
    assert.equal(c.unit, want.unit, want.first); assert.equal(c.dated, want.dated ?? true, want.first); assert.equal(r.groups.length, want.groups ?? 1, want.first);
    assert.equal(c.name(g.points[0].year), want.first); assert.equal(c.name(g.points.at(-1).year), want.last, want.first); assert.equal(g.points.length, want.n, want.first);
    if (want.note) assert.ok(r.notes.some(n => want.note.test(n)), `${want.first}: ${r.notes.join(' / ')}`);
    return r;
  };
  check(rows(['Month', 'Rate', 'SE'], 30, i => [`${2012 + Math.floor(i / 12)}-${pad(i % 12 + 1)}`, 50 - i * .3, 1]), {}, { unit: 'month', first: 'Jan 2012', last: 'Jun 2014', n: 30, note: /counts time by month, so changes are per month/ });
  check(rows(['Period', 'Rate'], 30, i => [`${months[i % 12]} ${2012 + Math.floor(i / 12)}`, 50 - i * .3]), {}, { unit: 'month', first: 'Jan 2012', last: 'Jun 2014', n: 30, note: /every month counts the same/ });
  check(rows(['Month', 'Rate'], 30, i => [`${2012 + Math.floor(i / 12)}-${pad(i % 12 + 1)}`, 50 - i * .3]), { pace: 'year' }, { unit: 'month', first: 'Jan 2012', last: 'Jun 2014', n: 30, note: /Time is measured in years, so changes are per year/ });
  // A column of months beside the years makes one series, unless the person says that one step is a year
  const both = rows(['Sex', 'Year', 'Month', 'Rate'], 48, i => [i < 24 ? 'Male' : 'Female', 2012 + Math.floor(i % 24 / 12), months[i % 12], 50 - i * .3]);
  check(both, {}, { unit: 'month', groups: 2, first: 'Jan 2012', last: 'Dec 2013', n: 24 });
  check(rows(['Year', 'Month', 'Rate'], 36, i => [2012 + Math.floor(i / 12), i % 12 + 1, 50 - i * .3]), { step: 'year' }, { unit: 'year', dated: false, groups: 12, first: '2012', last: '2014', n: 3 });
  check(rows(['Quarter', 'Rate'], 20, i => [`${2012 + Math.floor(i / 4)} Q${i % 4 + 1}`, 50 - i * .3]), {}, { unit: 'quarter', first: 'Q1 2012', last: 'Q4 2016', n: 20 });
  check(rows(['Year', 'Quarter', 'Rate'], 20, i => [2012 + Math.floor(i / 4), `Q${i % 4 + 1}`, 50 - i * .3]), {}, { unit: 'quarter', first: 'Q1 2012', last: 'Q4 2016', n: 20 });
  check(rows(['Week ending', 'Rate'], 30, i => [new Date(Date.UTC(2023, 0, 7 + 7 * i)).toISOString().slice(0, 10), 50 - i * .3]), {}, { unit: 'week', first: '2023-01-07', last: '2023-07-29', n: 30, note: /changes are per week/ });
  check(rows(['Date', 'Count'], 30, i => { const d = new Date(Date.UTC(2023, 2, 1 + i)); return [`${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`, 50 + i]; }), {}, { unit: 'day', first: '2023-03-01', last: '2023-03-30', n: 30 });
  check(rows(['Date', 'Rate'], 6, i => [`${i + 1}/5/2023`, 50 + i]), {}, { unit: 'month', first: 'Jan 2023', last: 'Jun 2023', n: 6, note: /Dates such as 1\/5\/2023 were read with the month first/ });
  check(rows(['MMWR Year', 'MMWR Week', 'Rate'], 60, i => [2014 + Math.floor(i / 53), i % 53 + 1, 50 + i]), {}, { unit: 'week', first: '2014-W01', last: '2015-W07', n: 60 });
  assert.equal(time().spec.weeks, 'mmwr');
  check(rows(['Survey years', 'Percent', 'SE'], 10, i => [`${1999 + 2 * i}-${2000 + 2 * i}`, 30 + i, 1]), {}, { unit: 'year', dated: false, first: '1999-2000', last: '2017-2018', n: 10, note: /1999-2000 counts as 1999\.5/ });
  check(rows(['Year', 'Rate'], 10, i => [`${2005 + i}-${pad((2006 + i) % 100)}`, 30 + i]), {}, { unit: 'year', dated: false, first: '2005-06', last: '2014-15', n: 10 });
  check(rows(['Date', 'Rate'], 24, i => [`${2012 + Math.floor(i / 12)}-${pad(i % 12 + 1)}-01`, 30 + i]), {}, { unit: 'month', first: 'Jan 2012', last: 'Dec 2013', n: 24 });
  check(rows(['Month', 'Deaths'], 24, i => [`${2012 + Math.floor(i / 12)}${pad(i % 12 + 1)}`, 300 + i]), {}, { unit: 'month', first: 'Jan 2012', last: 'Dec 2013', n: 24 });
  // Plain numbers: months counted from 1, any other number, and a table without titles
  check(rows(['Month', 'Rate'], 24, i => [i + 1, 30 + i]), {}, { unit: 'month', dated: false, first: '1', last: '24', n: 24, note: /per month/ });
  check(rows(['Time', 'Rate'], 24, i => [i * .5, 30 + i]), {}, { unit: 'other', dated: false, first: '0', last: '11.5', n: 24, note: /plain numbers, so changes are per unit/ });
  check(Array.from({ length: 12 }, (_, i) => `${i + 1}\t${30 + i}`).join('\n'), {}, { unit: 'other', dated: false, first: '1', last: '12', n: 12 });
  check(rows(['Time', 'Rate'], 24, i => [i + 1, 30 + i]), { step: 'week' }, { unit: 'week', dated: false, first: '1', last: '24', n: 24, note: /per week/ });
  // The shift of NCI's program moves every point, and years stay years
  check(rows(['Year', 'Rate'], 12, i => [2000 + i, 30 + i]), { shift: .5 }, { unit: 'year', dated: false, first: '2000.5', last: '2011.5', n: 12, note: /stands 0\.5 of a year later/ });
  check(rows(['Year', 'Rate'], 12, i => [2000 + i, 30 + i]), {}, { unit: 'year', dated: false, first: '2000', last: '2011', n: 12 });
  // Codes under a title that says years are still caught, unless the person has said what one step is
  assert.throws(() => read(rows(['Year of diagnosis', 'Rate'], 12, i => [i, 30 + i])), /holds codes such as 0 instead of years/);
  check(rows(['Year of diagnosis', 'Rate'], 12, i => [i, 30 + i]), { step: 'year' }, { unit: 'year', dated: false, first: '0', last: '11', n: 12 });
  // Rows that say no point in time are skipped and counted, and two rows for one month are a mistake
  const totals = read(rows(['Month', 'Rate'], 12, i => [`2012-${pad(i + 1)}`, 30 + i]) + '\nTotal\t400\n2012\t400');
  assert.equal(totals.groups[0].points.length, 12); assert.ok(totals.notes.some(n => /Skipped 1 row without a single month/.test(n)), totals.notes.join(' / '));
  assert.throws(() => read(rows(['Month', 'Rate'], 12, i => [`2012-${pad(i % 11 + 1)}`, 30 + i])), /two rows for 2012-01/);
  // A table that cannot be read leaves the way of counting as it was
  read(rows(['Month', 'Rate'], 12, i => [`2012-${pad(i + 1)}`, 30 + i])); assert.throws(() => read('Dear Omar,\nthis is a letter.')); assert.equal(time().unit, 'month');
});

test('Spanish tables and words', () => {
  speak('es');
  try {
    const meses = 'ene feb mar abr may jun jul ago sep oct nov dic'.split(' ');
    const r = read(rows(['Mes', 'Tasa'], 24, i => [`${meses[i % 12]} ${2012 + Math.floor(i / 12)}`, 50 - i * .3])), c = time();
    assert.equal(c.unit, 'month'); assert.equal(c.name(r.groups[0].points[2].year), 'mar 2012'); assert.equal(c.name(r.groups[0].points[2].year, true), 'marzo de 2012'); assert.equal(c.at('marzo de 2012'), 'en marzo de 2012');
    assert.ok(r.notes.includes('La tabla cuenta el tiempo por mes, así que los cambios son por mes.')); assert.ok(r.notes.includes('No hay errores estándar, así que todos los meses pesan lo mismo.'));
    assert.deepEqual(c.periods('marzo de 2012 a mayo de 2012, T1 2013, 2012-12'), [[24146, 24148], [24156, 24158], [24155, 24155]]);
    // Without a number above 12, a date has the day first in Spanish
    const d = read(rows(['Fecha', 'Casos'], 14, i => [`${pad(i + 1)}/03/2023`, 50 + i])); assert.equal(time().unit, 'day'); assert.equal(time().name(d.groups[0].points[0].year), '2023-03-01'); assert.equal(time().at('2023-03-01'), 'el 2023-03-01');
    read(rows(['Año', 'Semana', 'Casos'], 30, i => [2023, i + 1, 50 + i])); assert.equal(time().unit, 'week'); assert.equal(t.outTitle, 'Semanas que quieres excluir de la tendencia'); assert.equal(t.labels().recent[1], 'Todo y las últimas 5 semanas'); assert.equal(t.labels().jump, 'Primera semana con otra forma de contar');
    assert.equal(t.labels().phiHelp.split('.')[0], 'Para tasas en las que a una semana alta le suele seguir otra semana alta'); assert.equal(t.perYear, 'Cambio porcentual semanal'); assert.deepEqual(t.pace.short, ['WPC', 'AWPC']);
  } finally { speak('en'); useTime(); }
});

english('what a person types names the same points', () => {
  const month = clock({ unit: 'month', calendar: true }), n = (y, m) => y * 12 + m - 1;
  assert.deepEqual(month.periods('2020'), [[n(2020, 1), n(2020, 12)]]);
  assert.deepEqual(month.periods('Mar 2020 to May 2020, 2021-07, Q4 2019; 3/2018'), [[n(2020, 3), n(2020, 5)], [n(2021, 7), n(2021, 7)], [n(2019, 10), n(2019, 12)], [n(2018, 3), n(2018, 3)]]);
  assert.deepEqual(month.periods('2016 to 2017'), [[n(2016, 1), n(2017, 12)]]); assert.deepEqual(month.periods('2016-2017'), [[n(2016, 1), n(2017, 12)]]); assert.deepEqual(month.periods('from March 2016 through June 2016'), [[n(2016, 3), n(2016, 6)]]);
  assert.deepEqual(month.periods('2016-03 - 2016-06'), [[n(2016, 3), n(2016, 6)]]); assert.deepEqual(month.periods('nothing here'), []); assert.deepEqual(month.periods('marzo 2020 abril 2020'), [[n(2020, 3), n(2020, 3)], [n(2020, 4), n(2020, 4)]]);
  const yearly = clock({ unit: 'month', calendar: true, per: 'year' }); assert.deepEqual(yearly.periods('Jul 2017'), [[yearly.x(n(2017, 7)), yearly.x(n(2017, 7))]]); assert.equal(yearly.name(2017.5), 'Jul 2017'); assert.equal(yearly.code(2017.5), '2017-07');
  const quarter = clock({ unit: 'quarter', calendar: true }); assert.deepEqual(quarter.periods('2015, Q2 2016 to Q1 2017, May 2018'), [[8060, 8063], [8065, 8068], [8073, 8073]]); assert.equal(quarter.code(8065), '2016-Q2');
  const week = clock({ unit: 'week', calendar: true, weeks: 'date' }), d = (y, m, day) => dayOf(y, m, day) / 7;
  assert.deepEqual(week.periods('2023-01-07'), [[d(2023, 1, 7), d(2023, 1, 7)]]); assert.deepEqual(week.periods('Feb 2023'), [[d(2023, 2, 1), d(2023, 2, 28)]]); assert.deepEqual(week.periods('2023-W02'), [[d(2023, 1, 9), d(2023, 1, 15)]]);
  assert.ok(week.within(week.periods('Feb 2023'), d(2023, 2, 11))); assert.ok(!week.within(week.periods('Feb 2023'), d(2023, 3, 4)));
  const day = clock({ unit: 'day', calendar: true }); assert.deepEqual(day.periods('3/15/2023 to 3/20/2023'), [[dayOf(2023, 3, 15), dayOf(2023, 3, 20)]]); assert.deepEqual(clock({ unit: 'day', calendar: true, dayFirst: true }).periods('15/3/2023'), [[dayOf(2023, 3, 15), dayOf(2023, 3, 15)]]);
  // Years stay as they were, and a shift moves what is typed along with the points
  const years = clock(); assert.deepEqual(years.periods('2020, 2005-2010 and 1999 to 2001'), [[2020, 2020], [2005, 2010], [1999, 2001]]); assert.deepEqual(years.periods('2010 through 2019'), [[2010, 2019]]);
  const moved = clock({ shift: .5 }); assert.deepEqual(moved.periods('2020'), [[2020.5, 2020.5]]); assert.ok(moved.within(moved.periods('2020'), 2020.5)); assert.equal(moved.name(2020.5), '2020.5');
  const other = clock({ unit: 'other' }); assert.deepEqual(other.periods('3, 7.5 to 9'), [[3, 3], [7.5, 9]]);
});

english('weeks and months of the calendar', () => {
  // CDC's first MMWR week of 2021 began on Sunday, January 3, and its year 2020 had 53 weeks. ISO's first week of 2021 began on Monday, January 4.
  assert.deepEqual(dateOf(weekStart(2021, 1, true)), [2021, 1, 3]); assert.equal(weeksIn(2020, true), 53); assert.deepEqual(dateOf(weekStart(2021, 1, false)), [2021, 1, 4]); assert.equal(weeksIn(2020, false), 53);
  assert.deepEqual([2014, 2015, 2019, 2020, 2025, 2026].map(y => weeksIn(y, true)), [53, 52, 52, 53, 53, 52]); assert.deepEqual([2014, 2015, 2019, 2020, 2025, 2026].map(y => weeksIn(y, false)), [52, 53, 52, 53, 52, 53]);
  assert.deepEqual(weekOf(dayOf(2021, 1, 2), true), [2020, 53]); assert.deepEqual(weekOf(dayOf(2021, 1, 3), false), [2020, 53]); assert.deepEqual(weekOf(dayOf(2024, 12, 30), false), [2025, 1]);
  assert.deepEqual(['Mar', 'marzo', 'SEPT.', 'setiembre', 'dic', 'December', 'ene', 'total', 'ma'].map(monthOf), [3, 3, 9, 9, 12, 12, 1, 0, 0]);
  assert.equal(moment('2023-02-30'), null); assert.equal(moment('Total 2012'), null); assert.equal(moment('2012'), null); assert.deepEqual(moment('Q3 2012'), { unit: 'quarter', n: 8050 });
});

english('the axis says years for a long stretch and months or days for a short one', () => {
  const wide = text => text.length * 7, texts = list => list.map(v => v.text), apart = (list, each) => list.slice(1).every((v, i) => (v.at - list[i].at) * each >= Math.max(wide(v.text), wide(list[i].text)));
  const month = clock({ unit: 'month', calendar: true }), n = (y, m) => y * 12 + m - 1;
  assert.deepEqual(texts(month.ticks(n(2015, 1), n(2019, 12), 500, wide)), ['2015', '2016', '2017', '2018', '2019']);
  assert.deepEqual(texts(month.ticks(n(2015, 3), n(2016, 2), 500, wide)), ['Mar 2015', 'May 2015', 'Jul 2015', 'Sep 2015', 'Nov 2015', 'Jan 2016']);
  assert.deepEqual(texts(month.ticks(n(1990, 1), n(2022, 12), 300, wide)), ['1990', '1995', '2000', '2005', '2010', '2015', '2020']);
  const week = clock({ unit: 'week', calendar: true, weeks: 'date' }), list = week.ticks(dayOf(2023, 1, 7) / 7, dayOf(2023, 7, 29) / 7, 520, wide);
  assert.deepEqual(texts(list), ['Mar 2023', 'May 2023', 'Jul 2023']); assert.equal(list[0].at, dayOf(2023, 3, 1) / 7);
  assert.deepEqual(texts(week.ticks(dayOf(2023, 1, 7) / 7, dayOf(2023, 7, 29) / 7, 900, wide)), ['Feb 2023', 'Mar 2023', 'Apr 2023', 'May 2023', 'Jun 2023', 'Jul 2023']);
  const day = clock({ unit: 'day', calendar: true }); assert.deepEqual(texts(day.ticks(dayOf(2023, 3, 1), dayOf(2023, 3, 30), 520, wide)), ['2023-03-01', '2023-03-08', '2023-03-15', '2023-03-22', '2023-03-29']);
  // Years and other numbers keep their first and last point, with round numbers between them
  assert.deepEqual(texts(clock().ticks(1975, 2022, 500, wide)), ['1975', '1980', '1985', '1990', '1995', '2000', '2005', '2010', '2015', '2022']);
  assert.deepEqual(texts(clock({ unit: 'other' }).ticks(0, 1, 300, wide)), ['0', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '1']);
  assert.deepEqual(texts(clock({ unit: 'other' }).ticks(0, 11.5, 400, wide)), ['0', '2', '4', '6', '8', '10', '11.5']);
  for (const [c, a, b] of [[month, n(2001, 5), n(2003, 2)], [month, n(2001, 5), n(2040, 2)], [week, 2700.3, 2760.3], [week, 2700.3, 3900.3], [day, 19000, 19020], [day, 19000, 23000], [clock({ unit: 'quarter', calendar: true }), 8040, 8052]])
    for (const width of [150, 300, 700]) { const list = c.ticks(a, b, width, wide); assert.ok(list.length >= 1 && apart(list, width / (b - a)), `${c.unit} ${a} to ${b} in ${width}: ${texts(list)}`); assert.ok(list.every(v => v.at >= a - 1e-9 && v.at <= b + 1e-9)); }
});

english('the words follow the step of time in both languages, and say years as the pages do', () => {
  const page = { english: fs.readFileSync(new URL('../index.qmd', import.meta.url), 'utf8'), spanish: fs.readFileSync(new URL('../../graficas-de-tendencias/index.qmd', import.meta.url), 'utf8') };
  const grab = (html, pattern) => pattern.exec(html)?.[1], options = (html, id) => [...new RegExp(`<select id="${id}"[^>]*>(.*?)</select>`, 's').exec(html)[1].matchAll(/<option[^>]*>(.*?)<\/option>/g)].map(m => m[1]);
  for (const [language, html] of Object.entries(page)) {
    speak(language === 'spanish' ? 'es' : 'en'); useTime();
    const L = t.labels();
    // With years, the labels that the page sets are the ones that its HTML already has
    assert.equal(L.least, grab(html, /<label for="f-least">(.*?)<\/label>/)); assert.equal(L.between, grab(html, /<label for="f-between">(.*?)<\/label>/)); assert.equal(L.betweenHelp, grab(html, /id="between-help">(.*?)<\/span>/));
    assert.equal(L.weightsHelp, grab(html, /id="weights-help">(.*?)<\/span>/)); assert.deepEqual(L.recent, options(html, 'f-recent')); assert.equal(L.span, grab(html, /<label for="f-span">(.*?)<\/label>/)); assert.equal(L.spanHelp, grab(html, /id="span-help">(.*?)<\/span>/));
    assert.equal(L.scale, grab(html, /<label for="f-scale">(.*?)<\/label>/)); assert.equal(L.jump, grab(html, /<label for="f-jump">(.*?)<\/label>/)); assert.equal(L.jumpHelp, grab(html, /id="jump-help">(.*?)<\/span>/)); assert.equal(L.phiHelp, grab(html, /id="phi-help">(.*?)<\/span>/));
    assert.equal(L.worthHelp, grab(html, /id="worth-help">(.*?)<\/span>/)); assert.deepEqual(L.finer, options(html, 'f-finer')); assert.equal(L.chooseHelp, grab(html, /id="choose-help"[^>]*>(.*?)<\/span>/)); assert.equal(L.csv, grab(html, /id="yearly">(.*?)<\/button>/));
    assert.equal(t.outTitle, grab(html, /id="out-label">(.*?)<\/label>/)); assert.equal(t.outHelp('2020'), grab(html, /id="out-help">(.*?)<\/span>/));
    // Every step of time has every word, and no sentence is left with a hole
    for (const unit of Object.keys(LANGUAGES.english.units)) for (const [pace, kind] of [[unit, unit === 'week' ? 'weekOf' : unit === 'other' ? 'other' : unit], ['year', unit], [unit, 'count'], [unit, 'week']]) {
      useTime(); t.units[unit]; const said = (() => { const c = clock({ unit, calendar: !['year', 'other'].includes(unit) && kind !== 'count', per: pace === 'year' ? 'year' : 'step', weeks: kind === 'week' ? 'iso' : 'date' }); useTime(c.spec); return c; })();
      const all = [t.perYear, t.perYearBelow, t.slopePerYear, t.slopePerYearBelow, t.leftOut(null), t.noErrors, t.errorGaps(2), t.noYear(3), t.joinpointHid(1), t.joinpointHid(2), t.tooShort(3), t.zero(['A'], true), t.zero(['A', 'B']), t.zero(['A']), t.jumpEdge('A'), t.tipChange('1.0'), t.tipSlope('1.0'), t.outTitle, t.outHelp('A'), t.outTitleJoinpoint,
        t.changed(['A', 'B']), t.changedWithin([['A', 'B', 'C']]), t.jumpOnce('A'), ...t.columns, t.tangled(['X']), t.noSpan('A to B'), t.apartLine('1', '0', '2', '0.04', 95, false), t.pairsNote('4,499', 95, false, .05), t.carries('X', '0.5', 1, 2), t.noCarry, t.codeCounts, t.codeTable('period'), t.short(['X'], false, [1]), t.gone(null, true), t.gone(['A'], false),
        t.caption('Rate', 'A', 'B', true, true, true, true, true, false, 'C'), t.methods(true, 'the rule', [2], 1, 2, ['A to B'], '', { jump: 'C', phi: .3, finer: 1, worth: .5, yearly: pace === 'year', shift: .5, draws: 5001 }), t.methods(['X'], '', [2], 1, 2, ['A to B'], '', { scale: 'linear', draws: 5001 }),
        ...t.heads, ...t.slopes, ...t.yearly, t.yearlyFile, t.didTime(), t.didTimeYearly(), t.didShift(.5), t.otherStep(), t.timeMethod(true, .5), ...Object.values(t.labels()).flat(), said.at('A'), ...Object.values(t.unit), ...Object.values(t.pace).flat()];
      for (const text of all) { assert.equal(typeof text, 'string'); assert.ok(!/undefined|NaN|\[object|\$\{|  /.test(text), `${language}, ${unit} ${pace} ${kind}: ${text}`); }
    }
  }
  speak('en'); useTime(clock({ unit: 'month', calendar: true }).spec);
  assert.equal(t.tooShort(3), 'It needs at least 4 months with a rate, and it has 3.'); assert.equal(t.changed(['March 2012', 'May 2015']), 'The trend changed in March 2012 and May 2015'); assert.deepEqual(t.columns, ['Months', 'Change per month', '95% interval', 'p']);
  assert.deepEqual(t.pace.short, ['MPC', 'AMPC']); assert.match(t.methods(true, 'the rule', [2], 1, 2, ['January 2012 to June 2014'], '', {}), /monthly percent change \(MPC\) in each segment and the average monthly percent change \(AMPC\) over January 2012 to June 2014.* The series had one value per month\./);
  useTime(clock({ unit: 'month', calendar: true, per: 'year' }).spec); assert.deepEqual(t.columns, ['Months', 'Change per year', '95% interval', 'p']); assert.deepEqual(t.pace.short, ['APC', 'AAPC']);
  assert.match(t.methods(true, 'the rule', [2], 1, 2, ['A'], '', { yearly: true }), /annual percent change \(APC\).* The series had one value per month, and time was measured in years\./);
  useTime(clock({ unit: 'day', calendar: true }).spec); assert.equal(t.changed(['2023-03-15']), 'The trend changed on 2023-03-15'); useTime(clock({ unit: 'week', calendar: true }).spec); assert.equal(t.jumpOnce('2023-03-11'), 'Jump in the week of 2023-03-11, only once');
  useTime(clock({ unit: 'other' }).spec); assert.equal(t.changed(['12.5']), 'The trend changed at 12.5'); assert.equal(t.tooShort(3), 'It needs at least 4 observations with a rate, and it has 3.'); assert.equal(t.labels().betweenHelp, 'An observation that lies on a joinpoint is not counted, as in NCI’s program.');
  useTime(); assert.equal(t.changed(['2012']), 'The trend changed in 2012'); assert.deepEqual(t.pace.short, ['APC', 'AAPC']);
});

english('the chart and the Python code speak of months', async () => {
  const r = read(rows(['Sex', 'Month', 'Rate', 'SE'], 96, i => [i < 48 ? 'Male' : 'Female', `${2015 + Math.floor(i % 48 / 12)}-${pad(i % 12 + 1)}`, (50 * Math.exp(-.01 * Math.min(i % 48, 25) + .015 * Math.max(0, i % 48 - 25)) * (1 + .01 * Math.sin(i * 7))).toFixed(4), .5])), c = time();
  const groups = []; for (const g of r.groups) { const f = await trend({ years: g.points.map(p => p.year), rates: g.points.map(p => p.rate), errors: g.points.map(p => p.se) }, { most: 2 }); groups.push({ name: g.name, points: g.points, segments: f.segments }); }
  const measure = (text, size) => String(text).length * size * .52;
  for (const layout of ['one', 'many']) {
    const svg = draw(groups, { title: '', unit: 'Rate', source: '', layout, axis: 'auto', colors: 'color', focus: null, timeline: true }, { width: 640, text: 13, pad: 8, scale: 3, dpi: 288 }, measure).svg, texts = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
    assert.ok(texts.includes('Feb 2017'), texts.join(' | ')); assert.ok(texts.includes(layout === 'one' ? 'Percent change per month' : 'The numbers under each chart are the percent change per month.'), texts.join(' | '));
    if (layout === 'one') for (const y of ['2015', '2016', '2017', '2018']) assert.ok(texts.includes(y), y); else { assert.ok(texts.includes('Jan 2015')); assert.ok(texts.includes('Dec 2018')); }
  }
  const all = { scale: 'log', choose: 'wbic', ends: 2, between: 2, recent: [], periods: [], alpha: .05, draws: 4499, resamples: 5001, level: .95, pairAlpha: .05, pairDraws: 4499, intervals: 'parametric', finer: 0 }, first = r.groups[0].points[0].year;
  const code = pythonCode({ ...all, time: c, first, out: [c.x(2018 * 12 + 2), c.x(2018 * 12 + 3)], jump: c.x(2017 * 12 + 6), periods: [[c.x(2016 * 12), c.x(2017 * 12 + 11)]], recent: [12] }, 2);
  assert.match(code, /from trend_charts import compare_averages, compare_groups, fit_trends, to_time/); assert.match(code, /when = lambda \*names: list\(to_time\(names, step="month"\)\) {4}# Jan 2015 becomes 24180/); assert.match(code, /rates\["time"\] = when\(\*rates\["period"\]\)/);
  assert.match(code, /year="time", leave_out=when\("2018-03", "2018-04"\)/); assert.match(code, /jump=when\("2017-07"\)\[0\]/); assert.match(code, /periods=\[when\("2016-01", "2017-12"\)\]/); assert.match(code, /recent=12/); assert.doesNotMatch(code, /spacing/);
  const yearly = useTime({ ...c.spec, per: 'year', shift: .5 }), perYear = pythonCode({ ...all, time: yearly, first: yearly.x(2015 * 12), out: [], recent: [12] }, 1);
  assert.match(perYear, /to_time\(names, step="month", per="year", shift=0\.5\)/); assert.match(perYear, /recent=12, spacing=0\.08333333333333333\)/); assert.match(pythonCode({ ...all, time: yearly, first: yearly.x(2015 * 12), out: [], phi: .3 }, 1), /phi=0\.3, spacing=0\.08333333333333333\)/);
  // Plain years keep the code that they always had
  useTime(); const plain = pythonCode({ ...all, time: time(), first: 2000, out: [2020], jump: 1999, periods: [[2010, 2019]] }, 1);
  assert.match(plain, /rates = pd\.read_csv\("rates\.csv"\) {4}# one row for each group and year, with the columns group, year, rate and se\ntrends = fit_trends\(rates, leave_out=\[2020\], periods=\[\(2010, 2019\)\], jump=1999\)/);
});

english('plain numbers can carry a name of your own for one step', () => {
  useTime({ unit: 'other' });
  try {
    assert.equal(stepName(' Decade '), 'decade'); assert.deepEqual(t.pace.short, ['DPC', 'ADPC']); assert.equal(t.pace.name, 'percent change per decade'); assert.equal(t.unit.many, 'decades');
    assert.equal(t.columns[0], 'Decades'); assert.match(t.columns[1], /per decade/); assert.match(t.caption('Rate', '1', '9', true, true, false, false, false, false), /percent change per decade/);
    stepName('wave of the survey, waves of the survey'); assert.equal(t.unit.many, 'waves of the survey'); assert.deepEqual(t.pace.short, ['WPC', 'AWPC']);
    stepName('century'); assert.equal(t.unit.many, 'centuries'); stepName('epoch'); assert.equal(t.unit.many, 'epoches'); stepName('epoch, epochs'); assert.equal(t.unit.many, 'epochs');
    assert.equal(stepName('<b>era</b>'), 'bera', 'nothing but letters, digits, spaces and hyphens stays');
    speak('es'); stepName('década'); assert.equal(t.unit.many, 'décadas'); assert.equal(t.unit.the, 'las décadas'); assert.equal(t.pace.name, 'cambio porcentual por década'); assert.deepEqual(t.pace.short, ['DPC', 'ADPC']);
    stepName('generación'); assert.equal(t.unit.many, 'generaciones'); assert.equal(t.unit.a, 'una generación'); stepName('lustro'); assert.equal(t.unit.the, 'los lustros'); stepName('vez'); assert.equal(t.unit.many, 'veces');
    // Without a word, a step is an observation again, and no other unit is touched
    assert.equal(stepName(''), ''); assert.equal(t.unit.many, 'observaciones'); speak('en'); assert.equal(t.unit.many, 'observations'); assert.deepEqual(t.pace.short, ['PC', 'Average PC']);
    stepName('decade'); useTime(); assert.deepEqual(t.pace.short, ['APC', 'AAPC']); assert.equal(t.unit.many, 'years');
  } finally { stepName(''); }
});

english('a rising column under an unknown title is taken as the time, and the page says so', () => {
  const rows = g => Array.from({ length: 8 }, (_, i) => `${g}\t${i + 1}\t${(20 + i * (g === 'A' ? 1 : 2)).toFixed(1)}`).join('\n'), body = rows('A') + '\n' + rows('B');
  for (const title of ['wave', 'decade', 'visit', '']) {
    const r = read((title ? `group\t${title}\trate\n` : '') + body); assert.equal(r.time.unit, 'other'); assert.deepEqual(r.groups.map(g => g.points.length), [8, 8]); assert.deepEqual(r.groups[1].points.slice(0, 3).map(p => [p.year, p.rate]), [[1, 20], [2, 22], [3, 24]]);
    assert.equal(r.notes.includes(t.tookTime(title)), !!title, `the note for the title ${title}`);
  }
  // Counts, populations, ages and columns that do not rise within each group are not time
  for (const title of ['cases', 'population', 'age']) assert.throws(() => read(`group\t${title}\trate\n` + body), /no column with years/);
  assert.throws(() => read('group\twave\trate\n' + body.split('\n').reverse().join('\n')), /no column with years/);
  // A step that the person chose names such numbers
  assert.equal(read('group\twave\trate\n' + body, { step: 'month' }).time.unit, 'month');
});
