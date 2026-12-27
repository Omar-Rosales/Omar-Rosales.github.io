// The cancer pattern explorer: CDC's county rates on a map and as a space-time cube, with the patterns, the changes and the trends of the states
import { dictionaryCsv, readMe } from '../assets/download.js';
import { zip } from '../assets/zip.js';
import { STATES } from '../deprivation-index/data.js';
import { COLORS, counties as outlinesOf } from '../hot-spots/map.js';
import { counties as countyList, Store } from '../places/store.js';
import { $, busy, chart, copyText, fileName, Finder, forget, handOver, leave, option, picture, tip, toCsv, tooOld, Years } from '../places/ui.js';
import { trend } from '../trend-charts/trends.js';
import { countyChart, spark, stateChart } from './charts.js';
import { fileOf, short, span, unpack } from './data.js';
import { analyze, HALF, LEAST, shown } from './patterns.js';
import { MISSING, QUIET, Stage } from './stage.js';

const store = new Store(new URL('data/', import.meta.url)), spots = new Store(new URL('../hot-spots/data/', import.meta.url)), SOURCE = 'Rates: U.S. Cancer Statistics, CDC and NCI. Made with omar-rosales.github.io/cancer-patterns';
const EVENT = { I: { lead: 'new cases of', cases: 'new cases', one: 'New cases' }, M: { lead: 'deaths from', cases: 'deaths', one: 'Deaths' } }, AMONG = { B: '', F: ' among women', M: ' among men' };
const SAY = { all: 'all cancers', lung: 'lung and bronchus cancer', colorectal: 'colon and rectum cancer', breast: 'female breast cancer', prostate: 'prostate cancer', pancreas: 'pancreatic cancer', liver: 'liver and bile duct cancer', melanoma: 'melanoma of the skin', kidney: 'kidney and renal pelvis cancer', bladder: 'urinary bladder cancer', nhl: 'non-Hodgkin lymphoma', leukemia: 'leukemia', uterus: 'uterine cancer', ovary: 'ovarian cancer', cervix: 'cervical cancer', thyroid: 'thyroid cancer', oral: 'oral cavity and pharynx cancer', esophagus: 'esophageal cancer', stomach: 'stomach cancer', brain: 'brain and nervous system cancer', myeloma: 'myeloma', larynx: 'laryngeal cancer', hodgkin: 'Hodgkin lymphoma', testis: 'testicular cancer', mesothelioma: 'mesothelioma' };
// The colors. Rates run from dark to light, hot is red and cold is blue as in the hot spot tracker, and a fall is green where a rise is amber.
const RATE = ['#1c2c52', '#23407a', '#2a57a5', '#2f72cf', '#4a93ec', '#86bbf7', '#d3e6ff'], HOT = ['#ffb27a', '#ff8552', '#ff3d2e'], COLD = ['#93d3ff', '#58b4f5', '#1f8fff'], SURE = ['90%', '95%', '99%'];   // the confidence of a hot or cold spot
const CHANGE = ['#19c8ad', '#3e9d91', '#5d6b84', '#cb8c44', '#ffa63a'];   // five steps around the change of the country, from a faster fall to a slower one or a rise
const FEW = '#262f40', DIM = '#202836', LOWEST = '#2f72cf',   // LOWEST: the lowest seventh of the rates in the cube, where the darkest blue of the map would not show
  ORDER = ['new', 'consecutive', 'intensifying', 'persistent', 'diminishing', 'sporadic', 'oscillating', 'historical'], NAME = Object.fromEntries(ORDER.map(p => [p, p[0].toUpperCase() + p.slice(1)]));
const TREND = { down: ['#3ad6bd', 'falling'], up: ['#ffb14a', 'rising'], flat: ['#9aa6ba', 'level'], none: ['#4a5568', 'too few years'] };
// Where each state sits in the grid of states: column and row
const GRID = { AK: [0, 0], ME: [10, 0], WI: [5, 1], VT: [9, 1], NH: [10, 1], WA: [0, 2], ID: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2], IL: [5, 2], MI: [6, 2], NY: [8, 2], MA: [9, 2], OR: [0, 3], NV: [1, 3], WY: [2, 3], SD: [3, 3], IA: [4, 3], IN: [5, 3], OH: [6, 3], PA: [7, 3], NJ: [8, 3], CT: [9, 3], RI: [10, 3], CA: [0, 4], UT: [1, 4], CO: [2, 4], NE: [3, 4], MO: [4, 4], KY: [5, 4], WV: [6, 4], VA: [7, 4], MD: [8, 4], DE: [9, 4], AZ: [1, 5], NM: [2, 5], KS: [3, 5], AR: [4, 5], TN: [5, 5], NC: [6, 5], SC: [7, 5], DC: [8, 5], OK: [3, 6], LA: [4, 6], MS: [5, 6], AL: [6, 6], GA: [7, 6], HI: [0, 7], TX: [3, 7], FL: [8, 7] };

const state = { event: 'M', cancer: 'lung', sex: 'B', wanted: 'B', lens: 'hot', view: 'map', t: 8, place: -1, area: 'US', only: null };   // wanted: the sex that was asked for, where a cancer has it
let index, ids, near, names, people, stage, years, finder, now = null, asked = 0, placeGeo = null, stateGeo = null;
const n0 = v => Math.round(v).toLocaleString('en-US'), n1 = v => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const percent = v => `${Math.abs(v) < 9.95 ? Math.abs(v).toFixed(1).replace(/\.0$/, '') : Math.round(Math.abs(v))}%`, many = (n, word) => `${n0(n)} ${word}${n === 1 ? '' : word.endsWith('y') ? '' : 's'}`.replace(/y$/, n === 1 ? 'y' : 'ies');
const nameOf = i => { const c = names.get(ids[i]); return c ? `${c.name}, ${c.state}` : ids[i]; }, areaName = a => a === 'US' ? 'United States' : STATES[a][1], areaShort = a => a === 'US' ? 'U.S.' : STATES[a][0];
const what = () => `${EVENT[state.event].lead} ${SAY[state.cancer]}${cancerOf().files[state.event] && Object.keys(cancerOf().files[state.event]).length > 1 ? AMONG[state.sex] : ''}`, cancerOf = () => index.cancers.find(c => c.key === state.cancer);
const per = () => `${EVENT[state.event].cases} per 100,000 people a year`, perYear = () => `${EVENT[state.event].cases} per 100,000 people`,   // the rate of a five-year period is a yearly rate, and that of one year needs no such word
  settings = () => ({ alpha: +$('alpha').value, correct: $('correct').checked });
const press = (id, value) => { for (const b of $(id).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value === value)); };

