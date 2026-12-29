// The pesticide use finder: a county, a pesticide and a year. The estimates stop at the county, so the map shows the whole country.
import { STATES } from '../deprivation-index/data.js';
import { CHANGED } from '../heat-waves/list.js';
import { HeatMap } from '../heat-waves/map.js';
import { overTime } from '../places/chart.js';
import { takeAlong } from '../places/files.js';
import { ListTool, old, toTracts } from '../places/list.js';
import { fillTable, ramp } from '../places/page.js';
import { counties, countryMap, Store, zips } from '../places/store.js';
import { $, busy, caughtUp, chart, fileName, Finder, forget, handOver, leave, picture, tip, toCsv, tooOld, Years } from '../places/ui.js';
import { number, W } from '../places/words.js';
import { addPesticides, columns } from './match.js';
import { cap, landOf, readCompound, readTop, summary } from './read.js';
import * as say from './words.js';

// From bare ground to the most heavily treated land. The color follows the square root of the amount, because a few counties have far more than the rest.
const colors = ramp([[0, 20, 26, 38], [.12, 44, 52, 62], [.3, 92, 90, 66], [.5, 156, 128, 58], [.7, 214, 164, 60], [.88, 244, 204, 110], [1, 255, 238, 190]]), LINE = '#9a5b00', MOST = 10, HOME = '08123', FIRST = 'glyphosate';
const store = new Store(new URL('data/', import.meta.url)), files = new Map(), tops = new Map();
const state = { book: null, land: null, counties: [], where: new Map(), county: null, pesticide: null, compound: null, year: null, asked: 0 };
let line, nation, dots, years, picked = [];

const compoundOf = id => { if (!files.has(id)) files.set(id, store.bytes(`compounds/${id}.gz`).then(readCompound).catch(e => { files.delete(id); throw e; })); return files.get(id); };
// The largest files of the first view are asked for at once, beside the small ones: the pesticide and the county of the link, or those that the page opens with
const [linkedCounty = '', linkedPesticide = ''] = location.hash.slice(1).split('/'), quiet = () => {};
compoundOf(/^[a-z0-9-]+$/.test(linkedPesticide) ? linkedPesticide : FIRST).catch(quiet); countryMap().catch(quiet); store.bytes(`top/${(/^\d{5}$/.test(linkedCounty) ? linkedCounty : HOME).slice(0, 2)}.gz`).catch(quiet);
const sum = (c = state.county, y = state.year) => summary(state.compound, c.fips, [y, y], state.land);
const national = y => { const f = state.compound, i = y - f.first; return { low: f.low[i] ?? 0, high: f.high[i] ?? 0 }; };
const named = () => state.pesticide.name, paint = v => Math.sqrt(Math.min(1, v / (state.pesticide.top || 1)));
// The list of the state with the most used pesticides: the file, null while it is on its way, or false if it could not be read
const topFile = () => { const st = state.county.fips.slice(0, 2); if (!tops.has(st)) { tops.set(st, null); store.bytes(`top/${st}.gz`).then(readTop).then(f => tops.set(st, f)).catch(e => { console.error(e); tops.set(st, false); }).then(showTop); } return tops.get(st); };
const topList = () => { const f = topFile(); return f ? f.of(state.county.fips, state.year).map(t => ({ ...t, pesticide: state.book.pesticides[t.p] })) : null; };

