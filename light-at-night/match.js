// Turns light into ranks, and adds the light of the years before a date to every row. Nothing here needs the network.
// light_at_night.py does the same in Python.
export const COLUMNS = {
  light: [['light', 'Light at night where the average resident of the place lives, averaged over the years. Nanowatts per square centimeter and steradian'], ['light_rank', 'Share of all people in the country who lived in a darker place in the same years, from 0 to 100'], ['light_quintile', 'That rank in fifths, from 1 (darkest) to 5 (brightest)'], ['light_years', 'The years that were averaged'], ['light_years_used', 'How many of them there are data for'], ['light_note', 'Why a row has no numbers']],
  long: [['light_rank', 'Share of all people in the country who lived in a darker place in the same years, from 0 to 100, from the long record'], ['light_quintile', 'That rank in fifths, from 1 (darkest) to 5 (brightest)'], ['light_years', 'The years that were averaged'], ['light_years_used', 'How many of them there are data for'], ['light_note', 'Why a row has no numbers']],
};
// steps: the light below which 0%, 0.5%, 1% ... of all people live. Where many places have the same light, the rank is the middle of them.
export function rank(v, steps) {
  const n = steps.length; let low = 0, high; { let a = 0, b = n; while (a < b) { const m = a + b >> 1; if (steps[m] < v) a = m + 1; else b = m; } low = a; a = low; b = n; while (a < b) { const m = a + b >> 1; if (steps[m] <= v) a = m + 1; else b = m; } high = a; }
  if (high > low) return (low + high - 1) / 2 * 100 / (n - 1); if (low === 0) return 0; if (low === n) return 100;
  return (low - 1 + (v - steps[low - 1]) / (steps[low] - steps[low - 1])) * 100 / (n - 1);
}
export const fifth = r => Math.min(5, Math.floor(r / 20) + 1);
// The years that a window covers: 'same' is the year itself, a number the years before it
export const windowOf = (year, choice) => choice === 'same' ? [year, year] : [year - +choice, year - 1];

// pack: the numbers of the places, i: the place in it. Gives { light, rank, years, used } or null without any year
export function average(pack, i, [from, to], record, steps, first) {
  const l = pack.layers[record], v = [], r = []; for (let y = from; y <= to; y++) { const x = l.at(i, y); if (x === null) continue; v.push(x); r.push(record === 'light' ? rank(x, steps[y - first]) : x); }
  if (!v.length) return null; const mean = a => a.reduce((s, x) => s + x, 0) / a.length; return { light: record === 'light' ? mean(v) : null, rank: mean(r), from, to, used: v.length };
}
const years = r => r.from === r.to ? String(r.from) : `${r.from}-${r.to}`;
export const cells = (r, record) => [...(record === 'light' ? [r.light.toFixed(2)] : []), r.rank.toFixed(1), fifth(r.rank), years(r), r.used, ''];

// rows: [{ code, year, note }] from the list reader, way: what the codes are
export async function addLight({ rows, way, choice, record, book, counts, store, old = c => c, tell = () => {} }) {
  const files = new Map(), nameOf = r => way === 'county' ? 'counties.gz' : way === 'zip' ? 'zips.gz' : `tracts/${way}/${r.code.slice(0, 2)}.gz`; let done = 0;
  for (const r of rows) if (!r.note) { r.code = old(r.code, way); files.set(nameOf(r), null); } files.delete('counties.gz'); const jobs = [...files.keys()];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let k; (k = jobs.pop());) { files.set(k, await store.pack(k).catch(error => { if (error.status === 404) return null; throw error; })); tell(`Reading file ${++done} of ${files.size}`); } })); files.set('counties.gz', counts);
  for (const r of rows) { if (r.note) continue; const p = files.get(nameOf(r)), i = p ? p.find(r.code) : -1; if (i < 0) { r.note = 'code'; continue; } const a = average(p, i, windowOf(r.year, choice), record, book.steps, book.measured[0]); if (!a) { r.note = 'range'; continue; } Object.assign(r, a); r.cells = cells(r, record); }
}