// ---- what the colors are ----
const klass = v => { let k = 0; while (k < now.breaks.length && v >= now.breaks[k]) k++; return k; };
const changeColor = v => { let k = 0; while (k < 4 && v >= now.steps[k]) k++; return CHANGE[k]; }, signed = v => v < 0 ? `\u2212${-v}%` : v > 0 ? `+${v}%` : '0%';
const matches = i => { if (!state.only) return true; const q = now.r.places[i]; return q.kind === state.only.kind && q.pattern === state.only.pattern; };
function colors() {
  const { d, r } = now, T = d.T, lens = state.lens;
  if (lens === 'rate') return { fill: i => { const v = d.rate[i * T + state.t]; return Number.isNaN(v) ? null : RATE[klass(v)]; }, bin: (i, t) => { const v = d.rate[i * T + t]; if (Number.isNaN(v)) return null; const k = klass(v); return k === 0 ? LOWEST : k === 6 ? RATE[6] : null; } };
  if (lens === 'hot') { const color = v => v === 9 ? null : v > 0 ? HOT[v - 1] : v < 0 ? COLD[-v - 1] : QUIET; return { fill: i => color(r.level[i * T + state.t]), bin: (i, t) => { const v = r.level[i * T + t]; return v === 9 || v === 0 ? null : color(v); } }; }
  if (lens === 'patterns') { const color = i => { const q = r.places[i]; return q.kind ? (matches(i) ? COLORS[q.kind][q.pattern] : DIM) : q.few ? FEW : q.tested ? (state.only ? DIM : QUIET) : null; }; return { fill: color, bin: (i, t) => { const q = r.places[i], s = r.spot[i * T + t]; return q.kind && matches(i) && (s === 1 || s === -1) ? COLORS[s === 1 ? 'hot' : 'cold'][q.pattern] ?? COLORS[q.kind][q.pattern] : null; } }; }
  return { fill: i => { const v = r.own.percent[i]; return Number.isNaN(v) ? null : $('sure').checked && r.own.sign[i] === 0 ? QUIET : changeColor(v); }, bin: () => null };
}
function paint() {
  const { d } = now, end = d.windows.map(w => +w.slice(5)); stage.show({ ...colors(), heights: end.map(v => v - end[0]), labels: [span(d.windows[0]), span(d.windows.at(-1))], chosen: state.place });
  $('map').dataset.move = state.view === 'cube' ? 'turn' : stage.zoom > 1 ? 'pan' : ''; $('zoomout').disabled = stage.zoom === 1; $('whole').hidden = state.view !== 'map' || stage.zoom === 1;
}

// ---- the words around the map ----
const first = () => now.d.windows[0], last = () => now.d.windows.at(-1), whole = () => state.lens === 'patterns' || state.lens === 'change' || state.view === 'cube';
const title = () => { const text = what(); return `${text[0].toUpperCase()}${text.slice(1)}, ${whole() ? `${first().slice(0, 4)} to ${last().slice(5)}` : span(now.d.windows[state.t])}`; };
// The states whose counties have no published rate in a period
function unpublished(t) { const { d } = now, open = new Set(), all = new Set(); ids.forEach((c, i) => { all.add(c.slice(0, 2)); if (d.why[i * d.T + t] !== 2) open.add(c.slice(0, 2)); }); return [...all].filter(s => !open.has(s)).map(s => STATES[s][1]); }
const listing = list => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
function story() {
  const { d, r, us } = now, T = d.T, t = state.t, w = span(d.windows[t]), gone = t => { const list = unpublished(t); return list.length ? ` ${listing(list)} ${list.length > 1 ? 'do' : 'does'} not publish ${state.event === 'I' ? 'new cases' : 'deaths'} by county for this period.` : ''; };
  if (state.lens === 'rate') {
    const have = []; for (let i = 0; i < d.n; i++) { const v = d.rate[i * T + t]; if (!Number.isNaN(v)) have.push(v); } have.sort((a, b) => a - b);
    return `In ${w} the country had ${n1(us[t])} ${per()}. CDC gives a rate for ${n0(have.length)} of ${n0(d.n)} counties, and half of them lie between ${n1(have[Math.floor(have.length / 4)])} and ${n1(have[Math.floor(have.length * 3 / 4)])}.${gone(t)}${now.ok ? '' : ` Fewer than half of the counties have a rate, so hot spots are not looked for.`}`;
  }
  if (state.lens === 'hot') { const q = r.periods[t]; return state.view === 'cube' ? `Each layer of the cube is one period, with ${span(first())} at the bottom. In ${span(last())}, ${many(r.periods[T - 1].hot, 'county')} are part of a hot spot and ${n0(r.periods[T - 1].cold)} part of a cold spot.` : `In ${w}, ${many(q.hot, 'county')} ${q.hot === 1 ? 'is' : 'are'} part of a hot spot and ${n0(q.cold)} part of a cold spot, of ${n0(q.tested)} with a rate.${gone(t)}`; }
  if (state.lens === 'patterns') {
    const sum = o => Object.values(o).reduce((a, b) => a + b, 0), stay = k => (r.tally[k].persistent ?? 0) + (r.tally[k].intensifying ?? 0) + (r.tally[k].diminishing ?? 0), moved = (r.tally.hot.intensifying ?? 0) + (r.tally.cold.intensifying ?? 0), lasting = stay('hot') + stay('cold');
    return `Over the nine periods between ${first().slice(0, 4)} and ${last().slice(5)}, ${many(sum(r.tally.hot), 'county')} ended in a hot spot and ${n0(sum(r.tally.cold))} in a cold spot. ${n0(lasting)} of them were part of their spot in nearly every period${lasting ? `, and ${moved ? n0(moved) : 'none'} of those moved further from the country` : ''}. About ${(r.tally.people.hot / 1e6).toFixed(1)} million people live in the hot spots.`;
  }
  const a = us[0], b = us[T - 1], down = Array.from(r.own.sign).filter(s => s === -1).length, up = Array.from(r.own.sign).filter(s => s === 1).length, tested = Array.from(r.own.sign).filter(s => s !== 9).length;
  return `Between ${span(first())} and ${span(last())} the rate of the country ${b < a ? 'fell' : b > a ? 'rose' : 'stayed'} ${b === a ? 'the same' : percent((b / a - 1) * 100)}, from ${n1(a)} to ${n1(b)} ${per()}. ${many(down, 'county')} fell and ${n0(up)} rose by more than chance explains, of ${n0(tested)} with a rate in both periods.`;
}
const NOW = { rate: () => `${EVENT[state.event].one} per 100,000 people a year, from five years of records and adjusted for age.${state.view === 'cube' ? ' The cube shows the highest and the lowest seventh of all rates.' : ''}`, hot: () => 'Red counties and their neighbors together have higher rates than chance explains, and blue ones have lower rates.', patterns: () => `How each hot or cold spot behaved over the nine periods.${state.only ? ` Only ${NAME[state.only.pattern].toLowerCase()} ${state.only.kind} spots are colored.` : ''}`, change: () => `How much the rate of each county rose or fell between ${span(first())} and ${span(last())}. The middle color is the change of the whole country.` };
function legend() {
  const { d, r } = now, T = d.T, swatch = (c, text) => `<span><i style="background:${c}"></i>${text}</span>`, none = swatch(MISSING, 'No rate'); let html = '';
  if (state.lens === 'rate') { const b = now.breaks.map(n1); html = state.view === 'cube' ? `<div class="steps"><h3>Per 100,000 a year</h3>${swatch(RATE[6], `${b[5]} or more, the highest seventh`)}${swatch(LOWEST, `under ${b[0]}, the lowest seventh`)}</div>` : `<div class="steps"><h3>Per 100,000 a year</h3>${RATE.map((c, k) => swatch(c, k === 0 ? `under ${b[0]}` : k === 6 ? `${b[5]} or more` : `${b[k - 1]} to ${b[k]}`)).join('')}${none}</div>`; }
  else if (state.lens === 'hot') {
    const count = v => { let k = 0; for (let i = 0; i < d.n; i++) for (let t = state.view === 'cube' ? 0 : state.t; t <= (state.view === 'cube' ? T - 1 : state.t); t++) if (r.level[i * T + t] === v) k++; return k; };
    html = [['Hot spots', HOT, 1], ['Cold spots', COLD, -1]].map(([name, list, side]) => `<div class="steps"><h3>${name}</h3>${[2, 1, 0].map(k => swatch(list[k], `${SURE[k]} confidence <b>${n0(count((k + 1) * side))}</b>`)).join('')}</div>`).join('') + `<div class="steps">${swatch(QUIET, 'Neither')}${none}</div>`;
  } else if (state.lens === 'patterns') {
    html = ['hot', 'cold'].map(kind => { const list = ORDER.filter(p => r.tally[kind][p]); return list.length ? `<div><h3>${kind === 'hot' ? 'Hot spots' : 'Cold spots'}</h3>${list.map(p => `<button type="button" data-kind="${kind}" data-pattern="${p}" aria-pressed="${state.only?.kind === kind && state.only.pattern === p}"><i style="background:${COLORS[kind][p]}"></i>${NAME[p]} <b>${n0(r.tally[kind][p])}</b></button>`).join('')}</div>` : ''; }).join('') + `<div class="steps">${swatch(QUIET, 'No pattern')}${r.tally.few ? swatch(FEW, 'Too few periods') : ''}${none}</div>`;
  } else { const e = now.steps.map(signed); html = `<div class="steps"><h3>Change of the rate</h3>${[`below ${e[0]}`, `${e[0]} to ${e[1]}`, `${e[1]} to ${e[2]}, as the country`, `${e[2]} to ${e[3]}`, `above ${e[3]}`].map((text, k) => swatch(CHANGE[k], text)).join('')}${$('sure').checked ? swatch(QUIET, 'Within chance') : ''}${none}</div>`; }
  $('legend').innerHTML = html;
}
function words() {
  $('title').textContent = title(); $('now').textContent = NOW[state.lens](); $('mapsay').textContent = story(); legend();
  $('hint').textContent = state.view === 'cube' ? 'Drag sideways to turn the cube, or use the arrow keys. Select a column for its county.' : stage.zoom > 1 ? 'Drag to move the map. Select a county for its numbers.' : 'Select a county for its numbers. The plus button zooms in.';
  $('timebox').hidden = whole(); $('spin').hidden = state.view !== 'cube'; $('zoomin').hidden = $('zoomout').hidden = state.view === 'cube';
  $('map').setAttribute('aria-label', `${state.view === 'cube' ? 'Space-time cube' : 'Map'} of the counties of the United States. ${$('mapsay').textContent} The search box gives the numbers of one county in words.`);
}

