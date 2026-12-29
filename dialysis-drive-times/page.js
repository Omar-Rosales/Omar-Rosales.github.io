// The dialysis drive time finder: what is special about it. The county, the maps, the years and the list work as in all tools about places.
import { overTime } from '../places/chart.js';
import { ListTool, old } from '../places/list.js';
import { CountyPage, fillTable, full, ramp, tractName } from '../places/page.js';
import { $, busy, caughtUp, chart, fileName, handOver, leave, picture, tip, toCsv } from '../places/ui.js';
import { takeAlong } from '../places/files.js';
import { bands } from './figure.js';
import { addDrive, changes, COLUMNS, facilities, town } from './match.js';
import * as say from './words.js';

// A short drive is bright and a long one dark: [minutes or miles, how bright]
const between = stops => v => { let i = 1; while (i < stops.length - 1 && stops[i][0] < v) i++; const [a, b] = [stops[i - 1], stops[i]]; return Math.min(1, Math.max(0, a[1] + (Math.min(v, b[0]) - a[0]) / (b[0] - a[0]) * (b[1] - a[1]))); };
const bright = { minutes: between([[0, 1], [5, .86], [15, .66], [30, .42], [60, .18], [120, 0]]), miles: between([[0, 1], [3, .86], [10, .66], [25, .42], [50, .18], [100, 0]]) };
const colors = ramp([[0, 52, 44, 104], [.18, 52, 70, 146], [.42, 44, 116, 186], [.66, 92, 176, 214], [.86, 176, 222, 226], [1, 250, 252, 240]]);
const scale = (f, list) => list.map(([v, t]) => [f(v) * 100, t]);
const measures = { minutes: { paint: bright.minutes, scale: scale(bright.minutes, [[120, '2 h'], [60, '1 h'], [30, '30 min'], [15, '15 min'], [5, '5 min'], [0, '0']]) }, miles: { paint: bright.miles, scale: scale(bright.miles, [[100, '100'], [50, '50'], [25, '25'], [10, '10'], [3, '3'], [0, '0 miles']]) } };
let line, places = null; const text = v => page.measure === 'miles' ? say.distance(v) : say.short(v), share = (list, test) => { const all = list.reduce((a, t) => a + t.people, 0); return all ? list.filter(test).reduce((a, t) => a + t.people, 0) / all * 100 : null; };
// The facilities that are the closest for somebody in the county, the largest share first
const closest = (year = page.year) => { const list = page.tracts(year, 'at'), all = list.reduce((a, t) => a + t.people, 0), sums = new Map(); for (const t of list) if (t.value !== null) sums.set(t.value, (sums.get(t.value) || 0) + t.people); return [...sums].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ place: places[k], share: n / all * 100 })); };

