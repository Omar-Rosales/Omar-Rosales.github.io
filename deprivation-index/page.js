// The page itself: the county, its tracts, the country, the charts and the list that somebody brings
import { ask } from '../assets/ask.js';
import { showDictionary } from '../assets/download.js';
import { table } from '../heat-waves/list.js';
import { HeatMap } from '../heat-waves/map.js';
import { onPage, toSave } from '../heat-waves/figure.js';
import { fileName, handOver, toCsv, toPng } from '../heat-waves/save.js';
import { STATES, Store } from './data.js';
import { profile, ranks as drawRanks } from './figure.js';
import { color, ramp, TractMap, unpackOutlines } from './map.js';
import { censusOf, codeOf, COLUMNS, kindOf, LEVELS, match, NOTES, result, span, yearOf } from './match.js';
import * as say from './words.js';

const $ = id => document.getElementById(id), store = new Store(new URL('data/', import.meta.url));
const state = { year: 0, county: null, view: 'county' };
let book, map, dots, ranks = [], behind = null, tracts = new Map(), line, timer, still = matchMedia('(prefers-reduced-motion: reduce)');

const pen = document.createElement('canvas').getContext('2d'), widths = new Map();
const measurer = font => (text, size) => { const key = font + text; if (!widths.has(key)) { pen.font = `100px ${font}`; if (widths.size > 3000) widths.clear(); widths.set(key, pen.measureText(text).width / 100); } return widths.get(key) * size; };
const measure = measurer('"Funnel Sans", "Segoe UI", system-ui, sans-serif'), arial = measurer('Arial, Helvetica, sans-serif');

// ---- the county ----
const inCounty = get => [...get].filter(([id]) => id.startsWith(state.county.fips.slice(2))).map(([, v]) => v);
async function showCounty() {
  const c = state.county; ranks = book.releases.map(year => ({ year, rank: book.ranks[year][c.i] })).filter(r => r.rank >= 0);
  if (!ranks.some(r => r.year === state.year)) { state.year = ranks.reduce((a, r) => Math.abs(r.year - state.year) < Math.abs(a - state.year) ? r.year : a, ranks[0].year); showYear(); drawCountry(); }
  $('h-ranks').textContent = `${say.full(c)} over time`; drawNumbers(); drawLine(); drawStrip();
  const [details, get, shapes] = await Promise.all([store.county(c.fips), store.tracts(c.fips.slice(0, 2)), store.outlines(c.fips.slice(0, 2), state.year)]); if (c !== state.county) return;
  behind = details; map.get = get; drawNumbers(); drawProfile(); showMap(shapes);
}
function drawNumbers() {
  const c = state.county, now = ranks.find(r => r.year === state.year), first = ranks[0].year;
  $('answer').innerHTML = say.answer(c.name, now.rank, state.year); $('records').textContent = say.change(ranks, state.year);
  const years = [first === state.year ? null : first, state.year], cells = $('spans').children; [1, 2].forEach(i => { cells[i].textContent = years[i - 1] ? say.period(years[i - 1]) : ''; });
  const rows = { rank: y => ranks.find(r => r.year === y)?.rank, state: y => behind?.[y]?.stateRank, top: y => map.get && say.share(inCounty(map.get(y)), say.TOP), bottom: y => map.get && say.share(inCounty(map.get(y)), say.BOTTOM), median_income: y => value('median_income', y), poverty: y => value('poverty', y) };
  for (const r of $('numbers').rows) { [0, 1].forEach(i => { r.cells[i + 1].textContent = years[i] ? rows[r.dataset.row](years[i]) ?? '' : ''; }); if (r.dataset.row === 'state') { r.cells[0].textContent = `Rank within ${STATES[c.fips.slice(0, 2)][1]}`; r.hidden = !!behind && behind[state.year]?.stateRank === null; } }
}
const value = (key, year) => behind?.[year] && say.MEASURES[key].say(behind[year].values[book.measures.indexOf(key)]);

