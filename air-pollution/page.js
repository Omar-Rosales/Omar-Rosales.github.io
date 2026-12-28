// The air pollution finder: what is special about it. The county, the maps, the years and the list work as in all tools about places.
import { overTime, tenths } from '../places/chart.js';
import { ListTool, old } from '../places/list.js';
import { CountyPage, fillTable, full, ramp, tractName } from '../places/page.js';
import { $, busy, caughtUp, chart, fileName, handOver, leave, picture, tip, toCsv } from '../places/ui.js';
import { takeAlong } from '../places/files.js';
import { byMonth } from './figure.js';
import { addParticles, COLUMNS, rank } from './match.js';
import * as say from './words.js';

// From clear air to haze. The same concentration has the same color in every year, up to TOP micrograms
const colors = ramp([[0, 14, 34, 54], [.2, 22, 74, 100], [.3, 34, 112, 124], [.4, 86, 146, 130], [.5, 160, 160, 106], [.6, 218, 156, 76], [.75, 248, 152, 88], [.9, 250, 192, 142], [1, 255, 238, 216]]), TOP = 20, LINE = '#b4542a';
const SCALE = { pm: [[0, '0'], [25, '5'], [50, '10'], [75, '15'], [100, '20 or more']], rank: [[0, 'Cleanest'], [50, 'Typical'], [100, 'Most polluted']] };
let line, months;
const steps = y => page.book.steps[y - page.book.first], toRank = (v, y = page.year) => v === null ? null : rank(v, steps(y)), ranks = () => page.measure === 'rank';
const ranked = (c = page.county) => page.values(c).map(q => ({ year: q.year, value: toRank(q.value, q.year) })), people = () => page.tracts().map(t => ({ ...t, rank: toRank(t.value) }));
const epa = () => page.book.limits.epa.at(-1), national = (y = page.year) => page.national('pm').find(q => q.year === y)?.value;

const page = new CountyPage({
  base: new URL('data/', import.meta.url), home: '08031', measure: 'pm', colors, measures: { pm: { paint: v => v / TOP, scale: SCALE.pm }, rank: { layer: 'pm', paint: v => toRank(v) / 100, scale: SCALE.rank } },
  show: p => {
    const c = p.county, y = p.year, now = p.value(), list = p.values(), first = list[0], layer = p.counts.layers.pm, [a, b] = [p.book.first, p.book.last];
    $('answer').innerHTML = say.answer(c.name, y, now, toRank(now)); $('records').textContent = first ? say.records(first, { year: y, value: now }, national(), p.book.limits) : '';
    const r = (v, year) => v === null ? '' : String(Math.round(rank(v, steps(year)))), m = v => v === null ? '' : say.micro(v); fillTable([a, b], [['Micrograms per cubic meter', m(layer.at(c.k, a)), m(layer.at(c.k, b))], ['Rank among Americans, 0 to 100', r(layer.at(c.k, a), a), r(layer.at(c.k, b), b)], ['Average of the country', m(national(a)), m(national(b))]]);
    $('limit').textContent = say.limit(p.measure); $('h-line').textContent = `${full(c)} over the years`; $('h-tenths').textContent = `How its neighborhoods compare, ${y}`; $('h-months').textContent = `${full(c)} month by month, ${y}`;
    $('linesay').textContent = ranks() ? 'Its rank, from 0 (cleanest) to 100 (most polluted). The thin line is the middle of the country.' : `Micrograms of fine particles per cubic meter where its average resident lives. The thin line is the average of the country, and the dashed lines are the limit that EPA set in ${epa()[0]} and the guideline of the World Health Organization.`;
  },
  heading: p => `${p.view === 'county' ? 'Census tracts' : 'Counties'}, ${p.year}`, mapText: p => say.mapText(p.county, p.year, people()), countryText: p => say.countryText(p.year, national()),
  tractText: (p, id, v) => say.tractText(tractName(id), v, toRank(v)), placeText: (p, c, v) => v === null ? 'No numbers' : `${say.micro(v)} micrograms<br>Rank ${Math.round(toRank(v))} out of 100`,
});

