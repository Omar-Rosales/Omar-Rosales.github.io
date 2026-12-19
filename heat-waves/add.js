// Adds heat to a list of places and dates. The rows stay in the browser. It only asks for the heat files of the states and years in the list.
import { exposure, yearOf } from './exposure.js';
import { dateText, placeOf, readDate } from './list.js';

export const COLUMNS = [
  ['county_fips', 'Code of the county'], ['county_name', 'Name of the county'], ['days', 'Days in the period'], ['heat_index_mean', 'Average of the daily highest heat index, in °F'], ['heat_index_max', 'Highest heat index, in °F'],
  ['night_low_mean', 'Average of the lowest temperature of the day, in °F'], ['hot_days', 'Hot days, May to September'], ['hot_nights', 'Hot nights, May to September'], ['heat_waves', 'Heat waves with at least one day in the period'],
  ['heat_wave_days', 'Days of the period that were in a heat wave'], ['longest_heat_wave', 'Most heat wave days in a row within the period'], ['days_90', 'Days with a heat index of 90 °F or more'], ['days_100', 'Days with a heat index of 100 °F or more'], ['heat_note', 'Why a row has no numbers'],
];
export const NOTES = { place: 'county not found', date: 'date not found', order: 'ends before it starts', range: 'outside the years with data', long: 'longer than five years' };

// Turns each row into a county and a first and last day. With one date, the period is that day and the days before it.
export function periods(body, find, { place, start, end, dayFirst, before = 0 }, { first, last }) {
  return body.map(row => {
    const c = placeOf(find, place, row), a = readDate(row[start] ?? '', dayFirst), b = end === undefined ? a : readDate(row[end] ?? '', dayFirst), from = end === undefined ? a - before : a;
    if (c === undefined) return { note: 'place' };
    if (Number.isNaN(a) || Number.isNaN(b)) return { county: c, note: 'date' };
    if (b < from) return { county: c, note: 'order' };
    if (from < first || b > last) return { county: c, from, to: b, note: 'range' };
    return b - from > 1830 ? { county: c, from, to: b, note: 'long' } : { county: c, from, to: b };
  });
}

// Works through the list one state at a time, so that a long list does not fill the memory. load(state, year) gives a function that takes the place of a county in the list and gives its days.
export async function addHeat(rows, counties, load, options, progress = () => {}) {
  const states = new Map(); let files = 0, done = 0;
  rows.forEach((r, i) => { if (r.note) return; const s = counties[r.county].state, g = states.get(s) ?? states.set(s, { rows: [], years: new Set() }).get(s); g.rows.push(i); for (let y = yearOf(r.from); y <= yearOf(r.to); y++) g.years.add(y); });
  for (const g of states.values()) files += g.years.size;
  progress(0, files);
  for (const [state, g] of states) {
    const open = new Map(), list = [...g.years];
    await Promise.all(Array.from({ length: Math.min(8, list.length) }, async () => { while (list.length) { const y = list.pop(); open.set(y, await load(state, y)); progress(++done, files); } }));
    const kept = new Map(), one = c => y => { const key = c * 10000 + y; if (!kept.has(key)) { if (kept.size > 400) kept.clear(); kept.set(key, open.get(y)(c)); } return kept.get(key); };
    for (const i of g.rows) { const heat = exposure(one(rows[i].county), rows[i].from, rows[i].to, options); if (heat.days === rows[i].to - rows[i].from + 1) rows[i].heat = heat; else rows[i].note = 'range'; }
  }
  return rows;
}

const tenth = v => String(Math.round(v * 10) / 10);
export function cells(r, counties) {
  const c = r.county === undefined ? null : counties[r.county], h = r.heat, name = c ? [c.fips, `${c.name}, ${c.state}`] : ['', ''];
  if (!h) return [...name, ...Array(COLUMNS.length - 3).fill(''), NOTES[r.note] ?? ''];
  return [...name, h.days, tenth(h.meanHeat), tenth(h.maxHeat), tenth(h.meanLow), h.hotDays, h.hotNights, h.waves, h.waveDays, h.longest, h.over90, h.over100, ''].map(String);
}
// The list as it came, with the new columns at the end. A title that is already taken gets a number.
export function result(titles, body, rows, counties) {
  const taken = new Set(titles.map(t => t.toLowerCase())), names = COLUMNS.map(([n]) => { let name = n, k = 2; while (taken.has(name)) name = `${n}_${k++}`; return name; });
  return [[...titles, ...names], ...body.map((b, i) => [...titles.map((_, k) => b[k] ?? ''), ...cells(rows[i], counties)])];
}
export const problems = rows => { const n = {}; for (const r of rows) if (r.note) n[r.note] = (n[r.note] || 0) + 1; return n; };
export const spanText = r => r.from === undefined ? '' : r.from === r.to ? dateText(r.from) : `${dateText(r.from)} to ${dateText(r.to)}`;