// ---- the map ----
const unpacked = new WeakMap();
function showMap(shapes) {
  if (!unpacked.has(shapes)) unpacked.set(shapes, unpackOutlines(shapes));
  tracts = map.get(state.year); map.chosen = null; map.show(unpacked.get(shapes), state.county.fips.slice(2), tracts);
  if (state.view === 'county') $('mapsay').textContent = say.mapText(state.county.name, inCounty(tracts));
}
async function refreshMap() { const c = state.county, year = state.year, shapes = await store.outlines(c.fips.slice(0, 2), year); if (map.get && c === state.county && year === state.year) showMap(shapes); }
// The dots stand for the counties of 2020. Connecticut's planning regions get the dots of the old county where most of their people live.
const OLD = { '09001': ['09120', '09190'], '09003': ['09110'], '09005': ['09160'], '09007': ['09130'], '09009': ['09170', '09140'], '09011': ['09180'], '09013': ['09110'], '09015': ['09150'], '46102': ['46113'], '02261': [] };
const countryRank = fips => { const r = book.ranks[state.year], at = f => { const i = dots.where.get(f); return i === undefined ? -1 : r[i]; }; const v = at(fips); return v >= 0 ? v : Math.max(-1, ...(OLD[fips] ?? []).map(at)); };
const countryFips = fips => book.ranks[state.year][dots.where.get(fips)] >= 0 ? fips : (OLD[fips] ?? []).find(f => book.ranks[state.year][dots.where.get(f)] >= 0);
function drawCountry() {
  if (!dots || state.view !== 'country') return;
  dots.map.draw(dots.codes.map(f => Math.max(.5, countryRank(f))), 100, dots.map.centers[state.county.fips] ? state.county.fips : Object.keys(OLD).find(k => OLD[k].includes(state.county.fips)));
  $('mapsay').textContent = say.countryText(state.year);
}
async function setView(view) {
  state.view = view; for (const b of $('view').children) b.setAttribute('aria-pressed', b.value === view);
  $('map').hidden = view !== 'county'; $('country').hidden = view !== 'country'; tip($('maptip'), '');
  if (view === 'county') { map.draw(); $('mapsay').textContent = say.mapText(state.county.name, inCounty(tracts)); }
  else {
    if (!dots) { const picture = await (await ask(new URL('../heat-waves/map.json', import.meta.url))).json(), codes = [...new Set(Object.values(picture.rows).flat().map(d => d[1]))], place = new Map(codes.map((f, i) => [f, i])); dots = { codes, where: new Map(book.counties.map(c => [c.fips, c.i])), map: new HeatMap($('country'), picture, f => place.get(f), color) }; }
    drawCountry();
  }
  $('h-map').textContent = heading();
}
const heading = () => `${state.view === 'county' ? 'Census tracts' : 'Counties'}, ${say.period(state.year)}`;

// ---- the years ----
function showYear() {
  $('h-map').textContent = heading(); $('year').value = book.releases.indexOf(state.year); $('year').setAttribute('aria-valuetext', say.period(state.year)); $('h-behind').textContent = `What lies behind it, ${say.period(state.year)}`;
  for (const r of $('strip').querySelectorAll('rect')) r.classList.toggle('on', +r.dataset.y === state.year);
}
function setYear(year) {
  if (!ranks.some(r => r.year === year)) year = ranks.reduce((a, r) => Math.abs(r.year - year) < Math.abs(a - year) ? r.year : a, ranks[0].year);
  if (year === state.year) return showYear(); state.year = year; showYear(); drawNumbers(); drawLine(); drawProfile(); drawCountry(); refreshMap().catch(failed);
}
function drawStrip() {
  const n = book.releases.length; $('strip').setAttribute('viewBox', `0 0 ${n * 10} 100`);
  $('strip').innerHTML = book.releases.map((y, i) => { const r = ranks.find(q => q.year === y), h = r ? Math.max(4, r.rank * .96) : 0; return `<rect data-y="${y}" x="${i * 10 + 1}" y="${(100 - h).toFixed(1)}" width="8" height="${h.toFixed(1)}"${y === state.year ? ' class="on"' : ''}/>`; }).join('');
}
function stop() { clearInterval(timer); timer = null; $('play').textContent = 'Play'; $('play').setAttribute('aria-label', 'Play all years'); }
function play() {
  if (timer) return stop(); const list = ranks.map(r => r.year); if (state.year === list.at(-1)) setYear(list[0]);
  $('play').textContent = 'Stop'; $('play').setAttribute('aria-label', 'Stop');
  timer = setInterval(() => { const next = list[list.indexOf(state.year) + 1]; if (!next) return stop(); setYear(next); }, still.matches ? 1400 : 800);
}

