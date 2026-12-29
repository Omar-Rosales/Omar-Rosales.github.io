// Every sentence about the numbers
import { winterName, winterStart } from './exposure.js';

export const count = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const longDate = t => new Date(t + 'T00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
const round = v => Math.round(v);
export const tenth = v => v.toFixed(1);
// Temperatures below zero get a minus sign that is as wide as a plus sign
export const degrees = (v, digits = 0) => { const t = Math.abs(v).toFixed(digits); return `${v < 0 && +t ? '\u2212' : ''}${t}`; };
// In a sentence, the two years of a winter stay on one line. Files and pictures get the plain name.
export const plainName = winterName, JOINED = '-\u2060';
const named = w => winterName(w).replace('-', JOINED);
export { named as winterName };

// top is the value that gets the brightest color on the map. Where colder means brighter, the scale runs from warm to cold.
export const MEASURES = {
  days: { name: 'Days in a cold wave', top: 30, step: 10, say: n => count(n, 'day') + ' in a cold wave', bracket: v => `${tenth(v)} days a winter` },
  cold: { name: 'Cold days', top: 30, step: 10, say: n => count(n, 'cold day'), bracket: v => `${tenth(v)} days a winter` },
  night: { name: 'Cold nights', top: 30, step: 10, say: n => count(n, 'cold night'), bracket: v => `${tenth(v)} nights a winter` },
  longest: { name: 'Longest cold wave', top: 15, step: 5, say: n => n ? `a cold wave of ${count(n, 'day')}` : 'no cold wave', bracket: v => `${tenth(v)} days` },
  frost: { name: 'Nights at 32 °F or colder', top: 150, step: 50, say: n => `${count(n, 'night')} at 32 °F or colder`, bracket: v => `${tenth(v)} nights a winter` },
  ice: { name: 'Days that stayed at 32 °F or colder', top: 100, step: 25, say: n => `${count(n, 'day')} that stayed at 32 °F or colder`, bracket: v => `${tenth(v)} days a winter` },
  zero: { name: 'Nights at 0 °F or colder', top: 60, step: 20, say: n => `${count(n, 'night')} at 0 °F or colder`, bracket: v => `${tenth(v)} nights a winter` },
  lowest: { name: 'Lowest temperature', warm: 40, top: -40, step: 20, say: n => `a lowest temperature of ${degrees(round(n))} °F`, bracket: v => `${degrees(round(v))} °F` },
};
export const LEVELS = { 5: 'the coldest 5%', 10: 'the coldest 10%' };

export const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
export const full = c => `${c.name}, ${c.state}`;
const between = spans => `From ${named(spans[0][0])} to ${named(spans[0][1])}`, since = first => `since ${named(first)}`;

// What the numbers of one county say. then and now are the averages of the first and the latest 20 winters.
export function answer(name, measure, { then, now, spans }) {
  const a = round(then), b = round(now), b1 = t => `<b>${t}</b>`, early = `${between(spans)} it`, same = a === b, usual = 'in an average winter', span = `${between(spans).replace('From', 'from')}`;
  if (measure === 'lowest') return same ? `The temperature in ${name} falls to ${b1(degrees(b) + ' °F')} ${usual}, the same as ${span}.` : `The temperature in ${name} now falls to ${b1(degrees(b) + ' °F')} ${usual}. ${early} fell to ${b1(degrees(a) + ' °F')}.`;
  if (measure === 'longest') return same ? `The longest cold wave in ${name} lasts ${b1(count(b, 'day'))} ${usual}, the same as ${span}.` : `The longest cold wave in ${name} now lasts ${b1(count(b, 'day'))} ${usual}. ${early} lasted ${b1(a)}.`;
  // A rounded zero can still be a cold day every few years
  const some = (v, one) => { const n = round(v); return n ? count(n, one) : v ? `less than one ${one}` : `no ${one}s`; }, many = v => v >= .5 && round(v) !== 1;
  const what = { days: v => `${b1(some(v, 'day'))} in a cold wave`, cold: v => b1(some(v, 'cold day')), night: v => b1(some(v, 'cold night')), frost: v => `${b1(some(v, 'night'))} at 32 °F or colder`, ice: v => `${b1(some(v, 'day'))} that ${many(v) || !v ? 'stay' : 'stays'} at 32 °F or colder`, zero: v => `${b1(some(v, 'night'))} at 0 °F or colder` }[measure];
  return same ? `${name} has ${what(now)} ${usual}, about as many as ${span}.` : `${name} now has ${what(now)} ${usual}. ${early} had ${b1(a || (then ? 'less than one' : 'none'))}.`;
}
// The latest winter and the one with the most. For the lowest temperature, the record is the lowest one.
export function records(measure, values, first, last, complete) {
  const cold = measure === 'lowest', latest = values[last - first], most = cold ? Math.min(...values) : Math.max(...values), years = values.flatMap((v, i) => v === most ? [first + i] : []), open = last > complete;
  const when = years.length > 2 ? `${years.length} winters` : years.map(named).join(' and '), top = years.includes(last), alone = top && years.length === 1, w = named(last);
  if (cold) return `The winter of ${w} ${open ? 'has fallen' : 'fell'} to ${degrees(round(latest))} °F${open ? ' so far' : ''}${alone ? `, the lowest ${since(first)}.` : top ? `. No winter ${since(first)} was colder.` : `. The lowest was ${degrees(round(most))} °F, in ${when}.`}`;
  if (!most) return `It has had none ${since(first)}.`;
  if (measure === 'longest') return latest ? `The longest one in ${w}${open ? ' so far' : ''} lasted ${count(latest, 'day')}${alone ? `, the record ${since(first)}.` : top ? `. None ${since(first)} was longer.` : `. The record is ${count(most, 'day')}, in ${when}.`}` : `The winter of ${w} ${open ? 'has had' : 'had'} none${open ? ' so far' : ''}. The record is ${count(most, 'day')}, in ${when}.`;
  return `The winter of ${w} ${open ? 'has had' : 'had'} ${latest || 'none'}${open ? ' so far' : ''}${alone ? `, the most ${since(first)}.` : top ? `. No winter ${since(first)} had more.` : `. The most was ${most}, in ${when}.`}`;
}
export const limit = (name, { cold, night }, level, shortest) => `A day is cold in ${name} when its mean temperature, halfway between its low and its high, is under ${degrees(cold[level], 1)} °F. From 1991 to 2020, only ${level} in 100 winter days were. A night is cold when its low is under ${degrees(night[level], 1)} °F. A cold wave is ${shortest === 2 ? 'two' : 'three'} or more cold days in a row.`;

const day = (winter, d) => new Date((winterStart(winter) + d) * 864e5).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });
export const dayName = day;
// open: the winter is still running, so the sentences say what has happened so far
export function winterText(winter, runs, cold, nights, n, open = false) {
  const total = runs.reduce((a, [p, q]) => a + q - p + 1, 0), longest = runs.reduce((a, b) => !a || b[1] - b[0] > a[1] - a[0] ? b : a, null), far = open ? ' so far' : '', has = open ? 'has been' : 'was';
  const more = ` ${nights ? count(nights, 'night') : 'No night'} ${nights > 1 ? (open ? 'have been' : 'were') : has} cold.`;
  if (!n) return `The winter of ${named(winter)} has not started yet.`;
  if (!runs.length) return `There ${has} no cold wave${far}${cold ? `, but ${count(cold, 'cold day')} on ${cold === 1 ? 'its' : 'their'} own` : ' and no cold day'}.${more}`;
  const [a, b] = longest, length = b - a + 1, when = `from ${day(winter, a)} to ${day(winter, b)}`;
  return (runs.length === 1 ? `There ${has} one cold wave${far}, ${length} days long, ${when}.` : `There ${open ? 'have been' : 'were'} ${runs.length} cold waves${far} with ${total} days in all. The longest lasted ${length} days, ${when}.`) + more;
}
// What the winter that is still running has had, after the sentence about the last whole one
export function soFar(measure, value) {
  if (measure === 'lowest') return `This winter has fallen to ${degrees(round(value))} °F so far.`;
  if (measure === 'longest') return value ? `The longest one of this winter has lasted ${count(value, 'day')} so far.` : 'This winter has had none so far.';
  return `This winter has had ${value || 'none'} so far.`;
}
export function dayText(winter, d, { low, high, flags }, runs, bits) {
  const run = runs.find(([a, b]) => d >= a && d <= b), kind = run ? `Day ${d - run[0] + 1} of a cold wave of ${run[1] - run[0] + 1}` : flags[d] & bits.cold ? 'Cold day' : '';
  return `<b>${day(winter, d)}</b><br>Low ${degrees(low[d])} °F, high ${degrees(high[d])} °F${flags[d] & bits.night ? '<br>A cold night' : ''}${kind ? `<br>${kind}` : ''}`;
}

