// Finds the closest cancer center for every row of a list. Nothing here needs the network. drive_times.py does the same in Python.
export const COLUMNS = [['drive_minutes', 'Minutes by car to the closest designated cancer center'], ['drive_miles', 'Miles on the road of that drive'], ['closest_center', 'The name of the center'], ['center_place', 'The city and state of the center'], ['centers_of', 'The centers that were designated on December 31 of this year count'], ['drive_note', 'Why a row has no numbers']];
// rule: 'before' for centers that were there by the end of the year before, 'same' for the end of the same year
export const yearOfCenters = (year, rule) => rule === 'same' ? year : year - 1;
export const town = p => `${p.city}, ${p.state}`;

// pack: the numbers of the places, i: the place in it. Gives { minutes, miles, center, as }, or the reason why there is nothing
export function closest(pack, i, year, book) {
  if (!(year >= book.first && year <= book.last)) return 'range'; const { minutes, miles, at } = pack.layers, m = minutes.at(i, year); return m === null ? 'road' : { minutes: m, miles: miles.at(i, year), center: at.at(i, year), as: year };
}
export const cells = (r, places) => { const p = places[r.center]; return [Number.isInteger(r.minutes) ? r.minutes : r.minutes.toFixed(1), r.miles.toFixed(1), p.name, town(p), r.as, '']; };

// rows: [{ code, year, note }] from the list reader, way: what the codes are
export async function addDrive({ rows, way, rule, book, counts, store, old = c => c, tell = () => {} }) {
  const files = new Map(), nameOf = r => way === 'county' ? 'counties.gz' : way === 'zip' ? 'zips.gz' : `tracts/${way}/${r.code.slice(0, 2)}.gz`; let done = 0;
  for (const r of rows) if (!r.note) { r.code = old(r.code, way); files.set(nameOf(r), null); } files.delete('counties.gz'); const jobs = [...files.keys()];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let k; (k = jobs.pop());) { files.set(k, await store.pack(k).catch(error => { if (error.status === 404) return null; throw error; })); tell(`Reading file ${++done} of ${files.size}`); } })); files.set('counties.gz', counts);
  for (const r of rows) { if (r.note) continue; const p = files.get(nameOf(r)), i = p ? p.find(r.code) : -1; if (i < 0) { r.note = 'code'; continue; } const found = closest(p, i, yearOfCenters(r.year, rule), book); if (typeof found === 'string') { r.note = found; continue; } Object.assign(r, found); r.cells = cells(r, book.places); }
}

// What changed for a county over the years: [{ year, came, left, place, people, from, to }], the largest changes first.
// tracts: [{ people, at(year), minutes(year) }]
export function changes(tracts, book) {
  const all = tracts.reduce((a, t) => a + t.people, 0), mean = y => { let s = 0, n = 0; for (const t of tracts) { const m = t.minutes(y); if (m !== null) { s += m * t.people; n += t.people; } } return n ? s / n : null; }, there = (p, y) => p.spans.some(([a, z]) => (a || '0') <= `${y}-12-31` && `${y}-12-31` <= (z || '9')), out = [];
  for (let y = book.first + 1; y <= book.last; y++) {
    const moved = new Map(); for (const t of tracts) { const now = t.at(y), was = t.at(y - 1); if (now === was) continue; for (const [k, came] of [[now, true], [was, false]]) if (k !== null && there(book.places[k], y) === came && there(book.places[k], y - 1) !== came) { const key = `${k} ${came}`; moved.set(key, (moved.get(key) || 0) + t.people); } }
    for (const [key, people] of moved) { const [k, came] = key.split(' '); out.push({ year: y, came: came === 'true', place: +k, share: people / all * 100, from: mean(y - 1), to: mean(y) }); }
  }
  // Only what people would notice
  return out.filter(c => c.share >= 1 && (c.share >= 25 || c.from === null || c.to === null || Math.abs(c.from - c.to) >= 1)).sort((a, b) => b.share * Math.abs((b.from ?? 999) - (b.to ?? 999)) - a.share * Math.abs((a.from ?? 999) - (a.to ?? 999)));
}
