// The drive time finder: what is special about it. The county, the maps, the years and the list work as in all tools about places.
import { overTime } from '../places/chart.js';
import { ListTool, old } from '../places/list.js';
import { CountyPage, fillTable, full, ramp, tractName } from '../places/page.js';
import { $, busy, caughtUp, chart, fileName, handOver, leave, picture, tip, toCsv } from '../places/ui.js';
import { takeAlong } from '../places/files.js';
import { bands } from './figure.js';
import { addDrive, changes, COLUMNS, town } from './match.js';
import * as say from './words.js';

// A short drive is bright and a long one dark: [minutes or miles, how bright]
const between = stops => v => { let i = 1; while (i < stops.length - 1 && stops[i][0] < v) i++; const [a, b] = [stops[i - 1], stops[i]]; return Math.min(1, Math.max(0, a[1] + (Math.min(v, b[0]) - a[0]) / (b[0] - a[0]) * (b[1] - a[1]))); };
const bright = { minutes: between([[0, 1], [30, .84], [60, .66], [120, .4], [240, .16], [480, 0]]), miles: between([[0, 1], [25, .84], [50, .66], [100, .4], [200, .16], [400, 0]]) };
const colors = ramp([[0, 52, 44, 104], [.16, 52, 70, 146], [.4, 44, 116, 186], [.66, 92, 176, 214], [.84, 176, 222, 226], [1, 250, 252, 240]]);
const scale = (f, list) => list.map(([v, t]) => [f(v) * 100, t]);
const measures = { minutes: { paint: bright.minutes, scale: scale(bright.minutes, [[480, '8 h'], [240, '4 h'], [120, '2 h'], [60, '1 h'], [30, '30 min'], [0, '0']]) }, miles: { paint: bright.miles, scale: scale(bright.miles, [[400, '400'], [200, '200'], [100, '100'], [50, '50'], [25, '25'], [0, '0 miles']]) } };
let line; const text = v => page.measure === 'miles' ? say.distance(v) : say.short(v), share = (list, test) => { const all = list.reduce((a, t) => a + t.people, 0); return all ? list.filter(test).reduce((a, t) => a + t.people, 0) / all * 100 : null; };
// The centers that are the closest for somebody in the county, the largest share first
const closest = (year = page.year) => { const list = page.tracts(year, 'at'), all = list.reduce((a, t) => a + t.people, 0), sums = new Map(); for (const t of list) if (t.value !== null) sums.set(t.value, (sums.get(t.value) || 0) + t.people); return [...sums].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ place: page.book.places[k], share: n / all * 100 })); };

const page = new CountyPage({
  base: new URL('data/', import.meta.url), home: '40109', view: 'country', measure: 'minutes', colors, measures,
  show: p => {
    const c = p.county, m = p.measure, y = p.year, now = p.value(), first = p.yearList()[0], last = p.yearList().at(-1), { minutes, miles } = p.counts.layers, whole = p.loaded?.state === c.fips.slice(0, 2);
    $('answer').innerHTML = say.answer(c.name, m, y, now, y === last); $('records').textContent = say.records(whole ? closest() : [], y, p.national().find(q => q.year === y).value, m);
    const far = t => { const s = whole && share(p.tracts(t, 'minutes'), x => x.value === null || x.value > 60); return s === false || s === null ? '' : `${Math.round(s)}%`; }, cell = (l, t, f) => { const v = l.at(c.k, t); return v === null ? 'No road' : f(v); };
    fillTable([first, y], [['Average drive', cell(minutes, first, say.short), cell(minutes, y, say.short)], ['Average distance', cell(miles, first, say.distance), cell(miles, y, say.distance)], ['More than an hour away', far(first), far(y)]]);
    $('h-line').textContent = `${full(c)} over the years`; $('h-bands').textContent = `How far its people live, ${y}`;
  },
  heading: p => `${p.view === 'county' ? 'Census tracts' : 'Counties'}, ${p.year}`, mapText: p => say.mapText(p.county.name, p.year, p.tracts(p.year, 'minutes')), countryText: p => say.countryText(p.year, p.book.centers[p.year - p.book.first], p.book.bands[p.year - p.book.first]),
  tractText: (p, id, v, i) => { const l = p.loaded.layers; return i < 0 ? `<b>Census tract ${tractName(id)}</b><br>Nobody lives there` : say.tractText(tractName(id), l.minutes.at(i, p.year), l.miles.at(i, p.year), p.book.places[l.at.at(i, p.year)]); },
  placeText: (p, c, v) => { if (v === null) return 'No road to a center'; const k = p.counts.layers.at.at(c.k, p.year); return `${text(v)}<br>${p.book.places[k].name}, ${p.book.places[k].city}`; },
});
// The centers of the year as points on both maps
const mark = () => { const now = page.book.places.filter(p => say.there(p, page.year) && !p.name.startsWith('St. Jude')); page.map.marks = now.map(p => [p.lon, p.lat]); if (page.dots) page.dots.marks = now.map(p => p.at).filter(Boolean); };
for (const name of ['drawMap', 'drawCountry']) { const draw = page[name]; page[name] = function () { mark(); return draw.call(this); }; }