export function mapText(measure, winter, average, above, below, first, complete) {
  const open = winter > complete, n = round(average), who = 'the average person in the lower 48 states', w = named(winter), few = ['one winter', 'two winters', 'three winters', 'four winters'];
  const words = { longest: ['a longer one', 'a shorter one'], lowest: ['a lower one', 'a higher one'] }[measure] ?? ['more', 'fewer'], rank = (k, word) => k === 0 ? ` No winter ${since(first)} had ${word}.` : ` Only ${few[k - 1]} ${since(first)} had ${word}.`;
  const place = open ? '' : above < 5 ? rank(above, words[0]) : below < 5 ? rank(below, words[1]) : '';
  if (measure === 'longest') return `For ${who}, the longest cold wave of the winter of ${w} ${open ? 'has lasted' : 'lasted'} ${count(n, 'day')}${open ? ' so far' : ''}.${place}`;
  if (measure === 'lowest') return `For ${who}, the lowest temperature of the winter of ${w} ${open ? 'has been' : 'was'} ${degrees(n)} °F${open ? ' so far' : ''}.${place}`;
  return `${who[0].toUpperCase() + who.slice(1)} ${open ? 'has had' : 'had'} ${MEASURES[measure].say(n)} in the winter of ${w}${open ? ' so far' : ''}.${place}`;
}
export const SOURCE = through => `Source: omar-rosales.github.io/cold-waves, with temperatures from NOAA nClimGrid-Daily through ${longDate(through)}.`;
export const methods = ({ through, level, shortest, zip }) => `Daily temperatures came from the Cold Wave Finder (Rosales, 2026, omar-rosales.github.io/cold-waves, data through ${longDate(through)}). It takes the lowest and the highest temperature of each day from NOAA’s nClimGrid-Daily, on a grid of about 5 km, and averages them over each county with weights for where people lived in 2020. NOAA’s days end in the morning, so the high of a calendar day was taken from NOAA’s next day, and its low was the average of NOAA’s lows for that day and the next.${zip ? ' Each ZIP code got the county where most of its people live.' : ''} A cold day was a day from November to March with a mean temperature, the average of its low and its high, below the county’s own ${level}th percentile for the November to March days of 1991 to 2020. A cold night was defined in the same way with the lowest temperature of the day. A cold wave was ${shortest === 2 ? 'two' : 'three'} or more cold days in a row. Days from April to October were not counted.`;
