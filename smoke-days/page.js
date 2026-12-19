// The smoke day finder: what is special about it. The county, the maps, the years and the list work as in all tools about places.
import { overTime } from '../places/chart.js';
import { ListTool, toTracts } from '../places/list.js';
import { CountyPage, fillTable, full, ramp, tractName } from '../places/page.js';
import { $, busy, chart, fileName, handOver, leave, picture, tip, toCsv } from '../places/ui.js';
import { showDictionary } from '../assets/download.js';
import { calendar, calendarWithLegend, NAMES } from './figure.js';
import { cells, COLUMNS, count, firstOf, yearOfDay, yearsOf } from './match.js';
import * as say from './words.js';

const { MEASURES } = say, colors = ramp([[0, 56, 52, 108], [.2, 98, 86, 132], [.45, 158, 118, 126], [.7, 222, 156, 104], [1, 255, 226, 170]]);
const measures = Object.fromEntries(Object.entries(MEASURES).map(([k, m]) => [k, { paint: v => v / m.top, scale: Array.from({ length: m.top / m.step + 1 }, (_, i) => [i * m.step / m.top * 100, i * m.step === m.top ? `${m.top} or more` : `${i * m.step}${i ? '' : ' days'}`]) }]));
const mean = v => v.reduce((a, b) => a + b, 0) / v.length, tenth = v => v.toFixed(1);
let bars, days = null, sheet, heat = null, hot = null;

const page = new CountyPage({
  base: new URL('data/', import.meta.url), home: '06067', opens: 2020, measures, measure: 'medium', colors,
  show: (p, moving) => {
    const c = p.county, m = p.measure, b = p.book, open = y => y > b.whole ? b.through : null, done = p.values().filter(q => q.year <= b.whole), now = p.value();
    $('answer').innerHTML = say.answer(c.name, m, p.year, now, open(p.year)); $('records').textContent = say.records(m, done, now, p.year, p.national().find(q => q.year === p.year).value);
    const spans = [[b.first, b.first + 4], [b.whole - 4, b.whole]], of = layer => spans.map(([a, z]) => tenth(mean(p.values(c, layer).filter(q => q.year >= a && q.year <= z).map(q => q.value))));
    fillTable(spans.map(s => s.join(' to ')), [['Days of medium or heavy smoke a year', ...of('medium')], ['Days of heavy smoke', ...of('heavy')], ['Days of any smoke, light included', ...of('any')]]);
    $('limit').textContent = say.limit(m); $('h-years').textContent = `${MEASURES[m].name} over ${full(c)}`; $('h-days').textContent = `${p.year}, day by day`; if (!moving) loadDays();
  },
  heading: p => `${MEASURES[p.measure].name}, ${p.year}`, mapText: p => say.mapText(p.county, p.measure, p.year, p.tracts()), countryText: p => say.countryText(p.measure, p.year, p.national().find(q => q.year === p.year).value, p.year > p.book.whole ? p.book.through : null),
  tractText: (p, id, v) => say.tractText(tractName(id), v, p.measure), placeText: (p, c, v) => v === null ? 'No numbers' : `${say.count(v, 'day')} of ${MEASURES[p.measure].short}`.replace(/^./, l => l.toUpperCase()),
});

