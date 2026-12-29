// The page itself: the map, the county, its charts and the list that somebody brings
import { downloadButton, showDictionary } from '../assets/download.js';
import { finder, readDate, stateName, table, understand } from '../heat-waves/list.js';
import { HeatMap } from '../heat-waves/map.js';
import { ramp } from '../places/page.js';
import { countryMap } from '../places/store.js';
import { $, busy, chart, copyText, fileName, Finder, forget, handOver, leave, option, picture, tip, toCsv, tooOld, Years } from '../places/ui.js';
import { W } from '../places/words.js';
import { addCold, COLUMNS, NOTES, periods, problems, result, spanText } from './add.js';
import { fileOf, Store, valueOf } from './data.js';
import { COLD, FROST, ICE, NIGHT, waves, winterLength, winterName as plainName, winterStart, ZERO } from './exposure.js';
import { COLORS, days as drawDays, winters as drawWinters } from './figure.js';
import { DICTIONARY, forDownload } from './table.js';
import * as say from './words.js';

const store = new Store(new URL('data/', import.meta.url)), { MEASURES, winterName } = say;   // winterName is for the page, plainName for files and pictures
// From a mild winter in the dark to a harsh one in white
const colors = ramp([[0, 22, 27, 40], [.1, 30, 42, 78], [.3, 36, 72, 150], [.5, 52, 112, 214], [.7, 104, 166, 242], [.88, 178, 216, 252], [1, 240, 249, 255]]);
const state = { measure: 'days', level: 5, shortest: 2, winter: 0, county: null };
let book, map, zips, find, spans, national = [], county = null, years, turn = 0;

// The countdown of the years says winters here
class Winters extends Years {
  use(list, year, heights) { super.use(list, year, heights); $('firstyear').textContent = winterName(list[0]); $('lastyear').textContent = winterName(list.at(-1)); }
  show() { super.show(); $('year').setAttribute('aria-valuetext', `Winter of ${winterName(this.year)}`); if (!this.timer) $('play').setAttribute('aria-label', 'Play all winters'); }
  stop() { super.stop(); if (!this.timer) $('play').setAttribute('aria-label', 'Play all winters'); }
}

// ---- numbers of the chosen measure ----
const threeOrMore = (list, m) => m === 'longest' && state.shortest === 3 ? Array.from(list, v => v < 3 ? 0 : v) : list;
const current = () => fileOf(state.measure, state.level, state.shortest);
const average = (list, [a, b]) => say.mean(list.slice(a - book.first, b - book.first + 1));
const shown = () => book.shown - book.first + 1;
// How bright a number is on the map, from 0 to 1. For the lowest temperature, colder is brighter.
const bright = (m, v) => { const { top, warm = 0 } = MEASURES[m]; return Math.min(1, Math.max(0, (v - warm) / (top - warm))); };

