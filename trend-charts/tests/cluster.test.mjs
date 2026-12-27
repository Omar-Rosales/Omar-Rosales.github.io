// Age groups clustered by their trends, as the Multi-Group Clustering of NCI's Joinpoint program does: the page's code against
// the Python version, against the worked examples in NCI's help, and against tables whose clusters are known.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { clusterAges, SEER_AGES, seerCoded } from '../ages.js';
import { adjusted, ageSpan, compress, pooled } from '../counts.js';
import { ageRows, clusterRows, pythonCode } from '../more.js';
import { readFiles } from '../read.js';
import { time, useTime } from '../time.js';
import { apartness, cluster, dice, prepare } from '../trends.js';
import { speak, t } from '../words.js';

const file = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8'), cases = JSON.parse(file('clusters.json'));
const close = (mine, saved, what) => { if (saved === null) assert.ok(Number.isNaN(mine), what); else assert.ok(Math.abs(mine - saved) <= 1e-7 * Math.max(1e-9, Math.abs(saved)), `${what}: ${mine} and not ${saved}`); };
const all = (mine, saved, what) => { assert.equal(mine.length, saved.length, what); mine.forEach((row, i) => [row].flat().forEach((v, j) => close(v, [saved[i]].flat()[j], `${what}, row ${i + 1}, number ${j + 1}`))); };

test('clusters of groups of rates are those of the Python version', async () => {
  const list = cases.filter(c => c.kind === 'rates'); assert.equal(list.length, 12);
  for (const [i, c] of list.entries()) {
    const { scale, ...rest } = c.options, a = c.answer, what = `case ${i + 1}`;
    const found = await cluster(c.rates.map(r => prepare(c.years, r, c.weighted ? r.map(Math.sqrt) : null, { scale })), rest);
    assert.deepEqual([found.alone, found.best, found.final], [a.alone, a.best, a.final], what); all(found.scatter, a.scatter, what + ', the scatter of each group');
    assert.deepEqual(found.rows.map(r => r.parts), a.parts, what); assert.deepEqual(found.rows.map(r => r.joinpoints), a.joinpoints, what);
    all(found.rows.map(r => [r.clusters, r.parameters, r.q, r.bic]), a.rows, what); all(found.steps.map(s => [s.clusters, +s.passed, ...s.gaps]), a.steps, what + ', the steps');
  }
});

// What clusterAges gives for one group or several, in the shape of the saved answers
const shown = list => ({
  before: list.flatMap(r => r.before.map(b => [b.least, b.mean, b.most, b.scatter])), beforeNames: list.flatMap(r => r.before.map(b => b.name)),
  rows: list.flatMap(r => r.found.rows.map(q => [q.clusters, q.parameters, q.q, q.bic])), names: list.flatMap(r => r.found.rows.map(q => r.names(q).join(' | '))), joinpoints: list.flatMap(r => r.found.rows.map(q => q.joinpoints.join(', '))),
  best: list.map(r => r.found.best), final: list.map(r => r.found.final), steps: list.flatMap(r => r.found.steps.map(s => [s.clusters, s.gaps.length ? Math.min(...s.gaps) : NaN, +s.passed])),
  clusters: list.flatMap(r => r.clusters.flatMap(q => q.points.map(() => q.name))), rates: list.flatMap(r => r.clusters.flatMap(q => q.points.map(p => [p.year, p.rate, p.se]))),
});
const same = (mine, a, what) => {
  for (const names of ['beforeNames', 'names', 'joinpoints', 'best', 'final', 'clusters']) assert.deepEqual(mine[names], a[names], `${what}: ${names}`);
  for (const numbers of ['before', 'rows', 'steps', 'rates']) all(mine[numbers], a[numbers], `${what}: ${numbers}`);
};

test('clusters of age groups from counts are those of the Python version', async () => {
  const list = cases.filter(c => c.kind === 'ages'); assert.equal(list.length, 8);
  for (const [i, c] of list.entries()) same(shown([await clusterAges({ ages: c.ages, years: c.years, count: c.count, people: c.people, standard: c.standard, ...c.delay ? { delay: c.delay } : {} }, c.options)]), c.answer, `case ${i + 1}`);
  // The table was made with three clusters: ages under 35, 35 to 64, and 65 and over
  for (const c of list.filter(c => c.options.scale !== 'linear')) assert.deepEqual([...new Set(c.answer.clusters)], ['00-34 years', '35-64 years', '65+ years']);
});