// ---- the charts ----
const sizes = id => { const width = Math.floor($(id).clientWidth); return { width, size: width < 460 ? 13 : 14 }; };
function drawLine() {
  const { width, size } = sizes('ranks'); if (!ranks.length || !width) return;
  line = onPage(drawRanks, { ranks, year: state.year }, { width, height: width < 460 ? 250 : 280, size }, measure); $('ranks').innerHTML = line.svg;
  $('ranks').setAttribute('aria-label', `Line chart of the rank of ${say.full(state.county)}: ${ranks.map(r => `${r.rank} in ${say.period(r.year)}`).join(', ')}.`);
}
const profileData = () => { const b = behind[state.year]; return { rows: book.measures.map((key, i) => ({ name: say.nameOf(key, state.year), text: say.MEASURES[key].say(b.values[i]), stands: b.stands[i] })).sort((a, b) => b.stands - a.stands) }; };
function drawProfile() {
  const { width, size } = sizes('behind'); if (!behind?.[state.year] || !width) return; const data = profileData(), small = width < 520;
  $('behind').innerHTML = onPage(profile, data, { width, height: Math.round(size * 2.4 + data.rows.length * (small ? 44 : 30)), size }, measure).svg;
  $('behind').setAttribute('aria-label', `Where ${say.full(state.county)} stands among all counties on each measure, from 0, the least deprived, to 100, the most deprived: ${data.rows.map(r => `${r.name} ${r.text}, ${r.stands}`).join('; ')}.`);
}

// ---- choosing ----
function choose(i, keep = true) {
  stop(); state.county = book.counties[i]; behind = null; $('county').value = say.full(state.county); closeList();
  if (keep) history.replaceState(null, '', '#' + state.county.fips);
  drawCountry(); return showCounty().catch(failed);
}
const failed = error => { console.error(error); $('answer').textContent = 'The numbers did not load. Check the connection and reload the page.'; };

