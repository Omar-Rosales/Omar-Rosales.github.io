// Every sentence about the numbers
export const count = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const longDate = t => new Date(t + 'T00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
const round = v => Math.round(v);
export const tenth = v => v.toFixed(1);

// top is the value that gets the brightest color on the map. floor is where the bars of the chart start.
export const MEASURES = {
  days: { name: 'Days in a heat wave', top: 40, step: 10, say: n => count(n, 'day') + ' in a heat wave', bracket: v => `${tenth(v)} days a summer` },
  hot: { name: 'Hot days', top: 50, step: 10, say: n => count(n, 'hot day'), bracket: v => `${tenth(v)} days a summer` },
  night: { name: 'Hot nights', top: 60, step: 20, say: n => count(n, 'hot night'), bracket: v => `${tenth(v)} nights a summer` },
  longest: { name: 'Longest heat wave', top: 20, step: 5, say: n => n ? `a heat wave of ${count(n, 'day')}` : 'no heat wave', bracket: v => `${tenth(v)} days` },
  'over-100': { name: 'Days that felt like 100 °F or more', top: 80, step: 20, say: n => count(n, 'day') + ' that felt like 100 °F or more', bracket: v => `${tenth(v)} days a summer` },
  highest: { name: 'Highest heat index', top: 120, floor: 70, step: 10, say: n => `a highest heat index of ${n} °F`, bracket: v => `${round(v)} °F` },
};
export const LEVELS = { 5: 'the hottest 5%', 10: 'the hottest 10%' };

export const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
export const full = c => `${c.name}, ${c.state}`;

// What the numbers of one county say. then and now are the averages of the first and the latest 20 summers.
export function answer(name, measure, { then, now, spans }) {
  const a = round(then), b = round(now), b1 = t => `<b>${t}</b>`, early = `From ${spans[0][0]} to ${spans[0][1]} it`;
  const same = a === b, usual = 'in an average summer';
  if (measure === 'highest') return same ? `The heat index in ${name} peaks at ${b1(b + ' °F')} ${usual}, the same as from ${spans[0][0]} to ${spans[0][1]}.` : `The heat index in ${name} now peaks at ${b1(b + ' °F')} ${usual}. ${early} peaked at ${b1(a + ' °F')}.`;
  if (measure === 'longest') return same ? `The longest heat wave in ${name} lasts ${b1(count(b, 'day'))} ${usual}, the same as from ${spans[0][0]} to ${spans[0][1]}.` : `The longest heat wave in ${name} now lasts ${b1(count(b, 'day'))} ${usual}. ${early} lasted ${b1(a)}.`;
  // A rounded zero can still be a hot day every few years
  const some = (v, one) => { const n = round(v); return n ? count(n, one) : v ? `less than one ${one}` : `no ${one}s`; }, many = v => v >= .5 && round(v) !== 1;
  const what = { days: v => `${b1(some(v, 'day'))} in a heat wave`, hot: v => b1(some(v, 'hot day')), night: v => b1(some(v, 'hot night')), 'over-100': v => `${b1(some(v, 'day'))} that ${many(v) || !v ? 'feel' : 'feels'} like 100 °F or more` }[measure];
  return same ? `${name} has ${what(now)} ${usual}, about as many as from ${spans[0][0]} to ${spans[0][1]}.` : `${name} now has ${what(now)} ${usual}. ${early} had ${b1(a || (then ? 'less than one' : 'none'))}.`;
}
// The latest summer and the one with the most
export function records(measure, values, first, last, complete) {
  const latest = values[last - first], most = Math.max(...values), years = values.flatMap((v, i) => v === most ? [first + i] : []), open = last > complete;
  const when = years.length > 2 ? `${years.length} summers` : years.join(' and '), top = years.includes(last), alone = top && years.length === 1;
  if (!most) return `It has had none since ${first}.`;
  if (measure === 'highest') return `The summer of ${last} ${open ? 'has ' : ''}peaked at ${latest} °F${open ? ' so far' : ''}${alone ? `, the highest since ${first}.` : top ? `. No summer since ${first} was hotter.` : `. The highest was ${most} °F, in ${when}.`}`;
  if (measure === 'longest') return latest ? `The longest one in ${last}${open ? ' so far' : ''} lasted ${count(latest, 'day')}${alone ? `, the record since ${first}.` : top ? `. None since ${first} was longer.` : `. The record is ${count(most, 'day')}, in ${when}.`}` : `The summer of ${last} ${open ? 'has had' : 'had'} none${open ? ' so far' : ''}. The record is ${count(most, 'day')}, in ${when}.`;
  return `The summer of ${last} ${open ? 'has had' : 'had'} ${latest || 'none'}${open ? ' so far' : ''}${alone ? `, the most since ${first}.` : top ? `. No summer since ${first} had more.` : `. The most was ${most}, in ${when}.`}`;
}
export const limit = (name, { heat }, level, shortest) => `A day is hot in ${name} when its heat index goes over ${heat[level]} °F. From 1991 to 2020, only ${level} in 100 summer days did. A heat wave is ${shortest === 2 ? 'two' : 'three'} or more hot days in a row.`;

const day = (year, d) => new Date(Date.UTC(year, 4, 1 + d)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });
export const dayName = day;
export function summerText(year, runs, hot, nights, n) {
  const total = runs.reduce((a, [p, q]) => a + q - p + 1, 0), longest = runs.reduce((a, b) => !a || b[1] - b[0] > a[1] - a[0] ? b : a, null);
  const more = ` ${nights ? count(nights, 'night') : 'No night'} ${nights === 1 || !nights ? 'was' : 'were'} hot.`;
  if (!n) return `The summer of ${year} has not started yet.`;
  if (!runs.length) return `There was no heat wave${hot ? `, but ${count(hot, 'hot day')} on ${hot === 1 ? 'its' : 'their'} own` : ' and no hot day'}.${more}`;
  const [a, b] = longest, length = b - a + 1, when = `from ${day(year, a)} to ${day(year, b)}`;
  return (runs.length === 1 ? `There was one heat wave, ${length} days long, ${when}.` : `There were ${runs.length} heat waves with ${total} days in all. The longest lasted ${length} days, ${when}.`) + more;
}
export function dayText(year, d, { heat, low, flags }, runs, bits) {
  const run = runs.find(([a, b]) => d >= a && d <= b), kind = run ? `Day ${d - run[0] + 1} of a heat wave of ${run[1] - run[0] + 1}` : flags[d] & bits.hot ? 'Hot day' : '';
  return `<b>${day(year, d)}</b><br>Felt like ${round(heat[d])} °F<br>Night down to ${round(low[d])} °F${flags[d] & bits.night ? ', a hot night' : ''}${kind ? `<br>${kind}` : ''}`;
}

