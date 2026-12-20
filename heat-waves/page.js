// The page itself: the map, the county, its charts and the list that somebody brings
import { addHeat, COLUMNS, NOTES, periods, problems, result, spanText } from './add.js';
import { fileOf, Store } from './data.js';
import { firstDay, HOT, NIGHT, SUMMER, summerStart, waves } from './exposure.js';
import { COLORS, days as drawDays, onPage, summers as drawSummers, toSave } from './figure.js';
import { finder, readDate, stateName, table, understand } from './list.js';
import { HeatMap, ramp } from './map.js';
import { fileName, handOver, toCsv, toPng } from './save.js';
import { DICTIONARY, forDownload } from './table.js';
import { ask } from '../assets/ask.js';
import { downloadButton, showDictionary } from '../assets/download.js';
import * as say from './words.js';

const $ = id => document.getElementById(id), store = new Store(new URL('data/', import.meta.url)), { MEASURES } = say;
const state = { measure: 'days', level: 5, shortest: 2, year: 0, county: null };
let book, map, zips, find, spans, national = [], county = null, timer, turn = 0;

const pen = document.createElement('canvas').getContext('2d'), widths = new Map();
const measurer = font => (text, size) => { const key = font + text; if (!widths.has(key)) { pen.font = `100px ${font}`; if (widths.size > 3000) widths.clear(); widths.set(key, pen.measureText(text).width / 100); } return widths.get(key) * size; };
const measure = measurer('"Funnel Sans", "Segoe UI", system-ui, sans-serif'), arial = measurer('Arial, Helvetica, sans-serif');
const still = matchMedia('(prefers-reduced-motion: reduce)');

// ---- numbers of the chosen measure ----
const threeOrMore = (list, m) => m === 'longest' && state.shortest === 3 ? Array.from(list, v => v < 3 ? 0 : v) : list;
const current = () => fileOf(state.measure, state.level, state.shortest);
const years = [...Array(60).keys()];
const average = (list, [a, b]) => say.mean(list.slice(a - book.first, b - book.first + 1));

async function showMap() {
  const mine = ++turn, m = state.measure, all = threeOrMore(await store.summers(current()), m); if (mine !== turn) return;
  const n = book.counties.length, people = book.counties.map(c => c.people), total = people.reduce((a, b) => a + b, 0);
  national = years.slice(0, book.shown - book.first + 1).map(y => { let s = 0; for (let i = 0; i < n; i++) s += all[i * book.years + y] * people[i]; return s / total; });
  map.all = all; drawYear(); drawStrip();
  $('scale').lastElementChild.innerHTML = scaleMarks(m).map(([p, t]) => `<li style="left:${p}%">${t}</li>`).join('');
}
function scaleMarks(m) {
  const { top, floor = 0, step } = MEASURES[m], out = [];
  for (let v = floor; v <= top; v += step) out.push([(v - floor) / (top - floor) * 100, `${v}${v === top ? ' or more' : ''}`]);
  return out;
}
function drawYear() {
  if (!map.all) return;
  const { top, floor = 0 } = MEASURES[state.measure], y = state.year - book.first, values = book.counties.map((_, i) => Math.max(0, map.all[i * book.years + y] - floor));
  map.draw(values, top - floor, state.county?.fips);
  const now = national[y], whole = national.slice(0, book.complete - book.first + 1), rank = 1 + whole.filter(v => v > now + 1e-9).length;
  $('mapsay').textContent = say.mapText(state.measure, state.year, now, rank, whole.length, book.complete);
  $('mapyear').textContent = state.year; $('year').value = state.year; $('year').setAttribute('aria-valuetext', `Summer of ${state.year}`);
  for (const b of $('strip').querySelectorAll('rect')) b.classList.toggle('on', +b.dataset.y === state.year);
}
function drawStrip() {
  const { floor = 0 } = MEASURES[state.measure], high = Math.max(...national) - floor, n = national.length, low = state.measure === 'highest' ? Math.min(...national) - floor - 3 : 0;
  $('strip').setAttribute('viewBox', `0 0 ${n * 10} 100`);
  $('strip').innerHTML = national.map((v, i) => { const h = Math.max(3, (v - floor - low) / (high - low) * 96); return `<rect data-y="${book.first + i}" x="${i * 10 + 1}" y="${(100 - h).toFixed(1)}" width="8" height="${h.toFixed(1)}"${book.first + i === state.year ? ' class="on"' : ''}/>`; }).join('');
}