// ---- one county ----
function patternWords(q) {
  if (q.kind) {
    const hot = q.kind === 'hot', spot = hot ? 'hot spot' : 'cold spot', count = hot ? q.hot : q.cold, of = `${count} of ${q.tested} periods`;
    return { new: `It became part of a ${spot} in the last period, for the first time.`, consecutive: `It has been part of a ${spot} in the last ${count} periods in a row, and not before.`, intensifying: `It has been part of a ${spot} in ${of}, and the spot moved further ${hot ? 'above' : 'below'} the country.`, persistent: `It has been part of a ${spot} in ${of}, without a clear change against the country.`, diminishing: `It has been part of a ${spot} in ${of}, and the spot moved closer to the country.`, sporadic: `It is part of a ${spot} now and was on and off before, in ${of}.`, oscillating: `It is part of a ${spot} now, and it was part of a ${hot ? 'cold' : 'hot'} spot in an earlier period.`, historical: `It was part of a ${spot} in ${of}, but not in the last one.` }[q.pattern];
  }
  if (q.few) return `CDC has its rate in only ${q.tested} of the nine periods, which is too few to name a pattern.`;
  const before = q.hot || q.cold; return `It was not part of a hot or cold spot in the last period${before ? `, though it was part of a ${q.hot ? 'hot' : 'cold'} spot in ${many(before, 'earlier period')}` : ''}.`;
}
function tell(i) {
  const { d, r, us } = now, T = d.T, k = i * T + T - 1, name = `<b>${esc(nameOf(i))}</b>`, have = [], out = []; for (let t = 0; t < T; t++) if (!Number.isNaN(d.rate[i * T + t])) have.push(t);
  if (!have.length) return `${name} has no published rate of ${what()} in any of the nine periods. ${d.why[k] === 1 ? 'CDC withholds a rate that rests on fewer than 16 cases.' : 'Its state does not publish these rates by county.'}`;
  if (Number.isNaN(d.rate[k])) out.push(`CDC gives no rate for ${name} in ${span(last())}, because ${d.why[k] === 1 ? 'it had fewer than 16 cases' : 'its state did not publish it'}. Its newest rate is ${n1(d.rate[i * T + have.at(-1)])} ${per()} in ${span(d.windows[have.at(-1)])}.`);
  else out.push(`${name} had ${n1(d.rate[k])} ${per()} in ${span(last())}, and the country had ${n1(us[T - 1])}. CDC's limits for the county are ${n1(d.low[k])} to ${n1(d.high[k])}.`);
  if (now.ok) out.push(patternWords(r.places[i]));
  const v = r.own.percent[i]; if (!Number.isNaN(v)) out.push(Math.abs(v) < .05 ? `Its rate is the same as in ${span(first())}.` : `Since ${span(first())} its rate ${v < 0 ? 'fell' : 'rose'} ${percent(v)}, ${r.own.sign[i] ? 'which is more than chance explains' : 'a change that chance could explain'}.`);
  if (now.ok && r.places[i].kind && r.around.size[i] > 1) out.push(`With its ${many(r.around.size[i] - 1, 'neighbor')} it went from ${r.around.before[i].toFixed(2)} to ${r.around.after[i].toFixed(2)} times the rate of the country.`);
  return out.join(' ');
}
function placeData(chosen = state.lens === 'rate' || state.lens === 'hot' ? state.t : -1) {
  const { d, r } = now, T = d.T, i = state.place, a = d.areas.indexOf(ids[i].slice(0, 2)), row = (list, at) => Array.from({ length: T }, (_, t) => list[at * T + t]);
  return { windows: d.windows, rate: row(d.rate, i), low: row(d.low, i), high: row(d.high, i), spots: now.ok ? Array.from({ length: T }, (_, t) => r.spot[i * T + t]) : Array(T).fill(0), state: row(d.five.rate, a), us: row(d.five.rate, 0), names: [names.get(ids[i])?.name.replace(/ (County|Parish|Borough|Census Area|Municipality)$/, '') ?? ids[i], areaShort(ids[i].slice(0, 2)), 'U.S.'], chosen };
}
function drawPlace() {
  if (state.place < 0) { $('place-chart').innerHTML = ''; placeGeo = null; return; }
  $('placesay').innerHTML = tell(state.place); placeGeo = chart('place-chart', countyChart, placeData(), w => Math.max(230, Math.min(300, w * .68)), `${nameOf(state.place)}: ${$('placesay').textContent}`);
}
function choose(i, move = false) {
  state.place = i; if (i >= 0) { const st = ids[i].slice(0, 2); if (state.area !== st) { state.area = st; drawState(); markGrid(); } if (move && state.view === 'map' && stage.zoom > 1) stage.frame([i, ...near[i]]); }
  drawPlace(); paint(); remember();
}