// ---- the charts ----
const yearly = names => ({ values: page.values(), other: page.national(), names, year: page.year, bars: true, color: '#d98a3d', strong: '#7a2f0d', text: (v, axis) => axis ? String(v) : String(Math.round(v)), least: 4, title: 'Days' });
page.charts.push(() => { bars = chart('years-chart', overTime, yearly(), w => w < 460 ? 260 : 290, `Bar chart of the days of ${MEASURES[page.measure].short} over ${full(page.county)}: ${page.values().map(q => `${q.value} in ${q.year}`).join(', ')}.`); });
async function loadDays() {
  const c = page.county, year = page.year; let all; try { all = await page.store.bytes(`days/counties/${year}.gz`); } catch (error) { console.error(error); return; }
  if (heat) await loadHeat(c, year); if (c !== page.county || year !== page.year) return;
  const n = all.length / page.counts.ids.length; days = { c, year, codes: all.subarray(c.k * n, c.k * n + n) }; $('daysay').textContent = say.yearText(c.name, year, days.codes, hot, year > page.book.whole); drawDays();
}
const yearData = () => ({ ...days, hot });
function drawDays() { if (!days || days.c !== page.county) return; sheet = chart('days', calendar, yearData(), w => w < 460 ? 300 : 340, `Calendar of the smoke over ${full(page.county)} in ${page.year}. ${$('daysay').textContent}`); }
page.charts.push(drawDays);
// The hot days come from the heat wave finder
async function loadHeat(c, year) {
  hot = null; const i = heat.book.counties.findIndex(h => h.fips === c.fips); $('hotsay').textContent = i < 0 ? 'The heat numbers cover the lower 48 states only.' : 'A dot marks a hot day for this county, which is one of the hottest 5% of its summer days (May to September).'; if (i < 0) return;
  const { firstDay, HOT, summerStart } = heat, d = await heat.store.days(heat.book.counties[i], year), from = summerStart(year) - firstDay(year), out = Array(366).fill(false); d.flags.forEach((f, k) => { if (f & HOT[5]) out[from + k] = true; }); hot = out;
}
$('hot').onclick = async e => {
  const b = e.currentTarget; if (heat) { heat = null; hot = null; b.setAttribute('aria-pressed', 'false'); $('hotsay').textContent = ''; return loadDays(); }
  b.disabled = true; try { const [{ Store }, rules] = await Promise.all([import('../heat-waves/data.js'), import('../heat-waves/exposure.js')]), store = new Store(new URL('../heat-waves/data/', import.meta.url)); heat = { store, book: await store.index(), ...rules }; b.setAttribute('aria-pressed', 'true'); await loadDays(); }
  catch (error) { console.error(error); heat = null; $('hotsay').textContent = 'The heat numbers did not load. Try again.'; } b.disabled = false;
};
$('years-chart').onpointermove = e => { const y = bars?.find(e.clientX - $('years-chart').getBoundingClientRect().left), v = y && page.value(y); if (y) tip($('yeartip'), `<b>${y}${y > page.book.whole ? ' so far' : ''}</b><br>${say.count(v, 'day')} of ${MEASURES[page.measure].short}`, bars.middle(y), bars.at(v)); };
$('years-chart').onpointerleave = leave($('yeartip')); $('years-chart').onclick = e => { const y = bars?.find(e.clientX - $('years-chart').getBoundingClientRect().left); if (y) { page.years.stop(); page.years.set(y); } };
$('days').onpointermove = e => { const box = $('days').getBoundingClientRect(), d = sheet?.find(e.clientX - box.left, e.clientY - box.top); if (!d) return tip($('daytip'), ''); const c = days.codes[d.i]; tip($('daytip'), `<b>${say.dayText(days.year, d.i)}</b><br>${c === undefined ? 'Not there yet' : c > 3 ? 'No file from NOAA' : c ? `${NAMES[c]} smoke` : NAMES[0]}${hot?.[d.i] ? '<br>A hot day' : ''}`, d.x, d.y); };
$('days').onpointerleave = leave($('daytip'));

busy('saveyears', () => picture(overTime, yearly([page.county.name, 'Average American']), { title: `Wildfire smoke over ${full(page.county)}`, about: `Days a year with ${MEASURES[page.measure].short} overhead, as seen from satellites.${page.yearList().at(-1) > page.book.whole ? ` ${page.yearList().at(-1)} is counted through ${say.through(page.book.through)}.` : ''}`, source: say.SOURCE }, `smoke days ${full(page.county)}`));
busy('savedays', () => picture(calendarWithLegend, yearData(), { title: `Wildfire smoke over ${full(page.county)} in ${page.year}`, about: 'The densest smoke overhead that at least half of its people were under, day by day.', source: say.SOURCE }, `smoke ${full(page.county)} ${page.year}`));
busy('savenumbers', () => handOver(fileName(`smoke days ${full(page.county)}`, '.csv'), toCsv([['fips', 'county', 'year', 'smoke_days', 'heavy_smoke_days', 'any_smoke_days'], ...page.yearList().map(y => [page.county.fips, full(page.county), y, ...['medium', 'heavy', 'any'].map(l => page.value(y, page.county, l))].map(String))])));