// ---- the county ----
async function showCounty() {
  const c = state.county, mine = c, get = await store.county(c); if (mine !== state.county) return;
  const take = (m, level = state.level, shortest = state.shortest) => Array.from(threeOrMore(get(fileOf(m, level, shortest)), m)).slice(0, book.shown - book.first + 1);
  const values = take(state.measure), m = MEASURES[state.measure], [then, now] = spans.map(s => average(values, s));
  county = { values, then, now, take, key: countyKey() };
  $('answer').innerHTML = say.answer(c.name, state.measure, { then, now, spans }); $('records').textContent = say.records(state.measure, values, book.first, book.shown, book.complete);
  for (const r of $('numbers').rows) spans.forEach((s, i) => { r.cells[i + 1].textContent = say.tenth(average(take(r.dataset.measure), s)); });
  $('limit').textContent = say.limit(c.name, c, state.level, state.shortest);
  $('h-summers').textContent = `${m.name} in ${say.full(c)}`;
  drawCounty(); await showSummer();
}
let bars, sticks, summer;
const sizes = id => { const width = Math.floor($(id).clientWidth); return { width, size: width < 460 ? 13 : 14 }; };
const barData = () => { const m = MEASURES[state.measure]; return { values: county.values, first: book.first, year: state.year, floor: m.floor, periods: spans.map((s, i) => ({ from: s[0], to: s[1], average: [county.then, county.now][i], text: m.bracket([county.then, county.now][i]) })) }; };
function drawCounty() {
  const { width, size } = sizes('summers'); if (!county || !width) return;
  bars = onPage(drawSummers, barData(), { width, height: width < 460 ? 270 : 300, size }, measure); $('summers').innerHTML = bars.svg;
  $('summers').setAttribute('aria-label', `Chart of every summer. ${$('answer').textContent} ${$('records').textContent}`);
}
const dayData = () => ({ heat: summer.heat, low: summer.low, flags: summer.flags, limit: state.county.heat[state.level], level: state.level, shortest: state.shortest, limitText: `Hot over ${state.county.heat[state.level]} °F`, lengthText: n => say.count(n, 'day') });
async function showSummer() {
  const c = state.county, year = state.year; let all;
  try { all = await store.days(c, year); } catch { if (c === state.county && year === state.year) { $('daysay').textContent = 'The days of this summer did not load. Check the connection and choose the year again.'; $('days').innerHTML = ''; } return; }
  if (c !== state.county || year !== state.year) return;
  const from = summerStart(year) - firstDay(year), n = Math.min(SUMMER, Math.max(0, all.heat.length - from));
  summer = { heat: all.heat.subarray(from, from + n), low: all.low.subarray(from, from + n), flags: all.flags, n, key: summerKey() };
  drawSummer();
}
function drawSummer() {
  if (!summer) return; const { width, size } = sizes('days'); if (!width) return;
  const { year, level, shortest } = state, bits = { hot: HOT[level], night: NIGHT[level] }, has = b => summer.flags.reduce((a, f) => a + (f & b ? 1 : 0), 0), runs = waves(summer.flags, bits.hot, shortest);
  $('h-days').textContent = `The summer of ${year}, day by day`; $('daysay').textContent = say.summerText(year, runs, has(bits.hot), has(bits.night), summer.n);
  if (!summer.n) { $('days').innerHTML = ''; sticks = null; return; }
  sticks = onPage(drawDays, dayData(), { width, height: width < 460 ? 300 : 320, size }, measure); $('days').innerHTML = sticks.svg; $('days').setAttribute('aria-label', `Chart of the summer of ${year} in ${say.full(state.county)}. ${$('daysay').textContent}`);
}