async function showMap() {
  const mine = ++turn, m = state.measure, raw = await store.winters(current()); if (mine !== turn) return;
  const all = Float32Array.from(threeOrMore(raw, m), v => valueOf(m, v)), n = book.counties.length, people = book.counties.map(c => c.people), total = people.reduce((a, b) => a + b, 0);
  national = Array.from({ length: shown() }, (_, y) => { let s = 0; for (let i = 0; i < n; i++) s += all[i * book.winters + y] * people[i]; return s / total; });
  map.all = all; drawWinter(); const low = Math.min(...national), high = Math.max(...national), cold = m === 'lowest';
  years.use(Array.from({ length: shown() }, (_, y) => book.first + y), state.winter, national.map(v => high === low ? .5 : cold ? .08 + .92 * (high - v) / (high - low) : v / high));
  $('scale').lastElementChild.innerHTML = scaleMarks(m).map(([p, t]) => `<li style="left:${p}%">${t}</li>`).join('');
}
function scaleMarks(m) {
  const { top, warm = 0, step } = MEASURES[m], out = [], narrow = $('scale').clientWidth < 420;
  if (m === 'lowest') { for (let v = warm; v >= top; v -= step) out.push([bright(m, v) * 100, `${say.degrees(v)}${v === warm ? ' °F or more' : v === top ? ' or less' : ''}`]); return narrow ? out.filter((_, i) => i % 2 === 0) : out; }
  for (let v = 0; v <= top; v += step) out.push([v / top * 100, `${v}${v === top ? ' or more' : ''}`]);
  return out;
}
function drawWinter() {
  if (!map?.all) return;
  const m = state.measure, y = state.winter - book.first, values = book.counties.map((_, i) => Math.max(.004, bright(m, map.all[i * book.winters + y])));
  map.draw(values, 1, state.county?.fips);
  const now = national[y], whole = national.slice(0, book.closed - book.first + 1), more = whole.filter(v => v > now + 1e-9).length, fewer = whole.filter(v => v < now - 1e-9).length;
  // For the lowest temperature, the winters that count are the ones that were colder
  $('mapsay').textContent = say.mapText(m, state.winter, now, m === 'lowest' ? fewer : more, m === 'lowest' ? more : fewer, book.first, book.closed);
  $('mapyear').textContent = winterName(state.winter);
}

// ---- the county ----
async function showCounty() {
  const c = state.county, get = await store.county(c); if (c !== state.county) return;
  const take = (m, level = state.level, shortest = state.shortest) => Array.from(threeOrMore(get(fileOf(m, level, shortest)), m)).slice(0, shown());
  const values = take(state.measure), m = MEASURES[state.measure], [then, now] = spans.map(s => average(values, s));
  county = { values, then, now, take, key: countyKey() };
  $('answer').innerHTML = say.answer(c.name, state.measure, { then, now, spans }); const whole = book.closed - book.first + 1; $('records').textContent = say.records(state.measure, values.slice(0, whole), book.first, book.closed, book.closed) + (values.length > whole ? ` ${say.soFar(state.measure, values[whole])}` : '');
  for (const r of $('numbers').rows) spans.forEach((s, i) => { const v = average(take(r.dataset.measure), s); r.cells[i + 1].textContent = r.dataset.measure === 'lowest' ? `${say.degrees(v, 1)} °F` : say.tenth(v); });
  $('limit').textContent = say.limit(c.name, c, state.level, state.shortest);
  $('h-winters').textContent = `${m.name} in ${say.full(c)}`;
  drawCounty(); await showDays();
}
let bars, sticks, winter;
// The bars of a temperature start under the coldest winter
const floorOf = values => state.measure === 'lowest' ? Math.floor((Math.min(...values) - 3) / 10) * 10 : 0;
const barData = () => { const m = MEASURES[state.measure]; return { values: county.values, first: book.first, year: state.winter, floor: floorOf(county.values), periods: spans.map((s, i) => ({ from: s[0], to: s[1], average: [county.then, county.now][i], text: m.bracket([county.then, county.now][i]), label: `${plainName(s[0])} to ${plainName(s[1])}` })) }; };
function drawCounty() {
  if (!county) return;
  bars = chart('winters', drawWinters, barData(), w => w < 460 ? 270 : 300, `Chart of every winter. ${$('answer').textContent} ${$('records').textContent}`);
}
const limitText = () => `Cold under ${say.degrees(state.county.cold[state.level], 1)} °F`;
const dayData = () => ({ low: winter.low, high: winter.high, flags: winter.flags, length: winterLength(winter.winter), limit: state.county.cold[state.level], level: state.level, shortest: state.shortest, limitText: limitText(), lengthText: n => say.count(n, 'day') });
async function showDays() {
  const c = state.county, w = state.winter; let all;
  try { all = await store.days(c, w); } catch (error) { console.error(error); if (c === state.county && w === state.winter) { $('daysay').textContent = 'The days of this winter did not load. Check the connection and choose the winter again.'; $('days').innerHTML = ''; } return; }
  if (c !== state.county || w !== state.winter) return;
  winter = { ...all, winter: w, n: all.low.length, key: winterKey() };
  drawDays_();
}
function drawDays_() {
  if (!winter) return;
  const { level, shortest } = state, bits = { cold: COLD[level], night: NIGHT[level] }, has = b => winter.flags.reduce((a, f) => a + (f & b ? 1 : 0), 0), runs = waves(winter.flags, bits.cold, shortest), name = winterName(winter.winter);
  $('h-days').textContent = `The winter of ${name}, day by day`; $('daysay').textContent = say.winterText(winter.winter, runs, has(bits.cold), has(bits.night), winter.n, winter.winter > book.closed);
  if (!winter.n) { $('days').innerHTML = ''; sticks = null; return; }
  sticks = chart('days', drawDays, dayData(), w => w < 460 ? 300 : 320, `Chart of the winter of ${name} in ${say.full(state.county)}. ${$('daysay').textContent}`);
}