// ---- the states ----
// The joinpoint trend of one state or of the country. New cases of 2020 are shown but left out, as CDC and NCI do.
async function trendOf(a) {
  const { d } = now, years = [], rates = [], errors = [], all = { years: [], rates: [] };
  for (let y = 0; y < d.Y; y++) { const k = a * d.Y + y, v = d.year.rate[k]; if (Number.isNaN(v) || !(v > 0)) continue; all.years.push(d.first + y); all.rates.push(v); if (state.event === 'I' && d.first + y === 2020) continue; years.push(d.first + y); rates.push(v); errors.push(Math.max(.02, (d.year.high[k] - d.year.low[k]) / 3.92)); }
  if (years.length < 10 || years.at(-1) - years[0] + 1 - years.length > 3) return { ...all, kind: 'none' };
  const end = years.at(-1), fit = await trend({ years, rates, errors }, { choose: 'wbic', ranges: [[end - 9, end]] }), recent = fit.ranges[0];
  const lines = fit.estimates.map(e => { const out = []; for (let year = e.from; year <= e.to; year++) out.push([year, Math.exp(e.intercept.value + e.slope.value * year)]); return out; });
  return { ...all, kind: recent.p < .05 ? (recent.aapc > 0 ? 'up' : 'down') : 'flat', recent, segments: fit.segments, lines, joins: fit.segments.slice(1).map(s => s.from) };
}
async function trends(mine) {
  const { d } = now, out = []; for (let a = 0; a < d.A; a++) { out.push(await trendOf(a)); if (a % 13 === 12) await new Promise(next => setTimeout(next)); if (mine !== asked) return; }
  now.trends = out; drawGrid(); drawState();
}
const aapc = q => `${q.aapc < 0 ? '\u2212' : '+'}${Math.abs(q.aapc).toFixed(1)}%`;
function drawGrid() {
  const { d } = now; if (!now.trends) { $('grid').innerHTML = ''; $('gridsay').textContent = 'Fitting the trends'; return; }
  let top = 0; for (let a = 1; a < d.A; a++) for (const v of now.trends[a].rates) top = Math.max(top, v); const lastYear = d.first + d.Y - 1 - (state.event === 'I' ? 1 : 0), counts = { down: 0, up: 0, flat: 0, none: 0 };
  $('grid').innerHTML = d.areas.slice(1).map((code, k) => {
    const q = now.trends[k + 1], [abbr, name] = STATES[code], [col, row] = GRID[abbr]; counts[q.kind]++;
    const label = q.kind === 'none' ? `${name}. CDC publishes too few years of this rate for a trend.` : `${name}. ${n1(q.rates.at(-1))} ${perYear()} in ${q.years.at(-1)}, ${TREND[q.kind][1]}${q.kind === 'flat' ? '' : ` ${percent(q.recent.aapc)} a year`} since ${q.recent.from}.`;
    return `<button type="button" class="tile ${q.kind}" data-area="${code}" style="grid-column:${col + 1};grid-row:${row + 1}" aria-pressed="${state.area === code}" aria-label="${esc(label)}"><b>${abbr}</b><svg viewBox="0 0 40 18" preserveAspectRatio="none" aria-hidden="true"><polyline points="${spark(q.years, q.rates, d.first, lastYear, top)}"/></svg><span>${q.kind === 'none' ? '' : aapc(q.recent)}</span></button>`;
  }).join('');
  const us = now.trends[0]; $('gridsay').textContent = `${us.kind === 'none' ? '' : `The rate of the country is ${TREND[us.kind][1]}${us.kind === 'flat' ? '' : ` ${percent(us.recent.aapc)} a year`} since ${us.recent.from}. `}${[['down', 'falling'], ['up', 'rising'], ['flat', 'level']].some(([k]) => counts[k] === 51) ? `The rate is ${counts.down === 51 ? 'falling' : counts.up === 51 ? 'rising' : 'level'} in all 50 states and in the District of Columbia` : `Of the 50 states and the District of Columbia, ${n0(counts.down)} ${counts.down === 1 ? 'is' : 'are'} falling, ${n0(counts.up)} rising and ${n0(counts.flat)} level${counts.none ? `, and ${n0(counts.none)} ${counts.none === 1 ? 'has' : 'have'} too few years for a trend` : ''}`}. Each line runs from ${d.first} to ${lastYear} on the same scale.`;
  $('gridkey').innerHTML = ['down', 'flat', 'up'].map(k => `<span><i style="background:${TREND[k][0]}"></i>${TREND[k][1][0].toUpperCase()}${TREND[k][1].slice(1)}</span>`).join('') + '<span class="soft">Average change a year over the last ten years</span>';
}
const markGrid = () => { for (const b of $('grid').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.area === state.area)); };
function stateData() {
  const { d } = now, a = d.areas.indexOf(state.area), list = a > 0 ? [a, 0] : [0], lastYear = d.first + d.Y - 1 - (state.event === 'I' ? 1 : 0);
  return { first: d.first, last: lastYear, hollow: state.event === 'I' ? [2020] : [], series: list.map((k, n) => { const q = now.trends[k]; return { name: areaShort(d.areas[k]), color: n === 0 ? '#2f6fed' : '#12151b', main: n === 0, years: q.years, rates: q.rates, lines: q.lines ?? [], joins: q.joins ?? [] }; }) };
}
function stateWords() {
  const { d } = now, a = Math.max(0, d.areas.indexOf(state.area)), q = now.trends[a], name = `<b>${esc(areaName(d.areas[a]))}</b>`;
  if (q.kind === 'none') return `${name} has too few years of this rate for a trend, because CDC withholds a rate that rests on fewer than 16 cases.`;
  const parts = q.segments.map(s => `${s.from} to ${s.to} ${s.p < .05 ? `${s.apc < 0 ? 'falling' : 'rising'} ${percent(s.apc)} a year` : 'level'}`);
  return `${name} had ${n1(q.rates.at(-1))} ${perYear()} in ${q.years.at(-1)}. Over the last ten years the rate ${q.kind === 'flat' ? 'showed no clear trend' : `${q.kind === 'down' ? 'fell' : 'rose'} ${percent(q.recent.aapc)} a year`} (95% limits ${aapc({ aapc: q.recent.low })} to ${aapc({ aapc: q.recent.high })}). The joinpoint trend runs ${listing(parts)}.`;
}
function drawState() {
  $('h-state').textContent = areaName(state.area); if (!now?.trends) { $('state-chart').innerHTML = ''; $('statesay').textContent = ''; return; }
  $('statesay').innerHTML = stateWords(); stateGeo = chart('state-chart', stateChart, stateData(), w => Math.max(240, Math.min(320, w * .62)), `${areaName(state.area)}: ${$('statesay').textContent}`);
  $('statenote').textContent = `A ring marks a year in which the trend changes.${state.event === 'I' ? ' The open dot is 2020, which the trend leaves out because the pandemic delayed diagnoses.' : ''}${state.area === 'US' ? '' : ' The dotted line is the country.'}`;
}
function pickArea(code) { state.area = state.area === code ? 'US' : code; markGrid(); drawState(); if (state.area !== 'US' && state.view === 'map') { stage.frame(ids.map((c, i) => [c, i]).filter(([c]) => c.startsWith(state.area)).map(q => q[1])); } else if (state.view === 'map') stage.whole(); paint(); words(); remember(); }

