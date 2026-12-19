// The light at night finder: what is special about it. The county, the maps, the years and the list work as in all tools about places.
import { overTime, tenths } from '../places/chart.js';
import { ListTool, old } from '../places/list.js';
import { CountyPage, fillTable, full, ramp, tractName } from '../places/page.js';
import { $, busy, chart, fileName, handOver, leave, picture, tip, toCsv } from '../places/ui.js';
import { showDictionary } from '../assets/download.js';
import { addLight, COLUMNS, rank } from './match.js';
import * as say from './words.js';

const colors = ramp([[0, 40, 34, 92], [.3, 82, 58, 116], [.55, 158, 88, 88], [.75, 226, 148, 62], [.9, 255, 206, 98], [1, 255, 246, 200]]), SCALE = [[0, 'Darkest'], [50, 'Typical'], [100, 'Brightest']];
let line;
const steps = y => page.book.steps[y - page.book.measured[0]], toRank = (v, y = page.year) => v === null ? null : page.measure === 'light' ? rank(v, steps(y)) : v;
const ranked = (c = page.county) => page.values(c).map(q => ({ year: q.year, value: toRank(q.value, q.year) })), people = () => page.tracts().map(t => ({ ...t, rank: toRank(t.value) }));

const page = new CountyPage({
  base: new URL('data/', import.meta.url), home: '08031', measure: 'light', colors, measures: { light: { paint: v => toRank(v) / 100, scale: SCALE }, long: { paint: v => v / 100, scale: SCALE } },
  show: p => {
    const c = p.county, m = p.measure, y = p.year, now = p.value(), list = p.values(), first = list[0], layer = p.counts.layers.light;
    $('answer').innerHTML = say.answer(c.name, m, y, now, toRank(now), y === p.yearList().at(-1)); $('records').textContent = say.records(m, { ...first, rank: toRank(first.value, first.year) }, { year: y, value: now }, p.national('light').find(q => q.year === y)?.value);
    const [a, b] = p.book.measured, r = v => v === null ? '' : String(Math.round(v)); fillTable([a, b], [['Nanowatts', say.watts(layer.at(c.k, a)), say.watts(layer.at(c.k, b))], ['Rank among Americans, 0 to 100', r(rank(layer.at(c.k, a), steps(a))), r(rank(layer.at(c.k, b), steps(b)))], ['Rank in the long record', r(p.counts.layers.long.at(c.k, a)), r(p.counts.layers.long.at(c.k, b))]]);
    $('limit').textContent = say.limit(m); $('h-line').textContent = `${full(c)} over the years`; $('linesay').textContent = m === 'light' ? 'Nanowatts of light where its average resident lives. The thin line is the average of the country.' : 'Its rank, from 0 (darkest) to 100 (brightest). The thin line is the middle of the country.'; $('h-tenths').textContent = `How bright its neighborhoods are, ${y}`;
  },
  heading: p => `${p.view === 'county' ? 'Census tracts' : 'Counties'}, ${p.year}`, mapText: p => say.mapText(p.county, p.year, people()), countryText: p => say.countryText(p.year, p.measure, p.national('light').find(q => q.year === p.year)?.value),
  tractText: (p, id, v) => say.tractText(tractName(id), p.measure, v, toRank(v)), placeText: (p, c, v) => v === null ? 'No numbers' : `${p.measure === 'light' ? `${say.watts(v)} nanowatts<br>` : ''}Rank ${Math.round(toRank(v))} out of 100`,
});

// ---- the charts ----
const lineData = names => { const light = page.measure === 'light', list = page.values(); return { values: list, other: light ? page.national() : page.yearList().map(year => ({ year, value: 50 })), names, year: page.year, color: '#c2701c', text: (v, axis) => light && !axis ? say.watts(v) : String(Math.round(v)), least: light ? 5 : 100, title: light ? 'Nanowatts' : 'Rank' }; };
page.charts.push(() => { line = chart('line', overTime, lineData(), w => w < 460 ? 250 : 280, `Line chart of the light at night in ${full(page.county)}: ${page.values().map(q => `${Math.round(q.value)} in ${q.year}`).join(', ')}.`); });
const tenthData = () => { const t = people().filter(x => x.rank !== null), all = t.reduce((a, x) => a + x.people, 0), shares = Array(10).fill(0); for (const x of t) shares[Math.min(9, Math.floor(x.rank / 10))] += x.people / all * 100; return { shares, colors: Array.from({ length: 10 }, (_, i) => ['#4b3f86', '#5d4a8c', '#7a538c', '#965a80', '#b0636e', '#c5705a', '#d98548', '#e69f3e', '#f0b93f', '#f6d259'][i]), ends: ['Darkest tenth of the country', 'Brightest tenth'] }; };
page.charts.push(() => { if (!page.tracts().length) return; const d = tenthData(), small = $('tenths').clientWidth < 460; chart('tenths', tenths, { ...d, ends: small ? ['Darkest tenth', 'Brightest tenth'] : d.ends }, w => w < 460 ? 220 : 240, `Bar chart of the people of ${full(page.county)} by the light of their neighborhood, from the darkest to the brightest tenth of the country: ${d.shares.map(s => `${Math.round(s)}%`).join(', ')}.`); });
$('line').onpointermove = e => { const y = line?.find(e.clientX - $('line').getBoundingClientRect().left), v = y && page.value(y); if (y && v !== null) tip($('linetip'), `<b>${y}</b><br>${page.measure === 'light' ? `${say.watts(v)} nanowatts<br>` : ''}Rank ${Math.round(toRank(v, y))}`, line.middle(y), line.at(v)); };
$('line').onpointerleave = leave($('linetip')); $('line').onclick = e => { const y = line?.find(e.clientX - $('line').getBoundingClientRect().left); if (y) { page.years.stop(); page.years.set(y); } };
busy('saveyears', () => picture(overTime, lineData([page.county.name, 'Country']), { title: `Light at night in ${full(page.county)}`, about: page.measure === 'light' ? 'Nanowatts per square centimeter and steradian where the average resident lives, as satellites see it.' : 'Rank of the place where its average resident lives among all Americans, from 0 (darkest) to 100 (brightest).', source: say.SOURCE }, `light at night ${full(page.county)}`));
busy('savesecond', () => picture(tenths, tenthData(), { title: `How bright the neighborhoods of ${full(page.county)} are`, about: `Share of its people in each tenth of the country, from the darkest to the brightest, ${page.year}. The dotted line is the country.`, source: say.SOURCE }, `light at night neighborhoods ${full(page.county)}`));
busy('savenumbers', () => { const c = page.county, { light, long } = page.counts.layers; return handOver(fileName(`light at night ${full(c)}`, '.csv'), toCsv([['fips', 'county', 'year', 'light', 'light_rank', 'long_rank'], ...Array.from({ length: long.count }, (_, i) => long.first + i).map(y => { const v = light.at(c.k, y); return [c.fips, full(c), y, v ?? '', v === null ? '' : rank(v, steps(y)).toFixed(1), long.at(c.k, y) ?? ''].map(String); })])); });