// ---- choosing ----
function setWinter(w, moving) {
  state.winter = w; drawWinter(); drawCounty(); clearTimeout(setWinter.soon); if (moving) setWinter.soon = setTimeout(showDays, 180); else showDays();
}
function choose(i, keep = true) {
  state.county = book.counties[i]; $('county').value = say.full(state.county); tip($('maptip'), '');
  if (keep) history.replaceState(null, '', '#' + state.county.fips);
  drawWinter(); return showCounty().catch(failed);
}
const failed = error => { console.error(error); $('answer').textContent = W.notLoaded; };

// ---- notes that follow the pointer ----
const sentence = text => text[0].toUpperCase() + text.slice(1);
function overMap(e) {
  const d = map.find(e); $('map').style.cursor = d ? 'pointer' : ''; if (!d || !map.all) return tip($('maptip'), '');
  const c = book.counties[d.i], v = map.all[d.i * book.winters + state.winter - book.first], s = map.spot(d);
  tip($('maptip'), `<b>${say.full(c)}</b><br>${sentence(MEASURES[state.measure].say(v))}`, s.x, s.y);
}
function overWinters(e) {
  const box = $('winters').getBoundingClientRect(), w = bars?.find(e.clientX - box.left); if (!w || !county) return tip($('yeartip'), '');
  const v = county.values[w - book.first]; tip($('yeartip'), `<b>${winterName(w)}${w > book.closed ? ' so far' : ''}</b><br>${sentence(MEASURES[state.measure].say(v))}`, bars.middle(w), bars.at(v));
}
function overDays(e) {
  const box = $('days').getBoundingClientRect(), d = sticks?.find(e.clientX - box.left) ?? null; if (d === null || !winter) return tip($('daytip'), '');
  tip($('daytip'), say.dayText(winter.winter, d, winter, sticks.runs, { cold: COLD[state.level], night: NIGHT[state.level] }), sticks.middle(d), sticks.at(winter.high[d]));
}

