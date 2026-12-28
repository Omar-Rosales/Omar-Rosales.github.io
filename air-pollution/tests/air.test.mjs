// Run with: node --test air-pollution/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { overTime } from '../../places/chart.js';
import { american, loadRegions, old } from '../../places/list.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { W } from '../../places/words.js';
import { byMonth } from '../figure.js';
import { addParticles, average, COLUMNS, fifth, rank, windowOf } from '../match.js';
import * as say from '../words.js';

const store = storeOf('air-pollution/data/'), book = await store.json('index.json'), counts = await store.pack('counties.gz');
const text = async name => readFile(new URL(name, import.meta.url), 'utf8'), n0 = v => v.toLocaleString('en-US');
// A pen that keeps what the charts draw
const pen = () => { const out = []; return { out, put: (t, x, y) => out.push(`<text x="${x}" y="${y}">${t}</text>`), box: () => {}, line: (a, b, c, d) => out.push(`<line ${a} ${b} ${c} ${d}/>`) }; }, measure = (t, size) => String(t).length * size * .55;

test('ranks and windows', () => {
  const steps = [0, 0, 1, 2, 4]; assert.equal(rank(0, steps), 12.5); assert.equal(rank(1, steps), 50); assert.equal(rank(3, steps), 87.5); assert.equal(rank(9, steps), 100); assert.deepEqual([0, 19.9, 20, 79, 80, 100].map(fifth), [1, 1, 2, 4, 5, 5]);
  assert.deepEqual(windowOf(2015, 'same'), [2015, 2015]); assert.deepEqual(windowOf(2015, '3'), [2012, 2014]); assert.equal(book.steps.length, book.last - book.first + 1);
  for (const s of book.steps) { assert.equal(s.length, 201); s.forEach((v, i) => assert.ok(v > 0 && (!i || v >= s[i - 1]))); }
  assert.deepEqual(COLUMNS.map(c => c[0]), ['pm25', 'pm25_rank', 'pm25_quintile', 'pm25_years', 'pm25_years_used', 'pm25_note']);
});

test('gives the same as the Python version for every kind of code', async () => {
  const cases = JSON.parse(await text('cases.json')); await loadRegions(); let filled = 0;
  for (const c of cases) {
    const kind = c.way === 'county' || c.way === 'zip' ? { level: 'five' } : { level: 'tract', long: 11, from: 'tract' }, rows = c.codes.map((t, i) => ({ ...american.code(t, kind, c.way), year: c.years[i] }));
    await addParticles({ rows, way: c.way, choice: c.before ? String(c.before) : 'same', book, counts, store, old });
    rows.forEach((r, i) => {
      const want = [...c.rows[i]], note = want.pop(), what = `${c.way} ${c.codes[i]} ${c.years[i]} before ${c.before}`; if (note) { assert.equal(W.notes[r.note], note, what); return; } filled++; const [pm, share, group, years, used] = want;
      assert.ok(Math.abs(r.pm - pm) < 1e-6, what); assert.ok(Math.abs(r.rank - share) < 1e-6, `${what}: ${r.rank} and ${share}`); assert.equal(fifth(r.rank), group, what); assert.equal(r.used, used, what); assert.equal(r.from === r.to ? String(r.from) : `${r.from}-${r.to}`, years, what);
      assert.equal(r.cells.length, COLUMNS.length, what); assert.deepEqual(r.cells.slice(2), [group, years, used, ''], what);
    });
  }
  assert.ok(filled > 400, String(filled));
});