// ---- the charts ----
const lineData = names => {
  const pm = !ranks(), list = pm ? page.values() : ranked().filter(q => q.value !== null), marks = pm ? [{ value: epa()[1], label: `EPA, ${epa()[1]}` }, { value: page.book.limits.who, label: `WHO, ${page.book.limits.who}` }] : [];
  return { values: list.filter(q => q.value !== null), other: pm ? page.national('pm') : page.yearList().map(year => ({ year, value: 50 })), names, year: page.year, color: LINE, text: (v, axis) => pm && !axis ? say.micro(v) : String(Math.round(v)), least: pm ? 10 : 100, title: pm ? 'Micrograms per cubic meter' : 'Rank', marks, first: page.book.first, last: page.book.last };
};
page.charts.push(() => { const d = lineData(); if (!d.values.length) { $('line').innerHTML = ''; return; } line = chart('line', overTime, d, w => w < 460 ? 250 : 280, `Line chart of the fine particles in ${full(page.county)}: ${page.values().filter(q => q.value !== null).map(q => `${say.micro(q.value)} in ${q.year}`).join(', ')}.`); });
const tenthData = () => { const t = people().filter(x => x.rank !== null), all = t.reduce((a, x) => a + x.people, 0), shares = Array(10).fill(0); for (const x of t) shares[Math.min(9, Math.floor(x.rank / 10))] += x.people / all * 100; return { shares, colors: ['#2f7f93', '#4d94a0', '#79a9a4', '#a9bda0', '#d5c58c', '#e2ae6b', '#dd9150', '#cf733e', '#b85530', '#8f3a24'], ends: ['Cleanest tenth of the country', 'Most polluted tenth'] }; };
page.charts.push(() => { if (!page.tracts().length) return; const d = tenthData(), small = $('tenths').clientWidth < 460; chart('tenths', tenths, { ...d, ends: small ? ['Cleanest tenth', 'Most polluted tenth'] : d.ends }, w => w < 460 ? 220 : 240, `Bar chart of the people of ${full(page.county)} by the fine particles of their neighborhood, from the cleanest to the most polluted tenth of the country: ${d.shares.map(s => `${Math.round(s)}%`).join(', ')}.`); });
// The months come in one file for each state, which is asked for when a county of that state is first shown.
// monthPack() gives the file of the county's state, null while it is on its way, or false if it could not be read
const monthFiles = new Map(), monthPack = () => {
  const st = page.county.fips.slice(0, 2); if (!monthFiles.has(st)) { monthFiles.set(st, null); page.store.pack(`months/${st}.gz`).then(p => monthFiles.set(st, p)).catch(e => { console.error(e); monthFiles.set(st, false); }).then(() => page.draw()); }
  return monthFiles.get(st);
};
const monthsOf = (pack, k, y) => Array.from({ length: 12 }, (_, m) => pack.layers.months.at(k, (y - page.book.first) * 12 + m));
const monthData = names => { const c = page.county, pack = monthPack(), k = pack.find(c.fips), y = page.year, all = page.book.national.months; return { now: monthsOf(pack, k, y), others: page.yearList().filter(t => t !== y).map(t => monthsOf(pack, k, t)), country: all ? all.slice((y - page.book.first) * 12, (y - page.book.first) * 12 + 12) : null, color: LINE, text: (v, axis) => axis ? String(Math.round(v)) : say.micro(v), names }; };
page.charts.push(() => {
  if (!page.book.months) { $('monthbox').hidden = true; return; }
  const pack = monthPack(); $('monthbox').hidden = pack === false; if (!pack) return;
  const d = monthData(), known = d.now.filter(v => v !== null); if (!known.length) { months = null; $('months').innerHTML = ''; $('monthsay').textContent = ''; return; }
  $('monthsay').textContent = say.monthText(page.county.name, page.year, d.now, d.country);
  months = chart('months', byMonth, d, w => w < 460 ? 250 : 280, `Line chart of the fine particles in ${full(page.county)} in every month of ${page.year}: ${d.now.map((v, m) => v === null ? '' : `${say.MONTHS[m]} ${say.micro(v)}`).filter(Boolean).join(', ')}.`);
});
$('line').onpointermove = e => { const y = line?.find(e.clientX - $('line').getBoundingClientRect().left), v = y && page.value(y); if (y && v !== null && v !== undefined) tip($('linetip'), `<b>${y}</b><br>${say.micro(v)} micrograms<br>Rank ${Math.round(toRank(v, y))}`, line.middle(y), line.at(ranks() ? toRank(v, y) : v)); };
$('line').onpointerleave = leave($('linetip')); $('line').onclick = e => { const y = line?.find(e.clientX - $('line').getBoundingClientRect().left); if (y) { page.years.stop(); page.years.set(y); } };
$('months').onpointermove = e => { const pack = monthPack(); if (!months || !pack) return; const m = months.find(e.clientX - $('months').getBoundingClientRect().left), v = monthsOf(pack, pack.find(page.county.fips), page.year)[m]; if (v !== null) tip($('monthtip'), `<b>${say.MONTHS[m]} ${page.year}</b><br>${say.micro(v)} micrograms`, months.middle(m), months.at(v)); };
$('months').onpointerleave = leave($('monthtip'));
busy('saveyears', () => picture(overTime, lineData([page.county.name, 'Country']), { title: `Fine particles in the air of ${full(page.county)}`, about: ranks() ? 'Rank of the place where its average resident lives among all Americans, from 0 (cleanest) to 100 (most polluted).' : `PM2.5 where its average resident lives, in micrograms per cubic meter. Dashed lines mark the limit that EPA set in ${epa()[0]} and the guideline of the World Health Organization.`, source: say.SOURCE }, `fine particles ${full(page.county)}`));
busy('savesecond', () => caughtUp(() => page.tracts().length, () => picture(tenths, tenthData(), { title: `How the neighborhoods of ${full(page.county)} compare`, about: `Share of its people in each tenth of the country, from the cleanest air to the most polluted, ${page.year}. The dotted line is the country.`, source: say.SOURCE }, `fine particles neighborhoods ${full(page.county)}`)));
busy('savemonths', () => caughtUp(() => monthPack(), () => picture(byMonth, monthData([String(page.year), 'Country', 'Other years']), { title: `Fine particles in ${full(page.county)} month by month, ${page.year}`, about: 'PM2.5 where its average resident lives, in micrograms per cubic meter, as the average of each month.', source: say.SOURCE }, `fine particles by month ${full(page.county)} ${page.year}`)));
busy('savenumbers', () => { const c = page.county, l = page.counts.layers.pm; return handOver(fileName(`fine particles ${full(c)}`, '.csv'), toCsv([['fips', 'county', 'year', 'pm25', 'pm25_rank', 'pm25_country'], ...page.yearList().map(y => { const v = l.at(c.k, y); return [c.fips, full(c), y, v === null ? '' : v.toFixed(2), v === null ? '' : rank(v, steps(y)).toFixed(1), national(y).toFixed(2)].map(String); })])); });

