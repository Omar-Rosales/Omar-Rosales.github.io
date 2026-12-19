// What the page says about smoke
import { monthName } from './figure.js';
export const SOURCE = 'Data: NOAA Hazard Mapping System and 2020 census. Chart: omar-rosales.github.io/smoke-days';
export const MEASURES = {
  medium: { name: 'Medium or heavy smoke', short: 'medium or heavy smoke', top: 40, step: 10 },
  heavy: { name: 'Heavy smoke', short: 'heavy smoke', top: 20, step: 5 },
  any: { name: 'Any smoke, light smoke included', short: 'smoke of any density', top: 160, step: 40 },
};
export const count = (n, one, many = one + 's') => `${n === 0 ? 'no' : n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const whole = v => Math.round(v);
export const full = c => `${c.name}, ${c.state}`;
export const dayText = (year, i) => { const d = new Date(Date.UTC(year, 0, 1 + i)); return `${monthName(d.getUTCMonth())} ${d.getUTCDate()}`; };
export const through = iso => { const d = new Date(iso + 'T00:00:00Z'); return `${monthName(d.getUTCMonth())} ${d.getUTCDate()}`; };

export function answer(name, key, year, value, open) {
  const days = count(value, 'day'); return value === null ? `There are no numbers for ${name}.` : `<b>${days[0].toUpperCase() + days.slice(1)}</b> of ${MEASURES[key].short} over ${name} in ${year}${open ? `, through ${through(open)}` : ''}.`;
}
// values: [{ year, value }] without the open year
export function records(key, values, now, year, national) {
  const most = values.reduce((a, b) => b.value > a.value ? b : a), usual = whole(national), side = now - national; if (!most.value) return `There has been no ${MEASURES[key].short.replace('smoke of any density', 'smoke')} since ${values[0].year}.`;
  const other = `The average American had ${count(usual, 'day')}.`, same = values.filter(q => q.value === most.value);
  return `${Math.abs(side) < 1 ? 'That is about as many as the average American had.' : other} ${most.year === year ? `It was the smokiest year there since ${values[0].year}${same.length > 1 ? ', along with others' : ''}.` : `The smokiest year there was ${most.year}, with ${count(most.value, 'day')}.`}`;
}
// tracts: [{ people, value }]
export function mapText(c, key, year, tracts) {
  const v = tracts.filter(t => t.value !== null).map(t => t.value); if (!v.length) return ''; const low = Math.min(...v), high = Math.max(...v);
  return low === high ? `All ${v.length.toLocaleString('en-US')} census tracts of ${c.name} had ${count(low, 'day')}. Plumes are large, so neighbors mostly share them.`.replace('All 1 census tracts', 'The only census tract') : `The census tracts of ${c.name} had from ${low} to ${count(high, 'day')} of ${MEASURES[key].short}.`;
}
export const countryText = (key, year, national, open) => `The average person in the country had ${count(whole(national), 'day')} of ${MEASURES[key].short} in ${year}${open ? `, through ${through(open)}` : ''}.`;
export function limit(key) {
  return key === 'any' ? 'Since 2021 the plumes on NOAA’s maps are much larger, and light smoke covers many more places. That may be a change in how they are drawn. To compare years, use medium or heavy smoke.' : key === 'heavy' ? 'Heavy smoke is the densest of the three classes that NOAA draws.' : 'NOAA draws light, medium and heavy smoke. This counts the days with medium or heavy smoke.';
}
export function yearText(name, year, codes, hot, open) {
  const days = [...codes].map((c, i) => [c, i]).filter(([c]) => c === 2 || c === 3).map(([, i]) => i); if (!days.length && !hot) return `${name} had no day of medium or heavy smoke in ${year}${open ? ' so far' : ''}.`;
  const months = Array(12).fill(0); for (const i of days) months[new Date(Date.UTC(year, 0, 1 + i)).getUTCMonth()]++;
  const top = Math.max(...months), month = monthName(months.indexOf(top)); let run = [0, 0], from = 0; days.forEach((d, k) => { if (k && d !== days[k - 1] + 1) from = k; if (k - from + 1 > run[0]) run = [k - from + 1, days[from]]; });
  const out = [days.length ? `${days.length === 1 ? 'One day' : `${days.length} days`} had medium or heavy smoke${days.length > 2 ? `, ${top === days.length ? `all of them in ${month}` : `${top} of them in ${month}`}` : `, on ${days.map(d => dayText(year, d)).join(' and ')}`}.${run[0] > 2 ? ` The longest stretch was ${run[0]} days, from ${dayText(year, run[1])}.` : ''}` : 'No day had medium or heavy smoke.'];
  if (hot) { const both = days.filter(i => hot[i]).length, all = hot.filter(Boolean).length; out.push(`${all ? `${all} summer ${all === 1 ? 'day was' : 'days were'} hot for this county, and ${both === 0 ? 'none of them had smoke like this' : both === all ? 'all of them had smoke like this' : `${both} of them had smoke like this`}.` : 'No summer day was hot for this county.'}`); }
  return out.join(' ');
}
export const tractText = (name, value, key) => `<b>Census tract ${name}</b><br>${value === null ? 'Nobody lives there' : `${count(value, 'day')[0].toUpperCase() + count(value, 'day').slice(1)} of ${MEASURES[key].short}`}`;

export const WINDOWS = { '0,0': 'on that day', '0,2': 'on that day and the 2 days before', '1,7': 'in the 7 days before', '1,30': 'in the 30 days before', '1,90': 'in the 90 days before', '1,365': 'in the 365 days before' };
const fullDate = iso => `${through(iso)}, ${iso.slice(0, 4)}`;
export function methods({ way, window, through: last }) {
  const place = { county: 'county', zip: 'the census tract where most people of its ZIP code area live', 2020: '2020 census tract', 2010: '2010 census tract, matched to the 2020 tract where most of its residents live', 2000: '2000 census tract, matched to the 2020 tract where most of its residents live' }[way];
  return `Exposure to wildfire smoke came from the smoke plumes that analysts of the National Oceanic and Atmospheric Administration (NOAA) draw every day from satellite images (Hazard Mapping System), as processed by Rosales (2026), with data through ${fullDate(last)}. The smoke of a day was light, medium or heavy, by the densest class of plumes that covered at least half of the residents of a place. Residents were located by the centers of population of 2020 census block groups. Each record was assigned the smoke of its ${place.replace(/^the /, '')}, ${window === '0,0' ? 'on the date of the record' : WINDOWS[window].replace('that day', 'the date of the record').replace('days before', 'days before the date of the record')}. Days with any smoke, with medium or heavy smoke, and with heavy smoke were counted separately.`.replace('on the date of the record and the 2 days before the date of the record', 'on the date of the record and the 2 days before it');
}