test('the files fit together', async () => {
  assert.equal(counts.ids.length, 3143); assert.deepEqual([book.first, book.last, book.whole], [2000, 2024, 2024]); const l = counts.layers.pm, at = f => counts.find(f); assert.equal(l.first, 2000); assert.equal(l.count, 25);
  // Los Angeles has more particles than Denver, and Denver more than Hawaii. The north of Alaska lies outside of the record.
  for (const y of [2000, 2012, 2024]) { assert.ok(l.at(at('06037'), y) > l.at(at('08031'), y), y); assert.ok(l.at(at('08031'), y) > l.at(at('15001'), y), y); } assert.equal(l.at(at('02185'), 2020), null);
  // The people of Denver's census tracts give the number of the county, in each of the three censuses
  for (const census of [2000, 2010, 2020]) { const co = await store.pack(`tracts/${census}/08.gz`); for (const y of [2000, 2011, 2020, 2024]) { let sum = 0, people = 0; co.ids.forEach((id, i) => { const v = co.layers.pm.at(i, y); if (id.startsWith('08031') && v !== null) { sum += co.people[i] * v; people += co.people[i]; } }); assert.ok(Math.abs(sum / people - l.at(at('08031'), y)) < (census === 2020 ? .011 : .5), `${census} ${y}: ${sum / people} and ${l.at(at('08031'), y)}`); } }
  // The country: fewer particles than in 2000, and never a jump of more than a quarter from one year to the next
  const t = book.national.pm; assert.equal(t.length, 25); assert.ok(t.at(-1) < .7 * t[0]); t.forEach((v, i) => assert.ok(v > 5 && v < 15 && (!i || Math.abs(v / t[i - 1] - 1) < .25)));
  // The middle of the people of the country lies close to their average
  book.steps.forEach((s, i) => assert.ok(Math.abs(s[100] - t[i]) < 1.5, String(i)));
  const zips = await store.pack('zips.gz'); assert.ok(zips.ids.length > 33000); assert.ok(Math.abs(zips.layers.pm.at(zips.find('80045'), 2024) - l.at(at('08005'), 2024)) < 2);
  assert.equal(average(counts, at('08031'), [1990, 1999], book.steps, book.first), null); assert.equal(average(counts, at('08031'), [1998, 2002], book.steps, book.first).used, 3);
});

test('the months of the counties', { skip: !book.months }, async () => {
  const c = counts.layers.pm, state = new Map(), of = async f => { const st = f.slice(0, 2); if (!state.has(st)) state.set(st, await store.pack(`months/${st}.gz`)); return state.get(st); };
  assert.equal(book.national.months.length, 12 * 25); let places = 0; for (const st of new Set(counts.ids.map(f => f.slice(0, 2)))) { const m = await of(st + '000'); assert.equal(m.layers.months.count, 12 * 25, st); assert.deepEqual(m.ids, counts.ids.filter(f => f.startsWith(st)), st); places += m.ids.length; } assert.equal(places, counts.ids.length);
  // The average of a year is the average of its twelve months
  let worst = 0; for (const f of ['08031', '06037', '48201', '36061', '41035', '53033', '12086']) { const m = await of(f), l = m.layers.months; for (let y = 2000; y <= 2024; y++) { let sum = 0; for (let k = 0; k < 12; k++) sum += l.at(m.find(f), (y - 2000) * 12 + k); worst = Math.max(worst, Math.abs(sum / 12 - c.at(counts.find(f), y))); } }
  assert.ok(worst < .02, String(worst));
  // The country: the average of the twelve months of a year is close to the average of that year
  book.national.pm.forEach((v, i) => { const m = book.national.months.slice(i * 12, i * 12 + 12); assert.ok(Math.abs(m.reduce((a, x) => a + x, 0) / 12 - v) < .05, String(2000 + i)); });
  // September 2020: the smoke of the fires in Oregon
  const m = await of('41047'), l = m.layers.months, sept = l.at(m.find('41047'), 20 * 12 + 8); assert.ok(sept > 3 * l.at(m.find('41047'), 19 * 12 + 8), String(sept));
});

test('says it in plain words', () => {
  assert.equal(say.answer('Denver County', 2024, 7.54, 53.3), 'In 2024, the average person in Denver County breathed air with <b>7.5 micrograms</b> of fine particles per cubic meter. That was more than where 53% of Americans lived.');
  assert.equal(say.answer('Hawaii County', 2012, 3.2, .3), 'In 2012, the average person in Hawaii County breathed air with <b>3.2 micrograms</b> of fine particles per cubic meter. That was less than where more than 99% of Americans lived.');
  assert.match(say.answer('North Slope Borough', 2020, null, null), /does not reach/);
  const limits = { epa: [[1997, 15], [2012, 12], [2024, 9]], who: 5 };
  assert.equal(say.records({ year: 2000, value: 19.1 }, { year: 2002, value: 20.8 }, 12.2, limits), 'That is 1.7 times the average of the country, 12.2. It was above the limit of 9 that EPA set in 2024. Since 2000 it has risen by 9%.');
  assert.equal(say.records({ year: 2000, value: 8.4 }, { year: 2024, value: 7.5 }, 7.6, limits), 'The average of the country was about the same, 7.6. It was below the limit of 9 that EPA set in 2024, and above the 5 that the World Health Organization recommends. Since 2000 it has fallen by 11%.');
  assert.equal(say.records({ year: 2000, value: 3.6 }, { year: 2000, value: 3.6 }, 12.7, limits), 'The average of the country was 12.7. It was within the 5 that the World Health Organization recommends.');
  assert.equal(say.limitIn(limits.epa, 2011), 15); assert.equal(say.limitIn(limits.epa, 2012), 12); assert.equal(say.limitIn(limits.epa, 2026), 9);
  assert.match(say.monthText('Marion County', 2020, [5, 5, 5, 5, 5, 5, 5, 6, 40.26, 7, 6, 5], null), /September had the most particles in Marion County, 40\.3 micrograms, and January the fewest, 5\.0\.$/);
  for (const way of ['county', 'zip', '2010']) for (const choice of ['same', '1', '5']) assert.doesNotMatch(say.methods({ way, choice }, book), /—|undefined|;/);
  assert.match(say.methods({ way: '2010', choice: '5' }, book), /2010 census tract.*averaged over the 5 years before.*began before 2000/);
});