// ---- the charts ----
// Long drives are easier to read in hours
const lineData = names => { const miles = page.measure === 'miles', list = page.values(), other = page.national(), k = !miles && Math.max(...list.map(q => q.value), 0) > 150 ? 60 : 1, by = v => v.map(q => ({ year: q.year, value: q.value / k })); return { values: by(list), other: by(other), names, year: page.year, steps: true, first: page.yearList()[0], last: page.yearList().at(-1), color: '#1f6fae', text: (v, axis) => axis ? String(Math.round(v * 10) / 10) : text(v * k), least: miles ? 10 : k === 1 ? 30 : 2, title: miles ? 'Miles' : k === 1 ? 'Minutes' : 'Hours', k }; };
page.charts.push(() => { const list = page.values(); if (!list.length) { $('line').innerHTML = '<p>No road inside the United States leads from here to a designated center in any year.</p>'; line = null; return; } const d = lineData(); line = { ...chart('line', overTime, d, w => w < 460 ? 250 : 280, `Line chart of the average drive from ${full(page.county)} to the closest designated cancer center: ${list.filter((q, i) => !i || q.value !== list[i - 1].value).map(q => `${text(q.value)} in ${q.year}`).join(', ')}.`), k: d.k }; });
const edges = [-1, ...[30, 60, 90, 120, 180, 240], 1e9], bandData = names => { const list = page.tracts(page.year, 'minutes'); return { shares: [...edges.slice(1).map((b, i) => share(list, t => t.value !== null && t.value > edges[i] && t.value <= b)), share(list, t => t.value === null)], country: page.book.bands[page.year - page.book.first], names }; };
page.charts.push(() => { if (!page.tracts().length) return; const d = bandData(); chart('bands', bands, d, w => w < 460 ? 280 : 300, `Bar chart of the people of ${full(page.county)} by their drive to the closest center in ${page.year}: ${d.shares.map((v, i) => `${Math.round(v)}% ${['under 30 minutes', '30 minutes to 1 hour', '1 to 1.5 hours', '1.5 to 2 hours', '2 to 3 hours', '3 to 4 hours', 'over 4 hours', 'without a road'][i]}`).join(', ')}.`); });
// What changed, worked out once for each county
let told; page.charts.push(() => {
  const c = page.county, p = page.loaded; if (told === c || !p || p.state !== c.fips.slice(0, 2)) return; told = c; const rows = p.ids.flatMap((id, i) => id.startsWith(c.fips) ? [{ people: p.people[i], at: y => p.layers.at.at(i, y), minutes: y => p.layers.minutes.at(i, y) }] : []), list = changes(rows, page.book).slice(0, 5).sort((a, b) => a.year - b.year);
  $('changes').replaceChildren(...list.map(x => { const li = document.createElement('li'); li.append(Object.assign(document.createElement('b'), { textContent: x.year }), ` ${say.changeText(x, page.book.places[x.place])}`); return li; })); $('nochange').hidden = list.length > 0;
});
$('line').onpointermove = e => { const y = line?.find(e.clientX - $('line').getBoundingClientRect().left), v = y && page.value(y); if (y && v !== null) tip($('linetip'), `<b>${y}</b><br>${text(v)}`, line.middle(y), line.at(v / line.k)); };
$('line').onpointerleave = leave($('linetip')); $('line').onclick = e => { const y = line?.find(e.clientX - $('line').getBoundingClientRect().left); if (y) { page.years.stop(); page.years.set(y); } };
busy('saveyears', () => picture(overTime, lineData([page.county.name, 'Average American']), { title: `Drive to a designated cancer center from ${full(page.county)}`, about: `${page.measure === 'miles' ? 'Miles by road' : 'Time by car'} to the closest center that the National Cancer Institute had designated at the end of each year, averaged over the people, on today's streets.`, source: say.SOURCE }, `drive times ${full(page.county)}`));
busy('savesecond', () => caughtUp(() => page.tracts().length, () => picture(bands, bandData([page.county.name, 'the whole country']), { title: `How far the people of ${full(page.county)} live from a designated cancer center`, about: `Share of its people by their drive to the closest center, at the end of ${page.year}.`, source: say.SOURCE }, `drive times people ${full(page.county)}`)));
busy('savenumbers', () => { const c = page.county, { minutes, miles, at } = page.counts.layers; return handOver(fileName(`drive times ${full(c)}`, '.csv'), toCsv([['fips', 'county', 'year', 'minutes', 'miles', 'closest_center', 'center_place'], ...page.yearList().map(y => { const k = at.at(c.k, y), p = page.book.places[k]; return [c.fips, full(c), y, minutes.at(c.k, y) ?? '', miles.at(c.k, y) ?? '', p?.name ?? '', p ? town(p) : ''].map(String); })])); });

// ---- your own list ----
const rule = () => $('rule').value;
new ListTool({
  when: 'year', options: ['rule'], file: 'list-with-drive-times.csv', example: 'id,tract,diagnosis_year\n1,48201410200,2005\n2,48201410200,2009\n3,40143007637,2018\n4,40143007637,2019\n5,08123000100,2016\n6,46099000100,2020',
  need: 'Every row needs a Census code or a ZIP code: 11 digits for a tract, 12 for a block group, 5 for a county or a ZIP code.', columns: () => COLUMNS,
  run: ({ rows, way, say: tell }) => addDrive({ rows, way, rule: rule(), book: page.book, counts: page.counts, store: page.store, old, tell }),
  head: () => ['Code', 'Year', 'Minutes', 'Miles', 'Closest center', 'Place', 'Centers of'], preview: r => [r.code, r.year, ...r.cells.slice(0, -1)],
  summary: good => { const n = good.filter(r => r.minutes > 60).length; return `${n ? n.toLocaleString('en-US') : 'None'} of them ${n === 1 ? 'is' : 'are'} more than an hour away.`; }, methods: ({ way }) => say.methods({ way, rule: rule() }),
});
$('one').replaceChildren(...Array.from({ length: 41 }, (_, i) => Object.assign(document.createElement('option'), { value: 2026 - i, textContent: 2026 - i })));

takeAlong(page.store, './dictionary.js', import.meta.url);
page.start().catch(e => page.failed(e));
