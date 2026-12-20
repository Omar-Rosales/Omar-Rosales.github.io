// Adds the heat of a census tract to every row of a list, for a period or for the days before a date. Nothing here needs the network
// except for the files of the tracts in the list. heat_by_tract.py does the same in Python.
import { HOT, NIGHT, waves } from '../exposure.js';
import { DAY, marksOf, mayFirst, SUMMER } from './data.js';

export const COLUMNS = [
  ['tract_2020', 'Code of the census tract of 2020 that the numbers are for'], ['days', 'Days in the period'], ['summer_days', 'Days of the period from May to September, the only ones with numbers'], ['heat_index_mean', 'Average of the daily highest heat index, in °F'], ['heat_index_max', 'Highest heat index, in °F'],
  ['night_low_mean', 'Average of the lowest temperature of the day, in °F'], ['hot_days', 'Hot days'], ['hot_nights', 'Hot nights'], ['heat_waves', 'Heat waves with at least one day in the period'], ['heat_wave_days', 'Days of the period that were in a heat wave'], ['longest_heat_wave', 'Most heat wave days in a row within the period'],
  ['days_90', 'Days with a heat index of 90 °F or more'], ['days_100', 'Days with a heat index of 100 °F or more'], ['heat_note', 'Why a row has no numbers'],
];
const yearOf = n => new Date(n * DAY).getUTCFullYear();
export const dateText = n => new Date(n * DAY).toISOString().slice(0, 10);

// summer(year) gives { heat, low, marks } of one tract. from and to are days counted from 1970.
export function exposure(summer, from, to, { rule = 'fixed', level = 5, shortest = 2 } = {}) {
  const r = { days: to - from + 1, summerDays: 0, mean: NaN, max: NaN, low: NaN, hotDays: 0, hotNights: 0, waves: 0, waveDays: 0, longest: 0, over90: 0, over100: 0 }; let heat = 0, low = 0, max = -Infinity;
  for (let y = yearOf(from); y <= yearOf(to); y++) {
    const start = mayFirst(y), a = Math.max(0, from - start), b = Math.min(SUMMER - 1, to - start); if (a > b) continue; const s = summer(y), flags = marksOf(s.marks, rule);
    for (let d = a; d <= b; d++) { const h = s.heat[d]; r.summerDays++; heat += h; low += s.low[d]; if (h > max) max = h; if (h >= 90) r.over90++; if (h >= 100) r.over100++; if (flags[d] & HOT[level]) r.hotDays++; if (flags[d] & NIGHT[level]) r.hotNights++; }
    // A heat wave counts when any of its days falls in the period, and only those days are added up
    for (const [p, q] of waves(flags, HOT[level], shortest)) { const n = Math.min(q, b) - Math.max(p, a) + 1; if (n > 0) { r.waves++; r.waveDays += n; r.longest = Math.max(r.longest, n); } }
  }
  if (r.summerDays) Object.assign(r, { mean: heat / r.summerDays, low: low / r.summerDays, max }); return r;
}
const tenth = v => Number.isNaN(v) ? '' : String(Math.round(v * 10) / 10);
export const cells = (id, r) => [id, r.days, r.summerDays, tenth(r.mean), tenth(r.max), tenth(r.low), r.hotDays, r.hotNights, r.waves, r.waveDays, r.longest, r.over90, r.over100, ''].map(String);

// rows: [{ code, day, to, note }] from the list reader. Without `to`, the period is the day and the `before` days before it.
export async function addHeat({ rows, way, rule, level, shortest, before = 0, heat, toTracts, tell = () => {} }) {
  const { first, last } = heat.book, begin = Date.UTC(first, 0, 1) / DAY, end = Date.UTC(last, 11, 31) / DAY, tracts = await toTracts(rows, way), files = new Map();
  for (const st of new Set(tracts.filter(Boolean).map(id => id.slice(0, 2)))) if (heat.book.states.includes(st)) await heat.state(st);
  for (const [i, r] of rows.entries()) {
    if (r.note) continue; const id = tracts[i]; if (!id) { r.note = 'code'; continue; } if (!heat.book.states.includes(id.slice(0, 2))) { r.note = 'place'; continue; }
    Object.assign(r, r.to === undefined ? { from: r.day - before, to: r.day } : { from: r.day }); if (r.to < r.from) { r.note = 'order'; continue; } if (r.from < begin || r.to > end) { r.note = 'range'; continue; } if (r.to - r.from > 1830) { r.note = 'long'; continue; }
    const name = (await heat.state(id.slice(0, 2))).file(id); if (!name) { r.note = 'code'; continue; } r.id = id; (files.get(name) ?? files.set(name, []).get(name)).push(r);
  }
  let done = 0; const jobs = [...files], work = async () => { for (let job; (job = jobs.pop());) {
    const [name, list] = job, f = await heat.open(name);          // a long list needs many files, so they are not kept
    for (const r of list) { r.heat = exposure(y => f.summer(r.id.slice(5), y - first), r.from, r.to, { rule, level, shortest }); r.cells = cells(r.id, r.heat); }
    tell(`Reading file ${++done} of ${files.size}`);
  } };
  await Promise.all(Array.from({ length: 6 }, work));
}