// ---- showing ----
function show() {
  const c = state.county, y = state.year, f = state.compound, s = sum(), [a, b] = [f.years[0], f.years.at(-1)], then = sum(c, a), now = sum(c, b);
  $('answer').innerHTML = say.answer(c.name, named(), y, s); $('records').textContent = say.records(y, s, national(y), state.book.preliminary);
  const cell = (t, how) => t.used ? how(t) : '';
  fillTable([a, b], [['Low estimate, kilograms', cell(then, t => say.kg(t.low)), cell(now, t => say.kg(t.low))], ['High estimate, kilograms', cell(then, t => say.kg(t.high)), cell(now, t => say.kg(t.high))],
    ['Per square kilometer of land', cell(then, t => say.density(t.density)), cell(now, t => say.density(t.density))], ['Share of counties with less', cell(then, t => `${say.rankText(t.rank)}%`), cell(now, t => `${say.rankText(t.rank)}%`)]]);
  $('h-map').textContent = `${cap(named())}, ${y}`; $('h-line').textContent = `${cap(named())} in ${say.full(c)}`; $('h-nation').textContent = `${cap(named())} in the lower 48 states`; $('h-top').textContent = `The most used pesticides in ${say.full(c)}, ${y}`;
  $('linesay').textContent = say.lineText(f.years, f.first, f.last, state.book.preliminary);
}
// The color follows the square root, so a quarter of the way along the scale is a sixteenth of the amount at its end. A narrow screen has room for four numbers.
function legend() { if (!state.pesticide) return; const top = state.pesticide.top || 1, narrow = $('scale').clientWidth < 420; $('scale').firstElementChild.style.background = colors.css; $('scale').lastElementChild.innerHTML = [[0, '0'], [25, say.density(top / 16)], [50, say.density(top / 4)], ...(narrow ? [] : [[75, say.density(top * 9 / 16)]]), [100, `${say.density(top)} or more`]].map(([p, t]) => `<li style="left:${p}%">${t}</li>`).join(''); }
function drawMap() {
  if (!dots) return; const f = state.compound, y = state.year; let used = 0;
  const values = state.counties.map(c => { const u = f.use(c.fips, y); if (!u || !(u.high > 0 || u.low > 0)) return 0; used++; return Math.max(.004, paint(u.high / c.km2)); }); values.push(0);
  dots.draw(values, 1, dots.centers[state.county.fips] ? state.county.fips : undefined); $('mapsay').textContent = say.mapText(named(), y, used, state.counties.length);
}
const unit = top => top >= 2e6 ? [1e6, 'Million kilograms'] : top >= 2e4 ? [1e3, 'Thousand kilograms'] : [1, 'Kilograms'], tick = v => v.toLocaleString('en-US', { maximumFractionDigits: 3 });
const series = (get, names) => {
  const f = state.compound, rows = f.years.map(y => ({ year: y, ...get(y) })), [per, title] = unit(Math.max(...rows.map(r => Math.max(r.high, r.low)), 0));
  return { values: rows.map(r => ({ year: r.year, value: r.high / per })), other: rows.map(r => ({ year: r.year, value: r.low / per })), names, year: state.year, color: LINE, text: (v, axis) => axis ? tick(v) : say.kg(v * per), title, first: state.book.first, last: state.book.last, per };
};
const countyData = names => series(y => { const u = state.compound.use(state.county.fips, y); return { low: u.low, high: u.high }; }, names), nationData = names => series(national, names);
const spoken = d => d.values.map((q, i) => `${say.kg(d.other[i].value * d.per)} to ${say.kg(q.value * d.per)} in ${q.year}`).join(', ');
function charts() {
  const c = countyData(), n = nationData();
  line = chart('line', overTime, c, w => w < 460 ? 250 : 280, `Line chart of the kilograms of ${named()} applied to crops in ${say.full(state.county)}, low and high estimate: ${spoken(c)}.`);
  nation = chart('nation', overTime, n, w => w < 460 ? 250 : 280, `Line chart of the kilograms of ${named()} applied to crops in the lower 48 states, low and high estimate: ${spoken(n)}.`);
}
function showTop() {
  if (!state.compound) return; const list = topList(), box = $('top'); if (list === null) return;
  const most = Math.max(...list.map(t => t.kg), 1); $('topsay').textContent = say.topText(say.full(state.county), state.year, list.length, state.year >= 2013);
  box.replaceChildren(...list.map(t => {
    const li = document.createElement('li'), b = Object.assign(document.createElement('button'), { type: 'button', textContent: cap(t.pesticide.name) }), on = t.pesticide.id === state.pesticide.id; li.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on);
    b.onclick = () => choosePesticide(t.pesticide); li.append(b, Object.assign(document.createElement('span'), { textContent: say.kg(t.kg) }), Object.assign(document.createElement('i'), { style: `width:${(t.kg / most * 100).toFixed(1)}%` })); return li;
  }));
}
const all = () => { show(); drawMap(); charts(); showTop(); };

// ---- choosing ----
const keep = () => history.replaceState(null, '', `#${state.county.fips}/${state.pesticide.id}`);
function setYear(y) { state.year = y; show(); drawMap(); charts(); showTop(); }
function chooseCounty(c, remember = true) { years.stop(); state.county = c; $('county').value = say.full(c); tip($('maptip'), ''); if (!state.compound) return; if (remember) keep(); all(); }
async function choosePesticide(p, remember = true) {
  const mine = ++state.asked; years.stop(); $('pesticide').value = cap(p.name);
  try {
    const f = await compoundOf(p.id); if (mine !== state.asked) return;
    state.pesticide = p; state.compound = f; const list = f.years, final = list.filter(y => !state.book.preliminary.includes(y));
    // The year stays if the pesticide has it. Otherwise the nearest year with estimates is shown, and at the start the last one that is not preliminary.
    state.year = state.year === null ? final.at(-1) ?? list.at(-1) : list.reduce((a, y) => Math.abs(y - state.year) < Math.abs(a - state.year) ? y : a, list[0]);
    const most = Math.max(...f.high.filter(v => v !== null), 1e-9); years.use(list, state.year, list.map(y => (f.high[y - f.first] ?? 0) / most));
    $('pesticide').value = cap(p.name); if (remember) keep(); legend(); all();
  } catch (error) { console.error(error); if (mine === state.asked) { $('pesticide').value = state.pesticide ? cap(state.pesticide.name) : ''; $('answer').textContent = W.notLoaded; } }
}
const fromHash = () => { const [fips, id] = location.hash.slice(1).split('/'); return { county: state.counties[state.where.get(fips)], pesticide: state.book.pesticides.find(p => p.id === id) }; };

