// Run with: node --test cold-waves/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { finder, readDate } from '../../heat-waves/list.js';
import { get } from '../../places/tests/disk.mjs';
import { addCold, cells, COLUMNS, NO_WINTER, periods, wintersOf } from '../add.js';
import { fileOf, Store, unpack, valueOf } from '../data.js';
import { COLD, exposure, FROST, ICE, isWinter, NIGHT, waves, winterEnd, winterLength, winterName, winterOf, winterStart, ZERO } from '../exposure.js';
import { DICTIONARY, everyCounty } from '../table.js';
import * as words from '../words.js';

// The page keeps the two years of a winter on one line with a mark that cannot be seen. The tests read the sentences without it.
const plain = v => typeof v === 'string' ? v.replaceAll('\u2060', '') : v, say = Object.fromEntries(Object.entries(words).map(([k, v]) => [k, typeof v === 'function' ? (...a) => plain(v(...a)) : v]));

const store = new Store(new URL('../data/', import.meta.url), get), book = await store.index();
const text = name => readFile(new URL(name, import.meta.url), 'utf8'), day = t => readDate(t);
const loader = (s, w) => store.daysFile(s, w).then(read => i => read(i - book.states[s].first));
const county = fips => book.counties.find(c => c.fips === fips);

test('knows what a winter is', () => {
  assert.equal(winterName(2026), '2025-26'); assert.equal(winterName(2000), '1999-00'); assert.equal(winterLength(2024), 152); assert.equal(winterLength(2026), 151); assert.equal(winterLength(2000), 152); assert.equal(winterLength(1900), 151);
  assert.equal(winterOf(day('2025-11-01')), 2026); assert.equal(winterOf(day('2025-10-31')), 2025); assert.equal(winterOf(day('2026-03-31')), 2026); assert.equal(winterOf(day('2026-07-04')), 2026); assert.equal(winterOf(day('2026-12-31')), 2027);
  assert.equal(winterStart(2026), day('2025-11-01')); assert.equal(winterEnd(2026), day('2026-03-31')); assert.ok(isWinter(day('2026-03-31'))); assert.ok(isWinter(day('2025-11-01'))); assert.ok(!isWinter(day('2026-04-01'))); assert.ok(!isWinter(day('2025-10-31')));
  assert.deepEqual(wintersOf(day('2024-12-01'), day('2026-01-15')), [2025, 2026]); assert.deepEqual(wintersOf(day('2025-06-01'), day('2025-08-31')), []); assert.deepEqual(wintersOf(day('2025-03-31'), day('2025-11-01')), [2025, 2026]); assert.deepEqual(wintersOf(day('2025-04-01'), day('2025-11-01')), [2026]);
  assert.deepEqual(waves([1, 1, 0, 1, 0, 1, 1, 1], 1), [[0, 1], [5, 7]]); assert.deepEqual(waves([1, 1, 0, 1, 0, 1, 1, 1], 1, 3), [[5, 7]]); assert.deepEqual(waves([2, 2, 3], 1), []); assert.deepEqual(waves([], 1), []);
  assert.equal(fileOf('days', 5, 2), 'days-5-2'); assert.equal(fileOf('waves', 10, 3), 'waves-10-3'); assert.equal(fileOf('cold', 10, 3), 'cold-10'); assert.equal(fileOf('longest', 5, 3), 'longest-5'); assert.equal(fileOf('frost', 10, 3), 'frost'); assert.equal(fileOf('lowest', 5, 2), 'lowest');
  assert.equal(valueOf('lowest', -123), -12.3); assert.equal(valueOf('mean', 305), 30.5); assert.equal(valueOf('days', 7), 7);
});

