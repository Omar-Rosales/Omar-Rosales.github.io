// What the page says about pesticide use
import { number } from '../places/words.js';
import { cap } from './read.js';
export const SOURCE = 'Data: U.S. Geological Survey, Pesticide National Synthesis Project (EPest county estimates), and U.S. Census Bureau. Chart: omar-rosales.github.io/pesticide-use';
export const full = c => `${c.name}, ${c.state}`;
// Three figures are as much as an estimate deserves: 310,456 becomes 310,000 and 12.34 becomes 12.3
const sig = (v, n) => { if (!v) return 0; const p = 10 ** (n - 1 - Math.floor(Math.log10(Math.abs(v)))); return Math.round(v * p) / p; };
export const kg = v => { const r = sig(v, 3); if (r >= 1e6) return `${number(r / 1e6, r >= 1e8 ? 0 : r >= 1e7 ? 1 : 2)} million`; if (r >= 100) return number(Math.round(r)); const t = Math.round(r * 10) / 10; return t === 0 && v > 0 ? 'less than 0.1' : number(t, Number.isInteger(t) ? 0 : 1); };
export const density = v => { const r = sig(v, 2); return r === 0 ? '0' : r < .001 ? 'less than 0.001' : number(r, Math.min(3, Math.max(0, 1 - Math.floor(Math.log10(r))))); };
const percent = r => r >= 99.5 ? 'More than 99%' : r < .5 ? 'Fewer than 1%' : `${Math.round(r)}%`;
// Two estimates as one phrase. USGS publishes some low estimates that are larger than the high ones, so the smaller number goes first.
export const span = (low, high) => { const [a, b] = [Math.min(low, high), Math.max(low, high)]; return kg(a) === kg(b) ? `${kg(b)} ${kg(b) === '1' ? 'kilogram' : 'kilograms'}` : `${kg(a)} to ${kg(b)} kilograms`; };
// The share of counties with less, for a cell of the table: 99.97 is more than 99 and not 100
export const rankText = r => r >= 99.5 ? 'more than 99' : r > 0 && r < .5 ? 'less than 1' : String(Math.round(r));

// s: what read.js says about the county and the pesticide in that year
export const answer = (county, pesticide, year, s) => !s || !s.used ? `The U.S. Geological Survey has no estimate of ${pesticide} for ${year}.`
  : s.high === 0 && s.low === 0 ? `For ${year}, the U.S. Geological Survey estimated no use of ${pesticide} on crops in ${county}.`
    : `In ${year}, an estimated <b>${span(s.low, s.high)}</b> of ${pesticide} ${span(s.low, s.high).startsWith('1 kilogram') ? 'was' : 'were'} applied to crops in ${county}. ${s.high > 0 ? `${percent(s.rank)} of the other counties had less per square kilometer of land.` : ''}`;
export function records(year, s, national, preliminary) {
  if (!s || !s.used) return '';
  const here = s.high > 0 ? `By the high estimate, that is ${density(s.density)} ${density(s.density) === '1' ? 'kilogram' : 'kilograms'} per square kilometer of land. ` : '';
  return `${here}The estimate for the lower 48 states was ${span(national.low, national.high)}.${preliminary.includes(year) ? ` The numbers for ${year} are preliminary.` : ''}`;
}
export const mapText = (pesticide, year, counties, all) => `Each dot has the color of the county under it, by the kilograms of ${pesticide} per square kilometer of land in ${year}. The estimates show use in ${number(counties)} of ${number(all)} counties.`;
export const placeText = s => !s || !s.used ? 'No estimate' : s.high === 0 && s.low === 0 ? 'No estimated use' : `${span(s.low, s.high)}${s.high > 0 ? `<br>${density(s.density)} per square kilometer` : ''}`;
export const lineText = (years, first, last, preliminary) => `Kilograms applied to crops in each year. The thick line is the high estimate, and the thin line is the low estimate.${years.length < last - first + 1 ? ' A year without a point was not estimated, which is different from no use.' : ''}${preliminary.some(y => years.includes(y)) ? ` The estimates for ${preliminary.filter(y => years.includes(y)).join(' and ')} are preliminary.` : ''}`;
export const topText = (county, year, count, sum) => count ? `By the high estimate, in kilograms. Choose a name to see that pesticide on the map.${sum ? ' The two entries that add an ingredient to its isomer are left out, because they repeat amounts that are listed under the single names.' : ''}` : `The U.S. Geological Survey estimated no pesticide use on crops in ${county} in ${year}.`;
export const yearsOf = (p, first) => { const a = first + p.years.indexOf('1'), b = first + p.years.lastIndexOf('1'), n = [...p.years].filter(c => c === '1').length; return a === b ? String(a) : `${a} to ${b}${n < b - a + 1 ? `, ${n} years` : ''}`; };
const listed = names => names.length < 2 ? names.join('') : names.length === 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
export function methods({ way, choice, names }, book) {
  const when = choice === 'same' ? 'in the year of the record' : `averaged over the ${choice === '1' ? 'year' : `${choice} years`} before the year of the record`, place = way === 'county' ? '' : ` Each ${way === 'zip' ? 'ZIP code' : 'census tract'} received the estimates of ${way === 'zip' ? 'the county of the census tract where most of its residents live' : 'its county'}, because the county is the smallest area that the estimates cover.`;
  return `Agricultural use of ${listed(names)} was assigned to the county of each record, ${when}, with the pesticide use finder (Rosales, 2026). The amounts are the EPest-low and EPest-high county estimates of the Pesticide National Synthesis Project of the U.S. Geological Survey (Thelin and Stone, 2013, and Wieben, 2019), in kilograms of active ingredient applied to crops. The high estimate was also divided by the land area of the county and ranked among the ${number(book.counties)} counties of the conterminous United States in the same year.${place} Years in which a pesticide was not estimated were left out of the averages. Estimates for ${book.preliminary.join(' and ')} are preliminary, and seed treatments are not included from 2015 on.`;
}
export { cap };