test('NCI\'s sample of counts by age is read and clustered as in the Python version', async () => {
  const list = cases.filter(c => c.kind === 'file'); assert.equal(list.length, 5);
  for (const [i, c] of list.entries()) {
    const { strata } = readFiles([{ name: '', text: file(c.file) }]), found = [];
    assert.ok(seerCoded(strata.ages), 'the sample numbers its age groups 0 to 18');
    for (const q of strata.cohorts) found.push(await clusterAges({ ...q, ages: SEER_AGES }, c.options));
    same(shown(found), c.answer, `case ${i + 1}`);
  }
  // A smallest difference that is worth a cluster takes the number of clusters down step by step
  const steps = list[1].answer.steps; assert.ok(steps.length > 3 && steps.some(s => !s[2]) && list[1].answer.final.every((f, g) => f < list[1].answer.best[g]));
});

test('the reader keeps the counts of every age group for clustering', () => {
  const text = file('nci_age_counts.txt'), rows = text.trim().split(/\r?\n/).slice(1).map(line => line.split('\t').map(Number)), table = readFiles([{ name: '', text }]), s = table.strata;
  assert.deepEqual(s.ages, Array.from({ length: 19 }, (_, a) => String(a))); assert.deepEqual(s.cohorts.map(q => q.name), table.groups.map(g => g.name)); assert.equal(s.cohorts.length, 3);
  for (const [g, q] of s.cohorts.entries()) {
    assert.deepEqual(q.years, table.groups[g].points.map(p => p.year)); assert.equal(q.delay, undefined);
    const mine = rows.filter(r => r[0] === g);
    for (const [a, row] of q.count.entries()) for (const [t, v] of row.entries()) { const r = mine.find(r => r[1] === q.years[t] && r[2] === a); assert.deepEqual([v, q.people[a][t], q.standard[a]], [r[3], r[4], r[5]]); }
  }
  // Delay factors come along where the table has them, and age groups that stay apart have nothing to cluster
  const late = text.split(/\r?\n/).map((line, i) => line && (i ? `${line}\t1.05` : `${line}\tDelay factor`)).join('\n'), delayed = readFiles([{ name: '', text: late }]).strata;
  assert.ok(delayed.cohorts.every(q => q.delay.length === 19 && q.delay.every(row => row.every(v => v === 1.05))));
  assert.equal(readFiles([{ name: '', text }], null, { standard: 'none' }).strata, undefined);
});

test('age groups with few cases join a neighbor as in the two examples of NCI\'s help', () => {
  // One year, a minimum count of zero: 10, 12 and 14 cases in the three youngest age groups, none from 10 to 84, and 2 at 85 and over
  const names = ['00 years', '01-04 years', ...Array.from({ length: 16 }, (_, i) => `${String(5 * i + 5).padStart(2, '0')}-${String(5 * i + 9).padStart(2, '0')} years`), '85+ years'];
  const counts = [10, 12, 14, ...Array(15).fill(0), 2].map(v => [v]), named = parts => parts.map(([a, b]) => ageSpan(names[a], names[b]));
  assert.deepEqual(named(compress(counts, 0).parts), ['00 years', '01-04 years', '05-84 years', '85+ years']);
  assert.deepEqual(named(compress(counts, 0, true).parts), ['00 years', '01-04 years', '05-09 years', '10+ years']);
  // The new age groups are the same in every year, so one year with too few cases is enough to join two age groups
  assert.deepEqual(compress([[9, 9, 9], [9, 3, 9], [9, 9, 9], [2, 9, 9]], 5).parts, [[0, 1], [2, 3]]);
  assert.deepEqual(compress([[9, 9, 9], [9, 3, 9], [9, 9, 9], [2, 9, 9]], 5, true).parts, [[0, 0], [1, 3]]);
  assert.deepEqual(compress([[9, 9], [8, 7]], 5).parts, [[0, 0], [1, 1]]);
  assert.deepEqual(compress([[3, 9], [4, 7], [9, 2]], 12).parts, [[0, 2]]);
  assert.deepEqual(compress([[3, 9], [4, 7], [9, 2]], 12, true).parts, [[0, 2]]);
  // Even all age groups together need more than the minimum in every year
  assert.deepEqual(compress([[3, 9], [4, 7], [9, 2]], 16), { problem: 'few' });
  assert.deepEqual(compress([[0, 5], [5, 0]], 0).parts, [[0, 1]]); assert.deepEqual(compress([[0, 5], [0, 3]], 0), { problem: 'few' });
});