// ---- getting and working out the numbers ----
function compute() {
  const { d } = now, us = Array.from(d.five.rate.subarray(0, d.T)); now.us = us; now.ok = shown(d.rate, d.n, d.T) >= HALF; now.r = analyze({ ...d, near, us, people, ...settings() });
  const all = Array.from(d.rate).filter(v => !Number.isNaN(v)).sort((a, b) => a - b); now.breaks = [1, 2, 3, 4, 5, 6].map(k => all[Math.floor(all.length * k / 7)]); const mid = Math.round((us[d.T - 1] / us[0] - 1) * 100); now.steps = [mid - 15, mid - 5, mid + 5, mid + 15];
}
function methods() {
  const { d, r } = now, { alpha, correct } = settings();
  $('methods').textContent = `County rates of ${what()}, age-adjusted to the 2000 U.S. standard population, for ${d.T} overlapping five-year periods between ${first().slice(0, 4)} and ${last().slice(5)} came from the data tables of the U.S. Cancer Statistics (CDC and NCI, released June 2026). ${now.ok ? `For every county and period, the Getis-Ord Gi* statistic compared the county and the counties adjacent to it with all counties of the same period${correct ? `, and the p values were corrected for the false discovery rate at ${alpha}` : `, at a significance level of ${alpha} without correction for multiple testing`}. Counties with a rate in the last period and in at least ${LEAST} periods were classified by the rules of the Emerging Hot Spot Analysis. Because the periods overlap, the Mann-Kendall trend test was replaced by a test of the change between the first and the last period in the mean rate of a county and its neighbors relative to the national rate, with standard errors derived from the published 95% confidence limits (${n0(r.around.tested)} lasting spots tested). ` : ''}The change of each county between the first and the last period was tested as a rate ratio on the log scale. State trends are joinpoint regressions of the annual rates since ${d.first}, chosen by the weighted BIC${state.event === 'I' ? ', without the year 2020' : ''}. The analysis was done with the cancer pattern explorer (Rosales, 2026).`;
}
function lenses() {
  for (const b of $('lens').querySelectorAll('button')) { const off = !now.ok && (b.value === 'hot' || b.value === 'patterns'); b.disabled = off; b.title = off ? 'Fewer than half of the counties have a rate' : ''; }
  if (!now.ok && (state.lens === 'hot' || state.lens === 'patterns')) state.lens = 'rate'; if (state.lens === 'change' && state.view === 'cube') state.view = 'map';
  for (const b of $('view').querySelectorAll('button')) { const off = b.value === 'cube' && state.lens === 'change'; b.disabled = off; b.title = off ? 'The cube shows periods, and the change compares only two' : ''; }
  if (state.only && !now.r.tally[state.only.kind]?.[state.only.pattern]) state.only = null; press('lens', state.lens); press('view', state.view); stage.mode = state.view;
}
function timeline() {
  const { d, r, us } = now, list = d.windows.map(w => +w.slice(5)), heights = state.lens === 'hot' ? r.periods.map(q => q.hot + q.cold) : us, top = Math.max(1, ...heights);
  if (years) { years.stop(); years.use(list, list[state.t], heights.map(v => v / top)); } else years = new Years(list, list[state.t], year => { state.t = now.d.windows.findIndex(w => +w.slice(5) === year); paint(); words(); drawPlace(); periodNames(); remember(); });
  years.bars(heights.map(v => v / top)); periodNames();
}
const periodNames = () => { $('firstyear').textContent = span(first()); $('lastyear').textContent = span(last()); $('year').setAttribute('aria-valuetext', span(now.d.windows[state.t])); if ($('play').getAttribute('aria-label') === 'Play all years') $('play').setAttribute('aria-label', 'Play all periods'); };
function all() { lenses(); timeline(); paint(); words(); drawPlace(); methods(); remember(); }
async function load() {
  const mine = ++asked, c = cancerOf(), files = c.files[state.event]; state.sex = files[state.wanted] ? state.wanted : files.B ? 'B' : Object.keys(files)[0];
  $('sex').replaceChildren(...Object.keys(files).map(s => option(s, index.sexes[s]))); $('sex').value = state.sex; $('sex').disabled = Object.keys(files).length < 2; press('event', state.event); $('cancer').value = state.cancer;
  $('now').textContent = 'Loading CDC\u2019s rates'; let d; try { d = unpack(new Uint8Array(await store.bytes(fileOf(state.event, state.cancer, state.sex)))); } catch (error) { console.error(error); if (mine === asked) $('now').textContent = 'The rates did not load. Check the connection and load the page again.'; return; }
  if (mine !== asked) return; const was = now ? +now.d.windows[state.t].slice(5) : Infinity, ends = d.windows.map(w => +w.slice(5)); now = { d, trends: null }; state.t = ends.reduce((best, y, t) => Math.abs(y - was) < Math.abs(ends[best] - was) ? t : best, d.T - 1); compute(); all(); drawGrid(); drawState(); $('heat').classList.add('ready'); trends(mine);
}
function cancerList() {
  const list = index.cancers.filter(c => c.files[state.event]); if (!list.some(c => c.key === state.cancer)) state.cancer = 'all';
  $('cancer').replaceChildren(...list.map(c => { const f = c.files[state.event], any = f.B ?? Object.values(f)[0]; return option(c.key, any.last / index.counties >= HALF ? c.name : `${c.name} (rates and trends only)`); }));
}

// ---- what the address keeps, so that a view can be shared ----
function remember() { const q = new URLSearchParams({ measure: state.event === 'I' ? 'cases' : 'deaths', cancer: state.cancer, sex: state.sex.toLowerCase(), show: state.lens, ...(state.view === 'cube' ? { view: 'cube' } : {}), ...(state.place >= 0 ? { county: ids[state.place] } : {}), ...(state.area !== 'US' ? { state: STATES[state.area][0] } : {}) }); history.replaceState(null, '', `?${q}${location.hash}`); }
function recall() {
  const q = new URLSearchParams(location.search), take = (key, ok) => { const v = q.get(key); return v !== null && ok(v) ? v : null; };
  if (take('measure', v => v === 'cases' || v === 'deaths')) state.event = q.get('measure') === 'cases' ? 'I' : 'M'; const c = take('cancer', v => index.cancers.some(x => x.key === v && x.files[state.event])); if (c) state.cancer = c;
  const s = take('sex', v => ['b', 'f', 'm'].includes(v)); if (s) state.wanted = s.toUpperCase(); const lens = take('show', v => ['rate', 'hot', 'patterns', 'change'].includes(v)); if (lens) state.lens = lens; if (q.get('view') === 'cube') state.view = 'cube';
  const county = take('county', v => ids.includes(v)); if (county) { state.place = ids.indexOf(county); state.area = county.slice(0, 2); } const st = take('state', v => Object.values(STATES).some(x => x[0] === v)); if (st) state.area = Object.keys(STATES).find(k => STATES[k][0] === st);
}