// ---- your own list ----
const windowOf = () => $('window').value.split(',').map(Number);
const list = new ListTool({
  when: 'date', options: ['window'], file: 'list-with-smoke.csv', example: 'id,tract,admission_date\n1,06067001101,2020-09-12\n2,06067004004,2018-11-15\n3,06067007019,2021-08-24\n4,06067009318,2020-08-22\n5,06067005402,2019-07-04\n6,06067008702,2020-10-02',
  need: 'Every row needs a Census code or a ZIP code: 11 digits for a tract, 12 for a block group, 5 for a county or a ZIP code.', columns: () => COLUMNS,
  async run({ rows, way, say: tell }) {
    const span = windowOf(), { store, book, counts } = page, first = firstOf(book.first), last = Date.parse(book.through) / 864e5, tracts = way === 'county' ? null : await toTracts(rows, way), files = new Map(); let done = 0;
    const need = rows.map((r, i) => {
      if (r.note) return null; const id = tracts ? tracts[i] : r.code; if (!id) { r.note = 'code'; return null; } if (r.day - span[1] < first || r.day > last) { r.note = 'range'; return null; }
      const place = tracts ? id.slice(0, 2) : 'counties'; for (const y of yearsOf(r.day, span)) files.set(`${place}/${y}`, null); if (tracts) files.set(`${place}/ids`, null); return { id, place };
    });
    const jobs = [...files.keys()], work = async () => { for (let k; (k = jobs.pop());) { const [place, y] = k.split('/'); files.set(k, y === 'ids' ? await store.pack(`tracts/2020/${place}.gz`) : await store.bytes(`days/${k}.gz`)); tell(`Reading file ${++done} of ${files.size}`); } }; await Promise.all(Array.from({ length: 6 }, work));
    rows.forEach((r, i) => {
      const n = need[i]; if (!n) return; const ids = n.place === 'counties' ? counts : files.get(`${n.place}/ids`), k = ids.find(n.id); if (k < 0) { r.note = 'code'; return; }
      const level = d => { const y = yearOfDay(d), b = files.get(`${n.place}/${y}`); if (!b) return undefined; const size = b.length / ids.ids.length, at = d - firstOf(y); return at < size ? b[k * size + at] : undefined; };
      Object.assign(r, count(r.day, span, level)); r.cells = cells(r);
    });
  },
  head: () => ['Code', 'Smoke that day', 'Smoke days', 'Heavy days', 'Any smoke', 'From', 'To'], preview: r => [r.code, r.now === null ? '' : NAMES[r.now].replace('No smoke', 'None'), r.medium, r.heavy, r.any, ...cells(r).slice(4, 6)],
  summary: good => `${good.filter(r => r.medium).length.toLocaleString('en-US')} of them had medium or heavy smoke ${say.WINDOWS[$('window').value]}.`, methods: ({ way }) => say.methods({ way, window: $('window').value, through: page.book.through }),
});
void list;

// ---- files to take along ----
const FILES = 'https://github.com/Omar-Rosales/omar-rosales.github.io/releases/download/smoke/';
for (const a of document.querySelectorAll('#files a')) a.href = `${FILES}${a.dataset.file}.zip`;
page.store.json('downloads.json').then(sizes => { for (const a of document.querySelectorAll('#files a')) { const b = sizes[a.dataset.file]; if (b) a.nextElementSibling.textContent = b < 1e6 ? `${Math.round(b / 1e3)} KB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`; } }).catch(() => {});
$('dictionary').closest('details').addEventListener('toggle', () => showDictionary($('dictionary'), COLUMNS.slice(0, 0).concat([
  { column: 'fips or tract', meaning: 'The Census code of the county or the census tract, from the 2020 census.', unit: 'text', example: '06067' }, { column: 'state, county', meaning: 'The state in two letters and the name of the county.', unit: 'text', example: 'CA, Sacramento County' }, { column: 'year', meaning: 'The year. The newest one may not be over.', unit: 'year', values: '2011 or later', example: '2020' },
  { column: 'smoke_days', meaning: 'Days with medium or heavy smoke overhead.', unit: 'days', values: '0 to 366', example: '56' }, { column: 'heavy_smoke_days', meaning: 'Days with heavy smoke overhead. They are part of smoke_days.', unit: 'days', values: '0 to 366', example: '35' }, { column: 'any_smoke_days', meaning: 'Days with smoke of any density, light smoke included.', unit: 'days', values: '0 to 366', example: '84' },
  { column: 'date', meaning: 'The day, in the daily file.', unit: 'date, as year-month-day', example: '2020-09-10' }, { column: 'smoke', meaning: 'The densest smoke of that day, in the daily file.', unit: 'class', values: '1 = light, 2 = medium, 3 = heavy', example: '3' },
])), { once: true });
page.start().catch(e => page.failed(e));