test('joined age groups are named in the way the table writes its ages', () => {
  for (const [first, last, name] of [['5-9', '80-84', '5-84'], ['10-14', '85+', '10+'], ['05-09 years', '80-84 years', '05-84 years'], ['10-14 years', '85+ years', '10+ years'], ['<1', '1-4', '0-4'], ['Under 1 year', '1-4 years', '0-4 years'],
    ['0', '10-14', '0-14'], ['60-64 years', '65 years and over', '60 years and over'], ['60 a 64 años', '65 años y más', '60 años y más'], ['Ages 5-9', 'Ages 10-14', 'Ages 5-14'], ['5 a 9 años', '10 a 14 años', '5-14 años'],
    ['Menores de 1 año', '1 a 4 años', '0-4 años'], ['60-64', '≥65', '60+'], ['85+', '85+', '85+'], ['35–39', '40–44', '35-44']]) assert.equal(ageSpan(first, last), name);
  assert.equal(ageSpan('young', 'old'), 'young to old'); assert.equal(ageSpan('jóvenes', 'mayores', 'a'), 'jóvenes a mayores');
  assert.equal(ageSpan(SEER_AGES[0], SEER_AGES[18]), '0+'); assert.ok(seerCoded(Array.from({ length: 19 }, (_, a) => String(a)))); assert.ok(!seerCoded(SEER_AGES)); assert.ok(!seerCoded(['0', '1', '2']));
});

test('the rate of one age group is crude, and the rate of several is adjusted for age', () => {
  const one = pooled([{ cases: 30, spread: 30, people: 60000 }]);
  assert.ok(Math.abs(one.value - 50) < 1e-12 && Math.abs(one.se - Math.sqrt(30) / 60000 * 1e5) < 1e-12);
  // Two age groups with their standard populations give what the page's age adjustment gives for the same counts
  const rows = [{ cases: 30, spread: 30, people: 60000, standard: 3 }, { cases: 80, spread: 80, people: 100000, standard: 1 }], two = pooled(rows), usual = adjusted(rows.map(r => ({ count: r.cases, people: r.people, standard: r.standard })), 100000);
  assert.ok(Math.abs(two.value - 57.5) < 1e-12 && Math.abs(two.se - Math.sqrt(.5625 * 30 / 3.6e9 + .0625 * 80 / 1e10) * 1e5) < 1e-12); assert.ok(Math.abs(two.value - usual.value) < 1e-12 && Math.abs(two.se - usual.se) < 1e-12);
  // A delay factor multiplies the cases, and the spread carries its square
  const late = pooled([{ cases: 30 * 1.1, spread: 30 * 1.21, people: 60000 }], 1000); assert.ok(Math.abs(late.value - .55) < 1e-12 && Math.abs(late.se - 1.1 * Math.sqrt(30) / 60) < 1e-12);
});

