// The hot spot tracker: reads a table, finds the hot and cold spots, and shows them on a map
import { dictionaryCsv, readMe } from '../assets/download.js';
import { zip } from '../assets/zip.js';
import { STATES } from '../deprivation-index/data.js';
import { unpackOutlines } from '../deprivation-index/map.js';
import { american, loadRegions, old } from '../places/list.js';
import { full, tractName } from '../places/page.js';
import { counties as countyList, outlines, Store } from '../places/store.js';
import { $, busy, chart, copyText, fileName, Finder, forget, handOver, leave, option, picture, tip, toCsv, tooOld, Years } from '../places/ui.js';
import { W } from '../places/words.js';
import { placeChart, short } from './figure.js';
import { AreaMap, COLORS, counties, touching, tracts } from './map.js';
import { grid, understand } from './read.js';
import { findSpots, smooth } from './spots.js';
import * as say from './words.js';

const store = new Store(new URL('data/', import.meta.url)), SOURCE = 'Chart: omar-rosales.github.io/hot-spots';
const state = { view: 'all', only: null, year: 0, place: 0 }; let names, seen = null, now = null, map, years, finder, bars, picked = false;
const settings = () => ({ lag: +$('lag').value, all: $('compare').value === 'all', alpha: +$('alpha').value, correct: $('correct').checked });
const nameOf = id => id.length === 5 ? full(names.get(id) ?? { name: id, state: STATES[id.slice(0, 2)]?.[0] ?? '' }) : `Tract ${tractName(id)}, ${full(names.get(id.slice(0, 5)) ?? { name: id.slice(0, 5), state: '' })}`;

// ---- the analysis ----
// table: { ids, years, values } from grid(), what: what the numbers are, source: where an example comes from
// Only the last thing that was asked for is shown, even when an older one takes longer
let asked = 0;
async function analyze(table, { what, source = null, counts = false, mine = ++asked }) {
  const tract = table.ids[0].length === 11, place = new Map(table.ids.map((c, i) => [c, i])), options = settings(); let near, areas;
  if (tract) {
    const states = [...new Set(table.ids.map(c => c.slice(0, 2)))]; if (states.length > 8) throw Object.assign(new Error('states'), { say: `These tracts lie in ${states.length} states. The map can take up to 8 at a time.` });
    const census = table.census, shapes = await Promise.all(states.map(async st => [st, unpackOutlines(await outlines(st, census))])); areas = tracts(shapes, new Set(table.ids), c => old(c, census)); if (!areas.shapes.length) throw Object.assign(new Error('none'), { say: 'None of these tracts are on the map. Check the census that the codes are from.' });
    const touch = touching(areas); near = table.ids.map(() => []); areas.shapes.forEach((s, k) => { near[place.get(s.id)] = touch[k].map(j => place.get(areas.shapes[j].id)); });
  } else { const [n, o] = await Promise.all([store.json('neighbors.gz'), store.json('counties.gz')]), at = new Map(n.ids.map((c, i) => [c, i])); areas = analyze.us ??= counties(o); near = table.ids.map(c => (n.near[at.get(c)] ?? []).map(j => place.get(n.ids[j])).filter(j => j !== undefined)); }
  const n = table.ids.length, T = table.years.length, values = counts ? smooth(table.values, table.people, n, T).map(v => v * 1e5) : table.values, result = findSpots({ values, n, T, near, ...options });
  const typical = table.years.map((_, t) => { const v = []; for (let i = 0; i < n; i++) if (!Number.isNaN(values[i * T + t])) v.push(values[i * T + t]); v.sort((a, b) => a - b); return v.length ? v[v.length >> 1] : NaN; });
  if (mine !== asked) return; years?.stop();
  now = { ...table, table, values, result, typical, areas, at: areas.shapes.map(s => place.get(s.id) ?? -1), n, T, what, source, counts, options, unit: tract ? ['census tract', 'census tracts'] : ['county', 'counties'] };
  state.only = null; state.year = T - 1; const score = i => { const p = result.places[i]; return (p.kind ? 1000 : 0) + (p.pattern === 'intensifying' ? 500 : 0) + (p.kind === 'hot' ? 200 : 0) + p.hot + (names.get(table.ids[i].slice(0, 5))?.people ?? 0) / 1e8; };
  state.place = table.ids.reduce((a, _, i) => score(i) > score(a) ? i : a, 0); show();
}
function show() {
  const { result, n, T } = now; $('now').textContent = now.source ? `You are looking at an example: ${now.what} in every county, ${now.years[0]} to ${now.years.at(-1)}.` : `${say.count(n, ...now.unit)} and ${now.years.length} years, ${now.years[0]} to ${now.years.at(-1)}.`;
  const share = now.years.map((_, t) => { let hot = 0; for (let i = 0; i < n; i++) if (result.spot[i * T + t] === 1) hot++; return hot; }), top = Math.max(1, ...share); if (years) { years.stop(); years.use(now.years, now.years[state.year], share.map(v => v / top)); } else { years = new Years(now.years, now.years[state.year], y => { state.year = now.years.indexOf(y); if (state.view !== 'year') setView('year'); else { drawMap(); drawPlace(); } }); years.bars(share.map(v => v / top)); }
  finder = new Finder($('county'), $('options'), { items: now.ids.map(c => ({ name: c.length === 5 ? names.get(c)?.name ?? c : `Tract ${tractName(c)}`, more: c.length === 5 ? STATES[c.slice(0, 2)]?.[1] ?? '' : full(names.get(c.slice(0, 5)) ?? { name: c, state: '' }), also: STATES[c.slice(0, 2)]?.[0], weight: names.get(c.slice(0, 5))?.people ?? 0 })), now: () => nameOf(now.ids[state.place]), choose, none: 'Not in this table', code: async q => now.ids.map((c, i) => [c, i]).filter(([c]) => c.startsWith(q) || c.slice(5).replace(/^0+/, '').startsWith(q)).slice(0, 8).map(([c, i]) => [i, c]) });
  $('methods').textContent = say.methods({ n, years: now.years, unit: now.unit[1], counts: now.counts, gaps: now.gaps, ...now.options });
  const few = [n < 30 ? `The test needs about 30 places, and there are ${n}.` : '', T < 10 ? `The patterns need about 10 years, and there are ${T}.` : ''].filter(Boolean).join(' '), remarks = [few && `${few} Read the result with care.`, now.options.all ? say.shifted(result.spot, n, now.years, now.unit[1]) : ''].filter(Boolean).join(' '); $('few').hidden = !remarks; $('few').textContent = remarks;
  setView(state.view); choose(state.place);
}