// ---- files to take along ----
const definition = () => `Cold days had a mean temperature under ${say.degrees(state.county.cold[state.level], 1)} °F, the level that ${state.level}% of winter days stayed under from 1991 to 2020. A cold wave is ${state.shortest === 2 ? 'two' : 'three'} or more cold days in a row.`;
const FIXED = { frost: 'by the lowest temperature of each day', ice: 'by the highest temperature of each day', zero: 'by the lowest temperature of each day', lowest: 'by the lowest temperature of each day' };
const about = () => state.measure in FIXED ? `Every winter from November to March, ${FIXED[state.measure]}. The year under a bar is the one in which the winter ended.` : state.measure === 'night' ? `Every winter from November to March. A night is cold when its low is under ${say.degrees(state.county.night[state.level], 1)} °F, which ${state.level}% of winter nights were from 1991 to 2020.` : definition();
const saveWinters = () => picture(drawWinters, barData(), { title: `${MEASURES[state.measure].name} in ${say.full(state.county)}`, about: about(), source: say.SOURCE(book.through) }, `${MEASURES[state.measure].name.replace(/°F/g, 'F')} ${say.full(state.county)}`);
const saveDays = () => picture(drawDays, dayData(), { title: `The winter of ${plainName(winter.winter)} in ${say.full(state.county)}`, about: `${$('daysay').textContent.replaceAll('\u2060', '')} Each line runs from the low to the high of the day.`, marks: [[COLORS.WAVE, 'Day in a cold wave'], [COLORS.COLDER, 'Cold day on its own'], [COLORS.OTHER, 'Other day'], [COLORS.NIGHTS, 'Cold night']], source: say.SOURCE(book.through) }, `winter ${plainName(winter.winter)} ${say.full(state.county)}`);
async function saveWinterNumbers() {
  const c = state.county, list = [['cold_days', 'cold'], ['cold_nights', 'night'], ['cold_waves', 'waves'], ['cold_wave_days', 'days'], ['longest_cold_wave', 'longest'], ['nights_32', 'frost'], ['days_32', 'ice'], ['nights_0', 'zero'], ['lowest_temp_f', 'lowest'], ['mean_temp_f', 'mean']].map(([n, m]) => [n, county.take(m)]);
  await handOver(fileName(`cold waves ${say.full(c)}`, '.csv'), toCsv([['county_fips', 'county', 'winter', 'winter_end', ...list.map(l => l[0])], ...county.values.map((_, y) => [c.fips, say.full(c), plainName(book.first + y), book.first + y, ...list.map(l => l[1][y])].map(String))]));
}
async function saveDayNumbers() {
  const c = state.county, b = { cold: COLD[state.level], night: NIGHT[state.level] }, runs = waves(winter.flags, b.cold, state.shortest), from = winterStart(winter.winter), on = (d, bit) => +!!(winter.flags[d] & bit);
  await handOver(fileName(`winter ${plainName(winter.winter)} ${say.full(c)}`, '.csv'), toCsv([['county_fips', 'county', 'date', 'low_f', 'high_f', 'mean_f', 'cold_day', 'cold_night', 'cold_wave_day', 'night_32', 'day_32', 'night_0'],
    ...Array.from(winter.low, (l, d) => [c.fips, say.full(c), new Date((from + d) * 864e5).toISOString().slice(0, 10), l, winter.high[d], (l + winter.high[d]) / 2, on(d, b.cold), on(d, b.night), +runs.some(([p, q]) => d >= p && d <= q), on(d, FROST), on(d, ICE), on(d, ZERO)].map(String))]));
}
// What is saved has to belong to the county, the winter and the settings that the page names at that moment
const countyKey = () => [state.county.fips, state.measure, state.level, state.shortest].join(' '), winterKey = () => `${state.county.fips} ${state.winter}`;
const caughtUp = async (days, then) => { for (let k = 0; k < 150; k++) { if (county?.key === countyKey() && (!days || winter?.key === winterKey())) return then(); await new Promise(next => setTimeout(next, 100)); } throw new Error('The numbers did not load'); };