// ---- the search box ----
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
let names, zips, shown = [], active = -1;
// ZIP codes come from the heat wave finder, which knows the county where most people of each one live
const findZips = () => store.once('zips', async () => {
  const base = new URL('../heat-waves/data/', import.meta.url), [list, places] = await Promise.all(['zips.json', 'index.json'].map(async f => (await ask(new URL(f, base))).json())), out = new Map(), at = new Map(book.counties.map(c => [c.fips, c.i])); let z = 0, c = 0;
  list.zip.forEach((step, k) => { z += step; c += list.county[k]; const f = places.counties[c][0], i = at.get(book.ranks[book.last][at.get(f)] >= 0 ? f : OLD[f]?.[0] ?? f); if (i !== undefined) out.set(String(z).padStart(5, '0'), i); });
  return out;
});
function search(text) {
  const q = plain(text); if (!q) return [];
  if (/^\d{3,5}$/.test(q)) { const out = []; if (q.length === 5) { const a = zips?.get(q), b = book.counties.findIndex(c => c.fips === q); if (a !== undefined) out.push([a, `ZIP code ${q}`]); if (b >= 0 && b !== a) out.push([b, `County code ${q}`]); } return out; }
  const words = q.split(' '), hits = [];
  names.forEach(([name, st, code], i) => { const parts = `${name} ${st}`.split(' '); if (words.every(w => parts.some(p => p.startsWith(w)) || w === code)) hits.push([book.ranks[book.last][i] >= 0 ? 0 : 1, name.startsWith(words[0]) ? 0 : 1, -book.counties[i].people, i]); });
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, 8).map(h => [h[3], STATES[book.counties[h[3]].fips.slice(0, 2)][1]]);
}
function closeList() { $('options').hidden = true; $('county').setAttribute('aria-expanded', 'false'); $('county').removeAttribute('aria-activedescendant'); active = -1; }
function mark(k) { active = k; [...$('options').children].forEach((o, i) => { o.setAttribute('aria-selected', i === k); if (i === k) o.scrollIntoView({ block: 'nearest' }); }); if (k >= 0) $('county').setAttribute('aria-activedescendant', `o${k}`); else $('county').removeAttribute('aria-activedescendant'); }
async function suggest() {
  const text = $('county').value; if (/^\s*\d{3}/.test(text) && !zips) { zips = await findZips().catch(() => null); if ($('county').value !== text) return; }
  shown = search(text); const list = $('options'); list.innerHTML = '';
  shown.forEach(([i, more], k) => { const o = Object.assign(document.createElement('li'), { id: `o${k}` }); o.setAttribute('role', 'option'); o.append(book.counties[i].name, Object.assign(document.createElement('span'), { textContent: more })); o.onpointerdown = e => { e.preventDefault(); choose(i); $('county').blur(); }; list.append(o); });
  if (!shown.length && plain(text).length > 1) { const o = document.createElement('li'); o.className = 'none'; o.textContent = /^\d+$/.test(plain(text)) ? plain(text).length < 5 ? 'Type all five digits' : 'This code was not found' : 'No county with this name'; list.append(o); }
  list.hidden = !list.children.length; $('county').setAttribute('aria-expanded', String(!list.hidden)); mark(shown.length ? 0 : -1);
}
function searchKeys(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if ($('options').hidden) return suggest(); if (shown.length) mark((active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length); }
  else if (e.key === 'Enter') { e.preventDefault(); if (shown[active] && !$('options').hidden) { choose(shown[active][0]); $('county').select(); } }
  else if (e.key === 'Escape') { closeList(); $('county').value = say.full(state.county); }
}

// ---- notes that follow the pointer ----
function tip(note, html, x, y) { if (!html) { note.hidden = true; return; } note.innerHTML = html; note.hidden = false; const w = note.parentElement.clientWidth, half = note.offsetWidth / 2; note.style.left = `${Math.min(w - half - 4, Math.max(half + 4, x))}px`; const above = y - note.offsetHeight - 14; note.style.top = `${above < -8 ? y + 18 : above}px`; }
const leave = note => e => { clearTimeout(note.later); if (e.pointerType === 'mouse') tip(note, ''); else note.later = setTimeout(() => tip(note, ''), 4000); };
function overTracts(e) {
  const t = map.find(e), st = state.county.fips.slice(0, 2); $('map').style.cursor = t ? 'pointer' : ''; if (!t) return tip($('maptip'), '');
  const box = $('map').getBoundingClientRect(), other = t.mine ? '' : `<br>${say.full(book.counties.find(c => c.fips === st + t.id.slice(0, 3)) ?? state.county)}`;
  tip($('maptip'), say.tractText(st + t.id, tracts.get(t.id), STATES[st][0]) + other, e.clientX - box.left, e.clientY - box.top);
}
function pickTract(e) {
  const t = map.find(e); if (!t) return;
  if (!t.mine) { const i = book.counties.findIndex(c => c.fips === state.county.fips.slice(0, 2) + t.id.slice(0, 3)); tip($('maptip'), ''); if (i >= 0) choose(i); return; }
  map.chosen = map.chosen === t.id ? null : t.id; map.draw(); overTracts(e);
}
function overCountry(e) {
  const d = dots?.map.find(e); $('country').style.cursor = d ? 'pointer' : ''; if (!d) return tip($('maptip'), ''); const f = countryFips(d.fips); if (!f) return tip($('maptip'), '');
  const c = book.counties[dots.where.get(f)], s = dots.map.spot(d); tip($('maptip'), `<b>${say.full(c)}</b><br>Ranks ${book.ranks[state.year][c.i]} out of 100`, s.x, s.y);
}
function overLine(e) { const box = $('ranks').getBoundingClientRect(), y = line?.find(e.clientX - box.left); if (!y) return; const r = ranks.find(q => q.year === y); tip($('ranktip'), `<b>${say.period(y)}</b><br>Ranks ${r.rank} out of 100`, line.middle(y), line.at(r.rank)); }