test('the distance between two clusters is the average difference of their percent changes over the years that are not joinpoints', () => {
  // NCI's help: 1.5% per year from 2000 to 2010 and 2% from 2010 to 2015 against 1% from 2000 to 2015. The year 2010 is left out
  // because it is a joinpoint. Ten years differ by 0.5 and five by 1, which is 10 / 15. (The help page prints .33 beside this formula.)
  const years = Array.from({ length: 16 }, (_, i) => 2000 + i), s = prepare(years, years.map(() => 10), null, {}), up = Math.log(1.015);
  const bent = { k: 1, joins: [years.indexOf(2010)], b: [0, up, Math.log(1.02) - up] }, straight = { k: 0, joins: [], b: [0, Math.log(1.01)] };
  assert.equal(s.at(bent.joins[0]), 2010);
  assert.ok(Math.abs(apartness(s, bent, straight) - 10 / 15) < 1e-12); assert.ok(Math.abs(apartness(s, straight, bent) - 10 / 15) < 1e-12); assert.equal(apartness(s, bent, bent), 0);
  // Changes with opposite signs do not cancel: 2% up for half of the time and 2% down for the other half is 2 apart from a flat line
  const there = { k: 1, joins: [8], b: [0, Math.log(1.02), Math.log(.98) - Math.log(1.02)] }, flat = { k: 0, joins: [], b: [0, 0] };
  assert.ok(Math.abs(apartness(s, there, flat) - 2) < 1e-9);
  // The joinpoints of both models are left out, as in the paper of Kim and others: 1% and then 3% from 2005 against 1% and then
  // 3% from 2010 differ by 2 in the four years from 2006 to 2009, out of the 14 years that are not joinpoints
  const turn = at => ({ k: 1, joins: [years.indexOf(at)], b: [0, Math.log(1.01), Math.log(1.03) - Math.log(1.01)] });
  assert.ok(Math.abs(apartness(s, turn(2005), turn(2010)) - 8 / 14) < 1e-9);
  // Where a year is missing, the years beside the gap count for more: without 2003, the years 2002 and 2004 each stand for a year and a half
  const gap = years.filter(y => y !== 2003), g = prepare(gap, gap.map(() => 10), null, {}), early = { k: 1, joins: [gap.indexOf(2004)], b: [0, Math.log(1.01), Math.log(1.03) - Math.log(1.01)] };
  assert.ok(Math.abs(apartness(g, early, { k: 0, joins: [], b: [0, Math.log(1.01)] }) - 2 * 11 / (3.5 + 11)) < 1e-9);
  // On the linear scale the distance is in the unit of the rates
  const line = prepare(years, years.map(() => 10), null, { scale: 'linear' }); assert.ok(Math.abs(apartness(line, { k: 0, joins: [], b: [0, .7] }, { k: 0, joins: [], b: [0, .2] }) - .5) < 1e-12);
});

test('BIC counts the parameters of a clustering as Kim and others do', async () => {
  // G groups in m clusters with S joinpoints in all: a cut for every cluster after the first, two numbers for every joinpoint,
  // a slope for every cluster and a height for every group
  const c = cases.find(c => c.kind === 'rates'), found = await cluster(c.rates.map(r => prepare(c.years, r, r.map(Math.sqrt), {})), {}), total = c.rates.length * c.years.length;
  for (const row of found.rows) {
    const m = row.clusters, joinpoints = row.joinpoints.reduce((a, b) => a + b, 0);
    assert.equal(row.parameters, m - 1 + 2 * joinpoints + m + c.rates.length); assert.ok(Math.abs(row.bic - (Math.log(row.q / total) + row.parameters * Math.log(total) / total)) < 1e-12);
    assert.equal(row.parts.length, m); assert.deepEqual([row.parts[0][0], row.parts.at(-1)[1]], [0, c.rates.length - 1]); row.parts.slice(1).forEach((p, i) => assert.equal(p[0], row.parts[i][1] + 1));
  }
  // More clusters never leave more unexplained, and the chosen number has the smallest BIC
  found.rows.slice(1).forEach((row, i) => assert.ok(row.q <= found.rows[i].q * (1 + 1e-9))); assert.equal(found.best, found.rows.reduce((a, b) => b.bic < a.bic - 1e-12 ? b : a).clusters);
  await assert.rejects(() => cluster([prepare([2000, 2001, 2002, 2003, 2004, 2005, 2006], [1, 2, 3, 4, 5, 6, 7], null, {}), prepare([2000, 2001, 2002, 2003, 2004, 2005, 2007], [1, 2, 3, 4, 5, 6, 7], null, {})], {}), /same years/);
});

test('tables that were made with known clusters give those clusters back', async () => {
  // 20 tables of 9 age groups and 24 years. The three youngest rise by 1% per year, the next three rise by 4% and then fall by 3%
  // from the 13th year on, and the three oldest fall by 2% per year. Counts are Poisson counts around those lines.
  const roll = dice(2026), normal = () => { let u = 0; while (!u) u = roll(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * roll()); };
  const poisson = mean => Math.max(0, Math.round(mean + Math.sqrt(mean) * normal())), years = Array.from({ length: 24 }, (_, i) => 1998 + i);
  const shape = (a, i) => a < 3 ? .01 * i : a < 6 ? .04 * Math.min(i, 12) - .03 * Math.max(0, i - 12) : -.02 * i, ages = Array.from({ length: 9 }, (_, a) => `${20 + 5 * a}-${24 + 5 * a}`);
  let right = 0;
  for (let run = 0; run < 20; run++) {
    const people = ages.map(() => years.map(() => 2e6)), count = ages.map((_, a) => years.map((_, i) => poisson(20 * 2 ** (a / 2) * Math.exp(shape(a, i)) * 20)));
    const found = await clusterAges({ ages, years, count, people, standard: ages.map(() => 1) }, { least: 10 });
    if (found.clusters.map(q => q.name).join(' | ') === '20-34 | 35-49 | 50-64') right++;
  }
  assert.ok(right >= 18, `${right} of 20 tables gave the three clusters back`);
});

