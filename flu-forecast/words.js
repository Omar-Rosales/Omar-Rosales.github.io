// The words and small tables around the chart. Everything here returns text or HTML, so that the page and
// tools/make_flu_chart.mjs say the same thing.
import { ILL } from './disease.js';
import { about, count, day, longDate, outcome, seasonName, seasonOf, series, shortDate, week } from './figure.js';

export const HEADLINE = 2;          // the headline and the map look at the third week, which ends about two weeks from now
const DAY = 864e5;

export const nameOf = p => p.id === 'US' ? 'United States' : p.name;
export const inPlace = p => p.id === 'US' || p.id === '11' ? `the ${nameOf(p)}` : nameOf(p);
const people = n => about(n) === '1' ? '1 person' : `${about(n)} people`;
export const range = q => `${about(q[0])} to ${about(q[4])}`;
// In the states, the range held about as often as it should in the three winters of the test. Its misses were mostly counts above it
const held80 = (place, t) => ILL.key === 'flu' && place.id !== 'US' && [11, 0, 1].includes(new Date(t).getUTCMonth()) ? 'In past winters, the real number landed inside such a range about 8 times out of 10. When it missed, it was mostly higher.' : 'The real number should land inside it 8 times out of 10.';
const list = words => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

// A forecast is old when its four weeks have passed. That is normal in summer, when there is nothing to forecast.
export const old = (index, today) => week(day(index.ref), 3) < today;
export const over = (index, today) => old(index, today) && !!ILL.rests && new Date(today).getUTCMonth() >= ILL.rests[0] && new Date(today).getUTCMonth() <= ILL.rests[1];
// CDC shares the counts of a week on the Wednesday after it, so the next ones come 11 days after the newest week
export function timing(index, today) {
  const due = day(index.through) + 11 * DAY;
  return today > due + 8 * DAY ? 'CDC’s counts for the last weeks have not arrived here yet.' : today > due + DAY ? 'The next forecast comes as soon as CDC shares new counts.' : `The next forecast is due on ${longDate(due)}.`;
}

// place: one entry of data/index.json
export function now(place, index, today) {
  const ref = day(index.ref), k = HEADLINE, last = place.last.at(-1), known = longDate(week(ref, -1));
  const rows = place.q.map((q, i) => `<tr><th scope="row">${shortDate(week(ref, i))}</th><td>${about(q[2])}</td><td>${range(q)}</td></tr>`).join('');
  const table = `<table class="weeks"><thead><tr><th scope="col">Week ending</th><th scope="col">Best guess</th><th scope="col">Likely range</th></tr></thead><tbody>${rows}</tbody></table>`;
  if (today && old(index, today)) return `<p class="answer">${over(index, today) ? `The ${ILL.word} season is over. New forecasts start in ${ILL.next}.` : 'This forecast is out of date. CDC’s new counts have not arrived here yet.'}</p>
<p>The last forecast for ${inPlace(place)} used the counts through ${known}. You can look back at all the others.</p>
${table}`;
  return `<p class="answer">About <b>${people(place.q[k][2])}</b> in ${inPlace(place)} will probably be hospitalized with ${ILL.with} in the week ending ${longDate(week(ref, k))}.</p>
<p>The likely range is ${range(place.q[k])}. ${held80(place, week(ref, k))}${last === null ? '' : ` The last count was ${count(last)}, for the week ending ${known}.${place.full > last * 1.03 && about(place.full) !== about(last) ? ` Late reports will probably raise it to about ${about(place.full)}.` : ''}`}</p>
${table}
${today ? `<p class="small">${timing(index, today)}</p>` : ''}`;
}

// The text next to the chart on the home page
export function home(place, index, today) {
  const ref = day(index.ref), q = place.q[HEADLINE];
  return over(index, today) ? `<h3>Forecast the flu</h3>
<p>From October to May this page forecasts flu hospital admissions for every state. It produces a new forecast each week and reports its own accuracy. The season is over, so the full record of how the forecasts performed is now available.</p>`
    : `<h3>This week’s flu forecast</h3>
<p>About ${people(q[2])} in ${inPlace(place)} will probably be hospitalized with the flu in the week ending ${longDate(week(ref, HEADLINE))}. The likely range is ${range(q)}. The forecast covers every state, updates automatically each week and reports its own accuracy.</p>`;
}

// Where every state is heading. Changes of a few people say little, so they count as steady.
export const STEPS = [
  { id: 'fall2', mark: '▼▼', say: 'Down more than 25%' }, { id: 'fall1', mark: '▼', say: 'Down 10 to 25%' }, { id: 'flat', mark: '●', say: 'About the same' },
  { id: 'rise1', mark: '▲', say: 'Up 10 to 25%' }, { id: 'rise2', mark: '▲▲', say: 'Up more than 25%' }];