// ---- files to take along ----
async function picture(draw, data, words, name, size) { const f = toSave(draw, data, { ...words, source: say.SOURCE }, arial, size); await handOver(fileName(name, '.png'), await toPng(f, 2, 192)); }
const saveLine = () => picture(drawRanks, { ranks, year: state.year }, { title: `How deprived ${say.full(state.county)} is compared with other counties`, about: 'Rank among all U.S. counties in each five-year period, from 0 (least deprived) to 100 (most deprived).' }, `deprivation ${say.full(state.county)}`);
const saveProfile = () => picture(profile, profileData(), { title: `What lies behind the deprivation index of ${say.full(state.county)}`, about: `Where the county stands among all U.S. counties on each measure, ${say.period(state.year)}.` }, `deprivation measures ${say.full(state.county)} ${span(state.year)}`, { width: 1280, height: 1060 });
async function saveNumbers() {
  const c = state.county, rows = ranks.map(r => [c.fips, say.full(c), span(r.year), r.rank, behind[r.year].stateRank ?? '', behind[r.year].people, ...behind[r.year].values].map(String));
  await handOver(fileName(`deprivation ${say.full(c)}`, '.csv'), toCsv([['geoid', 'county', 'years', 'readi_us_rank', 'readi_state_rank', 'population', ...book.measures], ...rows]));
}
const busy = (id, work) => { $(id).onclick = async () => { const b = $(id), was = b.textContent; b.disabled = true; try { await work(); } catch (error) { console.error(error); b.textContent = 'That did not work. Try again'; setTimeout(() => { b.textContent = was; }, 4000); } b.disabled = false; }; };
// The measures of a county come a moment after its ranks
const caughtUp = async then => { for (let k = 0; k < 150; k++) { if (behind?.[state.year]) return then(); await new Promise(next => setTimeout(next, 100)); } throw new Error('The numbers did not load'); };