test('the Python code for clusters calls cluster_ages with the settings of the page, and the files list what the box shows', async () => {
  speak('en'); useTime();
  try {
    const all = { scale: 'log', choose: 'wbic', ends: 2, between: 2, recent: [], periods: [], alpha: .05, draws: 4499, resamples: 5001, level: .95, pairAlpha: .05, pairDraws: 4499, intervals: 'parametric', finer: 0, time: time(), first: 2000, out: [] };
    const usual = { per: 100000, least: 0, backward: false, weighted: true, scale: 'log', choose: 'wbic', fewest: 0, ends: 2, between: 2, worth: 0 };
    // one group with named age groups and every setting as it comes
    const plain = pythonCode({ ...all, cluster: { ...usual, codes: false, several: false, delayed: false } }, 3);
    assert.match(plain, /from trend_charts import cluster_ages, compare_averages, compare_groups, fit_trends\n/);
    assert.match(plain, /counts = pd\.read_csv\("counts\.csv"\) {4}# one row for each year and age group, with the columns year, age, count, population and standard\n/);
    assert.match(plain, /clusters = cluster_ages\(counts, standard="standard"\)\n/); assert.match(plain, /trends = fit_trends\(clusters\.rates, by="cluster"\)\n/); assert.match(plain, /compare_groups\(clusters\.rates, "cluster"\)/);
    assert.doesNotMatch(plain, /rates\.csv|SEER_AGES|by="group"/);
    // several groups, numbered age groups, delay factors and settings of their own
    const full = pythonCode({ ...all, out: [2020], scale: 'linear', cluster: { ...usual, per: 1000, least: 10, backward: true, weighted: false, scale: 'linear', choose: 'shuffle', most: 3, fewest: 1, ends: 3, between: 4, clusters: 5, worth: .5, alpha: .1, draws: 999, seed: 12, early: 'bvalue', codes: true, several: true, delayed: true } }, 6);
    assert.match(full, /from trend_charts import SEER_AGES, cluster_ages, /); assert.match(full, /with the columns group, year, age, count, population, standard and delay\n/);
    const call = full.slice(full.indexOf('clusters = cluster_ages('), full.indexOf('print(clusters.ages)')).replace(/\s+/g, ' ');
    assert.equal(call.trim(), 'clusters = cluster_ages(counts, by="group", standard="standard", delay="delay", names=SEER_AGES, per=1000, min_count=10, backward=True, leave_out=[2020], weighted=False, scale="linear", choose="shuffle", most=3, fewest=1, ends=3, between=4, max_clusters=5, worth=0.5, alpha=0.1, draws=999, seed=12, stop_early="bvalue")');
    assert.match(full, /fit_trends\(clusters\.rates, by=\["group", "cluster"\]/);
    // the two files of the box, from a clustering of three groups of rates
    const c = cases.find(c => c.kind === 'ages' && c.options.worth), r = await clusterAges({ ages: c.ages, years: c.years, count: c.count, people: c.people, standard: c.standard }, c.options), tables = [{ name: 'Women', ...r }];
    const ages = ageRows(tables), rows = clusterRows(tables);
    assert.deepEqual(ages[0], t.agesHeads); assert.equal(ages.length, 1 + r.before.length); assert.deepEqual(ages[1].slice(0, 3), ['Women', r.before[0].name, r.before[0].least]); assert.ok(ages.every(row => row.length === 6) && r.before.every(b => b.scatter > 0));
    assert.deepEqual(rows[0], t.clusterHeads); assert.equal(rows.length, 1 + r.found.rows.length);
    const final = rows.find(row => row[8] === t.yes), looked = rows.slice(1).filter(row => row[9] !== '');
    assert.equal(final[1], r.found.final); assert.equal(final[2], r.clusters.map(q => q.name).join(' | ')); assert.equal(rows.filter(row => row[7] === t.yes).length, 1);
    assert.equal(looked.length, r.found.steps.filter(s => s.gaps.length).length); assert.ok(looked.every(row => row[1] <= r.found.best));
  } finally { speak('en'); useTime(); }
});
