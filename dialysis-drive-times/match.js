// Finds the closest dialysis facility for every row of a list. Nothing here needs the network. dialysis_drive_times.py does the same in Python.
export const COLUMNS = [['drive_minutes', 'Minutes by car to the closest dialysis facility'], ['drive_miles', 'Miles on the road of that drive'], ['closest_facility', 'The name of the facility'], ['facility_ccn', 'Its CMS Certification Number'], ['facility_place', 'The city and state of the facility'], ['facilities_of', 'The facilities that were open on December 31 of this year count'], ['drive_note', 'Why a row has no numbers']];
// rule: 'before' for the facilities that were open at the end of the year before, 'same' for the end of the same year
export const yearOfFacilities = (year, rule) => rule === 'same' ? year : year - 1;
export const town = p => `${p.city}, ${p.state}`;
// The file with the facilities has one list for each column. This gives one object for each facility
export const facilities = lists => lists.ccn.map((ccn, i) => ({ ccn, name: lists.name[i], city: lists.city[i], state: lists.state[i], county: lists.county[i], certified: lists.certified[i], ended: lists.ended[i], from: lists.from[i], to: lists.to[i], lat: lists.lat[i], lon: lists.lon[i] }));

// pack: the numbers of the places, i: the place in it. Gives { minutes, miles, place, as }, or the reason why there is nothing
export function closest(pack, i, year, book) {
  if (!(year >= book.first && year <= book.last)) return 'range'; const { minutes, miles, at } = pack.layers, m = minutes.at(i, year); return m === null ? 'dialysis' : { minutes: m, miles: miles.at(i, year), place: at.at(i, year), as: year };
}
export const cells = (r, places) => { const p = places[r.place]; return [Number.isInteger(r.minutes) ? r.minutes : r.minutes.toFixed(1), r.miles.toFixed(1), p.name, p.ccn, town(p), r.as, '']; };

// rows: [{ code, year, note }] from the list reader, way: what the codes are
export async function addDrive({ rows, way, rule, book, places, counts, store, old = c => c, tell = () => {} }) {
  const files = new Map(), nameOf = r => way === 'county' ? 'counties.gz' : way === 'zip' ? 'zips.gz' : `tracts/${way}/${r.code.slice(0, 2)}.gz`; let done = 0;
  for (const r of rows) if (!r.note) { r.code = old(r.code, way); files.set(nameOf(r), null); } files.delete('counties.gz'); const jobs = [...files.keys()];
  await Promise.all(Array.from({ length: 6 }, async () => { for (let k; (k = jobs.pop());) { files.set(k, await store.pack(k).catch(error => { if (error.status === 404) return null; throw error; })); tell(`Reading file ${++done} of ${files.size}`); } })); files.set('counties.gz', counts);
  for (const r of rows) { if (r.note) continue; const p = files.get(nameOf(r)), i = p ? p.find(r.code) : -1; if (i < 0) { r.note = 'code'; continue; } const found = closest(p, i, yearOfFacilities(r.year, rule), book); if (typeof found === 'string') { r.note = found; continue; } Object.assign(r, found); r.cells = cells(r, places); }
}

// What changed for a county over the years: [{ year, kind, place, share, from, to }], the largest changes first.
// tracts: [{ people, at(year), minutes(year) }]. A facility that moved has a row for each address, so a move is an end and a beginning with the same number.
export function changes(tracts, book, places) {
  const all = tracts.reduce((a, t) => a + t.people, 0), mean = y => { let s = 0, n = 0; for (const t of tracts) { const m = t.minutes(y); if (m !== null) { s += m * t.people; n += t.people; } } return n ? s / n : null; }, out = [];
  const byNumber = new Map(); places.forEach((p, k) => byNumber.set(p.ccn, [...(byNumber.get(p.ccn) ?? []), k]));
  const moved = (k, y, came) => byNumber.get(places[k].ccn).some(j => j !== k && (came ? places[j].to === y - 1 : places[j].from === y));
  for (let y = book.first + 1; y <= book.last; y++) {
    const sums = new Map(), add = (k, kind, people, lead) => { const key = `${places[k].ccn} ${kind}`, s = sums.get(key) ?? { people: 0, place: k, kind }; s.people += people; if (lead) s.place = k; sums.set(key, s); };
    for (const t of tracts) {
      const now = t.at(y), was = t.at(y - 1); if (now === was) continue;
      // The new closest facility began in this year, or the old one was gone by the end of it
      if (now !== null && places[now].from === y) add(now, moved(now, y, true) ? 'moved' : 'opened', t.people, true);
      else if (was !== null && places[was].to === y - 1) add(was, moved(was, y, false) ? 'moved' : 'closed', t.people, false);
    }
    for (const s of sums.values()) out.push({ year: y, kind: s.kind, place: s.place, share: s.people / all * 100, from: mean(y - 1), to: mean(y) });
  }
  // Only what people would notice
  return out.filter(c => c.share >= 5 && (c.from === null || c.to === null || Math.abs(c.from - c.to) >= .5 || c.share >= 25)).sort((a, b) => b.share * Math.abs((b.from ?? 99) - (b.to ?? 99)) - a.share * Math.abs((a.from ?? 99) - (a.to ?? 99)));
}