const page = new CountyPage({
  base: new URL('data/', import.meta.url), home: '08123', view: 'country', measure: 'minutes', colors, measures,
  show: p => {
    const c = p.county, m = p.measure, y = p.year, now = p.value(), first = p.yearList()[0], { minutes, miles, facilities: own } = p.counts.layers, whole = p.loaded?.state === c.fips.slice(0, 2);
    $('answer').innerHTML = say.answer(c.name, m, y, now); $('records').textContent = say.records(whole && places ? closest() : [], y, p.national().find(q => q.year === y).value, m, own.at(c.k, y));
    const far = t => { const s = whole && share(p.tracts(t, 'minutes'), x => x.value === null || x.value > 30); return s === false || s === null ? '' : say.percent(s); }, cell = (l, t, f) => { const v = l.at(c.k, t); return v === null ? 'No road' : f(v); };
    fillTable([first, y], [['Average drive', cell(minutes, first, say.short), cell(minutes, y, say.short)], ['Average distance', cell(miles, first, say.distance), cell(miles, y, say.distance)], ['More than 30 minutes away', far(first), far(y)], ['Facilities in the county', String(own.at(c.k, first) ?? ''), String(own.at(c.k, y) ?? '')]]);
    $('h-line').textContent = `${full(c)} over the years`; $('h-bands').textContent = `How far its people live, ${y}`; $('key').hidden = p.view !== 'county';
  },
  heading: p => `${p.view === 'county' ? 'Census tracts' : 'Counties'}, ${p.year}`, mapText: p => say.mapText(p.county.name, p.year, p.tracts(p.year, 'minutes')), countryText: p => say.countryText(p.year, p.book.open[p.year - p.book.first], p.book.bands[p.year - p.book.first]),
  tractText: (p, id, v, i) => { const l = p.loaded.layers; return i < 0 ? `<b>Census tract ${tractName(id)}</b><br>Nobody lives there` : say.tractText(tractName(id), l.minutes.at(i, p.year), l.miles.at(i, p.year), places?.[l.at.at(i, p.year)] ?? { name: '', city: '' }).replace(/<br>, $/, ''); },
  placeText: (p, c, v) => { if (v === null) return 'No road to a facility'; const k = p.counts.layers.at.at(c.k, p.year), f = places?.[k]; return `${text(v)}${f ? `<br>${f.name}, ${f.city}` : ''}`; },
});
// The facilities of the year as points on the map of the county: those around the facilities that its people are closest to
const mark = () => {
  if (!places || !page.loaded) return; const near = closest().map(q => q.place); page.map.markSize = 3.5; if (!near.length) { page.map.marks = []; return; }
  const lat = near.reduce((a, p) => a + p.lat, 0) / near.length, lon = near.reduce((a, p) => a + p.lon, 0) / near.length; page.map.marks = places.filter(p => say.there(p, page.year) && Math.abs(p.lat - lat) < 3 && Math.abs(p.lon - lon) < 4).map(p => [p.lon, p.lat]);
};
{ const draw = page.drawMap; page.drawMap = function () { mark(); return draw.call(this); }; const view = page.setView; page.setView = async function (v) { await view.call(this, v); $('key').hidden = v !== 'county'; }; }

// ---- the charts ----
const lineData = names => { const miles = page.measure === 'miles', list = page.values(), other = page.national(), k = !miles && Math.max(...list.map(q => q.value), 0) > 150 ? 60 : 1, by = v => v.map(q => ({ year: q.year, value: q.value / k })); return { values: by(list), other: by(other), names, year: page.year, steps: true, first: page.yearList()[0], last: page.yearList().at(-1), color: '#1f6fae', text: (v, axis) => axis ? String(Math.round(v * 10) / 10) : text(v * k), least: miles ? 5 : k === 1 ? 10 : 2, title: miles ? 'Miles' : k === 1 ? 'Minutes' : 'Hours', k }; };
page.charts.push(() => { const list = page.values(); if (!list.length) { $('line').innerHTML = '<p>No road inside the United States leads from here to a dialysis facility in any year.</p>'; line = null; return; } const d = lineData(); line = { ...chart('line', overTime, d, w => w < 460 ? 250 : 280, `Line chart of the average drive from ${full(page.county)} to the closest dialysis facility: ${list.filter((q, i) => !i || i === list.length - 1 || q.year % 5 === 0).map(q => `${text(q.value)} in ${q.year}`).join(', ')}.`), k: d.k }; });
const edges = [-1, 10, 20, 30, 45, 60, 1e9], bandData = names => { const list = page.tracts(page.year, 'minutes'); return { shares: [...edges.slice(1).map((b, i) => share(list, t => t.value !== null && t.value > edges[i] && t.value <= b)), share(list, t => t.value === null)], country: page.book.bands[page.year - page.book.first], names }; };
page.charts.push(() => { if (!page.tracts().length) return; const d = bandData(); chart('bands', bands, d, w => w < 460 ? 260 : 280, `Bar chart of the people of ${full(page.county)} by their drive to the closest dialysis facility in ${page.year}: ${d.shares.map((v, i) => `${Math.round(v)}% ${['under 10 minutes', '10 to 20 minutes', '20 to 30 minutes', '30 to 45 minutes', '45 minutes to 1 hour', 'over 1 hour', 'without a road'][i]}`).join(', ')}.`); });
// What changed, worked out once for each county
let told; page.charts.push(() => {
  const c = page.county, p = page.loaded; if (told === c || !places || !p || p.state !== c.fips.slice(0, 2)) return; told = c; const rows = p.ids.flatMap((id, i) => id.startsWith(c.fips) ? [{ people: p.people[i], at: y => p.layers.at.at(i, y), minutes: y => p.layers.minutes.at(i, y) }] : []), list = changes(rows, page.book, places).slice(0, 5).sort((a, b) => a.year - b.year);
  $('changes').replaceChildren(...list.map(x => { const li = document.createElement('li'); li.append(Object.assign(document.createElement('b'), { textContent: x.year }), ` ${say.changeText(x, places[x.place])}`); return li; })); $('nochange').hidden = list.length > 0;
});
$('line').onpointermove = e => { const y = line?.find(e.clientX - $('line').getBoundingClientRect().left), v = y && page.value(y); if (y && v !== null) tip($('linetip'), `<b>${y}</b><br>${text(v)}`, line.middle(y), line.at(v / line.k)); };
$('line').onpointerleave = leave($('linetip')); $('line').onclick = e => { const y = line?.find(e.clientX - $('line').getBoundingClientRect().left); if (y) { page.years.stop(); page.years.set(y); } };
busy('saveyears', () => picture(overTime, lineData([page.county.name, 'Average American']), { title: `Drive to a dialysis facility from ${full(page.county)}`, about: `${page.measure === 'miles' ? 'Miles by road' : 'Time by car'} to the closest dialysis facility that was open at the end of each year, averaged over the people, on today's streets.`, source: say.SOURCE }, `dialysis drive times ${full(page.county)}`));
busy('savesecond', () => caughtUp(() => page.tracts().length, () => picture(bands, bandData([page.county.name, 'the whole country']), { title: `How far the people of ${full(page.county)} live from a dialysis facility`, about: `Share of its people by their drive to the closest facility, at the end of ${page.year}.`, source: say.SOURCE }, `dialysis drive times people ${full(page.county)}`)));
busy('savenumbers', async () => { const c = page.county, { minutes, miles, at, facilities: own } = page.counts.layers, list = await ready; return handOver(fileName(`dialysis drive times ${full(c)}`, '.csv'), toCsv([['fips', 'county', 'year', 'minutes', 'miles', 'facilities_in_the_county', 'closest_facility', 'facility_ccn', 'facility_place'], ...page.yearList().map(y => { const p = list[at.at(c.k, y)]; return [c.fips, full(c), y, minutes.at(c.k, y) ?? '', miles.at(c.k, y) ?? '', own.at(c.k, y) ?? '', p?.name ?? '', p?.ccn ?? '', p ? town(p) : ''].map(String); })])); });