test('the charts', () => {
  const box = { x: 0, y: 0, width: 600, height: 280, size: 14 }, values = [2000, 2001, 2002].map((year, i) => ({ year, value: 8 + i }));
  const p = pen(), made = overTime(p, { values, other: values, year: 2002, text: v => String(v), color: '#000', marks: [{ value: 9, label: 'EPA, 9' }, { value: 5, label: 'WHO, 5' }, { value: 99, label: 'too high to show' }] }, box, measure);
  assert.ok(p.out.some(t => t.includes('EPA, 9')) && p.out.some(t => t.includes('WHO, 5')) && !p.out.some(t => t.includes('too high'))); assert.equal(made.find(made.middle(2001)), 2001);
  // Without marks, the chart is as wide as before
  const plain = overTime(pen(), { values, year: 2002, text: v => String(v), color: '#000' }, box, measure); assert.ok(plain.middle(2002) > made.middle(2002));
  const q = pen(), m = byMonth(q, { now: [5, 6, 7, null, 9, 30, 9, 8, 7, 6, 5, 4], others: [[4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]], country: [7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7], color: '#000', text: v => String(v) }, box, measure);
  assert.equal(m.find(m.middle(5)), 5); assert.ok(q.out.some(t => t.includes('>30<')) && q.out.filter(t => t.startsWith('<path')).length === 3); assert.ok(m.at(30) < m.at(5));
});

test('the page quotes the numbers of the checks', async () => {
  const page = await text('../index.qmd'), c = book.checks, m = c.monitors, s = c.states, years = m.years;
  for (const part of [`${n0(m.sites)} regulatory monitor sites`, `${n0(m.rows)} site-years from ${m.first} to ${m.last}`, `The correlation is ${m.r.toFixed(2)}`, `smaller than ${m.typical} micrograms`, `${m.within1}% are within 1 microgram and ${m.within2}% within 2`,
    `${n0(s.rows)} state-years`, `by ${s.typical} micrograms on average and by ${s.largest} at most`, `less than ${m.clean.below} micrograms, the estimates are ${m.clean.difference.toFixed(1)} higher`, `${m.dirty.from} or more, the estimates are ${(-m.dirty.difference).toFixed(1)} lower`,
    `average for ${s.before.state} is ${-s.before.percent}% lower`, `In ${m.first - 1} the estimates were ${(-years[m.first - 1][1]).toFixed(1)} microgram below the monitors`, `In ${m.last - 1} and ${m.last} the estimates are ${years[m.last - 1][1].toFixed(1)} and ${years[m.last][1].toFixed(1)} micrograms above the monitors`])
    assert.ok(page.includes(part), part);
  const { local, fires } = c.sites, f = v => v.toFixed(1), [fair, oak, kona] = ['Fairbanks, Alaska', 'Oakridge, Oregon', 'Kona coast of Hawaii'].map(k => local[k]), [willits, mammoth] = ['Willits, California', 'Mammoth Lakes, California'].map(k => fires[k]);
  for (const part of [`In its ${fair.years} years of complete records, the monitor in Fairbanks, Alaska, averaged ${f(fair.monitor)} micrograms where the estimates average ${f(fair.estimate)}`, `The monitor in Oakridge, Oregon, averaged ${f(oak.monitor)} over ${oak.years} years where the estimates average ${f(oak.estimate)}`,
    `a monitor on the Kona coast of Hawaii averaged ${f(kona.monitor)} over ${kona.years} years where the estimates average ${f(kona.estimate)}`, `In ${willits.year} the estimate for Willits, California, was ${f(willits.estimate)} micrograms where the monitor measured ${f(willits.monitor)}`, `for Mammoth Lakes it was ${f(mammoth.estimate)} where the monitor measured ${f(mammoth.monitor)}`])
    assert.ok(page.includes(part), part);
  // The estimates miss these places by a wide margin, in the direction that the page says
  for (const site of [fair, oak, kona]) assert.ok(site.monitor > 1.4 * site.estimate && site.years >= 10); assert.ok(willits.estimate > 2 * willits.monitor && mammoth.monitor > 1.5 * mammoth.estimate);
  // No later year is as far from the monitors as 1999, and no earlier year as far above them as the last two
  const gaps = Object.entries(years).filter(([y]) => +y >= m.first).map(([, v]) => v[1]); assert.ok(Math.max(...gaps.map(Math.abs)) * 1.9 < -years[m.first - 1][1]); assert.ok(Math.max(...gaps.slice(0, -2)) < Math.min(...gaps.slice(-2)));
  assert.ok(page.includes(`every year since ${book.first}`) && page.includes('1998 and 1999'));
});