test('reads the days of a state back as they were written', () => {
  // Three counties and four days, packed by hand in the way of finish.py: the second county follows the first, and the third follows the second
  const floor = -90, low = [[-20, -15, 0, 10], [-18, -15, 2, 9], [30, 31, 29, 40]], high = [[-5, 0, 12, 30], [-4, 1, 15, 28], [45, 50, 33, 60]], marks = [[1 | 4 | 16 | 32 | 64, 1 | 16 | 32 | 64, 16 | 32 | 64, 16 | 32], [5, 1, 0, 0], [0, 0, 0, 0]];
  const chain = { order: [1, 0, 2], parent: [1, -1, 0] }, plane = v => chain.order.flatMap(c => v[c].map((x, i) => ((x - floor) - (chain.parent[c] >= 0 ? v[chain.parent[c]][i] - floor : i ? v[c][i - 1] - floor : 0)) & 255));
  const bytes = Uint8Array.from([...plane(low), ...plane(high), ...marks.flat()]), read = unpack(bytes, chain, floor);
  for (let k = 0; k < 3; k++) { const d = read(k); assert.deepEqual([...d.low], low[k]); assert.deepEqual([...d.high], high[k]); assert.deepEqual([...d.flags], marks[k]); }
  assert.throws(() => unpack(bytes.subarray(1), chain, floor), /size/);
  // The whole winter of the first county
  const d = read(0), e = exposure(w => w === 2026 ? d : null, winterStart(2026), winterEnd(2026));
  assert.deepEqual([e.days, e.winterDays, e.known, e.coldDays, e.coldNights, e.waves, e.waveDays, e.longest, e.frost, e.ice, e.zero, e.lowest], [151, 151, 4, 2, 1, 1, 2, 2, 4, 4, 3, -20]); assert.equal(e.mean, (-12.5 - 7.5 + 6 + 20) / 4); assert.equal(e.meanLow, -6.25);
  // Only the second day: the cold wave counts, with the one day of it that lies in the period
  const one = exposure(w => w === 2026 ? d : null, winterStart(2026) + 1, winterStart(2026) + 1); assert.deepEqual([one.days, one.coldDays, one.waves, one.waveDays, one.longest, one.lowest], [1, 1, 1, 1, 1, -15]);
  assert.deepEqual(exposure(w => w === 2026 ? d : null, winterStart(2026), winterEnd(2026), { shortest: 3 }).waves, 0);
  // A summer has no days that count
  const none = exposure(() => { throw new Error('no file is needed'); }, day('2025-06-01'), day('2025-08-31')); assert.deepEqual([none.days, none.winterDays, none.known, none.coldDays], [92, 0, 0, 0]); assert.ok(Number.isNaN(none.mean));
});

test('the files agree with each other', async () => {
  const n = book.counties.length; assert.equal(n, 3108); assert.equal(book.first, 1952); assert.ok(book.closed >= 2026); assert.equal(book.winters, book.last - book.first + 1); assert.deepEqual(book.baseline, [1991, 2020]); assert.equal(book.baseline_days, 4538);
  assert.equal(book.measures.length, 19); assert.equal(Object.values(book.states).reduce((a, s) => a + s.order.length, 0), n);
  for (const c of book.counties) { assert.ok(c.cold[5] <= c.cold[10] && c.night[5] <= c.night[10] && c.night[5] < c.cold[5], c.fips); assert.ok(c.cold[5] > -40 && c.cold[10] < 75, c.fips); }
  // Every measure has every county and winter, and the counts fit into a winter
  const all = {}; for (const m of book.measures) { all[m] = await store.winters(m); assert.equal(all[m].length, n * book.winters, m); }
  const have = book.closed - book.first + 1;
  for (let i = 0; i < n; i++) for (let y = 0; y < have; y++) {
    const at = i * book.winters + y, of = m => all[m][at], long = winterLength(book.first + y);
    for (const l of [5, 10]) { assert.ok(of(`days-${l}-3`) <= of(`days-${l}-2`) && of(`days-${l}-2`) <= of(`cold-${l}`) && of(`cold-${l}`) <= long); assert.ok(of(`waves-${l}-3`) <= of(`waves-${l}-2`) && of(`longest-${l}`) <= of(`days-${l}-2`)); assert.ok((of(`days-${l}-2`) === 0) === (of(`waves-${l}-2`) === 0)); }
    assert.ok(of('cold-5') <= of('cold-10') && of('night-5') <= of('night-10') && of('zero') <= of('frost') && of('ice') <= of('frost') && of('frost') <= long); assert.ok(of('lowest') <= of('mean'));
  }
  // From 1991 to 2020 a county has cold days on about 5% and 10% of its winter days, because that is how the limit was set. Whole winters stand in for calendar years here.
  for (const [l, share] of [[5, .05], [10, .1]]) for (const m of ['cold', 'night']) { let sum = 0; for (let i = 0; i < n; i++) for (let w = 1992; w <= 2020; w++) sum += all[`${m}-${l}`][i * book.winters + w - book.first]; const got = sum / (n * 29 * 151.24); assert.ok(Math.abs(got - share) < .004, `${m}-${l}: ${got}`); }
  // The measures of a winter are the same as counting them from its days, for a county in every state and in six winters
  for (const state of Object.keys(book.states)) {
    const c = book.counties[book.states[state].first + (book.states[state].order.length >> 1)], of = await store.county(c);
    for (const w of [book.first, 1977, 1991, 2014, book.closed, book.last]) {
      const d = await store.days(c, w), y = w - book.first, long = winterLength(w); assert.equal(d.low.length, w > book.closed ? book.openDays : long, `${state} ${w}`);
      for (const level of [5, 10]) for (const shortest of [2, 3]) {
        const e = exposure(x => x === w ? d : null, winterStart(w), winterEnd(w), { level, shortest }), where = `${c.fips} ${w} ${level} ${shortest}`;
        assert.equal(e.coldDays, of(`cold-${level}`)[y], where); assert.equal(e.coldNights, of(`night-${level}`)[y], where); assert.equal(e.waveDays, of(`days-${level}-${shortest}`)[y], where); assert.equal(e.waves, of(`waves-${level}-${shortest}`)[y], where);
        if (shortest === 2) assert.equal(e.longest, of(`longest-${level}`)[y], where);
        assert.equal(e.frost, of('frost')[y], where); assert.equal(e.ice, of('ice')[y], where); assert.equal(e.zero, of('zero')[y], where); assert.ok(Math.abs(e.lowest - of('lowest')[y]) <= .5, where); assert.ok(Math.abs(e.mean - of('mean')[y]) <= .6, where);
        for (let k = 0; k < d.low.length; k++) { assert.ok(d.low[k] <= d.high[k] + 1, `${where} day ${k}`); if (d.flags[k] & ZERO) assert.ok(d.flags[k] & FROST && d.low[k] <= 0); if (d.flags[k] & ICE) assert.ok(d.high[k] <= 32); if (d.flags[k] & COLD[5]) assert.ok(d.flags[k] & COLD[10]); if (d.flags[k] & NIGHT[5]) assert.ok(d.flags[k] & NIGHT[10]); }
      }
    }
  }
  assert.equal(await store.zips().then(z => book.counties[z.get('80045')].fips), '08001'); assert.equal((await store.zips()).size > 30000, true);
});