export function mapText(measure, year, average, rank, total, complete) {
  const open = year > complete, n = round(average), who = 'the average person in the lower 48 states', more = { longest: 'a longer one', highest: 'a higher peak' }[measure] ?? 'more';
  const place = open || rank > 5 ? '' : rank === 1 ? ` No summer since 1979 had ${more}.` : ` Only ${['one summer', 'two summers', 'three summers', 'four summers'][rank - 2]} since 1979 had ${more}.`;
  if (measure === 'longest') return `For ${who}, the longest heat wave of the summer of ${year} ${open ? 'has lasted' : 'lasted'} ${count(n, 'day')}${open ? ' so far' : ''}.${place}`;
  if (measure === 'highest') return `For ${who}, the heat index ${open ? 'has peaked' : 'peaked'} at ${n} °F in the summer of ${year}${open ? ' so far' : ''}.${place}`;
  return `${who[0].toUpperCase() + who.slice(1)} ${open ? 'has had' : 'had'} ${{ days: `${count(n, 'day')} in a heat wave`, hot: count(n, 'hot day'), night: count(n, 'hot night'), 'over-100': `${count(n, 'day')} that felt like 100 °F or more` }[measure]} in the summer of ${year}${open ? ' so far' : ''}.${place}`;
}
export const SOURCE = through => `Source: omar-rosales.github.io/heat-waves, with temperatures from NOAA nClimGrid-Daily and humidity from gridMET through ${longDate(through)}.`;
export const methods = ({ through, level, shortest, zip }) => `Daily heat came from the Heat Wave Finder (Rosales, 2026, omar-rosales.github.io/heat-waves, data through ${longDate(through)}). It combines the highest temperature of each day from NOAA’s nClimGrid-Daily with the average humidity of the day from gridMET, on grids of about 4 km, into a heat index by the steps of the National Weather Service. The humidity of 2010 to 2026 is corrected with records from 183 airports. It averages the heat index over each county with weights for where people lived in 2020.${zip ? ' Each ZIP code got the county where most of its people live.' : ''} A hot day was a day from May to September with a heat index above the county’s own ${100 - level}th percentile for the summers of 1991 to 2020. A hot night was defined in the same way with the lowest temperature of the day. A heat wave was ${shortest === 2 ? 'two' : 'three'} or more hot days in a row.`;
