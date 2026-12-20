// The heat wave finder by census tract: the county with its tracts on a map, one tract with its summers, and the list that somebody brings
import { STATES } from '../../deprivation-index/data.js';
import { TractMap, unpackOutlines } from '../../deprivation-index/map.js';
import { ListTool, toTracts } from '../../places/list.js';
import { counties, outlines, zips } from '../../places/store.js';
import { fillTable, full, tractName } from '../../places/page.js';
import { $, busy, caughtUp, chart, fileName, Finder, forget, handOver, leave, option, picture, tip, toCsv, tooOld, Years } from '../../places/ui.js';
import { takeAlong } from '../../places/files.js';
import { HOT, NIGHT, SUMMER, waves } from '../exposure.js';
import { COLORS, days as drawDays, summers as drawSummers } from '../figure.js';
import { color, ramp } from '../map.js';
import { count, dayText, mean, summerText, tenth } from '../words.js';
import { DAY, fileOf, marksOf, mayFirst, TractHeat } from './data.js';
import { addHeat, COLUMNS } from './match.js';
import * as say from './words.js';

const { MEASURES, ORDER } = say, heat = new TractHeat(new URL('data/', import.meta.url)), HOME = ['08059', '08059009834'], NOBODY = '#6b6396';
const state = { county: null, tract: null, measure: 'days', rule: 'fixed', level: 5, shortest: 2, year: 0 };
let book, list, where, map, years, spans, loaded = null, tract = null, summer = null, bars, sticks, outline = null;

const settings = () => ({ rule: state.rule, level: state.level, shortest: state.shortest });
const threeOrMore = (v, m) => m === 'longest' && state.shortest === 3 && v < 3 ? 0 : v;
const tractTitle = id => `census tract ${tractName(id)}`, limitNow = (year = state.year) => tract?.limit[year - book.first];
const countyKey = () => [state.county.fips, state.measure, ...Object.values(settings())].join(' '), tractKey = () => `${state.tract} ${countyKey()}`, summerKey = () => `${state.tract} ${state.rule} ${state.year}`;
const failed = error => { console.error(error); $('answer').textContent = 'The numbers did not load. Check the connection and reload the page.'; };

// ---- the county and its map ----
async function showCounty() {
  const c = state.county, key = countyKey(), st = c.fips.slice(0, 2), name = fileOf(state.measure, settings()), [s, layer, shapes] = await Promise.all([heat.state(st), heat.layer(st, name), outlines(st)]); if (key !== countyKey()) return;
  if (outline?.from !== shapes) outline = { from: shapes, ...unpackOutlines(shapes) };
  const value = (i, y) => threeOrMore(layer.at(i, y), state.measure), mine = s.of(c.fips), all = mine.reduce((a, i) => a + s.people[i], 0); loaded = { key, s, value, mine };
  const m = MEASURES[state.measure], floor = m.floor ?? 0, v = years.list.map(y => mine.reduce((a, i) => a + value(i, y) * s.people[i], 0) / all - floor), low = floor ? Math.min(...v) - 3 : 0, top = Math.max(...v); years.bars(v.map(x => Math.max(0, (x - low) / (top - low || 1))));
  $('scale').lastElementChild.innerHTML = Array.from({ length: (m.top - floor) / m.step + 1 }, (_, i) => floor + i * m.step).map(x => `<li style="left:${(x - floor) / (m.top - floor) * 100}%">${x}${x === m.top ? ' or more' : ''}</li>`).join('');
  drawMap();
}
function drawMap() {
  if (loaded?.key !== countyKey()) return; const { s, value, mine } = loaded, m = MEASURES[state.measure], floor = m.floor ?? 0; map.chosen = state.tract.slice(2);
  map.show(outline, state.county.fips.slice(2), { get: id => { const i = s.find(s.st + id); return i < 0 ? undefined : Math.max(0, (value(i, state.year) - floor) / (m.top - floor)); } });
  $('mapsay').textContent = say.mapText(full(state.county), state.measure, state.rule, state.year, mine.map(i => ({ value: value(i, state.year), people: s.people[i] }))); $('mapyear').textContent = state.year;
}
function overMap(e) {
  const t = map.find(e); $('map').style.cursor = t ? 'pointer' : ''; if (!t || !loaded) return tip($('maptip'), ''); const { s, value } = loaded, box = $('map').getBoundingClientRect(), id = s.st + t.id, i = s.find(id), other = t.mine ? '' : `<br>${full(list[where.get(id.slice(0, 5))] ?? state.county)}`;
  tip($('maptip'), say.tractText(tractName(id), state.measure, i < 0 ? null : value(i, state.year)) + other, e.clientX - box.left, e.clientY - box.top);
}
function pickTract(e) { const t = map.find(e); if (!t || !loaded) return; const id = loaded.s.st + t.id; if (loaded.s.find(id) >= 0) choose(where.get(id.slice(0, 5)), id); overMap(e); }