test('adds the cold to a list', async () => {
  const find = finder(book.counties, await store.zips()), bounds = { first: winterStart(book.first), last: readDate(book.until) }, body = [['17031', '2019-01-25', '2019-02-02'], ['08031', '2024-12-01', '2026-01-15'], ['17031', '2025-06-01', '2025-08-31'], ['17031', '1951-10-31', '1951-11-05'], ['17031', '2019-02-02', '2019-01-25'], ['99999', '2019-01-25', '2019-02-02'], ['17031', 'soon', '2019-02-02'], ['17031', '2010-01-01', '2019-02-02']];
  const rows = periods(body, find, { place: { kind: 'code', column: 0 }, start: 1, end: 2 }, bounds); await addCold(rows, book.counties, loader, { level: 5, shortest: 2 });
  const out = rows.map(r => cells(r, book.counties)); for (const r of out) assert.equal(r.length, COLUMNS.length);
  assert.deepEqual(out[0].slice(0, 4), ['17031', 'Cook County, IL', '9', '9']); assert.equal(out[0].at(-1), ''); assert.deepEqual(out[1].slice(0, 4), ['08031', 'Denver County, CO', '411', '197']);
  assert.deepEqual(out[2].slice(2), ['92', '0', '', '', '', '0', '0', '0', '0', '0', '0', '0', '0', NO_WINTER]);
  assert.deepEqual(out.slice(3).map(r => r.at(-1)), ['outside the years with data', 'ends before it starts', 'county not found', 'date not found', 'longer than five years']);
  // One day and the six days before it give the same as the week written out
  const week = periods([['17031', '2019-01-31']], find, { place: { kind: 'code', column: 0 }, start: 1, before: 6 }, bounds), same = periods([['17031', '2019-01-25', '2019-01-31']], find, { place: { kind: 'code', column: 0 }, start: 1, end: 2 }, bounds);
  await addCold(week, book.counties, loader, {}); await addCold(same, book.counties, loader, {}); assert.deepEqual(cells(week[0], book.counties), cells(same[0], book.counties)); assert.equal(week[0].cold.days, 7);
  // A period may end on the last day with numbers, and not after it
  const edge = periods([['17031', book.until, book.until], ['17031', book.until, new Date(Date.parse(book.until) + 864e5).toISOString().slice(0, 10)]], find, { place: { kind: 'code', column: 0 }, start: 1, end: 2 }, bounds); await addCold(edge, book.counties, loader, {});
  assert.ok(edge[0].cold && !edge[0].note); assert.equal(edge[1].note, 'range');
});