// ---- pictures and files ----
async function mapPicture() {
  // The picture grows by one line for each extra line of its sentence and of its key, so that the map keeps its size.
  const W0 = 1600, k = 2, wide = W0 - 96, tall = 820, ruler = document.createElement('canvas').getContext('2d'), face = (px, bold) => `${bold ? '700 ' : ''}${px * k}px Arial, Helvetica, sans-serif`, widthOf = (t, px, bold) => { ruler.font = face(px, bold); return ruler.measureText(t).width / k; };
  const sentence = `${NOW[state.lens]()}${state.view === 'cube' && state.lens !== 'rate' ? ' Each layer is one period, with the oldest at the bottom.' : ''}`, note = [''];
  for (const word of sentence.split(' ')) { const longer = note.at(-1) ? `${note.at(-1)} ${word}` : word; if (note.at(-1) && widthOf(longer, 22) > wide) note.push(word); else note[note.length - 1] = longer; }
  const rows = [[]]; let x = 0;
  for (const g of $('legend').children) {
    const items = [], head = g.querySelector('h3'); if (head) items.push({ head: head.textContent, w: widthOf(head.textContent, 19, true) + 16 });
    for (const e of g.querySelectorAll('span, button')) { const t = e.textContent.trim().replace(/\s+/g, ' '); items.push({ color: e.querySelector('i').style.backgroundColor, text: t, w: 25 + widthOf(t, 19) + 22 }); }
    if (x && x + items.reduce((sum, q) => sum + q.w, 0) > wide + 22) { rows.push([]); x = 0; }
    for (const q of items) { if (x && x + q.w > wide + 22) { rows.push([]); x = 0; } rows.at(-1).push({ ...q, x }); x += q.w; }
    x += 14;
  }
  const top = 128 + 28 * (note.length - 1), key = top + tall + 66, H0 = key + 30 * (rows.length - 1) + 86;
  const out = Object.assign(document.createElement('canvas'), { width: W0 * k, height: H0 * k }), pen = out.getContext('2d'), part = Object.assign(document.createElement('canvas'), { width: wide * k, height: tall * k });
  pen.fillStyle = '#0f1218'; pen.fillRect(0, 0, W0 * k, H0 * k); const size = { width: wide, height: tall, sharp: k }; const chosen = stage.chosen; stage.chosen = -1; if (state.view === 'cube') stage.drawCube(part, size); else stage.drawMap(part, size, true); stage.chosen = chosen; stage.draw(); pen.drawImage(part, 48 * k, top * k);
  const text = (t, x, y, px, bold, color = '#fff') => { pen.fillStyle = color; pen.font = face(px, bold); pen.fillText(t, x * k, y * k); };
  let px = 38; while (widthOf(title(), px, true) > wide && px > 20) px--; text(title(), 48, 68, px, true); note.forEach((line, j) => text(line, 48, 106 + 28 * j, 22, false, '#c3cbd9'));
  rows.forEach((row, j) => { const y = key + 30 * j; for (const q of row) { if (q.head) text(q.head, 48 + q.x, y, 19, true); else { pen.fillStyle = q.color; pen.fillRect((48 + q.x) * k, (y - 15) * k, 17 * k, 17 * k); text(q.text, 48 + q.x + 25, y, 19); } } });
  text(SOURCE, 48, H0 - 34, 16, false, '#c3cbd9'); await handOver(fileName(title(), '.png'), await new Promise(done => out.toBlob(done, 'image/png')));
}
const DICTIONARY = {
  periods: [['fips', 'The county, by its five-digit code of 2020', 'text'], ['county', 'Name of the county and its state', 'text'], ['period', 'The five years of records', 'text', '2011-2015 to 2020-2024'], ['rate', 'Cases or deaths per 100,000 people in a year, age-adjusted to the 2000 U.S. standard population, as CDC publishes it', 'per 100,000'], ['low', 'Lower 95% confidence limit of the rate, from CDC', 'per 100,000'], ['high', 'Upper 95% confidence limit of the rate, from CDC', 'per 100,000'], ['count', 'Cases or deaths in the five years. Empty where CDC withholds it', 'number'], ['no_rate_because', 'Why there is no rate', 'text', 'fewer than 16 cases, not published'], ['gi_z', 'Getis-Ord Gi* z score of the county and its neighbors against all counties of the same period', 'z score'], ['gi_p', 'Two-sided p value of gi_z, before the correction', 'p value'], ['spot', 'Hot or cold at the chosen level, after the correction if it is on', 'text', 'hot, cold, neither'], ['confidence', 'The highest confidence at which the county is a hot or cold spot', 'percent', '99, 95, 90 or empty']],
  counties: [['fips', 'The county, by its five-digit code of 2020', 'text'], ['county', 'Name of the county and its state', 'text'], ['people_2020', 'People in the 2020 census', 'number'], ['pattern', 'The pattern over the periods', 'text', 'such as persistent hot spot, no pattern, too few periods, no rate'], ['periods_tested', 'Periods with a rate', 'number', '0 to 9'], ['periods_hot', 'Periods in which the county was part of a hot spot', 'number'], ['periods_cold', 'Periods in which it was part of a cold spot', 'number'], ['change_percent', 'Change of the county rate from the first period to the last', 'percent'], ['change_z', 'z score of that change, from the ratio of the two rates on the log scale', 'z score'], ['change_p', 'Two-sided p value of change_z', 'p value'], ['change_beyond_chance', 'Whether the change is larger than chance explains', 'text', 'rose, fell, no'], ['relative_before', 'Mean rate of the county and its neighbors in the first period, divided by the national rate', 'ratio'], ['relative_after', 'The same in the last period', 'ratio'], ['relative_z', 'z score of the difference between relative_after and relative_before', 'z score'], ['relative_p', 'Two-sided p value of relative_z', 'p value'], ['relative_counties', 'Counties in that mean, the county itself included', 'number']],
  states: [['area', 'State, or United States', 'text'], ['year', 'Year of diagnosis or death', 'year', '1999 to 2024'], ['rate', 'Age-adjusted rate per 100,000 people, from CDC', 'per 100,000'], ['low', 'Lower 95% confidence limit', 'per 100,000'], ['high', 'Upper 95% confidence limit', 'per 100,000'], ['count', 'Cases or deaths in the year', 'number'], ['trend', 'The rate that the joinpoint trend gives for the year', 'per 100,000'], ['apc', 'Annual percent change of the trend segment that holds the year', 'percent a year']],
};
async function results() {
  const { d, r } = now, T = d.T, r4 = v => Number.isNaN(v) ? '' : String(Math.round(v * 1e4) / 1e4), p4 = v => Number.isNaN(v) ? '' : v < 1e-4 ? v.toExponential(1) : String(Math.round(v * 1e4) / 1e4), num = v => Number.isNaN(v) ? '' : String(v), head = f => DICTIONARY[f].map(c => c[0]);
  const label = q => q.kind ? `${q.pattern} ${q.kind} spot` : q.few ? 'too few periods' : q.tested ? 'no pattern' : 'no rate';
  const periods = [head('periods'), ...ids.flatMap((c, i) => d.windows.map((w, t) => { const k = i * T + t, there = !Number.isNaN(d.rate[k]); return [c, nameOf(i), w, num(d.rate[k]), num(d.low[k]), num(d.high[k]), num(d.count[k]), ['', 'fewer than 16 cases', 'not published'][d.why[k]], now.ok ? r4(r.z[k]) : '', now.ok ? p4(r.p[k]) : '', there && now.ok ? { 1: 'hot', '-1': 'cold', 0: 'neither' }[r.spot[k]] : '', there && now.ok && r.level[k] ? ['', '90', '95', '99'][Math.abs(r.level[k])] : '']; }))];
  const counties = [head('counties'), ...ids.map((c, i) => { const q = r.places[i]; return [c, nameOf(i), String(people[i] ?? ''), now.ok ? label(q) : q.tested ? '' : 'no rate', String(q.tested), now.ok ? String(q.hot) : '', now.ok ? String(q.cold) : '', r4(r.own.percent[i]), r4(r.own.z[i]), p4(r.own.p[i]), r.own.sign[i] === 9 ? '' : r.own.sign[i] > 0 ? 'rose' : r.own.sign[i] < 0 ? 'fell' : 'no', r4(r.around.before[i]), r4(r.around.after[i]), r4(r.around.z[i]), p4(r.around.p[i]), r.around.size[i] ? String(r.around.size[i]) : '']; })];
  const states = [head('states'), ...d.areas.flatMap((code, a) => Array.from({ length: d.Y }, (_, y) => { const k = a * d.Y + y, year = d.first + y, q = now.trends?.[a], line = q?.lines?.flat().find(p => p[0] === year), seg = q?.segments?.find(s => year >= s.from && year <= s.to); return Number.isNaN(d.year.rate[k]) ? null : [areaName(code), String(year), num(d.year.rate[k]), num(d.year.low[k]), num(d.year.high[k]), num(d.year.count[k]), line ? r4(line[1]) : '', seg ? r4(seg.apc) : '']; }).filter(Boolean))];
  const book = ['periods', 'counties', 'states'].flatMap(f => DICTIONARY[f].map(([column, meaning, unit, values]) => ({ column, meaning: `${f}.csv: ${meaning}`, unit, values })));
  const read = readMe({ title: title(), about: [`${what()[0].toUpperCase()}${what().slice(1)} in the counties and states of the United States, with the hot and cold spots of every five-year period, the pattern of every county and its change.`], know: [$('methods').textContent, 'CDC withholds every rate that rests on fewer than 16 cases, and some states do not publish some periods by county.', 'CDC provides these rates for statistical reporting and analysis only. Its policy prohibits linking them with other data to identify a person.', ...(now.ok ? [r.cut < 0 ? 'No Gi* score was significant.' : `A Gi* score counts as significant when its p is at most ${p4(r.cut)}.`] : [])], sources: [`The rates: ${d.head.source} https://www.cdc.gov/united-states-cancer-statistics/dataviz/data-tables.html. They are in the public domain.`], name: 'periods', path: 'cancer-patterns/', codes: ['fips'], tool: 'Cancer pattern explorer', also: [d.head.source] })
    .replace('- periods.csv: the data', '- periods.csv: one row for each county and period\r\n- counties.csv: one row for each county, with its pattern and its change\r\n- states.csv: one row for each state and year, and for the country');
  await handOver(fileName(`cancer patterns ${state.cancer} ${EVENT[state.event].cases}`, '.zip'), await zip([{ name: 'periods.csv', data: toCsv(periods) }, { name: 'counties.csv', data: toCsv(counties) }, { name: 'states.csv', data: toCsv(states) }, { name: 'data-dictionary.csv', data: dictionaryCsv(book) }, { name: 'read-me.txt', data: '\ufeff' + read }]));
}

