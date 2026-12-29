// What the page says about the drive to dialysis
import { number } from '../places/words.js';
import { distance, short, time } from '../drive-times/words.js';
export { distance, short, time };
export const SOURCE = 'Data: Centers for Medicare & Medicaid Services, OpenStreetMap contributors and U.S. census. Chart: omar-rosales.github.io/dialysis-drive-times';
export const full = c => `${c.name}, ${c.state}`;
const many = n => `${n.toLocaleString('en-US')} ${n === 1 ? 'facility' : 'facilities'}`;
const day = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
// Shares under 10% keep one decimal, because few people live far from dialysis
export const percent = v => v >= 99.95 ? '100%' : v < .05 ? '0%' : `${v < 9.95 ? number(v, 1) : Math.round(v)}%`;
export const since = p => `certified in ${day(p.certified)}`;
export const there = (p, year) => p.from <= year && year <= p.to;
export const where = p => `${p.name} in ${p.city}, ${p.state}`;

export const answer = (name, measure, year, value) => value === null ? `At the end of ${year}, no road or car ferry on the map led from ${name} to a dialysis facility in the United States.` : `At the end of ${year}, the average person in ${name} lived <b>${measure === 'miles' ? `${distance(value)} by road` : `${time(value)} by car`}</b> from the closest dialysis facility.`;
// list: the facilities that are the closest for somebody in the county: [{ place, share }], the largest share first. open: how many facilities the county itself had
export function records(list, year, national, measure, open) {
  const country = `The national average was ${measure === 'miles' ? distance(national) : time(national)}.`, own = open === null || open === undefined ? '' : open === 0 ? ' The county had no facility of its own.' : ` The county had ${many(open)} of its own.`;
  if (!list.length) return country; const [a] = list, p = a.place;
  const first = a.share >= 99.5 ? `For everybody there it was ${where(p)}, ${since(p)}.` : a.share >= 50 ? `For ${Math.round(a.share)}% of its people it was ${where(p)}, ${since(p)}.` : `Its people were closest to ${list.length} different facilities. For the most of them, ${Math.round(a.share)}%, it was ${where(p)}.`;
  return `${first}${own} ${country}`;
}
export function mapText(name, year, tracts) {
  const people = tracts.reduce((a, t) => a + t.people, 0), far = m => tracts.filter(t => t.value === null || t.value > m).reduce((a, t) => a + t.people, 0) / people * 100; if (!people) return ''; const share = v => v >= 99.5 ? 'everybody' : v < .05 ? 'nobody' : `${percent(v)} of the people`;
  return `At the end of ${year}, ${share(far(30))} in ${name} lived more than 30 minutes away${far(30) < .05 ? '' : `, and ${share(far(60)).replace(' of the people', '')} more than an hour`}.`;
}
export const countryText = (year, count, bands) => `Every dot has the color of the county under it. At the end of ${year}, ${count.toLocaleString('en-US')} facilities were open. ${Math.round(bands[0] + bands[1])}% of Americans lived within 20 minutes of one, and ${percent(bands[5])} more than an hour away.`;
export const tractText = (name, minutes, miles, place) => `<b>Census tract ${name}</b><br>${minutes === null ? 'No road to a facility' : `${short(minutes)}, ${distance(miles)}<br>${place.name}, ${place.city}`}`;
// c: { kind: 'opened', 'closed' or 'moved', share, from, to } with the average drive of the county before and after
export function changeText(c, place) {
  const before = c.from === null ? null : Math.round(c.from), now = c.to === null ? null : Math.round(c.to);
  const then = before === null ? `Now a road led to a facility, ${time(c.to)} away on average.` : now === null ? 'After that, no road led to a facility.' : before === now ? `It was the closest one for ${Math.round(c.share)}% of the people, and the average drive stayed at about ${time(now)}.` : `The average drive ${now < before ? 'fell' : 'rose'} from ${time(before)} to ${time(now)}.`;
  return `${where(place)}, ${c.kind}. ${then}`;
}
export function methods({ way, rule }) {
  const place = { county: 'county', zip: 'ZIP Code Tabulation Area', 2020: '2020 census tract', 2010: '2010 census tract', 2000: '2000 census tract' }[way];
  return `Drive time to the closest dialysis facility was assigned to the ${place} of each record with the dialysis drive time finder (Rosales, 2026). The facilities that counted were those that offer in-center hemodialysis and whose Medicare certification was in effect on December 31 of ${rule === 'same' ? 'the year of the record' : 'the year before the year of the record'}, according to the Provider of Services files of the Centers for Medicare & Medicaid Services. Drive times are the fastest routes over the current OpenStreetMap street network without congestion, from the population-weighted center of the ${way === 'county' ? 'census tracts, averaged over the residents of the county' : 'area'}, to the address of each facility.`;
}