// ---- choosing ----
function setYear(y, { wait } = {}) {
  y = Math.min(book.shown, Math.max(book.first, +y)); if (y === state.year) return;
  state.year = y; drawYear(); drawCounty(); clearTimeout(setYear.soon); if (wait) setYear.soon = setTimeout(showSummer, 180); else if (wait !== false) showSummer();
}
function choose(i, keep = true) {
  state.county = book.counties[i]; $('county').value = say.full(state.county); closeList();
  if (keep) history.replaceState(null, '', '#' + state.county.fips);
  drawYear(); return showCounty().catch(failed);
}
const failed = error => { console.error(error); $('answer').textContent = 'The numbers did not load. Check the connection and reload the page.'; };
function stop() { clearInterval(timer); timer = null; $('play').textContent = 'Play'; $('play').setAttribute('aria-label', 'Play all summers'); }
function play() {
  if (timer) { stop(); return showSummer(); }
  if (state.year >= book.shown) setYear(book.first, { wait: false });
  $('play').textContent = 'Stop'; $('play').setAttribute('aria-label', 'Stop');
  timer = setInterval(() => { if (state.year >= book.shown) { stop(); return showSummer(); } setYear(state.year + 1, { wait: false }); }, still.matches ? 900 : 420);
}

// ---- the search box ----
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
let names, shown = [], active = -1;
function search(text) {
  const q = plain(text); if (!q) return [];
  if (/^\d{3,5}$/.test(q)) {
    const out = []; if (q.length === 5) { const a = zips?.get(q), b = find.code(q); if (a !== undefined) out.push([a, `ZIP code ${q}`]); if (b !== undefined && b !== a) out.push([b, `County code ${q}`]); } return out;
  }
  const words = q.split(' '), hits = [];
  names.forEach(([name, state, code], i) => {
    const all = name + ' ' + state; if (!words.every(w => all.split(' ').some(p => p.startsWith(w)) || w === code)) return;
    hits.push([(name.startsWith(q) || name.startsWith(words[0]) ? 0 : 1), -book.counties[i].people, i]);
  });
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 8).map(h => [h[2], stateName(book.counties[h[2]].state)]);
}
function closeList() { $('options').hidden = true; $('county').setAttribute('aria-expanded', 'false'); $('county').removeAttribute('aria-activedescendant'); active = -1; }
function mark(k) { active = k; [...$('options').children].forEach((o, i) => { o.setAttribute('aria-selected', i === k); if (i === k) o.scrollIntoView({ block: 'nearest' }); }); if (k >= 0) $('county').setAttribute('aria-activedescendant', `o${k}`); else $('county').removeAttribute('aria-activedescendant'); }
async function suggest() {
  const text = $('county').value; if (/^\s*\d{3}/.test(text) && !zips) { zips = await store.zips().catch(() => null); find = finder(book.counties, zips); if ($('county').value !== text) return; }
  shown = search(text); const list = $('options'); list.innerHTML = '';
  shown.forEach(([i, more], k) => { const o = Object.assign(document.createElement('li'), { id: `o${k}` }); o.setAttribute('role', 'option'); o.append(book.counties[i].name, Object.assign(document.createElement('span'), { textContent: more })); o.onpointerdown = e => { e.preventDefault(); choose(i); $('county').blur(); }; list.append(o); });
  if (!shown.length && plain(text).length > 1) { const o = document.createElement('li'); o.className = 'none'; o.textContent = /^\d+$/.test(plain(text)) ? (plain(text).length < 5 ? 'Type all five digits' : 'This ZIP code is not in the lower 48 states') : 'No county with this name in the lower 48 states'; list.append(o); }
  list.hidden = !list.children.length; $('county').setAttribute('aria-expanded', String(!list.hidden)); mark(shown.length ? 0 : -1);
}
function searchKeys(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if ($('options').hidden) return suggest(); if (shown.length) mark((active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length); }
  else if (e.key === 'Enter') { e.preventDefault(); if (shown[active] && !$('options').hidden) { choose(shown[active][0]); $('county').select(); } }
  else if (e.key === 'Escape') { closeList(); $('county').value = say.full(state.county); }
}

