// What the page says about drive times
import { number } from '../places/words.js';
export const SOURCE = 'Data: National Cancer Institute, NIH RePORTER, OpenStreetMap contributors and U.S. census. Chart: omar-rosales.github.io/drive-times';
export const full = c => `${c.name}, ${c.state}`;
const some = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
export function time(minutes) { const m = Math.round(minutes); if (m < 100) return some(m, 'minute'); const h = Math.floor(m / 60), r = m % 60; return `${some(h, 'hour')}${r ? ` ${some(r, 'minute')}` : ''}`; }
export const short = minutes => { const m = Math.round(minutes); return m < 100 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
export const distance = v => v < 9.95 ? `${number(v, 1)} miles` : some(Math.round(v), 'mile');
const day = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const since = (p, year) => { const s = p.spans.filter(([a]) => (a || '0') <= `${year}-12-31`).at(-1) ?? p.spans[0]; return s[0] ? `designated in ${day(s[0])}` : 'designated in 1985 or earlier'; };
export const there = (p, year) => p.spans.some(([a, z]) => (a || '0') <= `${year}-12-31` && `${year}-12-31` <= (z || '9'));
export const THE = name => /^(University|H\. Lee)/.test(name) ? `the ${name}` : name;

export const answer = (name, measure, year, value, last) => value === null ? `At the end of ${year}, no road inside the United States led from ${name} to a cancer center that the National Cancer Institute had designated.` : `${last ? `The average person in ${name} lives` : `At the end of ${year}, the average person in ${name} lived`} <b>${measure === 'miles' ? `${distance(value)} by road` : `${time(value)} by car`}</b> from the closest cancer center ${last ? 'designated by the National Cancer Institute' : 'that the National Cancer Institute had designated'}.`;
// list: the centers that are closest for somebody in the county: [{ place, share }], the largest share first
export function records(list, year, national, measure) {
  if (!list.length) return `The national average was ${measure === 'miles' ? distance(national) : time(national)}.`; const [a, ...more] = list, p = a.place;
  return `${a.share >= 99.5 ? 'For everybody there' : `For ${Math.round(a.share)}% of its people`} that is ${THE(p.name)} in ${p.city}, ${p.state}, ${since(p, year)}.${more.length && more[0].share >= 1 ? ` For ${Math.round(more[0].share)}% it is ${THE(more[0].place.name)} in ${more[0].place.city}, ${more[0].place.state}.` : ''} The national average is ${measure === 'miles' ? distance(national) : time(national)}.`;
}
export function mapText(name, year, tracts) {
  const people = tracts.reduce((a, t) => a + t.people, 0), far = h => tracts.filter(t => t.value === null || t.value > h).reduce((a, t) => a + t.people, 0) / people * 100; if (!people) return ''; const share = v => v >= 99.5 ? 'everybody' : v < .5 ? 'nobody' : `${Math.round(v)}% of the people`;
  return `At the end of ${year}, ${share(far(60))} in ${name} lived more than an hour away${far(60) < .5 ? '' : `, and ${share(far(120)).replace('% of the people', '%')} more than two hours`}.`;
}
export const countryText = (year, count, bands) => `Every dot has the color of the county under it, and the ${count} points are the centers at the end of ${year}. ${Math.round(bands[0] + bands[1])}% of Americans lived within an hour of one, and ${Math.round(bands[6])}% more than four hours away.`;
export const tractText = (name, minutes, miles, place) => `<b>Census tract ${name}</b><br>${minutes === null ? 'No road to a center' : `${short(minutes)}, ${distance(miles)}<br>${place.name}, ${place.city}`}`;
export function changeText(c, place) {
  const before = c.from === null ? null : Math.round(c.from), now = c.to === null ? null : Math.round(c.to), who = `${THE(place.name)} in ${place.city}, ${place.state}, `.replace(/^t/, 'T');
  const then = before === null ? `Now there was a center that a road leads to, ${time(c.to)} away on average.` : now === null ? 'After that, no road led to a center.' : before === now ? `It was the closest one for ${Math.round(c.share)}% of the people, but the average drive stayed at ${time(now)}.` : `The average drive ${now < before ? 'fell' : 'rose'} from ${time(before)} to ${time(now)}.`;
  return `${who}${c.came ? 'was designated.' : 'was no longer designated.'} ${then}`;
}
export function methods({ way, rule }) {
  const place = { county: 'county', zip: 'ZIP Code Tabulation Area', 2020: '2020 census tract', 2010: '2010 census tract', 2000: '2000 census tract' }[way];
  return `Drive time to the closest NCI-designated cancer center was assigned to the ${place} of each record with the drive time finder (Rosales, 2026). The centers that counted were the clinical and comprehensive cancer centers that were designated on December 31 of ${rule === 'same' ? 'the year of the record' : 'the year before the year of the record'}, according to their Cancer Center Support Grants (P30) in NIH RePORTER. St. Jude Children’s Research Hospital was left out because it only treats children. Drive times are the fastest routes over the current OpenStreetMap street network without congestion, from the population-weighted center of the ${way === 'county' ? 'census tracts, averaged over the residents of the county' : 'area'}, to the main campus of each center.`;
}