// The job that builds the numbers ran once before the tool had its pages on the site. Since then this test always runs.
const onSite = (await text('../../_quarto.yml')).includes('"air-pollution/index.qmd"');
test('the project page and the list of checks quote what the numbers give', { skip: !onSite && 'the tool is not on the site yet' }, async () => {
  const project = await text('../../projects/air-pollution.qmd'), list = await text('../../checks.qmd'), c = book.checks, m = c.monitors, s = c.states, t = book.national.pm, at = y => t[y - book.first];
  // The people of every state and of the country, from the census tracts of 2020
  const states = new Map(); let above = [0, 0], all = [0, 0];
  for (const st of new Set(counts.ids.map(f => f.slice(0, 2)))) {
    const p = await store.pack(`tracts/2020/${st}.gz`), sum = [0, 0], people = [0, 0];
    p.ids.forEach((id, i) => [book.first, book.last].forEach((y, k) => { const v = p.layers.pm.at(i, y); if (v === null) return; sum[k] += v * p.people[i]; people[k] += p.people[i]; all[k] += p.people[i]; if (v > 9) above[k] += p.people[i]; }));
    states.set(st, (sum[1] / people[1]) / (sum[0] / people[0]) - 1);
  }
  const share = above.map((n, k) => Math.round(n / all[k] * 100)), rose = [...states].filter(([, change]) => change > 0).map(([st]) => st).sort(), least = [...states].sort((a, b) => a[1] - b[1])[0];
  assert.deepEqual(rose, ['16', '38']); assert.equal(least[0], '54');                                                  // Idaho and North Dakota rose, and West Virginia fell most
  for (const part of [`${at(book.first).toFixed(1)} micrograms of fine particles per cubic meter in ${book.first} and ${at(book.last).toFixed(1)} in ${book.last}, a decline of ${Math.round((1 - at(book.last) / at(book.first)) * 100)}%`,
    `In ${book.first}, ${share[0]}% of the population lived in a census tract above 9 micrograms`, `In ${book.last}, ${share[1]}% did`, `it fell most in West Virginia, by ${Math.round(-least[1] * 100)}%`,
    `the national average rose from ${at(2022).toFixed(1)} to ${at(2023).toFixed(1)}`, `Over ${n0(s.rows)} state-years, the two differ by ${s.typical} micrograms on average and by ${s.largest} at most`,
    `at ${n0(m.sites)} sites, in ${n0(m.rows)} site-years from ${m.first} to ${m.last}. The correlation is ${m.r.toFixed(2)}, and ${m.within1}% of the estimates are within 1 microgram`, `average for ${s.before.state} is ${-s.before.percent}% lower`])
    assert.ok(project.includes(part), part);
  for (const part of [`its average for ${s.before.state} is ${-s.before.percent}% lower than in the three years after it`, `In ${m.first - 1} the estimates were ${(-m.years[m.first - 1][1]).toFixed(1)} microgram below the monitors on average, almost twice the gap of any later year`,
    `Within 1 microgram of EPA's monitors in ${m.within1}% of ${n0(m.rows)} site-years`, `At ${n0(m.sites)} regulatory monitor sites`, `a correlation of ${m.r.toFixed(2)}`, `to ${s.typical} micrograms on average`]) assert.ok(list.includes(part), part);
  // 2023 had more smoke than any other year of the smoke day finder, which the project page says
  const smoke = JSON.parse(await readFile(new URL('../../smoke-days/data/index.json', import.meta.url), 'utf8')), days = smoke.national.medium; assert.equal(smoke.first + days.indexOf(Math.max(...days)), 2023);
});