// ---- the map ----
const key = r => r.pattern ? `${r.kind}-${r.pattern}` : r.last ? 'none' : 'missing';
function fill(k, palette = COLORS) {
  const i = now.at[k]; if (i < 0) return null; const r = now.result.places[i];
  if (state.view === 'year') { const s = now.result.spot[i * now.T + state.year]; return s === 9 ? null : state.only && state.only !== String(s) && palette === COLORS ? '#35296d' : palette.year[s]; }
  if (!r.last) return null; if (state.only && state.only !== key(r) && palette === COLORS) return '#35296d'; return r.pattern ? palette[r.kind][r.pattern] : palette.none;
}
function drawMap() {
  map.show(now.areas, fill, now.at.indexOf(state.place)); const { places, spot } = now.result, y = now.years[state.year];
  $('h-map').textContent = state.view === 'all' ? `Patterns, ${now.years[0]} to ${now.years.at(-1)}` : `Hot and cold in ${y}`; $('mapsay').textContent = state.view === 'all' ? say.summary({ places, years: now.years, what: now.what, unit: now.unit }) : say.yearText(y, spot, now.n, now.T, state.year, now.unit);
  const items = state.view === 'all' ? ['hot', 'cold'].map(kind => say.ORDER.map(p => ({ key: `${kind}-${p}`, color: COLORS[kind][p], text: say.NAMES[p], n: places.filter(r => r.kind === kind && r.pattern === p).length })).filter(x => x.n)) : [[1, -1].map(s => { let n = 0; for (let i = 0; i < now.n; i++) if (spot[i * now.T + state.year] === s) n++; return { key: String(s), color: COLORS.year[s], text: s === 1 ? 'Hot' : 'Cold', n }; })];
  const button = x => { const b = Object.assign(document.createElement('button'), { type: 'button' }), i = document.createElement('i'); i.style.background = x.color; b.append(i, `${x.text} `, Object.assign(document.createElement('span'), { textContent: x.n.toLocaleString('en-US') })); b.setAttribute('aria-pressed', state.only === x.key); b.onclick = () => { state.only = state.only === x.key ? null : x.key; drawMap(); }; return b; };
  $('legend').replaceChildren(...(state.view === 'all' ? ['hot', 'cold'].flatMap((kind, k) => { if (!items[k].length) return []; const d = document.createElement('div'); d.append(Object.assign(document.createElement('h3'), { textContent: kind === 'hot' ? 'Hot spots' : 'Cold spots' }), ...items[k].map(button)); return [d]; }) : [(() => { const d = document.createElement('div'); d.append(...items[0].map(button)); return d; })()]));
}
function setView(view) { state.view = view; state.only = null; for (const b of $('view').children) b.setAttribute('aria-pressed', b.value === view); drawMap(); if (now) drawPlace(); }
function overMap(e) {
  const k = map.find(e), i = k < 0 ? -1 : now.at[k]; $('map').style.cursor = i < 0 ? '' : 'pointer'; if (k < 0) return tip($('maptip'), ''); const box = $('map').getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, id = now.areas.shapes[k].id; if (i < 0) return tip($('maptip'), `<b>${nameOf(id)}</b><br>No numbers`, x, y);
  const r = now.result.places[i], v = now.values[i * now.T + state.year], s = now.result.spot[i * now.T + state.year]; tip($('maptip'), `<b>${nameOf(id)}</b><br>${state.view === 'all' ? `${say.label(r)}${r.pattern ? `<br>${r.kind === 'hot' ? r.hot : r.cold} of ${r.tested} years` : ''}` : `${Number.isNaN(v) ? 'No number' : short(v)}<br>${s === 1 ? 'Hot' : s === -1 ? 'Cold' : s === 0 ? 'Neither hot nor cold' : ''}`}`, x, y);
}