// ---- notes that follow the pointer ----
function tip(box, id, html, x, y) { const t = $(id); if (!html) { t.hidden = true; return; } t.innerHTML = html; t.hidden = false; const w = box.clientWidth, half = t.offsetWidth / 2; t.style.left = `${Math.min(w - half - 4, Math.max(half + 4, x))}px`; const above = y - t.offsetHeight - 14; t.style.top = `${above < -8 ? y + 18 : above}px`; }
// A finger leaves the screen right away, so the note stays a little longer
const leave = (box, id) => e => { clearTimeout(leave[id]); if (e.pointerType === 'mouse') tip($(box), id, ''); else leave[id] = setTimeout(() => tip($(box), id, ''), 4000); };
function overMap(e) {
  const d = map.find(e); $('map').style.cursor = d ? 'pointer' : ''; if (!d || !map.all) return tip($('map'), 'maptip', '');
  const c = book.counties[d.i], v = map.all[d.i * book.years + state.year - book.first], s = map.spot(d), text = MEASURES[state.measure].say(v);
  tip($('map'), 'maptip', `<b>${say.full(c)}</b><br>${text[0].toUpperCase() + text.slice(1)}`, s.x, s.y);
}
function overSummers(e) {
  const box = $('summers').getBoundingClientRect(), y = bars?.find(e.clientX - box.left); if (!y) return tip($('summers'), 'yeartip', '');
  const v = county.values[y - book.first], text = MEASURES[state.measure].say(v); tip($('summers'), 'yeartip', `<b>${y}</b><br>${text[0].toUpperCase() + text.slice(1)}`, bars.middle(y), bars.at(Math.max(v, MEASURES[state.measure].floor || 0)));
}
function overDays(e) {
  const box = $('days').getBoundingClientRect(), d = sticks?.find(e.clientX - box.left) ?? null; if (d === null) return tip($('days'), 'daytip', '');
  tip($('days'), 'daytip', say.dayText(state.year, d, summer, sticks.runs, { hot: HOT[state.level], night: NIGHT[state.level] }), sticks.middle(d), sticks.at(summer.heat[d]));
}

// ---- files to take along ----
const definition = () => `Hot days had a heat index over ${state.county.heat[state.level]} °F, the level that ${state.level}% of summer days went over from 1991 to 2020. A heat wave is ${state.shortest === 2 ? 'two' : 'three'} or more hot days in a row.`;
async function picture(draw, data, words, name) { const f = toSave(draw, data, { ...words, source: say.SOURCE(book.through) }, arial); await handOver(fileName(name, '.png'), await toPng(f, 2, 192)); }
const saveSummers = () => picture(drawSummers, barData(), { title: `${MEASURES[state.measure].name} in ${say.full(state.county)}`, about: state.measure === 'over-100' || state.measure === 'highest' ? 'Every summer from May to September, by the highest heat index of each day.' : state.measure === 'night' ? `Every summer from May to September. A night is hot when it stays above ${state.county.low[state.level]} °F, which ${state.level}% of summer nights did from 1991 to 2020.` : definition() }, `${state.measure === 'over-100' ? 'days over 100' : MEASURES[state.measure].name} ${say.full(state.county)}`);
const saveDays = () => picture(drawDays, dayData(), { title: `The summer of ${state.year} in ${say.full(state.county)}`, about: `${$('daysay').textContent} Each line runs from the low of the night to the highest heat index of the day.`, marks: [[COLORS.WAVE, 'Day in a heat wave'], [COLORS.HOTTER, 'Hot day on its own'], [COLORS.OTHER, 'Other day'], [COLORS.NIGHTS, 'Hot night']] }, `summer ${state.year} ${say.full(state.county)}`);
async function saveSummerNumbers() {
  const c = state.county, list = [['hot_days', 'hot'], ['hot_nights', 'night'], ['heat_waves', 'waves'], ['heat_wave_days', 'days'], ['longest_heat_wave', 'longest'], ['days_90', 'over-90'], ['days_100', 'over-100'], ['highest_heat_index', 'highest']].map(([n, m]) => [n, county.take(m)]);
  await handOver(fileName(`heat waves ${say.full(c)}`, '.csv'), toCsv([['county_fips', 'county', 'summer', ...list.map(l => l[0])], ...county.values.map((_, y) => [c.fips, say.full(c), book.first + y, ...list.map(l => l[1][y])].map(String))]));
}
async function saveDayNumbers() {
  const c = state.county, b = { hot: HOT[state.level], night: NIGHT[state.level] }, runs = waves(summer.flags, b.hot, state.shortest), from = summerStart(state.year);
  await handOver(fileName(`summer ${state.year} ${say.full(c)}`, '.csv'), toCsv([['county_fips', 'county', 'date', 'heat_index', 'night_low', 'hot_day', 'hot_night', 'heat_wave_day'], ...Array.from(summer.heat, (h, d) => [c.fips, say.full(c), new Date((from + d) * 864e5).toISOString().slice(0, 10), h, summer.low[d], +!!(summer.flags[d] & b.hot), +!!(summer.flags[d] & b.night), +runs.some(([p, q]) => d >= p && d <= q)].map(String))]));
}
const busy = (id, work) => { $(id).onclick = async () => { const b = $(id), was = b.textContent; b.disabled = true; try { await work(); } catch (error) { console.error(error); b.textContent = 'That did not work. Try again'; setTimeout(() => { b.textContent = was; }, 4000); } b.disabled = false; }; };
// What is saved has to belong to the county, the summer and the settings that the page names at that moment
const countyKey = () => [state.county.fips, state.measure, state.level, state.shortest].join(' '), summerKey = () => `${state.county.fips} ${state.year}`;
const caughtUp = async (days, then) => { for (let k = 0; k < 150; k++) { if (county?.key === countyKey() && (!days || summer?.key === summerKey())) return then(); await new Promise(next => setTimeout(next, 100)); } throw new Error('The numbers did not load'); };

