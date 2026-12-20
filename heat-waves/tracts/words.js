// Every sentence about the numbers of a census tract
import { answer as countyAnswer, count, MEASURES as COUNTY, tenth } from '../words.js';

const round = Math.round;
// top is the value that gets the brightest color on the map, and floor the one that gets the darkest. rules: where a measure makes sense
export const MEASURES = {
  ...COUNTY,
  mean: { name: 'Average heat index, June to August', top: 110, floor: 70, step: 10, say: n => `an average heat index of ${tenth(n)} °F`, bracket: v => `${tenth(v)} °F` },
  limit: { name: 'How hot a hot day is', top: 120, floor: 70, step: 10, say: n => `hot over ${round(n)} °F`, bracket: v => `${tenth(v)} °F` },
};
export const ORDER = { fixed: ['days', 'hot', 'night', 'longest', 'mean', 'over-100', 'highest', 'limit'], summer: ['days', 'longest', 'limit', 'mean', 'over-100', 'highest'] };

export function answer(name, measure, rule, { then, now, spans }) {
  const a = tenth(then), b = tenth(now), early = `From ${spans[0][0]} to ${spans[0][1]} it was`, usual = 'in an average summer';
  if (measure === 'mean') return a === b ? `From June to August the heat index of ${name} peaks at <b>${b} °F</b> on an average day, the same as from ${spans[0][0]} to ${spans[0][1]}.` : `From June to August the heat index of ${name} now peaks at <b>${b} °F</b> on an average day. ${early} ${a} °F.`;
  if (measure === 'limit' && rule === 'fixed') return `A day is hot in ${name} when its heat index goes over <b>${round(now)} °F</b>. This limit is the same in every year.`;
  if (measure === 'limit') return a === b ? `The limit for a hot day in ${name} is <b>${b} °F</b> ${usual}, the same as from ${spans[0][0]} to ${spans[0][1]}.` : `The limit for a hot day in ${name} is now <b>${b} °F</b> ${usual}. ${early} ${a} °F.`;
  return countyAnswer(name, measure, { then, now, spans });
}
export function records(measure, rule, values, first, last) {
  if (measure === 'limit' && rule === 'fixed') return '';
  const most = Math.max(...values), least = Math.min(...values), at = v => { const y = values.flatMap((x, i) => x === v ? [first + i] : []); return y.length > 2 ? `${y.length} summers` : y.join(' and '); };
  return `The highest was ${tenth(most)} °F, in ${at(most)}. The lowest was ${tenth(least)} °F, in ${at(least)}.`;
}
export const limitText = (name, rule, limit, level, shortest, year) => rule === 'fixed'
  ? `A day is hot in ${name} when its heat index goes over ${round(limit)} °F. From 1991 to 2020, only ${level} in 100 summer days did.`
  : `In the summer of ${year}, a day was hot in ${name} when its heat index went over ${round(limit)} °F. Only ${level} in 100 days from June to August did.`;
export const RULES = {
  fixed: 'A hot summer gets more hot days than a mild one, so you can see whether heat waves become more common.',
  summer: level => `This finds the hottest days of each summer, as my Houston pilot did. Every summer gets about ${level === 5 ? 'five' : 'nine or ten'} hot days, so it can’t show whether heat waves become more common.`,
};
const range = (a, b, unit = '') => a === b ? `${a}${unit}` : `${a}${unit} to ${b}${unit}`;
// What the map shows. tracts: [{ value, people }] of the county
export function mapText(county, measure, rule, year, tracts) {
  const v = tracts.map(t => t.value), n = tracts.length, all = tracts.reduce((a, t) => a + t.people, 0), mean = tracts.reduce((a, t) => a + t.value * t.people, 0) / all, whole = measure === 'mean' || measure === 'limit' ? x => `${tenth(x)} °F` : x => round(x);
  const low = Math.min(...v), high = Math.max(...v), who = `For the average person in ${county}`, spread = n < 2 ? '' : low === high ? ` All ${count(n, 'tract')} had the same.` : ` Its ${count(n, 'tract')} range from ${whole(low)} to ${whole(high)}.`, tap = n > 1 ? ' Choose a tract on the map to see its summers.' : '';
  const what = { days: `there were ${count(round(mean), 'day')} in a heat wave`, hot: `there were ${count(round(mean), 'hot day')}`, night: `there were ${count(round(mean), 'hot night')}`, longest: `the longest heat wave lasted ${count(round(mean), 'day')}`, 'over-100': `${count(round(mean), 'day')} felt like 100 °F or more`, highest: `the heat index peaked at ${round(mean)} °F`,
    mean: `the heat index peaked at ${tenth(mean)} °F on an average day from June to August`, limit: rule === 'fixed' ? `a day is hot when its heat index goes over ${tenth(mean)} °F` : `a day was hot when its heat index went over ${tenth(mean)} °F` }[measure];
  return measure === 'limit' && rule === 'fixed' ? `${who}, ${what}.${spread}${tap}` : `${who}, ${what} in ${year}.${spread}${tap}`;
}
export const tractText = (name, measure, value) => { if (value === null) return `<b>Tract ${name}</b><br>Nobody lives here`; const t = MEASURES[measure].say(value); return `<b>Tract ${name}</b><br>${t[0].toUpperCase() + t.slice(1)}`; };
export const SOURCE = last => `Source: omar-rosales.github.io/heat-waves/tracts, with temperatures from Daymet (1 km) and humidity from gridMET, ${last ? `1980 to ${last}` : ''}.`;
export const definition = (rule, level, shortest, limit) => (rule === 'fixed' ? `Hot days had a heat index over ${round(limit)} °F, the level that ${level}% of summer days went over from 1991 to 2020.` : `Hot days were the hottest ${level}% of the days from June to August of each summer.`) + ` A heat wave is ${shortest === 2 ? 'two' : 'three'} or more hot days in a row.`;

const WHERE = { 2000: ' Codes from the 2000 census were matched to the tract of 2020 where most of their people live now.', 2010: ' Codes from the 2010 census were matched to the tract of 2020 where most of their people live now.', 2020: '', zip: ' Each ZIP code got the census tract where most of its people live.' };
export const methods = ({ way, rule, level, shortest, before, periods, first, last }) => `Daily heat by census tract came from the Heat Wave Finder (Rosales, 2026, omar-rosales.github.io/heat-waves/tracts, summers of ${first} to ${last}). It combines the highest temperature of each day from Daymet Version 4 R1, on a grid of 1 km, with the average humidity of the day from gridMET, on a grid of about 4 km, into a heat index by the steps of the National Weather Service. The humidity from 2010 on is corrected with records from 183 airports. The heat index was worked out for every square of 1 km where people live and averaged over each census tract, with weights for where its people lived in 2020.${WHERE[way] ?? ''}${periods ? '' : before ? ` The period was the date itself and the ${count(before, 'day')} before it.` : ' The period was the date itself.'} ${rule === 'fixed' ? `A hot day was a day from May to September with a heat index above the tract’s own ${100 - level}th percentile for the summers of 1991 to 2020.` : `A hot day was a day from June to August with a heat index above the tract’s own ${100 - level}th percentile for those months of the same year.`} A hot night was defined in the same way with the lowest temperature of the day. A heat wave was ${shortest === 2 ? 'two' : 'three'} or more hot days in a row.`;