// ---- one place ----
const placeData = more => { const i = state.place, T = now.T; return { years: now.years, values: Array.from(now.values.subarray(i * T, i * T + T)), spots: Array.from(now.result.spot.subarray(i * T, i * T + T)), typical: now.typical, chosen: state.view === 'year' ? state.year : -1, ...more }; };
function choose(i) { state.place = i; const name = nameOf(now.ids[i]); $('county').value = name; $('placesay').innerHTML = say.placeText(name, now.result.places[i], now.years.at(-1)); drawMap(); drawPlace(); }
function drawPlace() { if (now) bars = chart('place-chart', placeChart, placeData(), w => w < 460 ? 250 : 280, `Bar chart of ${nameOf(now.ids[state.place])} in every year. ${$('placesay').textContent}`); }

// ---- your table ----
async function example(which) {
  const mine = ++asked;
  if (which === 'smoke') { const s = new Store(new URL('../smoke-days/data/', import.meta.url)), [book, p] = await Promise.all([s.json('index.json'), s.pack('counties.gz')]), l = p.layers.medium, ys = Array.from({ length: book.whole - l.first + 1 }, (_, i) => l.first + i), values = new Float64Array(p.ids.length * ys.length); p.ids.forEach((_, i) => ys.forEach((y, t) => { values[i * ys.length + t] = l.at(i, y); })); return analyze({ ids: p.ids, years: ys, values, gaps: 0 }, { what: 'days of medium or heavy wildfire smoke', source: 'smoke', mine }); }
  const { Store: Heat } = await import('../heat-waves/data.js'), h = new Heat(new URL('../heat-waves/data/', import.meta.url)), book = await h.index(), all = await h.summers('days-5-2'), from = 1990, to = book.complete ?? book.closed, T = to - from + 1, order = book.counties.map((c, i) => [c.fips, i]).sort((a, b) => a[0] < b[0] ? -1 : 1), values = new Float64Array(order.length * T);
  order.forEach(([, i], k) => { for (let t = 0; t < T; t++) values[k * T + t] = all[i * book.years + from - book.first + t]; }); return analyze({ ids: order.map(o => o[0]), years: Array.from({ length: T }, (_, t) => from + t), values, gaps: 0 }, { what: 'days of heat waves', source: 'heat', mine });
}
let brought = null;
async function read() {
  const text = brought ?? $('list').value, off = message => { seen = null; $('listsay').textContent = message; $('columns').hidden = true; }; if (!text.trim()) return off(''); if (/^PK/.test(text) && text.includes('\u0003')) return off(W.excel);
  seen = understand(text, new Set(names.keys())); if (!seen) return off('This needs a table with titles in the first row, and at least two rows under them.'); if (!seen.places.length) return off('There is no column with codes of counties or census tracts. A county has 5 digits, and a tract has 11.');
  if (!seen.wide && !seen.years.length) return off('There is no column with years, and the titles are not years either.'); if (!seen.wide && !seen.numbers.length) return off('There is no column with numbers.');
  const fillSelect = (id, list, chosen) => { $(id).replaceChildren(...list.map(i => option(i, seen.titles[i]))); $(id).value = chosen ?? list[0] ?? ''; }, g = seen.guess;
  fillSelect('place', seen.places, g.place); fillSelect('when', seen.years, g.year); fillSelect('value', seen.numbers, g.value); fillSelect('count', seen.numbers, g.count); fillSelect('people', seen.numbers, g.people); $('whenbox').hidden = !!seen.wide; $('modebox').hidden = !!seen.wide || seen.numbers.length < 2; $('mode').value = !seen.wide && g.counts ? 'counts' : 'value'; $('columns').hidden = false; $('what').value = ''; await check();
}
async function check(event) {
  if (!seen) return; const counts = $('mode').value === 'counts' && !seen.wide; if (!picked) $('compare').value = counts ? 'year' : 'all'; $('valuebox').hidden = counts || !!seen.wide; $('countbox').hidden = $('peoplebox').hidden = !counts; const kind = seen.kinds[+$('place').value];
  if (kind.level === 'tract' && event?.target?.id !== 'kind') { $('listsay').textContent = W.looking; await loadRegions(); const found = await american.census(seen.body.map(r => american.code(r[+$('place').value] ?? '', kind, '2020').code).filter(Boolean)); $('kind').replaceChildren(...['2020', '2010', '2000'].sort((a, b) => found.share[b] - found.share[a] || b - a).map(c => option(c, `${c} census (${Math.round(found.share[c] * 100)}% found)`))); }
  $('kindbox').hidden = kind.level !== 'tract'; const way = kind.level === 'tract' ? $('kind').value : 'county', use = { place: +$('place').value, year: +$('when').value, value: +$('value').value, count: +$('count').value, people: +$('people').value, counts }; let g = grid(seen, use, way); g.census = way;
  if (way === 'county') { const ok = g.ids.map((c, i) => [c, i]).filter(([c]) => names.has(c)); if (ok.length < g.ids.length) { const T = g.years.length, keep = a => { const out = new Float64Array(ok.length * T); ok.forEach(([, i], k) => out.set(a.subarray(i * T, i * T + T), k * T)); return out; }; g = { ...g, ids: ok.map(o => o[0]), values: keep(g.values), people: keep(g.people), lost: g.ids.length - ok.length }; } }
  seen.grid = g; const notes = [g.broken ? `${say.count(g.broken, 'row')} had no code or year that can be read` : '', g.lost ? `${say.count(g.lost, 'code')} ${g.lost === 1 ? 'is' : 'are'} not in the 2020 list of counties` : '', g.gaps ? `${say.count(g.gaps, 'number')} ${g.gaps === 1 ? 'is' : 'are'} missing and will be left out` : '', g.twice ? `${say.count(g.twice, 'row')} had the same place and year as another one, so they were ${counts ? 'added up' : 'averaged'}` : ''].filter(Boolean);
  const unit = way === 'county' ? ['county', 'counties'] : ['census tract', 'census tracts']; $('listsay').textContent = `${say.count(g.ids.length, ...unit)} and ${say.count(g.years.length, 'year')}${g.years.length ? `, ${g.years[0]} to ${g.years.at(-1)}` : ''}. ${notes.join('. ')}${notes.length ? '.' : ''}`; $('go').disabled = !able();
}
const able = () => { const g = seen?.grid; return !!g && g.ids.length >= 3 && g.years.length >= 2 && g.values.some(v => !Number.isNaN(v)); };
async function go() {
  const b = $('go'), mine = ++asked, { grid: table, wide } = seen, counts = $('mode').value === 'counts' && !wide, what = $('what').value.trim(); b.disabled = true; b.textContent = 'Working'; await new Promise(r => setTimeout(r, 30));
  try { await analyze(table, { counts, what, mine }); if (mine === asked) $('h-map').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } catch (error) { console.error(error); if (mine === asked) $('listsay').textContent = error.say ?? W.noFiles; }
  b.textContent = 'Find the patterns'; b.disabled = !able();
}