// ---- the tract ----
async function showTract() {
  const key = tractKey(), id = state.tract, st = id.slice(0, 2), s = await heat.state(st), i = s.find(id), get = async m => (await heat.layer(st, fileOf(m, settings()))).row(i).map(v => threeOrMore(v, m));
  const last = state.rule === 'fixed' ? 'night' : 'limit', [values, days, some, third, over, limit] = await Promise.all([state.measure, 'days', 'waves', last, 'over-100', 'limit'].map(get)); if (key !== tractKey()) return;
  const average = (v, [a, b]) => mean(v.slice(a - book.first, b - book.first + 1)), [then, now] = spans.map(p => average(values, p)); tract = { key, values, then, now, limit };
  const name = tractTitle(id);
  $('answer').innerHTML = say.answer(name, state.measure, state.rule, { then, now, spans });
  $('records').textContent = say.records(state.measure, state.rule, values, book.first, book.last);
  fillTable(spans.map(p => p.join(' to ')), [['Days in a heat wave', days], ['Heat waves', some], state.rule === 'fixed' ? ['Hot nights', third] : ['Limit for a hot day, °F', third], ['Days that felt like 100\u00a0°F or more', over]].map(([t, v]) => [t, ...spans.map(p => tenth(average(v, p)))]));
  $('spans').firstElementChild.textContent = 'An average summer'; $('limit').textContent = say.limitText(name, state.rule, limitNow(), state.level, book.baseline, state.year);
  $('h-summers').textContent = `${MEASURES[state.measure].name} in ${name}`; $('whereis').textContent = full(state.county); drawTract(); return [showSummer().catch(failed)];       // nobody has to wait for the days
}
const barData = () => { const m = MEASURES[state.measure]; return { values: tract.values, first: book.first, year: state.year, floor: m.floor, periods: spans.map((p, i) => ({ from: p[0], to: p[1], average: [tract.then, tract.now][i], text: m.bracket([tract.then, tract.now][i]) })) }; };
function drawTract() { if (!tract) return; bars = chart('summers', drawSummers, barData(), w => w < 460 ? 270 : 300, `Chart of every summer. ${$('answer').textContent} ${$('records').textContent}`); }
async function showSummer() {
  const key = summerKey(), year = state.year; let get; try { get = await heat.days(state.tract); } catch (error) { console.error(error); if (key === summerKey()) { $('daysay').textContent = 'The days of this summer did not load. Check the connection and choose the year again.'; $('days').innerHTML = ''; } return; }
  if (key !== summerKey()) return; const d = get(year); summer = { key, heat: d.heat, low: d.low, flags: marksOf(d.marks, state.rule) }; drawSummer();
}
const dayData = () => ({ ...summer, limit: limitNow(), level: state.level, shortest: state.shortest, limitText: `Hot over ${Math.round(limitNow())} °F`, lengthText: n => count(n, 'day') });
function drawSummer() {
  if (!summer || summer.key !== summerKey() || !tract) return; const { year, level, shortest } = state, has = b => summer.flags.reduce((a, f) => a + (f & b ? 1 : 0), 0), runs = waves(summer.flags, HOT[level], shortest);
  $('h-days').textContent = `The summer of ${year}, day by day`; $('daysay').textContent = summerText(year, runs, has(HOT[level]), has(NIGHT[level]), SUMMER); $('limit').textContent = say.limitText(tractTitle(state.tract), state.rule, limitNow(), level, book.baseline, year);
  sticks = chart('days', drawDays, dayData(), w => w < 460 ? 300 : 320, `Chart of the summer of ${year} in ${tractTitle(state.tract)}. ${$('daysay').textContent}`);
}