// ---- your own list ----
const EXAMPLE = `id,tract,year\n1,48201210100,2010\n2,48201311500,2015\n3,48201411100,2012\n4,48201433003,2013\n5,48201453501,2016\n6,48201550301,2011`;
let seen = null, done = null, brought = null;
// Every change of the list or of its settings starts over, so that an answer to what was asked before is thrown away
let asked = 0; const startOver = () => { done = null; $('result').hidden = true; $('go').textContent = 'Add the index'; return ++asked; };
const option = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text }), HEAD = { code: /\b(geo ?id\w*|fips|tract\w*|census|ct|bg|block|gisjoin|county ?(code|fips|id))\b/i, year: /\b(year|yr|date|dt|dx\w*|admi\w+|birth|dob|visit)\b/i };
const spaced = s => String(s).replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/[^A-Za-z0-9]+/g, ' ');
async function readList() {
  const text = brought ?? $('list').value; startOver(); $('listsay').textContent = '';
  if (!text.trim()) { seen = null; $('columns').hidden = true; return; }
  if (/^PK/.test(text) && text.includes('\u0003')) { $('listsay').textContent = 'This is an Excel file. Save it as CSV and open that, or copy the cells and paste them here.'; $('columns').hidden = true; return; }
  let rows = table(text); if (rows.length < 2 && !rows[0]?.some(v => kindOf([v]))) return; if (rows.every(r => r.length === 1) && text.trim().split('\n').length > rows.length) rows = text.trim().split('\n').map(l => [l.trim()]);
  const titled = !rows[0].some(v => kindOf([v])), width = Math.max(...rows.map(r => r.length)), titles = Array.from({ length: width }, (_, i) => titled && rows[0][i] || `Column ${i + 1}`), body = titled ? rows.slice(1) : rows, some = body.slice(0, 400);
  const rate = (i, test) => { const v = some.map(r => r[i] ?? '').filter(Boolean); return v.length ? v.filter(test).length / v.length : 0; }, cols = titles.map((_, i) => i);
  const codes = cols.filter(i => kindOf(some.map(r => r[i] ?? '')) && rate(i, v => [4, 5, 10, 11, 12, 14, 15].includes(String(v).replace(/\D/g, '').length) || /E\+/i.test(v)) > .6), years = cols.filter(i => rate(i, v => { const y = yearOf(v); return y >= 1980 && y <= 2040; }) > .6);
  const best = (list, head) => list.find(i => titled && head.test(spaced(titles[i]))) ?? list[0];
  seen = { titles, body }; const code = best(codes.filter(i => !years.includes(i) || codes.length === 1), HEAD.code) ?? best(codes, HEAD.code), year = best(years.filter(i => i !== code), HEAD.year);
  $('place').replaceChildren(...(codes.length ? codes.map(i => option(i, titles[i])) : [option('', 'No column with Census codes')])); $('place').value = code ?? '';
  $('when').replaceChildren(...years.map(i => option(i, titles[i])), option('', 'The same years for every row')); $('when').value = year ?? '';
  $('columns').hidden = false; await checkList();
}
async function checkList(event) {
  const mine = startOver(); if (!seen) return; const one = $('when').value === '', p = $('place').value;
  $('onebox').hidden = !one; $('rulebox').hidden = one; $('go').disabled = true;
  if (p === '') { $('listsay').textContent = 'Every row needs a Census code: 11 digits for a tract, 12 for a block group or 5 for a county.'; $('censusbox').hidden = true; return; }
  const kind = kindOf(seen.body.map(r => r[+p] ?? '')); if (!kind) { $('listsay').textContent = 'These are not Census codes. A tract has 11 digits, a block group 12 and a county 5.'; $('censusbox').hidden = true; return; }
  const rows = seen.body.map(r => { const c = codeOf(r[+p] ?? '', kind); if (c.note) return c; if (one) return { ...c, release: +$('one').value }; const year = yearOf(r[+$('when').value] ?? ''); return Number.isNaN(year) ? { note: 'year' } : { ...c, year }; });
  seen.kind = kind; seen.rows = rows; const good = rows.filter(r => !r.note), small = kind.level !== 'county', from = [...new Set(book.levels[kind.level].map(y => book.census[y]))];
  if (small && good.length && (event?.target?.id !== 'census')) {
    $('listsay').textContent = 'Looking up the codes';
    let found; try { found = censusOf(good.map(r => r.code), Object.fromEntries(await Promise.all(from.map(async c => [c, await store.areas(kind.level, c)])))); } catch (error) { console.error(error); if (mine === asked) $('listsay').textContent = 'The list of codes did not load. Check the connection and try again.'; return; }
    if (mine !== asked) return; seen.found = found;
    $('census').replaceChildren(...from.map(c => option(c, `the ${c} census (${Math.round(found.share[c] * 100)}% found)`))); $('census').value = found.best;
  }
  $('censusbox').hidden = !small || !good.length;
  const bad = {}; for (const r of rows) if (r.note) bad[r.note] = (bad[r.note] || 0) + 1; const why = { code: 'no Census code', broken: 'a code that a spreadsheet has damaged, such as 4.82E+10', year: 'no year', pr: 'a code in Puerto Rico, which is not ranked' };
  $('listsay').textContent = `${say.count(rows.length, 'row')} with codes of ${LEVELS[kind.level][1]}. ${Object.keys(bad).length ? `${Object.entries(bad).map(([k, n]) => `${n} ${n === 1 ? 'has' : 'have'} ${why[k]}`).join(', ')}.` : one ? 'All of them can be used.' : 'All of them have a code and a year.'}`;
  $('go').disabled = !good.length;
}
async function runList() {
  const { kind, rows } = seen, small = kind.level !== 'county', census = small ? +$('census').value : null, releases = book.levels[kind.level].filter(y => !small || book.census[y] === census), list = rows.map(r => ({ ...r })), mine = asked, still = () => mine === asked; $('go').disabled = true;
  const load = async y => { const [areas, t] = await Promise.all([store.areas(kind.level, book.census[y]), store.release(kind.level, y)]); return { list: areas, ...t }; };
  try { await match(list, { releases, rule: $('rule').value, load, progress: n => { if (still()) $('go').textContent = `Reading ${say.count(n, 'period')}`; } }); if (still()) { done = { rows: list, sheet: result(seen.titles, seen.body, list), census, releases }; showResult(); } }
  catch (error) { console.error(error); if (still()) $('listsay').textContent = 'Some files did not load. Check the connection and try again.'; }
  if (still()) { $('go').textContent = 'Add the index'; $('go').disabled = false; }
}
function showResult() {
  const good = done.rows.filter(r => r.rank !== undefined), near = good.filter(r => r.near).length, top = good.filter(say.TOP).length, one = $('when').value === '';
  $('resultsay').textContent = `${say.count(good.length, 'row')} of ${done.rows.length.toLocaleString('en-US')} got the index. ${good.length ? `${top === good.length && top > 1 ? 'All of them are' : `${top || 'None'} ${top === 1 ? 'is' : 'are'}`} in the most deprived fifth of the country.` : ''}`;
  $('nearsay').hidden = !near; $('nearsay').textContent = near ? `${say.count(near, 'row')} got the nearest years there are for their code. The column readi_years says which ones.` : '';
  const row = (tag, list) => { const r = document.createElement('tr'); r.append(...list.map(t => Object.assign(document.createElement(tag), { textContent: t }))); return r; };
  const over = row('th', ['', '', 'In the country', 'In the state', '']); over.cells[2].colSpan = over.cells[3].colSpan = 4; over.className = 'over';
  $('preview').tHead.replaceChildren(over, row('th', ['Code', 'Year', ...['', ''].flatMap(() => ['Rank', 'Quartile', 'Quintile', 'Decile']), 'Years']));
  $('preview').tBodies[0].replaceChildren(...done.rows.slice(0, 8).map((r, i) => row('td', [r.code ?? seen.body[i][+$('place').value] ?? '', one ? '' : r.year ?? '', ...r.rank === undefined ? [NOTES[r.note] ?? ''] : [...[r.rank, ...r.groups, r.stateRank, ...r.stateGroups].map(v => v ?? ''), span(r.used)]])));
  $('more').textContent = done.rows.length > 8 ? `These are the first 8 of ${done.rows.length.toLocaleString('en-US')} rows. The file has all of them, with ${COLUMNS.length} new columns.` : `The file has your columns and ${COLUMNS.length} new ones.`;
  $('methods').textContent = say.methods({ level: seen.kind.level, rule: $('rule').value, one: one ? +$('one').value : null, census: done.census, first: book.levels[seen.kind.level][0], last: book.levels[seen.kind.level].at(-1) }); $('result').hidden = false;
}