// ---- the pointer and the keys ----
function mapTip(e) {
  const { d, r } = now, T = d.T, box = $('map').getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, hit = state.view === 'cube' ? stage.findBin(x, y) : null, i = state.view === 'cube' ? hit?.i ?? -1 : stage.find(e);
  if (i < 0) return tip($('maptip'), ''); const t = hit ? hit.t : whole() ? T - 1 : state.t, k = i * T + t, v = d.rate[k], lines = [`<b>${esc(nameOf(i))}</b>`], rate = Number.isNaN(v) ? ['', 'Fewer than 16 cases', 'No rate published'][d.why[k]] : `${n1(v)} per 100,000 a year`;
  if (state.lens === 'change') { const c = r.own.percent[i]; lines.push(Number.isNaN(c) ? 'No rate in both periods' : `${c < 0 ? 'Fell' : 'Rose'} ${percent(c)}, ${r.own.sign[i] ? 'beyond chance' : 'within chance'}`, `${Number.isNaN(d.rate[i * T]) ? '' : `${n1(d.rate[i * T])} to `}${rate}`); }
  else if (state.lens === 'patterns' && !hit) { const q = r.places[i]; lines.push(q.kind ? `${NAME[q.pattern]} ${q.kind} spot` : q.few ? 'Too few periods' : q.tested ? 'No pattern' : 'No rate', q.kind ? `${q.kind === 'hot' ? q.hot : q.cold} of ${q.tested} periods` : rate); }
  else { lines.push(`${span(d.windows[t])}`, rate); if (state.lens !== 'rate' && now.ok && !Number.isNaN(v)) { const l = r.level[k]; lines.push(l ? `${l > 0 ? 'Hot' : 'Cold'} spot, ${SURE[Math.abs(l) - 1]} confidence` : 'Neither hot nor cold'); } else if (!Number.isNaN(v) && !Number.isNaN(d.count[k])) lines.push(`${n0(d.count[k])} ${EVENT[state.event].cases} in the five years`); }
  tip($('maptip'), lines.join('<br>'), x, Math.max(0, y - 14));
}
function pointer() {
  const map = $('map'); let down = null, moved = false;
  map.onpointerdown = e => { if (e.button) return; down = { x: e.clientX, y: e.clientY, id: e.pointerId }; moved = false; stage.stop(); $('spin').setAttribute('aria-pressed', 'false'); };
  map.onpointermove = e => {
    if (!down) { if (e.pointerType === 'mouse') mapTip(e); return; } const dx = e.clientX - down.x, dy = e.clientY - down.y; if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) { moved = true; try { map.setPointerCapture(down.id); } catch { /* the pointer is gone */ } tip($('maptip'), ''); }
    if (state.view === 'cube') stage.turnBy(dx * .4, e.pointerType === 'mouse' ? -dy * .25 : 0); else if (stage.zoom > 1) stage.moveBy(dx, dy); down.x = e.clientX; down.y = e.clientY;
  };
  map.onpointerup = e => { if (down && !moved) { const i = stage.find(e); if (i >= 0) { choose(i); if (e.pointerType !== 'mouse') mapTip(e); } } down = null; };
  map.onpointercancel = () => { down = null; }; map.onpointerleave = leave($('maptip'));
  map.ondblclick = e => { if (state.view !== 'map') return; const box = map.getBoundingClientRect(); stage.zoomBy(2, e.clientX - box.left, e.clientY - box.top); paint(); words(); };
  map.onkeydown = e => {
    const cube = state.view === 'cube', step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) { e.preventDefault(); if (cube) stage.turnBy(step[0] * 10, -step[1] * 5); else stage.moveBy(-step[0] * 60, -step[1] * 60); }
    else if (!cube && (e.key === '+' || e.key === '=')) { stage.zoomBy(1.6); paint(); words(); } else if (!cube && e.key === '-') { stage.zoomBy(1 / 1.6); paint(); words(); } else if (!cube && e.key === '0') { stage.whole(); paint(); words(); }
  };
  $('zoomin').onclick = () => { stage.zoomBy(1.6); paint(); words(); }; $('zoomout').onclick = () => { stage.zoomBy(1 / 1.6); paint(); words(); }; $('whole').onclick = () => { stage.whole(); state.area = 'US'; markGrid(); drawState(); paint(); words(); remember(); };
  $('spin').onclick = () => { if (stage.spinning) { stage.stop(); return; } if (stage.spin(() => $('spin').setAttribute('aria-pressed', 'false'))) $('spin').setAttribute('aria-pressed', 'true'); };
}
function charts() {
  const place = $('place-chart'), show = (e, geo, note, html) => { const box = e.currentTarget.getBoundingClientRect(); const q = html(e.clientX - box.left); if (q) tip(note, q[0], q[1], q[2]); };
  place.onpointermove = place.onpointerdown = e => { if (!placeGeo || state.place < 0) return; show(e, placeGeo, $('placetip'), px => { const { d, r } = now, t = placeGeo.find(px), k = state.place * d.T + t, v = d.rate[k]; return [`<b>${span(d.windows[t])}</b><br>${Number.isNaN(v) ? ['', 'Fewer than 16 cases', 'No rate published'][d.why[k]] : `${n1(v)} per 100,000 (${n1(d.low[k])} to ${n1(d.high[k])})${Number.isNaN(d.count[k]) ? '' : `<br>${n0(d.count[k])} ${EVENT[state.event].cases} in the five years`}${now.ok && r.spot[k] && r.spot[k] !== 9 ? `<br>Part of a ${r.spot[k] > 0 ? 'hot' : 'cold'} spot` : ''}`}`, placeGeo.middle(t), Number.isNaN(v) ? 20 : Math.max(0, placeGeo.at(d.high[k]) - 12)]; }); };
  place.onpointerleave = leave($('placetip'));
  const chartOf = $('state-chart'); chartOf.onpointermove = chartOf.onpointerdown = e => { if (!stateGeo || !now.trends) return; show(e, stateGeo, $('statetip'), px => { const { d } = now, year = stateGeo.find(px), a = Math.max(0, d.areas.indexOf(state.area)), row = k => { const v = d.year.rate[k * d.Y + year - d.first]; return Number.isNaN(v) ? null : `${areaShort(d.areas[k])} ${n1(v)}`; }, rows = [row(a), a ? row(0) : null].filter(Boolean); if (!rows.length) return null; const seg = now.trends[a].segments?.find(s => year >= s.from && year <= s.to); return [`<b>${year}</b><br>${rows.join('<br>')}${seg ? `<br>Trend ${seg.apc < 0 ? '\u2212' : '+'}${Math.abs(seg.apc).toFixed(1)}% a year` : ''}`, stateGeo.place(year), 6]; }); };
  chartOf.onpointerleave = leave($('statetip'));
  $('grid').onclick = e => { const b = e.target.closest('button'); if (b) pickArea(b.dataset.area); };
  $('grid').onpointermove = e => { const b = e.target.closest('button'); if (!b || e.pointerType !== 'mouse') return tip($('gridtip'), ''); const box = $('grid').getBoundingClientRect(), q = b.getBoundingClientRect(); tip($('gridtip'), esc(b.getAttribute('aria-label')), q.left + q.width / 2 - box.left, q.bottom - box.top + 6); }; $('grid').onpointerleave = leave($('gridtip'));
  $('legend').onclick = e => { const b = e.target.closest('button'); if (!b) return; const same = state.only?.kind === b.dataset.kind && state.only.pattern === b.dataset.pattern; state.only = same ? null : { kind: b.dataset.kind, pattern: b.dataset.pattern }; paint(); words(); };
}