// ---- choosing ----
// What still belongs to the last place turns pale until the new numbers are there. Gives back what ends it.
const loading = {}, pale = name => { const mark = n => $('heat').classList.toggle(`late-${name}`, (loading[name] = (loading[name] ?? 0) + n) > 0); mark(1); return () => mark(-1); };
async function choose(i, id = null, keep = true) {
  if (i === undefined) return; const moved = state.county !== list[i], [map, numbers, days] = ['map', 'numbers', 'days'].map(pale); years.stop(); state.county = list[i]; $('county').value = full(state.county); tip($('maptip'), '');
  const s = await heat.state(state.county.fips.slice(0, 2)).catch(failed); if (!s || state.county !== list[i]) return [map, numbers, days].forEach(end => end()); const mine = s.of(state.county.fips);
  state.tract = id && s.find(id) >= 0 ? id : s.ids[mine.reduce((a, b) => s.people[b] > s.people[a] ? b : a)];       // without a tract, the one with the most people
  if (keep) history.replaceState(null, '', `#${id ? state.tract : state.county.fips}`);
  const tract = showTract().finally(numbers); tract.then(d => d?.[0]).catch(() => {}).finally(days);
  await Promise.all([(moved || !loaded ? showCounty() : Promise.resolve(drawMap())).finally(map), tract]).catch(failed);
}
function setYear(year, moving) { state.year = year; drawMap(); drawTract(); if (!moving) showSummer(); }
function change() {
  const m = $('measure'), open = ORDER[state.rule]; if (!open.includes(state.measure)) state.measure = 'days'; m.replaceChildren(...open.map(k => option(k, MEASURES[k].name))); m.value = state.measure;
  for (const key of ['rule', 'level', 'shortest']) for (const b of $(key).children) b.setAttribute('aria-pressed', b.value === String(state[key])); for (const o of document.querySelectorAll('[data-like]')) o.value = state[o.dataset.like];
  $('rulesay').textContent = state.rule === 'fixed' ? say.RULES.fixed : say.RULES.summer(state.level); Promise.all([showCounty(), showTract()]).catch(failed);
}

// ---- notes that follow the pointer ----
const px = (id, e) => e.clientX - $(id).getBoundingClientRect().left, big = t => t[0].toUpperCase() + t.slice(1);
$('summers').onpointermove = e => { const y = bars?.find(px('summers', e)); if (!y) return tip($('yeartip'), ''); const v = tract.values[y - book.first], m = MEASURES[state.measure]; tip($('yeartip'), `<b>${y}</b><br>${big(m.say(v))}`, bars.middle(y), bars.at(Math.max(v, m.floor ?? 0))); };
$('summers').onpointerleave = leave($('yeartip')); $('summers').onclick = e => { const y = bars?.find(px('summers', e)); if (y) { years.stop(); years.set(y); } };
$('days').onpointermove = $('days').onpointerdown = e => { const d = sticks?.find(px('days', e)) ?? null; if (d === null) return tip($('daytip'), ''); tip($('daytip'), dayText(state.year, d, summer, sticks.runs, { hot: HOT[state.level], night: NIGHT[state.level] }), sticks.middle(d), sticks.at(summer.heat[d])); };
$('days').onpointerleave = leave($('daytip'));

