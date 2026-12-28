// What the page says about fine particles in the air
import { number } from '../places/words.js';
export const SOURCE = 'Data: SatPM2.5 V6.GL.03, Washington University in St. Louis (Shen and others, 2024), and U.S. census. Chart: omar-rosales.github.io/air-pollution';
export const full = c => `${c.name}, ${c.state}`;
export const micro = v => number(v, 1);
const percent = r => r >= 99.5 ? 'more than 99%' : r < .5 ? 'fewer than 1%' : `${Math.round(r)}%`;
// EPA's limit for the average of a year, as it stood in a year. limits: [[year it began, micrograms], ...]
export const limitIn = (limits, year) => limits.filter(([from]) => from <= year).at(-1)[1];

export const answer = (name, year, value, rank) => value === null ? `There are no numbers for ${name}, because the record does not reach that far north or west.`
  : `In ${year}, the average person in ${name} breathed air with <b>${micro(value)} micrograms</b> of fine particles per cubic meter. ${rank >= 50 ? `That was more than where ${percent(rank)} of Americans lived.` : `That was less than where ${percent(100 - rank)} of Americans lived.`}`;
// first and now: { year, value }, national: the average of the country in that year, limits: { epa: [[year, micrograms]], who }
export function records(first, now, national, limits) {
  if (now.value === null) return '';
  const times = now.value / national, epa = limits.epa.at(-1)[1], since = limits.epa.at(-1)[0], change = (now.value / first.value - 1) * 100;
  const country = times >= 1.15 ? `That is ${number(times, 1)} times the average of the country, ${micro(national)}.` : times > .87 ? `The average of the country was about the same, ${micro(national)}.` : `The average of the country was ${micro(national)}.`;
  const limit = now.value > epa ? `It was above the limit of ${epa} that EPA set in ${since}.` : now.value > limits.who ? `It was below the limit of ${epa} that EPA set in ${since}, and above the ${limits.who} that the World Health Organization recommends.` : `It was within the ${limits.who} that the World Health Organization recommends.`;
  const trend = now.year === first.year ? '' : Math.abs(change) < 5 ? `It has hardly changed since ${first.year}.` : `Since ${first.year} it has ${change > 0 ? 'risen' : 'fallen'} by ${Math.abs(Math.round(change))}%.`;
  return `${country} ${limit} ${trend}`.trim();
}
export function mapText(c, year, tracts) {
  const known = tracts.filter(t => t.rank !== null), people = known.reduce((a, t) => a + t.people, 0), share = test => Math.round(known.filter(test).reduce((a, t) => a + t.people, 0) / people * 100); if (!people) return '';
  const high = share(t => t.rank >= 80), low = share(t => t.rank < 20), values = known.map(t => t.value), least = Math.min(...values), most = Math.max(...values);
  return `In ${year}, the census tracts of ${c.name} ranged from ${micro(least)} to ${micro(most)} micrograms. ${high || low ? `${high ? `${high}%` : 'None'} of its people lived in the most polluted fifth of the country, and ${low ? `${low}%` : 'none'} in the cleanest.` : 'Nobody there lived in the most polluted or the cleanest fifth of the country.'}`;
}
export const countryText = (year, national) => `Every dot has the color of the county under it. The average American breathed ${micro(national)} micrograms per cubic meter in ${year}.`;
export const tractText = (name, value, rank) => `<b>Census tract ${name}</b><br>${value === null ? 'No numbers' : `${micro(value)} micrograms<br>${rank >= 50 ? `More than where ${percent(rank)}` : `Less than where ${percent(100 - rank)}`} of Americans live`}`;
export const limit = measure => measure === 'pm' ? 'The map has the same colors in every year, so it turns paler as the air gets cleaner. Choose the rank to compare places within one year.' : 'The rank compares places within the same year. It shows who breathes more particles than others, and it does not show how the air changed.';
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// months: the twelve values of the chosen year, all: the same month in every year of the record
export function monthText(name, year, months, country) {
  const known = months.map((v, i) => [v, i]).filter(([v]) => v !== null); if (!known.length) return '';
  const [high, at] = known.reduce((a, b) => b[0] > a[0] ? b : a), [low, cool] = known.reduce((a, b) => b[0] < a[0] ? b : a);
  return `In ${year}, ${MONTHS[at]} had the most particles in ${name}, ${micro(high)} micrograms, and ${MONTHS[cool]} the fewest, ${micro(low)}.${country ? ' The dotted line is the country in the same year, and the gray lines are the other years of the county.' : ''}`;
}
export const WINDOWS = { same: 'in the same year', 1: 'in the year before', 3: 'in the 3 years before', 5: 'in the 5 years before', 10: 'in the 10 years before' };
export function methods({ way, choice }, book) {
  const place = { county: 'county', zip: 'ZIP Code Tabulation Area', 2020: '2020 census tract', 2010: '2010 census tract', 2000: '2000 census tract' }[way], when = choice === 'same' ? 'in the year of the record' : `averaged over the ${choice === '1' ? 'year' : `${choice} years`} before the year of the record`;
  return `Ambient fine particulate matter (PM2.5) was assigned to the ${place} of each record, ${when}, with the air pollution finder (Rosales, 2026). Annual mean concentrations at 0.01° × 0.01° come from ${book.record} (Shen et al., 2024), which combines satellite retrievals of aerosol optical depth, the GEOS-Chem chemical transport model and ground monitors. The value of an area is the average over its residents, located by census block. Ranks are the percentage of the U.S. population living in a census tract with a lower concentration in the same year, with people where they lived in 2020, and quintiles cut these ranks at 20, 40, 60 and 80.${choice !== 'same' && +choice > 1 ? ` Where those ${choice} years began before ${book.first}, only the years since then counted.` : ''}`;
}