test('gives the same as the Python version', async () => {
  const cases = JSON.parse(await text('cases.json')), zips = await store.zips(), base = finder(book.counties, zips), bounds = { first: winterStart(book.first), last: readDate(book.until) }; let filled = 0;
  // The page takes the first five digits of the code of a census tract, as cold_exposure.py does
  const find = { ...base, code: v => { const s = String(v).trim().replace(/\.0+$/, ''); return /^\d{10,12}$/.test(s) ? base.code((s.length === 10 ? '0' + s : s).slice(0, 5)) : base.code(v); } };
  for (const c of cases) {
    const body = c.rows.map(r => [r[0], r[1], r[2] ?? '']), rows = periods(body, find, { place: { kind: c.zip ? 'zip' : 'code', column: 0 }, start: 1, end: c.end ? 2 : undefined, before: c.before ?? 0 }, bounds);
    await addCold(rows, book.counties, loader, { level: c.level, shortest: c.shortest });
    rows.forEach((r, i) => {
      const mine = cells(r, book.counties), theirs = c.out[i], where = `${c.name} row ${i}: ${JSON.stringify(c.rows[i])}`; assert.equal(mine.length, theirs.length, where);
      mine.forEach((v, k) => { const t = theirs[k] ?? ''; if (v !== '' && t !== '' && !Number.isNaN(+v) && !Number.isNaN(+t)) assert.ok(Math.abs(+v - +t) <= .1001, `${where}, ${COLUMNS[k][0]}: ${v} and ${t}`); else assert.equal(v, String(t), `${where}, ${COLUMNS[k][0]}`); });
      if (r.cold) filled++;
    });
  }
  assert.ok(cases.length >= 12 && filled >= 150, `${cases.length} lists, ${filled} rows with numbers`);
});

test('writes its sentences without the marks that the site avoids', () => {
  const spans = [[1952, 1971], [2007, 2026]], c = county('17031');
  const lines = [...Object.keys(say.MEASURES).flatMap(m => [say.answer('Cook County', m, { then: 9.4, now: 2.6, spans }), say.answer('Cook County', m, { then: 0, now: 0, spans }), say.answer('Cook County', m, { then: .2, now: 1, spans }), say.records(m, [3, 9, 0, 21, 2], 2022, 2026, 2026), say.records(m, [3, 9, 0, 21, 2], 2022, 2026, 2025), say.records(m, [0, 0, 0, 0, 0], 2022, 2026, 2026),
    say.mapText(m, 2026, 2.6, 60, 2, 1952, 2026), say.mapText(m, 2027, 2.6, 0, 70, 1952, 2026), say.mapText(m, 1977, 20, 0, 74, 1952, 2026)]), say.limit(c.name, c, 5, 2), say.limit(c.name, c, 10, 3), say.winterText(2026, [[70, 73], [90, 91]], 9, 6, 151), say.winterText(2026, [], 1, 0, 151), say.winterText(2027, [], 0, 0, 0), say.winterText(2027, [], 0, 0, 48, true), say.winterText(2027, [[40, 42]], 4, 1, 48, true), say.winterText(2027, [[10, 11], [40, 42]], 6, 3, 48, true), ...Object.keys(say.MEASURES).flatMap(m => [say.soFar(m, 0), say.soFar(m, 3)]),
  say.methods({ through: '2026-12-18', level: 5, shortest: 2, zip: true }), say.methods({ through: '2026-12-18', level: 10, shortest: 3 })].map(l => l.replaceAll('\u2060', ''));
  assert.match(say.SOURCE('2026-12-18'), /^Source: omar-rosales\.github\.io\/cold-waves, with temperatures from NOAA nClimGrid-Daily through December 18, 2026\.$/);
  for (const l of lines) { assert.ok(!/[;\u2014]|undefined|NaN|null/.test(l), l); assert.ok(!/:(?!\/\/)/.test(l.replace(/omar-rosales\.github\.io/g, '')), l); }
  assert.equal(say.answer('Cook County', 'days', { then: 9.4, now: 2.6, spans }), 'Cook County now has <b>3 days</b> in a cold wave in an average winter. From 1951-52 to 1970-71 it had <b>9</b>.');
  assert.equal(say.records('days', [3, 9, 0, 21, 2], 2022, 2026, 2026), 'The winter of 2025-26 had 2. The most was 21, in 2024-25.'); assert.equal(say.records('lowest', [-3, -9, 0, -21, -2.4], 2022, 2026, 2025), 'The winter of 2025-26 has fallen to \u22122 °F so far. The lowest was \u221221 °F, in 2024-25.');
  assert.equal(say.winterText(2027, [], 0, 0, 48, true), 'There has been no cold wave so far and no cold day. No night has been cold.'); assert.equal(say.winterText(2026, [[70, 73], [90, 91]], 9, 6, 151), 'There were 2 cold waves with 6 days in all. The longest lasted 4 days, from January 10 to January 13. 6 nights were cold.');
  assert.equal(say.soFar('days', 0), 'This winter has had none so far.'); assert.equal(say.soFar('lowest', -3.4), 'This winter has fallen to \u22123 °F so far.');
  assert.equal(say.degrees(-0.04, 1), '0.0'); assert.equal(say.degrees(-12.34, 1), '\u221212.3'); assert.equal(say.degrees(5), '5');
  assert.match(say.mapText('days', 2026, 2.6, 60, 2, 1952, 2026), /Only two winters since 1951-52 had fewer\.$/); assert.match(say.mapText('lowest', 1977, -20, 0, 74, 1952, 2026), /No winter since 1951-52 had a lower one\.$/);
});