export function heading(place) {
  const last = place.full, next = place.q[HEADLINE][2], change = next / last - 1;
  if (last === null || Math.abs(next - last) < 5 || Math.abs(change) < .1) return STEPS[2];
  return STEPS[change < -.25 ? 0 : change < 0 ? 1 : change <= .25 ? 3 : 4];
}

// What became of the forecast that the chart shows. The table under it has the numbers.
const WORDS = ['none', 'one', 'two', 'three', 'four'], first = w => w[0].toUpperCase() + w.slice(1);
export function verdict(place, n) {
  const due = outcome(place, n).filter(o => o.came !== null), inside = due.filter(o => o.where === 'inside').length, made = week(day(place.made[n].ref), -1);
  const landed = inside === due.length ? ['', 'it', 'both', 'all three'][due.length] : WORDS[inside];
  return `This forecast used the counts through ${longDate(made)}, ${new Date(made).getUTCFullYear()}. ${!due.length ? 'None of its four weeks has a count yet.'
    : due.length < 4 ? `${first(WORDS[due.length])} of its four weeks ${due.length === 1 ? 'has' : 'have'} a count, and ${due.length === 1 && !inside ? 'it missed' : `${landed} landed in`} the likely range.`
    : `${inside === 4 ? 'All four' : `${first(WORDS[inside])} of the four`} counts landed in the likely range.`}`;
}
export function results(place, n) {
  const cell = o => o.came === null ? '<td class="wait">Not yet</td>' : `<td class="${o.where}">${count(o.came)}<span>${o.where}</span></td>`;
  return `<table class="weeks"><thead><tr><th scope="col">Week ending</th><th scope="col">Best guess</th><th scope="col">Likely range</th><th scope="col">What happened</th></tr></thead><tbody>${outcome(place, n).map(o => `<tr><th scope="row">${shortDate(o.t)}</th><td>${about(o.q[2])}</td><td>${range(o.q)}</td>${cell(o)}</tr>`).join('')}</tbody></table>`;
}

// For people who cannot see the chart
export function describe(place, entry, n) {
  const f = place.made[n], known = week(day(f.ref), -1), s = seasonOf(day(f.ref)), last = f.seen.at(-1);
  return `Line chart of weekly ${ILL.word} hospital admissions in ${inPlace(entry)} in the ${seasonName(s)} season, with earlier seasons behind it. ${last === null ? '' : `The count for the week ending ${longDate(known)} was ${count(last)}. `}The forecast for the next four weeks is ${list(f.q.map(q => about(q[2])))}.`;
}

// ---- how good the forecasts were ----
const percent = v => `${Math.round(v * 100)}%`;
export function held(score) {
  return `<figure class="held"><figcaption>How often the likely range held, and the typical error of the best guess</figcaption>
<div class="cols"><span></span><span>Counts inside the range</span><span>Usual miss</span></div>
${['One week ahead', 'Two weeks', 'Three weeks', 'Four weeks'].map((say, k) => `<div><span>${say}</span><i style="--v:${(score.inside[k] * 100).toFixed(1)}%"></i><b>${percent(score.inside[k])}</b><small>${percent(score.off[k])}</small></div>`).join('\n')}
<p>The line marks 80%, the share that a likely range is designed to contain. Half of the best guesses missed by less than the usual miss.</p></figure>`;
}
export function errors(score, launch) {
  const MOST = 1.2, spot = v => `${(Math.min(v, MOST) / MOST * 100).toFixed(1)}%`, rows = Object.entries(score.seasons).filter(([, v]) => v).map(([s, v]) => ({ say: +s === seasonOf(launch) ? `${seasonName(+s)} before launch` : seasonName(+s), ...v }));
  rows.push({ say: `Live since ${shortDate(launch).slice(0, 3)} ${new Date(launch).getUTCFullYear()}`, ...(score.live ?? { none: true }) });
  return `<figure class="errs"><figcaption>Error as a share of the error of CDC’s baseline</figcaption>
<p class="marks"><span><i class="ours"></i>This forecast</span><span><i class="cdc"></i>CDC’s combined forecast</span></p>
${rows.map(r => `<div><span>${r.say}</span>${r.none ? '<em>No counts yet</em>' : `<p style="--a:${spot(r.ours)};--b:${spot(r.combined)}"><i class="cdc"></i><i class="ours"></i></p><b>${percent(r.ours)}</b><small>${percent(r.combined)}</small>`}</div>`).join('')}
<p>Lower is better. At 100%, where the line is, a forecast is no better than the baseline.</p></figure>`;
}