// ---- your own list ----
const EXAMPLE = `county,start,end
"Cook County, IL",1995-07-11,1995-07-17
"Philadelphia County, PA",1993-07-04,1993-07-14
"Dallas County, TX",1980-06-23,1980-08-03
"Kings County, NY",2006-07-27,2006-08-05
"Multnomah County, OR",2021-06-25,2021-07-01
"Maricopa County, AZ",2023-06-30,2023-07-31
"Harris County, TX",2023-08-01,2023-08-31
"Los Angeles County, CA",2020-09-04,2020-09-08`;
let seen = null, done = null, brought = null;   // brought holds a file that somebody opened, since only its first lines go into the box
// Every change of the list or of its settings starts over, so that an answer to what was asked before is thrown away
let asked = 0; const startOver = () => { done = null; $('result').hidden = true; $('go').textContent = 'Add the heat'; return ++asked; };
const option = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });
async function readList() {
  const text = brought ?? $('list').value; startOver(); $('listsay').textContent = '';
  if (!text.trim()) { seen = null; $('columns').hidden = true; return; }
  if (/^PK\u0003\u0004|^PK/.test(text) && text.includes('\u0003')) { $('listsay').textContent = 'This is an Excel file. Save it as CSV and open that, or copy the cells and paste them here.'; $('columns').hidden = true; return; }
  if (!zips) { $('listsay').textContent = 'Reading the list'; try { zips = await store.zips(); } catch { $('listsay').textContent = 'The list of ZIP codes did not load. Check the connection and try again.'; return; } find = finder(book.counties, zips); if ((brought ?? $('list').value) !== text) return; $('listsay').textContent = ''; }
  const rows = table(text); if (!rows.length) return;
  seen = understand(rows, find); const { titles, place, start, end, body } = seen;
  if (!body.length) { $('listsay').textContent = 'There are titles but no rows under them.'; $('columns').hidden = true; return; }
  const KINDS = { code: 'county codes (FIPS)', zip: 'ZIP codes', name: 'county names' }, places = [];
  titles.forEach((t, i) => { for (const k of ['code', 'zip', 'name']) if (body.slice(0, 400).some(r => r[i] && (k === 'name' ? find.name(r[i]) : find[k](r[i])) !== undefined)) places.push([JSON.stringify({ kind: k, column: i }), `${t}, as ${KINDS[k]}`]); });
  if (place?.state !== undefined) places.unshift([JSON.stringify(place), `${titles[place.state]} and ${titles[place.column]}`]);
  $('place').replaceChildren(...(places.length ? places.map(p => option(...p)) : [option('', 'No column with counties or ZIP codes')]));
  const same = p => place && JSON.parse(p).kind === place.kind && JSON.parse(p).column === place.column; $('place').value = places.find(p => same(p[0]))?.[0] ?? places[0]?.[0] ?? '';
  const dates = titles.map((t, i) => [i, t]).filter(([i]) => seen.dates.includes(i) || body.slice(0, 50).some(r => !Number.isNaN(readDate(r[i] ?? '')) && /\D/.test(r[i])));
  $('start').replaceChildren(...(dates.length ? dates.map(([i, t]) => option(i, t)) : [option('', 'No column with dates')])); $('end').replaceChildren(option('', 'There is only one date'), ...dates.map(([i, t]) => option(i, t)));
  $('start').value = start ?? ''; $('end').value = end ?? ''; $('dayfirst').checked = seen.dayFirst; $('order').hidden = !body.slice(0, 400).some(r => seen.dates.some(i => /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/.test(r[i] ?? '')));
  $('columns').hidden = false; checkList();
}
function checkList() {
  $('window').hidden = $('end').value !== ''; startOver(); if (!seen) return;
  const ready = $('place').value && $('start').value !== ''; $('go').disabled = !ready;
  if (!ready) { $('listsay').textContent = $('place').value ? 'Every row needs a date, such as 2015-07-04 or 7/4/2015.' : 'Every row needs a place: a county with its state, a county code (FIPS) or a ZIP code.'; return; }
  const p = currentPeriods(), bad = problems(p), wrong = Object.values(bad).reduce((a, b) => a + b, 0), first = p.find(r => !r.note);
  $('listsay').textContent = `${say.count(p.length, 'row')}. ${wrong ? `${wrong} of them cannot be used: ${Object.entries(bad).map(([k, n]) => `${n} with ${k === 'place' ? 'a county that was not found' : k === 'date' ? 'a date that was not found' : k === 'order' ? 'an end before the start' : k === 'range' ? `dates outside ${book.first} to ${say.longDate(book.through)}` : 'more than five years'}`).join(', ')}.` : 'All of them have a county and a date.'}${first ? ` The first one is ${say.full(book.counties[first.county])}, ${spanText(first)}.` : ''}`;
  $('go').disabled = wrong === p.length;
}
const currentPeriods = () => periods(seen.body, find, { place: JSON.parse($('place').value), start: +$('start').value, end: $('end').value === '' ? undefined : +$('end').value, dayFirst: $('dayfirst').checked, before: Math.min(365, Math.max(0, Math.round(+$('before').value) || 0)) }, { first: firstDay(book.first), last: readDate(book.through) });
async function runList() {
  const p = currentPeriods(), mine = asked, still = () => mine === asked; $('go').disabled = true; $('result').hidden = true;
  try {
    await addHeat(p, book.counties, (s, y) => store.daysFile(s, y).then(get => i => get(i - book.states[s].first)), { level: state.level, shortest: state.shortest }, (n, all) => { if (still()) $('go').textContent = `Reading ${n} of ${all} files`; });
    if (still()) { done = { rows: p, sheet: result(seen.titles, seen.body, p, book.counties) }; showResult(); }
  } catch (error) { console.error(error); if (still()) $('listsay').textContent = 'Some heat files did not load. Check the connection and try again.'; }
  if (still()) { $('go').textContent = 'Add the heat'; $('go').disabled = false; }
}
function showResult() {
  const good = done.rows.filter(r => r.heat), n = good.length, hit = good.filter(r => r.heat.waves).length;
  $('resultsay').textContent = `${say.count(n, 'row')} got the heat. ${hit === n && n > 1 ? 'All of them' : hit || 'None'} had at least one heat wave day.`;
  const head = ['Place', 'Period', 'Hot days', 'Heat waves', 'Days in a heat wave', 'Highest heat index'], cell = (tag, text) => Object.assign(document.createElement(tag), { textContent: text }), row = (tag, list) => { const r = document.createElement('tr'); r.append(...list.map(t => cell(tag, t))); return r; };
  $('preview').tHead.replaceChildren(row('th', head));
  $('preview').tBodies[0].replaceChildren(...done.rows.slice(0, 8).map(r => row('td', [r.county === undefined ? 'Not found' : say.full(book.counties[r.county]), spanText(r) || NOTES[r.note], ...(r.heat ? [r.heat.hotDays, r.heat.waves, r.heat.waveDays, `${Math.round(r.heat.maxHeat)} °F`] : ['', '', '', NOTES[r.note]])])));
  $('more').textContent = done.rows.length > 8 ? `These are the first 8 of ${done.rows.length.toLocaleString('en-US')} rows. The file has all of them, with ${COLUMNS.length} new columns.` : `The file has your columns and ${COLUMNS.length} new ones.`;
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
  const wanted = location.hash.slice(1), picture = ask(new URL('map.json', import.meta.url)).then(a => a.json()); book = await store.index();
  const days = (Date.parse(book.through) - Date.UTC(book.last, 4, 1)) / 864e5; book.shown = days < 10 ? book.last - 1 : book.last; book.complete = book.through >= `${book.last}-09-30` ? book.last : book.last - 1;
  spans = [[book.first, book.first + 19], [book.complete - 19, book.complete]]; state.year = book.shown;
  find = finder(book.counties); names = book.counties.map(c => [plain(c.name).replace(/\bst\b/, 'st'), plain(stateName(c.state)), c.state.toLowerCase()]);
  for (const [i, s] of spans.entries()) $('spans').children[i + 1].textContent = `${s[0]} to ${s[1]}`;
  $('measure').replaceChildren(...Object.entries(MEASURES).map(([k, m]) => option(k, m.name))); $('year').min = book.first; $('year').max = book.shown; $('firstyear').textContent = book.first; $('lastyear').textContent = book.shown; $('scale').firstElementChild.style.background = ramp; $('through').textContent = say.longDate(book.through);
  const where = new Map(book.counties.map(c => [c.fips, c.i])); map = new HeatMap($('map'), await picture, f => where.get(f)); state.county = book.counties[where.get(wanted) ?? where.get('48201')]; $('county').value = say.full(state.county);
  settings();
  $('measure').onchange = e => { state.measure = e.target.value; Promise.all([showMap(), showCounty()]).catch(failed); };
  $('year').oninput = e => { stop(); setYear(e.target.value, { wait: true }); }; $('play').onclick = play;
  $('map').onpointermove = overMap; $('map').onpointerleave = leave('map', 'maptip'); $('map').onclick = e => { const d = map.find(e); if (d) { choose(d.i); overMap(e); } };
  $('summers').onpointermove = overSummers; $('summers').onpointerleave = leave('summers', 'yeartip'); $('summers').onclick = e => { const y = bars?.find(e.clientX - $('summers').getBoundingClientRect().left); if (y) { stop(); setYear(y); overSummers(e); } };
  $('days').onpointermove = overDays; $('days').onpointerdown = overDays; $('days').onpointerleave = leave('days', 'daytip');
  const box = $('county'); box.oninput = () => suggest(); box.onkeydown = searchKeys; box.onfocus = () => box.select(); box.onclick = () => { if ($('options').hidden) setTimeout(() => box.select()); }; box.onblur = () => { closeList(); box.value = say.full(state.county); };
  busy('savesummers', () => caughtUp(false, saveSummers)); busy('savedays', () => caughtUp(true, saveDays)); busy('summernumbers', () => caughtUp(false, saveSummerNumbers)); busy('daynumbers', () => caughtUp(true, saveDayNumbers)); downloadButton($('whole'), $('wholesay'), () => forDownload(store)); showDictionary($('dictionary'), DICTIONARY);
  let soon; $('list').oninput = () => { brought = null; $('opened').textContent = ''; clearTimeout(soon); soon = setTimeout(readList, 250); }; for (const id of ['place', 'start', 'end', 'before', 'dayfirst']) $(id).onchange = checkList;
  $('open').onclick = () => $('file').click(); $('file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 150e6) { $('listsay').textContent = 'This file is too large for the browser. The Python version below can read it.'; return; }
    brought = await f.text(); const lines = brought.split(/\r\n?|\n/, 101); $('list').value = lines.slice(0, 100).join('\n') + (lines.length > 100 ? '\n…' : ''); $('opened').textContent = f.name; readList();
  };
  $('example').onclick = () => { brought = null; $('opened').textContent = ''; $('list').value = EXAMPLE; readList(); }; $('go').onclick = runList; busy('take', () => handOver('list-with-heat.csv', toCsv(done.sheet.map(r => r.map(String)))));
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText($('methods').textContent); $('copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('methods')); $('copy').textContent = 'Selected, now copy it'; } setTimeout(() => { $('copy').textContent = 'Copy this text'; }, 2500); };
  new ResizeObserver(() => requestAnimationFrame(() => { map.redraw(); drawCounty(); drawSummer(); })).observe($('heat'));
  addEventListener('hashchange', () => { const i = where.get(location.hash.slice(1)); if (i !== undefined) choose(i, false); });
  await Promise.all([showMap(), showCounty()]); $('heat').classList.add('ready');
  document.fonts?.ready.then(() => { widths.clear(); drawCounty(); drawSummer(); });
}
if (typeof DecompressionStream === 'undefined') $('answer').textContent = 'This browser is too old to open the numbers. Any browser from 2023 or later can.';
else start().catch(failed);
