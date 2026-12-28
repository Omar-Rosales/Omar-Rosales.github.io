// Turns fine particles into ranks, and adds the particles of the years before a date to every row. Nothing here needs the network.
// air_pollution.py does the same in Python.
import { fifth, rank, windowOf } from '../light-at-night/match.js';

export { fifth, rank, windowOf };
export const COLUMNS = [['pm25', 'Fine particles (PM2.5) in the air where the average resident of the place lives, averaged over the years. Micrograms per cubic meter'], ['pm25_rank', 'Share of all people in the country who lived with less PM2.5 in the same years, from 0 to 100'],
  ['pm25_quintile', 'That rank in fifths, from 1 (cleanest) to 5 (most polluted)'], ['pm25_years', 'The years that were averaged'], ['pm25_years_used', 'How many of them there are data for'], ['pm25_note', 'Why a row has no numbers']];

// pack: the numbers of the places, i: the place in it, steps: for every year, the concentration below which 0%, 0.5%, 1% ... of all people live.
// Gives { pm, rank, from, to, used } or null without any year
export function average(pack, i, [from, to], steps, first) {
  const l = pack.layers.pm, v = [], r = []; for (let y = from; y <= to; y++) { const x = l.at(i, y); if (x === null) continue; v.push(x); r.push(rank(x, steps[y - first])); }
  if (!v.length) return null; const mean = a => a.reduce((s, x) => s + x, 0) / a.length; return { pm: mean(v), rank: mean(r), from, to, used: v.length };
}
const years = r => r.from === r.to ? String(r.from) : `${r.from}-${r.to}`;
export const cells = r => [r.pm.toFixed(2), r.rank.toFixed(1), fifth(r.rank), years(r), r.used, ''];

// rows: [{ code, year, note }] from the list reader, way: what the codes are
export async function addParticles({ rows, way, choice, book, counts, store, old = c => c, tell = () => {} }) {
  const files = new Map(), nameOf = r => way === 'county' ? 'counties.gz' : way === 'zip' ? 'zips.gz' : `tracts/${way}/${r.code.slice(0, 2)}.gz`; let done = 0;
  for (const r of rows) if (!r.note) { r.code = old(r.code, way); files.set(nameOf(r), null); } files.delete('counties.gz'); const jobs = [...files.keys()];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let k; (k = jobs.pop());) { files.set(k, await store.pack(k).catch(error => { if (error.status === 404) return null; throw error; })); tell(`Reading file ${++done} of ${files.size}`); } })); files.set('counties.gz', counts);
  for (const r of rows) { if (r.note) continue; const p = files.get(nameOf(r)), i = p ? p.find(r.code) : -1; if (i < 0) { r.note = 'code'; continue; } const a = average(p, i, windowOf(r.year, choice), book.steps, book.first); if (!a) { r.note = 'range'; continue; } Object.assign(r, a); r.cells = cells(r); }
}