// ---- files to take along ----
const title = () => `Hot and cold spots${now.what ? ` of ${now.what}` : ''}`, SIZE = [2560, 1600];
const PRINT = { hot: { ...COLORS.hot, intensifying: '#c4161c', persistent: '#ef6548', consecutive: '#fdae6b', new: '#ffd400', sporadic: '#e3a39b', oscillating: '#d66bbd', diminishing: '#96453c', historical: '#7a4453' }, cold: { ...COLORS.cold, intensifying: '#084fa8', persistent: '#4292d6', consecutive: '#9ccbf0', new: '#19c5d8', sporadic: '#93abc7', oscillating: '#7c74d8', diminishing: '#2f5f8a', historical: '#4a5f7d' }, none: '#e6e2f0', year: { 1: '#e0482a', '-1': '#2b78c2', 0: '#e6e2f0' } };
async function mapPicture() {
  const [W0, H0] = SIZE, out = Object.assign(document.createElement('canvas'), { width: W0, height: H0 }), pen = out.getContext('2d'), k = 2, part = document.createElement('canvas'), all = state.view === 'all'; pen.fillStyle = '#fff'; pen.fillRect(0, 0, W0, H0);
  const rows = all ? ['hot', 'cold'].map(kind => [kind === 'hot' ? 'Hot' : 'Cold', say.ORDER.map(p => [PRINT[kind][p], say.NAMES[p], now.result.places.filter(r => r.kind === kind && r.pattern === p).length]).filter(x => x[2])]).filter(r => r[1].length) : [['', [[PRINT.year[1], 'Hot'], [PRINT.year['-1'], 'Cold']]]], foot = 44 * k + rows.length * 30 * k, high = H0 - 128 * k - foot;
  const draw = new AreaMap(part); draw.areas = now.areas; draw.fill = i => { const f = fill(i, PRINT); return f ?? '#f6f4fa'; }; draw.draw(part, 1184, high / k, k); pen.drawImage(part, 48 * k, 112 * k);
  const text = (t, x, y, size, bold, color = '#1a1536') => { pen.fillStyle = color; pen.font = `${bold ? '700 ' : ''}${size * k}px Arial, Helvetica, sans-serif`; pen.fillText(t, x * k, y * k); return pen.measureText(t).width / k; };
  let size = 32; pen.font = `700 ${size * k}px Arial`; while (pen.measureText(title()).width > 1184 * k && size > 18) { size--; pen.font = `700 ${size * k}px Arial`; } text(title(), 48, 60, size, true); text(all ? `Pattern of every ${now.unit[0]} over ${now.years[0]} to ${now.years.at(-1)}` : `${now.years[state.year]}`, 48, 92, 20, false, '#5a5478');
  rows.forEach(([name, list], r) => { let x = 48; const y = (H0 - foot) / k + 26 + r * 30; if (name) x += text(name, x, y, 17, true) + 18; for (const [c, t, n] of list) { pen.fillStyle = c; pen.fillRect(x * k, (y - 14) * k, 16 * k, 16 * k); x += 23; x += text(`${t}${n ? ` (${n.toLocaleString('en-US')})` : ''}`, x, y, 17) + 24; } }); text(SOURCE, 48, H0 / k - 18, 14, false, '#5a5478');
  const blob = await new Promise(r => out.toBlob(r, 'image/png')); await handOver(fileName(title() + (all ? '' : ` ${now.years[state.year]}`), '.png'), blob);
}
async function results() {
  const { ids, years: ys, result, values, T } = now, r4 = v => Number.isNaN(v) ? '' : String(Math.round(v * 1e4) / 1e4), p4 = v => Number.isNaN(v) ? '' : v < 1e-4 ? v.toExponential(1) : String(Math.round(v * 1e4) / 1e4);
  const patterns = [say.COLUMNS.patterns.map(c => c[0]), ...ids.map((c, i) => { const r = result.places[i]; return [c, nameOf(c), say.label(r).toLowerCase(), r.tested, r.hot, r.cold, r4(r.trend.z), p4(r.trend.p), r4(r.trend.tau)].map(String); })];
  const single = [say.COLUMNS.years.map(c => c[0]), ...ids.flatMap((c, i) => ys.map((y, t) => { const k = i * T + t; return [c, String(y), r4(values[k]), r4(result.z[k]), p4(result.p[k]), { 1: 'hot', '-1': 'cold', 0: 'neither' }[result.spot[k]] ?? '']; }))];
  const book = ['patterns', 'years'].flatMap(f => say.COLUMNS[f].map(([column, meaning, unit, v]) => ({ column, meaning: `${f}.csv: ${meaning}`, unit, values: v }))), read = readMe({ title: title(), about: [`The pattern of ${ids.length.toLocaleString('en-US')} ${now.unit[1]} over ${ys[0]} to ${ys.at(-1)}.`], know: [$('methods').textContent, result.cut < 0 ? 'No z score was significant.' : `A z score counts as significant when its p is at most ${p4(result.cut)}.`], sources: [`The numbers: ${now.source ? `the ${now.source === 'smoke' ? 'smoke day finder' : 'heat wave finder'} on this website` : 'your own table'}.`], name: 'patterns', path: 'hot-spots/', codes: ['place'], tool: 'Hot spot tracker' }).replace('- patterns.csv: the data', '- patterns.csv: one row for each place, with its pattern\r\n- years.csv: one row for each place and year');
  await handOver(`${fileName(title(), '')}.zip`, await zip([{ name: 'patterns.csv', data: toCsv(patterns) }, { name: 'years.csv', data: toCsv(single) }, { name: 'data-dictionary.csv', data: dictionaryCsv(book) }, { name: 'read-me.txt', data: '\ufeff' + read }]));
}