test('the pages give the numbers of the check and of the data', async t => {
  const k = book.checks, n0 = v => v.toLocaleString('en-US'), p1 = v => v.toFixed(1), page = (await text('../index.qmd')).replaceAll('\u00a0', ' '); assert.ok(k, 'The index has no numbers of the check');   // the page keeps a number and its unit on one line
  for (const part of [`At ${k.airports} airports, every winter day since November ${k.since - 1} was compared`, `which is ${n0(k.days)} days`, `within 3 °F of the airport on ${p1(k.mean.within3)}% of the days and within 5 °F on ${p1(k.mean.within5)}%`, `The daily high was within 3 °F on ${p1(k.high.within3)}% of the days, and the daily low on ${p1(k.low.within3)}%`,
    `on only ${p1(k.filed.low.within3)}% of the days and the mean on ${p1(k.filed.mean.within3)}%`, `raised these shares to ${p1(k.low.within3)}% and ${p1(k.mean.within3)}%`, `At ${k.cold.airports} airports with nearly complete records`, `Of the ${n0(k.cold.airport_days)} cold days at these airports`, `${p1(k.cold.of_airport)}% were cold days here on the same date, and ${p1(k.cold.within_a_day)}% were within one day`,
    `differ by ${k.winters.difference.toFixed(1)} days on average, and their correlation across ${n0(k.winters.n)} airport winters is ${k.winters.correlation.toFixed(2)}`, `checked at ${k.long.airports} airports`, `these airports had ${p1(k.long.air_early)} cold days per winter, and the tool has ${p1(k.long.here_early)}`, `the figures are ${p1(k.long.air_late)} and ${p1(k.long.here_late)}`, `have a correlation of ${k.long.correlation}`,
    `within 3 °F of the airport on ${p1(k.early.mean.within3)}% of the days`, `the tool is ${k.hard.mean.bias.toFixed(1)} °F warmer than the airports`, `is ${k.lowest.bias.toFixed(1)} °F higher here than at the airports`, `That is ${county('17031').cold[5]} °F in Chicago and ${county('12086').cold[5]} °F in Miami.`]) assert.ok(page.includes(part), part);
  assert.deepEqual([k.long.early, k.long.late], [[1952, 1971], [2007, 2026]]); assert.equal(k.airports, 183);
  // What the average person had, from the files. The project page names the winters that it describes, the 75 from 1951-52 to 2025-26,
  // so its sentences stay true when a winter is added, and this test counts the same winters however many there are by then.
  const THROUGH = 2026; assert.ok(book.closed >= THROUGH);
  const n = book.counties.length, days = await store.winters('days-5-2'), have = THROUGH - book.first + 1, total = book.counties.reduce((a, c) => a + c.people, 0);
  const nation = Array.from({ length: have }, (_, y) => book.counties.reduce((a, c) => a + days[c.i * book.winters + y] * c.people, 0) / total), mean = v => v.reduce((a, b) => a + b, 0) / v.length, order = nation.map((v, y) => [v, winterName(book.first + y)]).sort((a, b) => b[0] - a[0]);
  let fewer = 0; for (let i = 0; i < n; i++) { const row = Array.from(days.subarray(i * book.winters, i * book.winters + have)); if (mean(row.slice(-20)) < mean(row.slice(0, 20))) fewer++; }
  const facts = { early: mean(nation.slice(0, 20)).toFixed(1), late: mean(nation.slice(-20)).toFixed(1), share: (fewer / n * 100).toFixed(1), top: order.slice(0, 3), least: order.at(-1) };
  let project, checks; try { [project, checks] = await Promise.all([text('../../projects/cold-waves.qmd'), text('../../checks.qmd')]); } catch { t.diagnostic('The project page is not there yet'); return; }
  // Cook County, and two counts that use the same threshold everywhere
  const cook = county('17031'), mine = Array.from(days.subarray(cook.i * book.winters, cook.i * book.winters + have)), most = Math.max(...mine);
  const person = async file => { const list = await store.winters(file); return Array.from({ length: have }, (_, y) => book.counties.reduce((a, c) => a + valueOf(file, list[c.i * book.winters + y]) * c.people, 0) / total); };
  const [frost, warmth] = await Promise.all([person('frost'), person('mean')]);
  for (const part of [`went from ${mean(mine.slice(0, 20)).toFixed(1)} days to ${mean(mine.slice(-20)).toFixed(1)} between the same two periods, and its highest count was ${most} days in the winter of ${winterName(book.first + mine.indexOf(most))}`, `under ${cook.cold[5]}\\ °F`, `the limit is ${county('12086').cold[5]}\\ °F`,
    `went from ${mean(frost.slice(0, 20)).toFixed(1)} to ${mean(frost.slice(-20)).toFixed(1)} per winter`, `rose from ${mean(warmth.slice(0, 20)).toFixed(1)}\\ °F to ${mean(warmth.slice(-20)).toFixed(1)}\\ °F`, `from ${winterName(book.first)} to ${winterName(book.first + 19)} to ${facts.late} in the 20 winters from ${winterName(THROUGH - 19)} to ${winterName(THROUGH)}`,
    `Of the ${have} winters through ${winterName(THROUGH)}, the winter of ${facts.top[0][1]} had the most, with ${facts.top[0][0].toFixed(1)} days`]) assert.ok(project.includes(part), `project page: ${part}`);
  for (const part of [`fell from ${facts.early} per winter`, `to ${facts.late} in the 20 winters`, `In ${facts.share}% of the counties`, `followed by ${facts.top[1][1]} with ${facts.top[1][0].toFixed(1)} and ${facts.top[2][1]} with ${facts.top[2][0].toFixed(1)}`, `The winter of ${facts.least[1]} had the fewest, with ${facts.least[0].toFixed(1)}`,
    `within 3\\ °F of the airport on ${p1(k.mean.within3)}% of ${n0(k.days)} days`, `from ${p1(k.filed.low.within3)}% to ${p1(k.low.within3)}%`, `Of the ${n0(k.cold.airport_days)} cold days at ${k.cold.airports} airports`, `${p1(k.cold.of_airport)}% were cold days in the tool on the same date and ${p1(k.cold.within_a_day)}% within one day`, `At ${k.long.airports} airports with long records`, `from ${p1(k.long.air_early)} to ${p1(k.long.air_late)}, compared with ${p1(k.long.here_early)} to ${p1(k.long.here_late)}`])
    assert.ok(project.includes(part), `project page: ${part}`);
  for (const part of [`### The mean of the day within 3\\ °F of the airport on ${p1(k.mean.within3)}% of ${n0(k.days)} winter days`, `${p1(k.cold.of_airport)}% were cold days in the tool on the same date`, `from ${p1(k.filed.low.within3)}% of the days to ${p1(k.low.within3)}%`]) assert.ok(checks.includes(part), `page about the checks: ${part}`);
});

test('makes the table of every county and winter', async () => {
  const t = await everyCounty(store), have = book.closed - book.first + 1; assert.equal(t.rows.length, 1 + book.counties.length * have); assert.deepEqual(t.rows[0], DICTIONARY.map(d => d.column));
  const row = t.rows.find(r => r[0] === '17031' && r[4] === '2019'); assert.equal(row[3], '2018-19'); assert.equal(row[1], 'Cook County'); assert.ok(t.dictionary.every(d => d.example !== undefined && d.example !== '')); assert.equal(t.name, `cold-waves-by-county-${book.first - 1}-${book.closed}`);
  for (const d of DICTIONARY) assert.ok(!/[;\u2014]/.test(d.meaning), d.column);
});