async function start() {
  if (tooOld()) { $('now').textContent = 'This browser is too old for the map. A current version of Chrome, Edge, Firefox or Safari shows it.'; return; }
  const [list, outlines, nb] = await Promise.all([countyList(), spots.json('counties.gz'), spots.json('neighbors.gz')]); index = await store.json('index.json'); ids = nb.ids; near = nb.near;
  names = new Map(list.ids.map((f, i) => [f, { name: list.names[i], state: STATES[f.slice(0, 2)][0], people: list.people[i] }])); people = ids.map(c => names.get(c)?.people ?? 0); stage = new Stage($('map'), outlinesOf(outlines), ids);
  recall(); cancerList(); pointer(); charts();
  finder = new Finder($('county'), $('options'), { items: ids.map(c => ({ name: names.get(c)?.name ?? c, more: STATES[c.slice(0, 2)]?.[1] ?? '', also: STATES[c.slice(0, 2)]?.[0], weight: names.get(c)?.people ?? 0 })), now: () => state.place < 0 ? '' : nameOf(state.place), choose: i => choose(i, true), none: 'No county with this name', code: async q => ids.map((c, i) => [c, i]).filter(([c]) => c.startsWith(q)).slice(0, 8).map(([c, i]) => [i, c]) });
  for (const [id, key, after] of [['event', 'event', () => { cancerList(); load(); }], ['lens', 'lens', () => all()], ['view', 'view', () => { if (state.view === 'map') stage.stop(); all(); }]]) $(id).onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled || state[key] === b.value) return; state[key] = b.value; if (key !== 'lens') state.only = null; after(); };
  $('cancer').onchange = e => { state.cancer = e.target.value; state.only = null; load(); }; $('sex').onchange = e => { state.wanted = e.target.value; state.only = null; load(); };
  for (const id of ['alpha', 'correct']) $(id).onchange = () => { compute(); all(); }; $('sure').onchange = () => { paint(); words(); };
  busy('savemap', mapPicture); busy('take', results); $('copy').onclick = () => copyText($('copy'), $('methods'));
  busy('saveplace', async () => { if (state.place < 0) throw new Error('no county'); await picture(countyChart, placeData(-1), { title: `${what()[0].toUpperCase()}${what().slice(1)} in ${nameOf(state.place)}`, about: `Yearly rate per 100,000 people in each five-year period, with CDC's confidence limits, the state and the country. Red dots are periods in a hot spot and blue dots in a cold spot.`, source: SOURCE }, `cancer patterns ${nameOf(state.place)}`); });
  busy('savestate', async () => { if (!now.trends) throw new Error('not ready'); await picture(stateChart, stateData(), { title: `${what()[0].toUpperCase()}${what().slice(1)} in ${state.area === 'US' ? 'the United States' : areaName(state.area)}`, about: `Rate per 100,000 people in each year, with the joinpoint trend.${state.area === 'US' ? '' : ' The dotted line is the country.'}`, source: SOURCE }, `cancer trend ${areaName(state.area)}`); });
  const given = state.place >= 0; await load(); if (!given && now) { const { d, r } = now; let best = -1; for (let i = 0; i < d.n; i++) { const z = now.ok ? r.z[i * d.T + d.T - 1] : d.rate[i * d.T + d.T - 1]; if (!Number.isNaN(z) && r.places[i].tested === d.T && (best < 0 || z > (now.ok ? r.z[best * d.T + d.T - 1] : d.rate[best * d.T + d.T - 1]))) best = i; } if (best >= 0) { state.place = best; state.area = ids[best].slice(0, 2); drawPlace(); paint(); markGrid(); drawState(); } }
  if (state.place >= 0) { $('county').value = nameOf(state.place); if (given && state.area !== 'US' && state.view === 'map') stage.frame(ids.map((c, i) => [c, i]).filter(([c]) => c.startsWith(state.area)).map(q => q[1])); paint(); words(); }
  new ResizeObserver(() => { if (!now) return; stage.draw(); drawPlace(); if (now.trends) drawState(); }).observe($('heat')); document.fonts?.ready.then(() => { forget(); if (now) { drawPlace(); if (now.trends) drawState(); stage.draw(); } });
}
start().catch(error => { console.error(error); $('now').textContent = 'The map did not load. Check the connection and load the page again.'; });