// ---- your own list ----
const rule = () => $('rule').value;
new ListTool({
  when: 'year', options: ['rule'], file: 'list-with-dialysis-drive-times.csv', example: 'id,tract,first_dialysis_year\n1,08123001410,2005\n2,08123001410,2019\n3,48201410200,1996\n4,40143007637,2018\n5,35031943500,2012\n6,46102940500,2020',
  need: 'Every row needs a Census code or a ZIP code: 11 digits for a tract, 12 for a block group, 5 for a county or a ZIP code.', columns: () => COLUMNS,
  run: async ({ rows, way, say: tell }) => addDrive({ rows, way, rule: rule(), book: page.book, places: await ready, counts: page.counts, store: page.store, old, tell }),
  head: () => ['Code', 'Year', 'Minutes', 'Miles', 'Closest facility', 'CCN', 'Place', 'Facilities of'], preview: r => [r.code, r.year, ...r.cells.slice(0, -1)],
  summary: good => { const n = good.filter(r => r.minutes > 30).length; return `${n ? n.toLocaleString('en-US') : 'None'} of them ${n === 1 ? 'is' : 'are'} more than 30 minutes away.`; }, methods: ({ way }) => say.methods({ way, rule: rule() }),
});
$('one').replaceChildren(...Array.from({ length: 41 }, (_, i) => Object.assign(document.createElement('option'), { value: 2026 - i, textContent: 2026 - i })));

takeAlong(page.store, './dictionary.js', import.meta.url);
// The names of the facilities come after the first answer, because the answer does not need them
let known; const ready = new Promise(done => { known = done; });
page.start().then(async () => { places = facilities(await page.store.json('facilities.gz')); known(places); told = null; page.show(page); page.drawMap(); page.draw(); }).catch(e => page.failed(e));
