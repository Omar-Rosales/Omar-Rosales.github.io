// What the page says about light at night
import { number } from '../places/words.js';
export const SOURCE = 'Data: Earth Observation Group (VIIRS), Chiovelli and others (Harmonized Nighttime Lights) and U.S. census. Chart: omar-rosales.github.io/light-at-night';
export const full = c => `${c.name}, ${c.state}`;
export const watts = v => v >= 99.5 ? number(v) : v >= 9.95 ? number(v, 0) : number(v, 1);
const percent = r => r >= 99.5 ? 'more than 99%' : r < .5 ? 'fewer than 1%' : `${Math.round(r)}%`;

export const answer = (name, record, year, value, rank, last = true) => value === null ? `There are no numbers for ${year}. The satellite was blinded by the brightest places that year.` : record === 'light' ? `${last ? 'The' : `In ${year}, the`} average person in ${name} ${last ? 'lives' : 'lived'} under <b>${watts(value)} nanowatts</b> of light at night. ${rank >= 50 ? `It ${last ? 'is' : 'was'} brighter there than where ${percent(rank)} of Americans ${last ? 'live' : 'lived'}.` : `It ${last ? 'is' : 'was'} darker there than where ${percent(100 - rank)} of Americans ${last ? 'live' : 'lived'}.`}` : `In ${year}, it was ${rank >= 50 ? `<b>brighter</b> in ${name} than where <b>${percent(rank)}</b> of Americans lived.` : `<b>darker</b> in ${name} than where <b>${percent(100 - rank)}</b> of Americans lived.`}`;
// first and now: { year, value, rank }
export function records(record, first, now, national) {
  if (now.value === null) return 'Choose another year to see the rank of the county.';
  if (record === 'long') return `Its rank was ${Math.round(first.value)} in ${first.year} and ${Math.round(now.value)} in ${now.year}, on a scale from 0 (darkest) to 100.`;
  const change = (now.value / first.value - 1) * 100, times = now.value / national; return `${times >= 1.15 ? `That is ${number(times, 1)} times the average of the country, ${watts(national)}.` : times > .87 ? `The average of the country is about the same, ${watts(national)}.` : `The average of the country is ${watts(national)}.`} ${now.year === first.year ? '' : Math.abs(change) < 5 || first.value < 1 ? `It has hardly changed since ${first.year}.` : `Since ${first.year} it has ${change > 0 ? 'risen' : 'fallen'} by ${Math.abs(Math.round(change))}%.`}`.trim();
}
export function mapText(c, year, tracts) {
  const known = tracts.filter(t => t.rank !== null), people = known.reduce((a, t) => a + t.people, 0), share = test => Math.round(known.filter(test).reduce((a, t) => a + t.people, 0) / people * 100); if (!people) return '';
  const high = share(t => t.rank >= 80), low = share(t => t.rank < 20); return `In ${year}, ${high || low ? `${high ? `${high}%` : 'none'} of the people of ${c.name} lived in the brightest fifth of the country, and ${low ? `${low}%` : 'nobody'} in the darkest.` : `nobody in ${c.name} lived in the brightest or the darkest fifth of the country.`}`;
}
export const countryText = (year, record, national) => `Every dot has the color of the county under it${record === 'light' ? `. The average American lived under ${watts(national)} nanowatts of light in ${year}.` : `, in ${year}.`}`;
export const tractText = (name, record, value, rank) => `<b>Census tract ${name}</b><br>${rank === null ? 'Nobody lives there' : `${record === 'light' ? `${watts(value)} nanowatts<br>` : ''}${rank >= 50 ? `Brighter than ${percent(rank)}` : `Darker than ${percent(100 - rank)}`} of the country`}`;
export const limit = record => record === 'light' ? 'This record comes from one kind of satellite, so its years compare well with each other.' : 'This record joins older and newer satellites. It is coarse, so the page only shows ranks. In 2009 the satellite was blinded by the brightest places, and that year is left out.';
export const WINDOWS = { same: 'in the same year', 1: 'in the year before', 5: 'in the 5 years before', 10: 'in the 10 years before' };
export function methods({ way, choice, record }) {
  const place = { county: 'county', zip: 'ZIP Code Tabulation Area', 2020: '2020 census tract', 2010: '2010 census tract', 2000: '2000 census tract' }[way], when = choice === 'same' ? 'in the year of the record' : `averaged over the ${choice === '1' ? 'year' : `${choice} years`} before the year of the record`;
  return `Outdoor light at night was assigned to the ${place} of each record, ${when}, with the light at night finder (Rosales, 2026). ${record === 'light' ? 'It comes from annual composites of the Visible Infrared Imaging Radiometer Suite (VIIRS) at 500 m (Elvidge et al., 2021), in nW/cm²/sr.' : 'It comes from a harmonized series of the Operational Linescan System and the Visible Infrared Imaging Radiometer Suite at 1 km (Chiovelli et al., 2026).'} The value of an area is the average over its residents, located by census block. Ranks are the percentage of the U.S. population living in a darker census tract in the same year, with people where they lived in 2020, and quintiles cut these ranks at 20, 40, 60 and 80${record === 'long' ? '. The year 2009 was left out because the sensor was saturated' : ''}.${choice !== 'same' && +choice > 1 ? ` Where those ${choice} years began before ${record === 'light' ? 2012 : 1992}, only the years since then counted.` : ''}`;
}