async function start() {
  if (tooOld()) { $('answer').textContent = W.old; return; }
  const [book, list, area] = await Promise.all([store.json('index.json'), counties(), store.json('land.gz')]);
  state.book = book; state.land = landOf(area);
  state.counties = list.ids.flatMap((fips, i) => state.land.has(fips) ? [{ fips, name: list.names[i], people: list.people[i], state: STATES[fips.slice(0, 2)][0], stateName: STATES[fips.slice(0, 2)][1], km2: state.land.get(fips) }] : []);
  state.where = new Map(state.counties.map((c, i) => [c.fips, i]));
  const asked = fromHash(); state.county = asked.county ?? state.counties[state.where.get(HOME)];
  years = new Years([book.last], book.last, y => setYear(y));
  new Finder($('county'), $('options'), { items: state.counties.map(c => ({ name: c.name, more: c.stateName, also: c.state, weight: c.people })), choose: i => chooseCounty(state.counties[i]), now: () => say.full(state.county), code: async q => {
    if (q.length !== 5) return []; const z = (await zips()).get(q), a = z && state.where.get(CHANGED[z.slice(0, 5)] ?? z.slice(0, 5)), b = state.where.get(CHANGED[q] ?? q), out = []; if (a !== undefined) out.push([a, `${W.zip} ${q}`]); if (b !== undefined && b !== a) out.push([b, `${W.code} ${q}`]); return out; } });
  const items = book.pesticides.map(p => ({ name: cap(p.name), more: say.yearsOf(p, book.first), weight: p.kg }));
  new Finder($('pesticide'), $('pestoptions'), { items, choose: i => choosePesticide(book.pesticides[i]), now: () => state.pesticide ? cap(state.pesticide.name) : '', none: 'No pesticide with this name', prefix: 'p' });
  $('county').value = say.full(state.county);
  await choosePesticide(asked.pesticide ?? book.pesticides.find(p => p.id === FIRST) ?? book.pesticides[0], false);
  $('heat').classList.add('ready'); document.fonts?.ready.then(() => { forget(); charts(); });
  new ResizeObserver(() => { dots?.redraw(); legend(); if (state.compound) charts(); }).observe($('heat'));
  addEventListener('hashchange', () => { const h = fromHash(); if (h.county && h.county !== state.county) chooseCounty(h.county, false); if (h.pesticide && h.pesticide !== state.pesticide) choosePesticide(h.pesticide, false); });
  dots = new HeatMap($('country'), await countryMap(), f => state.where.get(f) ?? state.counties.length, colors.color); drawMap();
  $('country').onpointermove = e => { const d = dots.find(e), i = d ? state.where.get(d.fips) : undefined; $('country').style.cursor = i === undefined ? '' : 'pointer'; if (i === undefined) return tip($('maptip'), ''); const c = state.counties[i], s = dots.spot(d); tip($('maptip'), `<b>${say.full(c)}</b><br>${say.placeText(sum(c))}`, s.x, s.y); };
  $('country').onpointerleave = leave($('maptip')); $('country').onclick = e => { const d = dots.find(e), i = d ? state.where.get(d.fips) : undefined; if (i !== undefined) chooseCounty(state.counties[i]); };
  setUpList(items);
}