// ---- your own list ----
const EXAMPLE = `county,start,end
"Cook County, IL",2019-01-29,2019-02-01
"Dallas County, TX",2021-02-10,2021-02-20
"Harris County, TX",2021-02-13,2021-02-18
"Erie County, NY",2022-12-23,2022-12-27
"Denver County, CO",2022-12-21,2022-12-24
"Hennepin County, MN",1996-01-30,1996-02-04
"Shelby County, TN",1985-01-19,1985-01-22
"Miami-Dade County, FL",1977-01-18,1977-01-21`;
let seen = null, done = null, brought = null;   // brought holds a file that somebody opened, since only its first lines go into the box
// Every change of the list or of its settings starts over, so that an answer to what was asked before is thrown away
let asked = 0; const startOver = () => { done = null; $('result').hidden = true; $('go').textContent = 'Add the cold'; return ++asked; };
// The code of a census tract or a block group starts with the code of its county, so the list may hold those as well
const withTracts = f => ({ ...f, code: v => { const s = String(v).trim().replace(/\.0+$/, ''); return /^\d{10,12}$/.test(s) ? f.code((s.length === 10 ? '0' + s : s).slice(0, 5)) : f.code(v); } });
// The ZIP codes come when somebody first types one or brings a list, and from then on a place can be found by them
async function loadZips() { if (zips) return; const z = await store.zips(); zips = z; find = withTracts(finder(book.counties, zips)); }
async function readList() {
  const text = brought ?? $('list').value; startOver(); $('listsay').textContent = '';
  if (!text.trim()) { seen = null; $('columns').hidden = true; return; }
  if (/^PK/.test(text) && text.includes('\u0003')) { $('listsay').textContent = W.excel; $('columns').hidden = true; return; }
  if (!zips) { $('listsay').textContent = 'Reading the list'; try { await loadZips(); } catch { $('listsay').textContent = 'The list of ZIP codes did not load. Check the connection and try again.'; return; } if ((brought ?? $('list').value) !== text) return; $('listsay').textContent = ''; }
  const rows = table(text); if (!rows.length) return;
  seen = understand(rows, find); const { titles, place, start, end, body } = seen;
  if (!body.length) { $('listsay').textContent = 'There are titles but no rows under them.'; $('columns').hidden = true; return; }
  const KINDS = { code: 'codes of counties or census tracts', zip: 'ZIP codes', name: 'county names' }, places = [];
  titles.forEach((t, i) => { for (const k of ['code', 'zip', 'name']) if (body.slice(0, 400).some(r => r[i] && (k === 'name' ? find.name(r[i]) : find[k](r[i])) !== undefined)) places.push([JSON.stringify({ kind: k, column: i }), `${t}, as ${KINDS[k]}`]); });
  if (place?.state !== undefined) places.unshift([JSON.stringify(place), `${titles[place.state]} and ${titles[place.column]}`]);
  $('place').replaceChildren(...(places.length ? places.map(p => option(...p)) : [option('', 'No column with counties or ZIP codes')]));
  const same = p => place && JSON.parse(p).kind === place.kind && JSON.parse(p).column === place.column; $('place').value = places.find(p => same(p[0]))?.[0] ?? places[0]?.[0] ?? '';
  const dates = titles.map((t, i) => [i, t]).filter(([i]) => seen.dates.includes(i) || body.slice(0, 50).some(r => !Number.isNaN(readDate(r[i] ?? '')) && /\D/.test(r[i])));
  $('start').replaceChildren(...(dates.length ? dates.map(([i, t]) => option(i, t)) : [option('', W.noDate)])); $('end').replaceChildren(option('', W.oneDate), ...dates.map(([i, t]) => option(i, t)));
  $('start').value = start ?? ''; $('end').value = end ?? ''; $('dayfirst').checked = seen.dayFirst; $('order').hidden = !body.slice(0, 400).some(r => seen.dates.some(i => /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/.test(r[i] ?? '')));
  $('columns').hidden = false; checkList();
}
function checkList() {
  $('window').hidden = $('end').value !== ''; startOver(); if (!seen) return;
  const ready = $('place').value && $('start').value !== ''; $('go').disabled = !ready;
  if (!ready) { $('listsay').textContent = $('place').value ? 'Every row needs a date, such as 2015-01-04 or 1/4/2015.' : 'Every row needs a place: a county with its state, a ZIP code, or the code of a county or a census tract.'; return; }
  const p = currentPeriods(), bad = problems(p), wrong = Object.values(bad).reduce((a, b) => a + b, 0), first = p.find(r => !r.note);
  $('listsay').textContent = `${say.count(p.length, 'row')}. ${wrong ? `${wrong} of them cannot be used: ${Object.entries(bad).map(([k, n]) => `${n} with ${k === 'place' ? 'a county that was not found' : k === 'date' ? 'a date that was not found' : k === 'order' ? 'an end before the start' : k === 'range' ? `dates outside November 1, ${book.first - 1} to ${say.longDate(book.until)}` : 'more than five years'}`).join(', ')}.` : 'All of them have a county and a date.'}${first ? ` The first one is ${say.full(book.counties[first.county])}, ${spanText(first)}.` : ''}`;
  $('go').disabled = wrong === p.length;
}
const currentPeriods = () => periods(seen.body, find, { place: JSON.parse($('place').value), start: +$('start').value, end: $('end').value === '' ? undefined : +$('end').value, dayFirst: $('dayfirst').checked, before: Math.min(365, Math.max(0, Math.round(+$('before').value) || 0)) }, { first: winterStart(book.first), last: readDate(book.until) });
async function runList() {
  const p = currentPeriods(), mine = asked, still = () => mine === asked; $('go').disabled = true; $('result').hidden = true;
  try {
    await addCold(p, book.counties, (s, w) => store.daysFile(s, w).then(get => i => get(i - book.states[s].first)), { level: state.level, shortest: state.shortest }, (n, all) => { if (still()) $('go').textContent = `Reading ${n} of ${all} files`; });
    if (still()) { done = { rows: p, sheet: result(seen.titles, seen.body, p, book.counties) }; showResult(); }
  } catch (error) { console.error(error); if (still()) $('listsay').textContent = W.noFiles; }
  if (still()) { $('go').textContent = 'Add the cold'; $('go').disabled = false; }
}
function showResult() {
  const good = done.rows.filter(r => r.cold), n = good.length, hit = good.filter(r => r.cold.waveDays).length;
  $('resultsay').textContent = `The cold was added to ${say.count(n, 'row')}. ${hit === n && n > 1 ? 'All of them' : hit || 'None'} had at least one day in a cold wave.`;
  const head = ['Place', 'Period', 'Cold days', 'Cold waves', 'Days in a cold wave', 'Lowest temperature'], cell = (tag, text) => Object.assign(document.createElement(tag), { textContent: text }), row = (tag, list) => { const r = document.createElement('tr'); r.append(...list.map(t => cell(tag, t))); return r; };
  $('preview').tHead.replaceChildren(row('th', head));
  $('preview').tBodies[0].replaceChildren(...done.rows.slice(0, 8).map(r => row('td', [r.county === undefined ? 'Not found' : say.full(book.counties[r.county]), spanText(r) || NOTES[r.note], ...(r.cold ? [r.cold.coldDays, r.cold.waves, r.cold.waveDays, r.cold.known ? `${say.degrees(r.cold.lowest)} °F` : 'no winter days'] : ['', '', '', NOTES[r.note]])])));
  $('more').textContent = done.rows.length > 8 ? W.first(done.rows.length, COLUMNS.length) : W.every(COLUMNS.length);
  $('methods').textContent = say.methods({ through: book.through, level: state.level, shortest: state.shortest, zip: JSON.parse($('place').value).kind === 'zip' }); $('result').hidden = false;
}

