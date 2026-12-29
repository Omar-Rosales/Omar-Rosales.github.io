// Adds cold to a list of places and dates. The rows stay in the browser. It only asks for the files of the states and winters in the list.
import { periods, problems, spanText } from '../heat-waves/add.js';
import { exposure, winterEnd, winterOf, winterStart } from './exposure.js';

export { periods, problems, spanText };
export const COLUMNS = [
  ['county_fips', 'Code of the county'], ['county_name', 'Name of the county'], ['days', 'Days in the period'], ['winter_days', 'Days of the period from November to March, which are the ones that the next columns count'],
  ['temp_mean', 'Average of the daily mean temperature, in °F'], ['low_mean', 'Average of the lowest temperature of the day, in °F'], ['low_min', 'Lowest temperature in the period, in °F'],
  ['cold_days', 'Cold days'], ['cold_nights', 'Cold nights'], ['cold_waves', 'Cold waves with at least one day in the period'], ['cold_wave_days', 'Days of the period that were in a cold wave'], ['longest_cold_wave', 'Most cold wave days in a row within the period'],
  ['nights_32', 'Nights at 32 °F or colder'], ['days_32', 'Days that stayed at 32 °F or colder'], ['nights_0', 'Nights at 0 °F or colder'], ['cold_note', 'Why a row has no numbers, or what to know about them'],
];
export const NOTES = { place: 'county not found', date: 'date not found', order: 'ends before it starts', range: 'outside the years with data', long: 'longer than five years' };
export const NO_WINTER = 'no days from November to March';

// The winters that a period touches
export const wintersOf = (from, to) => { const out = []; for (let w = winterOf(from); w <= winterOf(to); w++) if (winterStart(w) <= to && winterEnd(w) >= from) out.push(w); return out; };

// Works through the list one state at a time, so that a long list does not fill the memory. load(state, winter) gives a function that takes the place of a county in its state and gives its days.
export async function addCold(rows, counties, load, options, progress = () => {}) {
  const states = new Map(); let files = 0, done = 0;
  rows.forEach((r, i) => { if (r.note) return; const s = counties[r.county].state, g = states.get(s) ?? states.set(s, { rows: [], winters: new Set() }).get(s); g.rows.push(i); for (const w of wintersOf(r.from, r.to)) g.winters.add(w); });
  for (const g of states.values()) files += g.winters.size;
  progress(0, files);
  for (const [state, g] of states) {
    const open = new Map(), list = [...g.winters];
    await Promise.all(Array.from({ length: Math.min(8, list.length) }, async () => { while (list.length) { const w = list.pop(); open.set(w, await load(state, w)); progress(++done, files); } }));
    const kept = new Map(), one = c => w => { const key = c * 10000 + w; if (!kept.has(key)) { if (kept.size > 400) kept.clear(); kept.set(key, open.get(w)?.(c)); } return kept.get(key); };
    for (const i of g.rows) { const cold = exposure(one(rows[i].county), rows[i].from, rows[i].to, options); if (cold.known === cold.winterDays) rows[i].cold = cold; else rows[i].note = 'range'; }
  }
  return rows;
}

const tenth = v => Number.isNaN(v) ? '' : String(Math.round(v * 10) / 10);
export function cells(r, counties) {
  const c = r.county === undefined ? null : counties[r.county], h = r.cold, name = c ? [c.fips, `${c.name}, ${c.state}`] : ['', ''];
  if (!h) return [...name, ...Array(COLUMNS.length - 3).fill(''), NOTES[r.note] ?? ''];
  return [...name, h.days, h.winterDays, tenth(h.mean), tenth(h.meanLow), tenth(h.lowest), h.coldDays, h.coldNights, h.waves, h.waveDays, h.longest, h.frost, h.ice, h.zero, h.winterDays ? '' : NO_WINTER].map(String);
}
// The list as it came, with the new columns at the end. A title that is already taken gets a number.
export function result(titles, body, rows, counties) {
  const taken = new Set(titles.map(t => t.toLowerCase())), names = COLUMNS.map(([n]) => { let name = n, k = 2; while (taken.has(name)) name = `${n}_${k++}`; return name; });
  return [[...titles, ...names], ...body.map((b, i) => [...titles.map((_, k) => b[k] ?? ''), ...cells(rows[i], counties)])];
}