// ---- files to take along ----
const about = () => say.definition(state.rule, state.level, state.shortest, limitNow(), book.baseline), ofTract = () => `${tractTitle(state.tract)}, ${full(state.county)}`, there = () => tract?.key === tractKey(), dayThere = () => there() && summer?.key === summerKey();
busy('savesummers', () => caughtUp(there, () => picture(drawSummers, barData(), { title: `${MEASURES[state.measure].name} in ${ofTract()}`, about: ['mean', 'over-100', 'highest'].includes(state.measure) ? (state.measure === 'mean' ? 'The highest heat index of each day, averaged over June, July and August.' : 'Every summer from May to September, by the highest heat index of each day.') : about(), source: say.SOURCE(book) }, `${MEASURES[state.measure].name} tract ${state.tract}`)));
busy('savedays', () => caughtUp(dayThere, () => picture(drawDays, dayData(), { title: `The summer of ${state.year} in ${ofTract()}`, about: `${$('daysay').textContent} Each line runs from the low of the night to the highest heat index of the day.`, marks: [[COLORS.WAVE, 'Day in a heat wave'], [COLORS.HOTTER, 'Hot day on its own'], [COLORS.OTHER, 'Other day'], [COLORS.NIGHTS, 'Hot night']], source: say.SOURCE(book) }, `summer ${state.year} tract ${state.tract}`)));
const FIELDS = [['heat_index_mean', 'mean'], ['heat_index_highest', 'highest'], ['days_90', 'over-90'], ['days_100', 'over-100'], ['hot_day_limit', 'limit'], ['heat_waves', 'waves'], ['heat_wave_days', 'days'], ['longest_heat_wave', 'longest']];
// Every tract of the county with every summer, by the rule that is chosen
busy('savecounty', async () => {
  const c = state.county, st = c.fips.slice(0, 2), s = await heat.state(st), fields = state.rule === 'fixed' ? [...FIELDS, ['hot_days', 'hot'], ['hot_nights', 'night']] : FIELDS, layers = await Promise.all(fields.map(([, m]) => heat.layer(st, fileOf(m, settings()))));
  await handOver(fileName(`heat by tract ${full(c)}`, '.csv'), toCsv([['tract', 'county', 'summer', 'people_2020', ...fields.map(f => f[0])], ...s.of(c.fips).flatMap(i => years.list.map(y => [s.ids[i], full(c), y, s.people[i], ...layers.map((l, k) => threeOrMore(l.at(i, y), fields[k][1]))].map(String)))]));
});
busy('daynumbers', () => caughtUp(dayThere, () => { const f = summer.flags, hot = HOT[state.level], runs = waves(f, hot, state.shortest), from = mayFirst(state.year); return handOver(fileName(`summer ${state.year} tract ${state.tract}`, '.csv'), toCsv([['tract', 'date', 'heat_index', 'night_low', 'hot_day', 'hot_night', 'heat_wave_day'], ...Array.from(summer.heat, (h, d) => [state.tract, new Date((from + d) * DAY).toISOString().slice(0, 10), h, summer.low[d], +!!(f[d] & hot), +!!(f[d] & NIGHT[state.level]), +runs.some(([p, q]) => d >= p && d <= q)].map(String))])); }));

// ---- your own list ----
const before = () => Math.min(365, Math.max(0, Math.round(+$('before').value) || 0));
function listTool() {
  new ListTool({
    when: 'date', options: ['end', 'before', 'hotrule', 'hotness', 'length'], file: 'list-with-heat.csv', only: ['2020', '2010', '2000', 'zip'],
    example: 'id,tract,conception,birth\n1,08059009834,2011-10-02,2012-07-01\n2,08059012060,2012-06-20,2013-03-14\n3,08031004404,2011-09-01,2012-05-28\n4,48201310200,2010-12-11,2011-09-05\n5,06037207400,2017-11-30,2018-08-22\n6,04013107500,2016-10-15,2017-07-09',
    need: 'Every row needs a Census code or a ZIP code: 11 digits for a tract, 12 for a block group, 5 for a ZIP code. For county codes, use the county version.', columns: () => COLUMNS,
    changed: () => { $('window').hidden = $('end').value !== ''; },
    run: ({ rows, way, say: tell }) => addHeat({ rows, way, ...settings(), before: $('end').value === '' ? before() : 0, heat, toTracts, tell }),
    head: () => ['Tract', 'Days', 'In summer', 'Mean', 'Highest', 'Hot days', 'Heat waves', 'Days in one'], preview: r => [r.id, r.heat.days, r.heat.summerDays, r.cells[3] && `${Math.round(+r.cells[3])} °F`, r.cells[4] && `${Math.round(+r.cells[4])} °F`, r.heat.hotDays, r.heat.waves, r.heat.waveDays],
    summary: good => { const n = good.filter(r => r.heat.waves).length; return `${n === good.length && n > 1 ? 'All of them' : n ? n.toLocaleString('en-US') : 'None'} had at least one heat wave day.`; },
    remark: good => { const n = good.filter(r => !r.heat.summerDays).length; return n ? `${count(n, 'period')} had no day from May to September, so ${n === 1 ? 'it has' : 'they have'} no heat index.` : ''; },
    methods: ({ way }) => say.methods({ way, ...settings(), before: before(), periods: $('end').value !== '', first: book.first, last: book.last, base: book.baseline }),
  });
  for (const o of document.querySelectorAll('[data-like]')) { const then = o.onchange; o.onchange = e => { state[o.dataset.like] = o.dataset.like === 'rule' ? o.value : +o.value; change(); then?.(e); }; }
}