// ---- start ----
function settings() {
  for (const [id, key] of [['level', 'level'], ['shortest', 'shortest']]) for (const b of $(id).children) {
    b.onclick = () => { state[key] = +b.value; for (const o of $(id).children) o.setAttribute('aria-pressed', +o.value === state[key]); for (const o of document.querySelectorAll(`[data-like="${id}"]`)) o.value = state[key]; Promise.all([showMap(), showCounty()]).catch(failed); checkList(); };
  }
  for (const s of document.querySelectorAll('[data-like]')) s.onchange = () => [...$(s.dataset.like).children].find(b => b.value === s.value).click();
}
async function start() {
  const wanted = location.hash.slice(1), outline = countryMap(); book = await store.index();
  // A winter that has only just begun is not shown yet
  book.shown = book.open && book.openDays < 10 ? book.closed : book.last;
  // The page opens with the last winter that is over. The one that is running is the last on the line of winters.
  spans = [[book.first, book.first + 19], [book.closed - 19, book.closed]]; state.winter = book.closed;
  find = withTracts(finder(book.counties));
  for (const [i, s] of spans.entries()) $('spans').children[i + 1].textContent = `${winterName(s[0])} to ${winterName(s[1])}`;
  $('measure').replaceChildren(...Object.entries(MEASURES).map(([k, m]) => option(k, m.name))); $('scale').firstElementChild.style.background = colors.css; $('through').textContent = say.longDate(book.through);
  years = new Winters([book.closed], book.closed, (w, moving) => setWinter(w, moving));
  const where = new Map(book.counties.map(c => [c.fips, c.i])); map = new HeatMap($('map'), await outline, f => where.get(f), colors.color); state.county = book.counties[where.get(wanted) ?? where.get('17031')]; $('county').value = say.full(state.county);
  new Finder($('county'), $('options'), { items: book.counties.map(c => ({ name: c.name, more: stateName(c.state), also: c.state, weight: c.people })), choose: i => choose(i), now: () => say.full(state.county), none: 'No county with this name in the lower 48 states',
    code: async q => { if (q.length !== 5) return []; await loadZips(); const a = zips.get(q), b = find.code(q), out = []; if (a !== undefined) out.push([a, `${W.zip} ${q}`]); if (b !== undefined && b !== a) out.push([b, `${W.code} ${q}`]); return out; } });
  settings();
  $('measure').onchange = e => { state.measure = e.target.value; Promise.all([showMap(), showCounty()]).catch(failed); };
  $('map').onpointermove = overMap; $('map').onpointerleave = leave($('maptip')); $('map').onclick = e => { const d = map.find(e); if (d) { choose(d.i); overMap(e); } };
  $('winters').onpointermove = overWinters; $('winters').onpointerleave = leave($('yeartip')); $('winters').onclick = e => { const w = bars?.find(e.clientX - $('winters').getBoundingClientRect().left); if (w) { years.stop(); years.set(w); overWinters(e); } };
  $('days').onpointermove = overDays; $('days').onpointerdown = overDays; $('days').onpointerleave = leave($('daytip'));
  busy('savewinters', () => caughtUp(false, saveWinters)); busy('savedays', () => caughtUp(true, saveDays)); busy('winternumbers', () => caughtUp(false, saveWinterNumbers)); busy('daynumbers', () => caughtUp(true, saveDayNumbers)); downloadButton($('whole'), $('wholesay'), () => forDownload(store)); showDictionary($('dictionary'), DICTIONARY);
  let soon; $('list').oninput = () => { brought = null; $('opened').textContent = ''; clearTimeout(soon); soon = setTimeout(readList, 250); }; for (const id of ['place', 'start', 'end', 'before', 'dayfirst']) $(id).onchange = checkList;
  $('open').onclick = () => $('file').click(); $('file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 150e6) { $('listsay').textContent = W.large; return; }
    brought = await f.text(); const lines = brought.split(/\r\n?|\n/, 101); $('list').value = lines.slice(0, 100).join('\n') + (lines.length > 100 ? '\n…' : ''); $('opened').textContent = f.name; readList();
  };
  $('example').onclick = () => { brought = null; $('opened').textContent = ''; $('list').value = EXAMPLE; readList(); }; $('go').onclick = runList; busy('take', () => handOver('list-with-cold.csv', toCsv(done.sheet.map(r => r.map(String)))));
  $('copy').onclick = () => copyText($('copy'), $('methods'));
  new ResizeObserver(() => { map.redraw(); drawCounty(); drawDays_(); }).observe($('heat'));
  addEventListener('hashchange', () => { const i = where.get(location.hash.slice(1)); if (i !== undefined) choose(i, false); });
  await Promise.all([showMap(), showCounty()]); $('heat').classList.add('ready');
  document.fonts?.ready.then(() => { forget(); drawCounty(); drawDays_(); });
}
if (tooOld()) $('answer').textContent = W.old;
else start().catch(failed);