// ---- start ----
async function start() {
  const list = await countyList(); names = new Map(list.ids.map((f, i) => [f, { name: list.names[i], state: STATES[f.slice(0, 2)][0], people: list.people[i] }])); map = new AreaMap($('map')); await example('smoke');
  $('map').onpointermove = overMap; $('map').onpointerleave = leave($('maptip')); $('map').onclick = e => { const k = map.find(e); if (k >= 0 && now.at[k] >= 0) choose(now.at[k]); }; for (const b of $('view').children) b.onclick = () => { years.stop(); setView(b.value); };
  $('place-chart').onpointermove = e => { const t = bars?.find(e.clientX - $('place-chart').getBoundingClientRect().left); if (t === undefined) return; const k = state.place * now.T + t, v = now.values[k], s = now.result.spot[k]; tip($('placetip'), `<b>${now.years[t]}</b><br>${Number.isNaN(v) ? 'No number' : short(v)}<br>${s === 1 ? 'Hot' : s === -1 ? 'Cold' : 'Neither hot nor cold'}`, bars.middle(t), Number.isNaN(v) ? 60 : bars.at(Math.max(0, v))); }; $('place-chart').onpointerleave = leave($('placetip')); $('place-chart').onclick = e => { const t = bars?.find(e.clientX - $('place-chart').getBoundingClientRect().left); if (t !== undefined) { years.stop(); years.set(now.years[t]); } };
  let soon; $('list').oninput = () => { brought = null; $('opened').textContent = ''; clearTimeout(soon); soon = setTimeout(read, 300); }; for (const id of ['place', 'kind', 'when', 'mode', 'value', 'count', 'people']) $(id).onchange = check; for (const id of ['lag', 'compare', 'alpha', 'correct']) $(id).onchange = () => { picked ||= id === 'compare'; if (now && !seen) analyze(now.table, { what: now.what, source: now.source, counts: now.counts }).catch(error => { console.error(error); $('now').textContent = W.notLoaded; }); };
  $('open').onclick = () => $('file').click(); $('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 80e6) { $('listsay').textContent = W.large; return; } brought = await f.text(); const lines = brought.split(/\r\n?|\n/, 101); $('list').value = lines.slice(0, 100).join('\n') + (lines.length > 100 ? '\n…' : ''); $('opened').textContent = f.name; read(); };
  $('go').onclick = go; for (const b of $('examples').querySelectorAll('button')) b.onclick = async () => { b.disabled = true; seen = null; brought = null; $('list').value = ''; $('columns').hidden = true; $('listsay').textContent = ''; $('opened').textContent = ''; if (!picked) $('compare').value = 'all'; try { await example(b.value); } catch (error) { console.error(error); $('now').textContent = W.notLoaded; } b.disabled = false; };
  busy('savemap', mapPicture); busy('saveplace', () => picture(placeChart, placeData({ chosen: -1, legend: true }), { title: nameOf(now.ids[state.place]), about: `${now.what ? now.what[0].toUpperCase() + now.what.slice(1) : 'The number of each year'}, with the years in which it was part of a hot or cold spot.`, source: SOURCE }, `hot spots ${nameOf(now.ids[state.place])}`)); busy('take', results); $('copy').onclick = () => copyText($('copy'), $('methods'));
  new ResizeObserver(() => requestAnimationFrame(() => { map.draw(); drawPlace(); })).observe($('heat')); $('heat').classList.add('ready'); document.fonts?.ready.then(() => { forget(); drawPlace(); });
}
if (tooOld()) $('now').textContent = W.old; else start().catch(error => { console.error(error); $('now').textContent = W.notLoaded; });