// ---- start ----
async function start() {
  if (tooOld()) { $('answer').textContent = 'This browser is too old to open the numbers. Any browser from 2023 or later can.'; return; }
  const [b, c] = await Promise.all([heat.start(), counties()]); book = b; const here = new Set(book.states);
  list = c.ids.flatMap((fips, i) => here.has(fips.slice(0, 2)) ? [{ fips, name: c.names[i], people: c.people[i], state: STATES[fips.slice(0, 2)][0], stateName: STATES[fips.slice(0, 2)][1] }] : []); where = new Map(list.map((x, i) => [x.fips, i]));
  spans = [[book.first, book.first + 19], [book.last - 19, book.last]]; state.year = book.last; for (const e of document.querySelectorAll('.tracts-last')) e.textContent = book.last; for (const e of document.querySelectorAll('.tracts-base')) e.textContent = book.baseline.join(' to '); $('soon').hidden = book.last >= 2025;
  for (const e of document.querySelectorAll('[data-hot]')) { const [a, z] = e.dataset.hot.split(' ').map(Number); e.textContent = tenth(mean(book.national['fixed-hot-5'].slice(a - book.first, z - book.first + 1))); }
  map = new TractMap($('map'), v => v === undefined ? NOBODY : color(v)); $('scale').firstElementChild.style.background = ramp; years = new Years(Array.from({ length: book.years }, (_, i) => book.first + i), state.year, setYear);
  const finder = new Finder($('county'), $('options'), { items: list.map(x => ({ name: x.name, more: x.stateName, also: x.state, weight: x.people })), choose: i => choose(i), now: () => full(state.county), none: 'No county with this name in the lower 48 states', code: async q => {
    if (q.length === 11) { const s = here.has(q.slice(0, 2)) && await heat.state(q.slice(0, 2)), i = where.get(q.slice(0, 5)); return s && s.find(q) >= 0 ? [[i, `Census tract ${tractName(q)}`, q]] : []; } if (q.length !== 5) return [];
    const z = (await zips()).get(q), a = z && where.get(z.slice(0, 5)), f = where.get(q), out = []; if (a !== undefined) out.push([a, `ZIP code ${q}`, z]); if (f !== undefined) out.push([f, `County code ${q}`]); return out; } });
  finder.pick = k => { const [i, , id] = finder.shown[k]; finder.close(); choose(i, id); };
  for (const key of ['rule', 'level', 'shortest']) for (const x of $(key).children) x.onclick = () => { state[key] = key === 'rule' ? x.value : +x.value; change(); $('hotness').dispatchEvent(new Event('settings')); };
  $('measure').onchange = e => { state.measure = e.target.value; Promise.all([showCounty(), showTract()]).catch(failed); };
  $('map').onpointermove = overMap; $('map').onpointerleave = leave($('maptip')); $('map').onclick = pickTract;
  const open = hash => { const id = hash.slice(1), i = where.get(id.slice(0, 5)); return i === undefined ? null : [i, id.length === 11 ? id : null]; };
  listTool(); const [i, id] = open(location.hash) ?? [where.get(HOME[0]), HOME[1]]; state.county = list[i]; change0(); await choose(i, id, false); $('heat').classList.add('ready');
  addEventListener('hashchange', () => { const to = open(location.hash); if (to) choose(...to, false); });
  new ResizeObserver(() => requestAnimationFrame(() => { map.draw(); drawTract(); drawSummer(); })).observe($('heat')); document.fonts?.ready.then(() => { forget(); drawTract(); drawSummer(); });
}
function change0() { const m = $('measure'); m.replaceChildren(...ORDER[state.rule].map(k => option(k, MEASURES[k].name))); m.value = state.measure; $('rulesay').textContent = say.RULES.fixed; }
takeAlong(heat.files, './dictionary.js', import.meta.url);
// The daily table of one summer
async function daily() {
  const sizes = await heat.files.json('downloads.json'), pick = $('dailyyear'), link = $('dailyfile'), list = Object.keys(sizes).filter(k => k.startsWith('heat-tracts-daily-')).map(k => k.slice(-4)).sort().reverse();
  const show = () => { const name = `heat-tracts-daily-${pick.value}`; link.href = `https://github.com/Omar-Rosales/omar-rosales.github.io/releases/download/heat-tracts/${name}.zip`; $('dailysize').textContent = `${Math.round(sizes[name] / 1e6)} MB`; };
  pick.replaceChildren(...list.map(y => option(y, y))); pick.onchange = show; show();
}
daily().catch(console.error);
start().catch(failed);