// ---- your own list ----
const choice = () => $('window').value;
new ListTool({
  when: 'year', options: ['window'], file: 'list-with-pm25.csv', example: 'id,tract,diagnosis_year\n1,08031001701,2019\n2,08031004107,2016\n3,08031008386,2021\n4,08031015300,2018\n5,08059009851,2020\n6,08019014700,2017',
  need: 'Every row needs a Census code or a ZIP code: 11 digits for a tract, 12 for a block group, 5 for a county or a ZIP code.', columns: () => COLUMNS,
  run: ({ rows, way, say: tell }) => addParticles({ rows, way, choice: choice(), book: page.book, counts: page.counts, store: page.store, old, tell }),
  head: () => ['Code', 'Year', 'Micrograms', 'Rank', 'Fifth', 'Years'], preview: r => [r.code, r.year, ...r.cells.slice(0, -2)],
  summary: good => { const n = good.filter(r => r.cells[2] === 5).length; return `${n || 'None'} of them ${n === 1 ? 'is' : 'are'} in the most polluted fifth of the country.`; },
  remark: good => { const n = good.filter(r => r.used < (choice() === 'same' ? 1 : +choice())).length; return n ? `${n.toLocaleString('en-US')} ${n === 1 ? 'row has' : 'rows have'} fewer years than you asked for, because the record does not have them all. The column pm25_years_used says how many.` : ''; },
  methods: ({ way }) => say.methods({ way, choice: choice() }, page.book),
});

takeAlong(page.store, './dictionary.js', import.meta.url);
page.start().then(() => { const b = page.book; $('one').replaceChildren(...Array.from({ length: b.last - b.first + 1 }, (_, i) => Object.assign(document.createElement('option'), { value: b.last - i, textContent: b.last - i }))); }).catch(e => page.failed(e));