// ---- notes on the charts ----
const over = (box, note, made, get) => { $(box).onpointermove = e => { const m = made(); if (!m || !state.compound) return; const y = m.find(e.clientX - $(box).getBoundingClientRect().left); if (!state.compound.estimated(y)) return tip($(note), ''); const u = get(y), per = unit(Math.max(...state.compound.years.map(t => Math.max(get(t).high, get(t).low)), 0))[0]; tip($(note), `<b>${y}</b><br>${say.span(u.low, u.high)}`, m.middle(y), m.at(u.high / per)); }; $(box).onpointerleave = leave($(note)); $(box).onclick = e => { const m = made(); if (!m) return; const y = m.find(e.clientX - $(box).getBoundingClientRect().left); if (state.compound.estimated(y)) { years.stop(); years.set(y); } }; };
over('line', 'linetip', () => line, y => state.compound.use(state.county.fips, y)); over('nation', 'nationtip', () => nation, national);
const about = 'Kilograms of active ingredient applied to crops in each year, as estimated by the U.S. Geological Survey. The thick line is the high estimate and the thin line the low estimate.';
busy('saveyears', () => picture(overTime, countyData([state.county.name, 'Low estimate']), { title: `${cap(named())} applied to crops in ${say.full(state.county)}`, about, source: say.SOURCE }, `${named()} ${say.full(state.county)}`));
busy('savenation', () => picture(overTime, nationData(['Lower 48 states', 'Low estimate']), { title: `${cap(named())} applied to crops in the lower 48 states`, about, source: say.SOURCE }, `${named()} lower 48 states`));
busy('savenumbers', () => { const c = state.county, f = state.compound; return handOver(fileName(`${named()} ${say.full(c)}`, '.csv'), toCsv([['fips', 'county', 'pesticide', 'year', 'low_kg', 'high_kg', 'high_kg_per_km2', 'rank', 'lower_48_low_kg', 'lower_48_high_kg'],
  ...f.years.map(y => { const s = sum(c, y), n = national(y); return [c.fips, say.full(c), cap(named()), y, s.low.toFixed(1), s.high.toFixed(1), s.density.toFixed(4), s.rank.toFixed(1), n.low.toFixed(1), n.high.toFixed(1)].map(String); })])); });
busy('savetop', () => caughtUp(() => topList(), () => handOver(fileName(`most used pesticides ${say.full(state.county)} ${state.year}`, '.csv'), toCsv([['fips', 'county', 'year', 'place', 'pesticide', 'high_kg'], ...topList().map((t, i) => [state.county.fips, say.full(state.county), state.year, i + 1, cap(t.pesticide.name), t.kg.toFixed(1)].map(String))]))));

// ---- your own list ----
function setUpList(items) {
  const book = state.book, choice = () => $('window').value, box = $('picked');
  const tool = new ListTool({
    when: 'year', options: ['window'], file: 'list-with-pesticide-use.csv', example: 'id,county_fips,diagnosis_year\n1,08123,2012\n2,19169,2009\n3,06019,2016\n4,17113,2005\n5,31079,2014\n6,48303,2011',
    need: 'Every row needs a Census code or a ZIP code: 5 digits for a county or a ZIP code, 11 for a tract, 12 for a block group.', columns: () => columns(picked),
    run: ({ rows, way, say: tell }) => addPesticides({ rows, way, choice: choice(), picked, land: state.land, store, old, toTracts, changed: CHANGED, tell }),
    head: () => ['Code', 'Year', 'County', ...picked.slice(0, 3).map(p => `${cap(p.name)}, kilograms`)], preview: r => [r.code, r.year, r.county, ...r.parts.slice(0, 3).map(s => s.used ? say.span(s.low, s.high).replace(/ kilograms?$/, '') : 'not estimated')],
    summary: good => { const n = good.filter(r => r.parts.some(s => s.used && (s.high > 0 || s.low > 0))).length; return `${n ? number(n) : 'None'} of them ${n === 1 ? 'is' : 'are'} in a county with estimated use of ${picked.length === 1 ? picked[0].name : 'at least one of these pesticides'}.`; },
    remark: good => { const want = choice() === 'same' ? 1 : +choice(), n = good.filter(r => r.parts.some(s => s.used < want)).length; return n ? `${number(n)} ${n === 1 ? 'row has' : 'rows have'} fewer years than you asked for, because a pesticide was not estimated in every year. The columns that end in _years_used say how many.` : ''; },
    methods: ({ way }) => say.methods({ way, choice: choice(), names: picked.map(p => p.name) }, book),
  });
  const draw = () => {
    box.replaceChildren(...picked.map(p => { const li = document.createElement('li'); li.append(cap(p.name)); if (picked.length > 1) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: '×' }); b.setAttribute('aria-label', `Remove ${p.name}`); b.onclick = () => { picked = picked.filter(q => q !== p); draw(); }; li.append(b); } return li; }));
    $('picksay').textContent = picked.length >= MOST ? `A list takes up to ${MOST} pesticides at a time.` : ''; $('pick').disabled = picked.length >= MOST; tool.check();
  };
  new Finder($('pick'), $('pickoptions'), { items, choose: i => { const p = book.pesticides[i]; if (!picked.includes(p) && picked.length < MOST) { picked = [...picked, p]; draw(); } }, now: () => '', none: 'No pesticide with this name', prefix: 'q' });
  picked = [state.pesticide]; draw();
  $('one').replaceChildren(...Array.from({ length: book.last - book.first + 1 }, (_, i) => Object.assign(document.createElement('option'), { value: book.last - i, textContent: book.last - i })));
}

takeAlong(store, './dictionary.js', import.meta.url);
start().catch(error => { console.error(error); $('answer').textContent = W.notLoaded; });