// ---- your own list ----
const record = () => $('record').value, choice = () => $('window').value;
new ListTool({
  when: 'year', options: ['record', 'window'], file: 'list-with-light.csv', example: 'id,tract,diagnosis_year\n1,08031001701,2019\n2,08031004107,2016\n3,08031008386,2021\n4,08031015300,2018\n5,08059009851,2020\n6,08019014700,2017',
  need: 'Every row needs a Census code or a ZIP code: 11 digits for a tract, 12 for a block group, 5 for a county or a ZIP code.', columns: () => COLUMNS[record()],
  run: ({ rows, way, say: tell }) => addLight({ rows, way, choice: choice(), record: record(), book: page.book, counts: page.counts, store: page.store, old, tell }),
  head: () => ['Code', 'Year', ...(record() === 'light' ? ['Nanowatts'] : []), 'Rank', 'Fifth', 'Years'], preview: r => [r.code, r.year, ...r.cells.slice(0, -2)],
  summary: good => { const n = good.filter(r => r.cells[record() === 'light' ? 2 : 1] === 5).length; return `${n || 'None'} of them ${n === 1 ? 'is' : 'are'} in the brightest fifth of the country.`; },
  remark: good => { const n = good.filter(r => r.used < (choice() === 'same' ? 1 : +choice())).length; return n ? `${n.toLocaleString('en-US')} ${n === 1 ? 'row has' : 'rows have'} fewer years than you asked for, because the record does not have them all. The column light_years_used says how many.` : ''; },
  methods: ({ way }) => say.methods({ way, choice: choice(), record: record() }),
});
$('one').replaceChildren(...Array.from({ length: 34 }, (_, i) => Object.assign(document.createElement('option'), { value: 2025 - i, textContent: 2025 - i })));

// ---- files to take along ----
page.store.json('downloads.json').then(sizes => { for (const a of document.querySelectorAll('#files a')) { const b = sizes[a.dataset.file]; if (b) a.nextElementSibling.textContent = b < 1e6 ? `${Math.round(b / 1e3)} KB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`; } }).catch(() => {});
$('dictionary').closest('details').addEventListener('toggle', () => showDictionary($('dictionary'), [
  { column: 'fips, tract or zip', meaning: 'The code of the county, the census tract or the ZIP code area.', unit: 'text', example: '08031' }, { column: 'state, county', meaning: 'The state in two letters and the name of the county.', unit: 'text', example: 'CO, Denver County' }, { column: 'year', meaning: 'The year.', unit: 'year', values: '1992 to 2025', example: '2020' }, { column: 'people', meaning: 'People who lived there in the census that the codes are from.', unit: 'people', example: '715522' },
  { column: 'light', meaning: 'Light at night where the average resident lives, from the measured record.', unit: 'nanowatts per square centimeter and steradian', values: '0 or more, for 2012 to 2024', example: '50.9' }, { column: 'light_rank', meaning: 'Share of all people in the country who lived in a darker census tract in that year.', unit: 'percent', values: '0 to 100', example: '89.5' }, { column: 'light_quintile', meaning: 'That rank in fifths.', unit: 'fifth of the people of the country', values: '1 (darkest) to 5 (brightest)', example: '5' },
  { column: 'long_rank', meaning: 'The same rank from the long record, which is coarser.', unit: 'percent', values: '0 to 100, for 1992 to 2025 without 2009', example: '91.5' }, { column: 'long_quintile', meaning: 'That rank in fifths.', unit: 'fifth of the people of the country', values: '1 (darkest) to 5 (brightest)', example: '5' },
]), { once: true });
page.start().catch(e => page.failed(e));