// ---- the files to download ----
const FILES = 'https://github.com/Omar-Rosales/omar-rosales.github.io/releases/download/readi/readi-', size = bytes => bytes < 1e6 ? `${Math.round(bytes / 1e3)} KB` : `${bytes < 1e7 ? (bytes / 1e6).toFixed(1) : Math.round(bytes / 1e6)} MB`;
async function showFiles() {
  const sizes = await (await store.load('downloads.json')).json(), part = $('part');
  part.replaceChildren(option('all', `All ${book.releases.length} periods`), ...[...book.releases].reverse().map(y => option(y, say.period(y))));
  const show = () => { for (const a of $('files').querySelectorAll('a')) {
    const level = a.dataset.level, name = level === 'block_group' ? 'block-groups' : LEVELS[level][1].replace('census ', ''), one = level !== 'county' && part.value !== 'all', bytes = sizes[level][one ? part.value : 'all'];
    a.parentNode.hidden = !bytes; a.href = `${FILES}${name}${one ? `-${span(+part.value)}` : ''}.zip`; a.nextElementSibling.textContent = `${size(bytes ?? 0)}${level === 'county' && part.value !== 'all' ? ', with all periods' : ''}`;
  } };
  part.onchange = show; show();
}

// ---- start ----
async function start() {
  const wanted = location.hash.slice(1); book = await store.index(); state.year = book.last; names = book.counties.map(c => [plain(c.name), plain(STATES[c.fips.slice(0, 2)][1]), c.state.toLowerCase()]);
  const where = new Map(book.counties.map(c => [c.fips, c.i])); map = new TractMap($('map')); state.county = book.counties[where.get(wanted) ?? where.get('08031')]; $('county').value = say.full(state.county);
  $('year').max = book.releases.length - 1; $('firstyear').textContent = say.period(book.first); $('lastyear').textContent = say.period(book.last); $('scale').firstElementChild.style.background = ramp; showYear();
  $('one').replaceChildren(...[...book.releases].reverse().map(y => option(y, say.period(y))));
  $('year').oninput = e => { stop(); setYear(book.releases[+e.target.value]); }; $('play').onclick = play; for (const b of $('view').children) b.onclick = () => setView(b.value);
  $('map').onpointermove = overTracts; $('map').onpointerleave = leave($('maptip')); $('map').onclick = pickTract; $('country').onpointermove = overCountry; $('country').onpointerleave = leave($('maptip')); $('country').onclick = e => { const d = dots?.map.find(e), f = d && countryFips(d.fips); if (f) { choose(where.get(f)); setView('county'); } };
  $('ranks').onpointermove = overLine; $('ranks').onpointerleave = leave($('ranktip')); $('ranks').onclick = e => { const y = line?.find(e.clientX - $('ranks').getBoundingClientRect().left); if (y) { stop(); setYear(y); } };
  const box = $('county'); box.oninput = () => suggest(); box.onkeydown = searchKeys; box.onfocus = () => box.select(); box.onclick = () => { if ($('options').hidden) setTimeout(() => box.select()); }; box.onblur = () => { closeList(); box.value = say.full(state.county); };
  busy('saveline', saveLine); busy('saveprofile', () => caughtUp(saveProfile)); busy('savenumbers', () => caughtUp(saveNumbers));
  let soon; $('list').oninput = () => { brought = null; $('opened').textContent = ''; clearTimeout(soon); soon = setTimeout(readList, 250); }; for (const id of ['place', 'when', 'one', 'rule', 'census']) $(id).onchange = checkList;
  $('open').onclick = () => $('file').click(); $('file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 150e6) { $('listsay').textContent = 'This file is too large for the browser. The Python version below can read it.'; return; }
    brought = await f.text(); const lines = brought.split(/\r\n?|\n/, 101); $('list').value = lines.slice(0, 100).join('\n') + (lines.length > 100 ? '\n…' : ''); $('opened').textContent = f.name; readList();
  };
  $('example').onclick = () => { brought = null; $('opened').textContent = ''; $('list').value = EXAMPLE; readList(); }; $('go').onclick = runList; busy('take', () => handOver('list-with-deprivation.csv', toCsv(done.sheet.map(r => r.map(String)))));
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText($('methods').textContent); $('copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('methods')); $('copy').textContent = 'Selected, now copy it'; } setTimeout(() => { $('copy').textContent = 'Copy this text'; }, 2500); };
  showFiles();
  $('dictionary').closest('details').addEventListener('toggle', async () => showDictionary($('dictionary'), await (await store.load('dictionary.json')).json()), { once: true });
  new ResizeObserver(() => requestAnimationFrame(() => { if (state.view === 'county') map.draw(); else dots?.map.redraw(); drawLine(); drawProfile(); })).observe($('heat'));
  addEventListener('hashchange', () => { const i = where.get(location.hash.slice(1)); if (i !== undefined) choose(i, false); });
  await showCounty(); $('heat').classList.add('ready'); document.fonts?.ready.then(() => { widths.clear(); drawLine(); drawProfile(); });
}
if (typeof DecompressionStream === 'undefined') $('answer').textContent = 'This browser is too old to open the numbers. Any browser from 2023 or later can.';
else start().catch(failed);
