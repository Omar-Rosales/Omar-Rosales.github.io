// Checks that tables and Joinpoint files are read the way a person would read them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFiles } from '../read.js';
import { prepare, rateAt, trend } from '../trends.js';
import { EXAMPLE } from '../example.js';

const years = Array.from({ length: 12 }, (_, i) => 2005 + i);
const read = text => readFiles([{ name: '', text }]);
const table = (head, row, mark = '\t') => [head.join(mark), ...years.map((y, i) => row(y, i).join(mark))].join('\n');
const names = r => r.groups.map(g => g.name), first = r => r.groups[0].points[0];

test('a long table, with the columns in any order', () => {
  const r = read(['Standard Error\tAge-Adjusted Rate\tYear of diagnosis\tSex', ...['Male', 'Female'].flatMap((s, k) => years.map((y, i) => `0.${k + 3}\t${50 - i - 9 * k}.5\t${y}\t${s}`))].join('\n'));
  assert.deepEqual(names(r), ['Male', 'Female']); assert.deepEqual(first(r), { year: 2005, rate: 50.5, se: .3 }); assert.equal(r.unit, 'Age-adjusted rate');
});

test('commas, semicolons, quotes, spaces and Windows line ends', () => {
  for (const mark of [',', ';', '\t', '  ']) {
    const r = read('\uFEFF' + table(['"Group"', '"Year"', '"Rate"', '"SE"'], (y, i) => ['"Black, female"', `"${y}"`, 40 - i, 1.1], mark).replace(/\n/g, '\r\n') + '\r\n');
    assert.deepEqual(names(r), ['Black, female'], mark); assert.equal(r.groups[0].points.length, 12);
  }
});

test('one column for each group, with and without standard errors', () => {
  assert.deepEqual(names(read(table(['Year', 'Male', 'Female'], (y, i) => [y, 60 - i, 40 - i]))), ['Male', 'Female']);
  const r = read(table(['Year', 'Male rate', 'Male SE', 'Female rate', 'Female SE'], (y, i) => [y, 60 - i, 1, 40 - i, .9]));
  assert.deepEqual(names(r), ['Male', 'Female']); assert.deepEqual(r.groups[1].points[0], { year: 2005, rate: 40, se: .9 });
});

test('years across the top', () => {
  const r = read(['County\t' + years.join('\t'), 'Adams\t' + years.map((y, i) => 60 - i).join('\t'), 'Weld\t' + years.map((y, i) => 50 - i).join('\t')].join('\n'));
  assert.deepEqual(names(r), ['Adams', 'Weld']); assert.equal(r.groups[1].points[2].rate, 48);
});

test('no header at all', () => {
  const r = read(years.map((y, i) => `${y}\t${60 - i}\t1.1`).join('\n')); assert.equal(first(r).se, 1.1); assert.equal(r.groups.length, 1);
  assert.equal(read(years.map((y, i) => `${y}\t${60 - i}\t${40 - i}`).join('\n')).groups.length, 2);
});

test('standard errors from limits or from the number of cases', () => {
  const a = read(table(['Year', 'Rate', 'Lower 95% CI', 'Upper 95% CI'], (y, i) => [y, 60 - i, 58.040036 - i, 61.959964 - i])); assert.ok(Math.abs(first(a).se - 1) < 1e-6); assert.match(a.notes.join(' '), /confidence limits/);
  const b = read(table(['Year', 'Rate', 'Cases'], (y, i) => [y, 60 - i, '2,500'])); assert.equal(first(b).se, 1.2); assert.match(b.notes.join(' '), /estimated from the number of cases/);
  const c = read(table(['Year', 'Cases', 'Population'], y => [y, '400', '1,000,000'])); assert.equal(first(c).rate, 40); assert.equal(first(c).se, 2); assert.equal(c.unit, 'Crude rate per 100,000');
});

test('totals, blanks and suppressed rates are skipped and counted', () => {
  const r = read(['Sex\tYear\tRate\tSE', 'Male\t2005-2016\t55\t.2', ...years.map((y, i) => `Male\t${y}\t${i === 4 ? '^' : 60 - i}\t${i === 4 ? '^' : 1}`)].join('\n'));
  assert.equal(r.groups[0].points.length, 11); assert.match(r.notes.join(' '), /Skipped 1 row without a rate\. Skipped 1 row without a single year, such as totals\./);
});

test('a rate of 0 stays, so that the page can explain it', () => {
  const r = read(table(['Year', 'Rate', 'SE'], (y, i) => [y, i === 4 ? 0 : 5, i === 4 ? 0 : 1])); assert.equal(r.groups[0].points[4].rate, 0); assert.equal(first(r).se, 1);
});

test('groups named by numbers, by two columns, or by nothing', () => {
  assert.deepEqual(names(read(['Stage,Year,Rate', ...[1, 2, 3].flatMap(s => years.map((y, i) => `${s},${y},${60 - i}`))].join('\n'))), ['1', '2', '3']);
  assert.deepEqual(names(read(['Race,Sex,Year,Rate', ...['Black', 'White'].flatMap(r => ['Male', 'Female'].flatMap(s => years.map((y, i) => `${r},${s},${y},${60 - i}`)))].join('\n'))), ['Black, Male', 'Black, Female', 'White, Male', 'White, Female']);
  assert.deepEqual(names(read(table(['Year', 'Rate'], (y, i) => [y, 60 - i]))), ['Rate']);
});

test('merged cells, where the name is only on the first row', () => {
  const r = read(['County,Sex,Year,Rate,SE', ...['Alder', 'Birch'].flatMap((c, n) => ['Male', 'Female'].flatMap((s, k) => years.map((y, i) => [k || i ? '' : c, i ? '' : s, y, 60 - i - 9 * k - n, .5].join(','))))].join('\n'));
  assert.deepEqual([names(r), r.groups[3].points[11].rate], [['Alder, Male', 'Alder, Female', 'Birch, Male', 'Birch, Female'], 39]);
  assert.match(r.notes.join(' '), /took the name from the row above/);
  const across = read(['County,Sex,' + years, 'Alder,Male,' + years.map((_, i) => 60 - i), ',Female,' + years.map((_, i) => 50 - i), 'Birch,Male,' + years.map((_, i) => 40 - i), ',Female,' + years.map((_, i) => 30 - i)].join('\n'));
  assert.deepEqual(names(across), ['Alder, Male', 'Alder, Female', 'Birch, Male', 'Birch, Female']);
  // Here the empty cell is a group without a name, because its years come twice otherwise
  assert.deepEqual(names(read(['Sex,Year,Rate', ...['Male', ''].flatMap((s, k) => years.map((y, i) => `${s},${y},${60 - i - 9 * k}`))].join('\n'))), ['Male', '']);
});

test('clear words when something is wrong', () => {
  const wrong = (text, say) => assert.throws(() => read(text), e => say.test(e.message), text.slice(0, 40));
  wrong('Dear Omar,\nthis is a letter.', /does not look like a table/);
  wrong(table(['Sex', 'Year of diagnosis', 'Rate'], (y, i) => [0, i, 60 - i]) + '\n0\t2005\t4\n0\t2006\t4', /holds codes such as 0 instead of years/);
  wrong([...years, 2005].map((y, i) => `${y}\t${60 - i}`).join('\n'), /two rows for 2005/);
  assert.throws(() => readFiles([{ name: 'run.jpo', text: 'PK' }]), /only opens in Joinpoint/);
});

// ---- files from Joinpoint, written here in the layouts of its versions ----

async function exported(version) {
  const mark = { 4.5: ';', 4.9: ',', 5.3: '\t', 6.1: '\t' }[version], data = [], apc = [], aapc = [], q = v => version === 4.5 || version === 4.9 ? `"${v}"` : v;
  data.push(version === 4.5 ? ['sex', 'year', 'rate', 'Model', 'Standard Error', 'APC', 'Joinpoints'].map(q) : version === 6.1 ? ['Sex', 'Year', 'Observed Rate', 'Modeled Rate', 'Standard Error', 'Flag', 'APC', 'Joinpoints', 'Final Selected Model'] : ['sex', 'year', 'rate', 'Model', 'Standard Error', 'Flag', 'APC', 'Joinpoints', 'Final Selected Model'].map(q));
  apc.push(['sex', 'Model', 'Segment', 'Segment Start', 'Segment End', 'APC', 'APC 95% LCL', 'APC 95% UCL', 'APC Significant', 'Test Statistic', 'P-Value'].map(q));
  aapc.push(['sex', 'Joinpoint Model', 'AAPC Index', 'Start Obs', 'End Obs', 'AAPC', 'AAPC C.I. Low', 'AAPC C.I. High', 'Statistically Significant (0=No  1=Yes)', 'Test Statistic', 'P-Value'].map(q));
  const fits = {};
  for (const g of EXAMPLE) {
    const t = fits[g.name] = await trend({ years: g.points.map(p => p.year), rates: g.points.map(p => p.rate), errors: g.points.map(p => p.se) }), n = t.k;
    for (const p of g.points) {
      const turn = t.segments.slice(1).findIndex(s => s.from === p.year), s = t.segments.find(s => p.year <= s.to), change = turn >= 0 ? 'NA' : s.apc.toFixed(5) + (s.p < .05 ? version < 5 ? '^' : '*' : '');
      data.push([q(g.name), p.year, p.rate.toFixed(5), rateAt(t.segments, p.year).toFixed(5), p.se.toFixed(5), ...version === 4.5 ? [change, n] : [turn >= 0 ? `Joinpoint ${turn + 1}` : 'NA', change, n, n]]);
    }
    t.segments.forEach((s, i) => { const tail = [(s.slope / s.se).toFixed(4), s.p.toFixed(6)]; apc.push([q(g.name), n, i, s.from, s.to, ...[s.apc, s.low, s.high].map(v => v.toFixed(4)), +(s.p < .05), ...version === 6.1 ? tail.reverse() : tail]); });
    const o = t.overall; aapc.push([q(g.name), n, 1, o.from, o.to, ...[o.aapc, o.low, o.high].map(v => v.toFixed(4)), 1, '-9.9', o.p.toFixed(6)]);
  }
  const text = rows => rows.map(r => r.join(mark)).join('\r\n') + '\r\n';
  return { fits, data: { name: 'run.Export.Data.txt', text: text(data) }, apc: { name: 'run.Export.APC.txt', text: text(apc) }, aapc: { name: 'run.Export.AAPC.txt', text: text(aapc) } };
}

for (const version of [4.5, 4.9, 5.3, 6.1]) test(`files in the layout of Joinpoint ${version}`, async () => {
  const { fits, data, apc, aapc } = await exported(version), r = readFiles([apc, aapc, data]);
  assert.equal(r.from, 'joinpoint'); assert.deepEqual(names(r), ['Male', 'Female']);
  for (const g of r.groups) {
    const want = fits[g.name];
    g.segments.forEach((s, i) => { const w = want.segments[i]; assert.deepEqual([s.from, s.to], [w.from, w.to]); for (const k of ['apc', 'low', 'high', 'p']) assert.ok(Math.abs(s[k] - w[k]) < 1e-4, `${version} ${g.name} ${k}`); assert.equal(s.sure, w.p < .05); });
    for (const p of g.points) assert.ok(Math.abs(rateAt(g.segments, p.year) / rateAt(want.segments, p.year) - 1) < 1e-4);
    assert.ok(Math.abs(g.averages[0].aapc - want.overall.aapc) < 1e-4);
  }
});

test('Joinpoint files that come one after another, or not at all', async () => {
  const { data, apc } = await exported(5.3), alone = readFiles([data]);
  assert.match(alone.notes.join(' '), /To get the confidence intervals too/); assert.ok(Number.isNaN(alone.groups[0].segments[0].p)); assert.equal(alone.groups[0].segments[0].sure, true);
  const both = readFiles([apc], alone.parts); assert.ok(both.groups[0].segments[0].p < .05);
  assert.throws(() => readFiles([apc]), /also needs the one whose name ends in Export\.Data\.txt/);
});

test('a jump between two lines is refused in plain words', async () => {
  const { data } = await exported(5.3), lines = data.text.split('\r\n');
  const jumped = lines.map((l, i) => { const c = l.split('\t'); if (i && c[0] === 'Male' && +c[1] > 2014) c[3] = (c[3] * 1.2).toFixed(5); return c.join('\t'); }).join('\r\n');
  assert.throws(() => readFiles([{ name: '', text: jumped }]), /do not form one connected line/);
});

// ---- what newer versions do differently ----

const cells = (file, mark = '\t') => file.text.trimEnd().split('\r\n').map(l => l.split(mark)), write = (rows, mark = '\t') => rows.map(r => r.join(mark)).join('\r\n') + '\r\n', as = (file, rows, mark) => ({ name: file.name, text: write(rows, mark) });
const close = (r, fits, say) => { for (const g of r.groups) { const want = fits[g.name].segments; assert.deepEqual(g.segments.map(s => [s.from, s.to]), want.map(s => [s.from, s.to]), say); g.segments.forEach((s, i) => { for (const k of ['apc', 'low', 'high', 'p']) assert.ok(Math.abs(s[k] - want[i][k]) < 1e-3, `${say}: ${g.name} ${k} ${s[k]} ${want[i][k]}`); assert.equal(s.sure, want[i].p < .05, say); }); } };

test('an APC file with two of its titles run together, wherever that is', async () => {
  for (const version of [5.3, 6.1]) {
    const { fits, data, apc } = await exported(version), [head, ...rows] = cells(apc);
    for (let i = 0; i < head.length - 1; i++) close(readFiles([data, as(apc, [[...head.slice(0, i), head[i] + head[i + 1], ...head.slice(i + 2)], ...rows])]), fits, `${version}, ${head[i]} and ${head[i + 1]}`);
  }
});

test('groups that are numbers are not taken for the number of joinpoints', async () => {
  const { fits, data, apc } = await exported(6.1), code = file => { const [head, ...rows] = cells(file); return [[head[0], 'Stage', ...head.slice(1)], ...rows.map(r => [r[0], 1, ...r.slice(1)])]; };
  const named = Object.fromEntries(Object.entries(fits).map(([k, v]) => [k + ', 1', v])), [head, ...rows] = code(apc);
  for (let i = 0; i < head.length - 1; i++) close(readFiles([as(data, code(data)), as(apc, [[...head.slice(0, i), head[i] + head[i + 1], ...head.slice(i + 2)], ...rows])]), named, head[i]);
});

test('p-values written as <0.001, also when one sits on the other side of the limit', async () => {
  const { fits, data, apc } = await exported(6.1), rows = cells(apc).map((r, i) => i && +r[9] < .001 ? [...r.slice(0, 9), '<0.001', r[10]] : r), r = readFiles([data, as(apc, rows)]);
  assert.ok(rows.some(r => r[9] === '<0.001')); close(r, fits, '<0.001'); assert.ok(r.groups.some(g => g.segments.some(s => s.p === 0)));
});

// The same run with 2020 left out: the rates have a row for it, with the height of the line in that year
async function without2020({ remark, flags = true, changes = true }) {
  const { data, apc } = await exported(6.1), [head, ...rows] = cells(data), [top] = cells(apc), fits = {}, lines = [], list = [], sizes = [['Sex', 'Model', '#Obs', 'Segment', 'Slope Estimate']];
  for (const g of EXAMPLE) {
    const use = g.points.filter(p => p.year !== 2020), t = fits[g.name] = await trend({ years: use.map(p => p.year), rates: use.map(p => p.rate), errors: use.map(p => p.se) });
    for (const r of rows.filter(r => r[0] === g.name)) {
      const year = +r[1], turn = t.segments.slice(1).findIndex(s => s.from === year), out = year === 2020;
      lines.push([...r.slice(0, 3), rateAt(t.segments, year).toFixed(5), r[4], ...flags ? [turn >= 0 ? `Joinpoint ${turn + 1}` : out ? remark : 'NA'] : [], ...changes ? [turn >= 0 || out ? 'NA' : t.segments.find(s => year <= s.to).apc.toFixed(5)] : []]);
    }
    t.segments.forEach((s, i) => list.push([g.name, t.k, i, s.from, s.to, ...[s.apc, s.low, s.high].map(v => v.toFixed(4)), +(s.p < .05), s.p.toFixed(6), '9.9']));
    sizes.push([g.name, t.k, use.length, 0, '-0.01']);
  }
  return { fits, files: [as(data, [[...head.slice(0, 5), ...flags ? ['Flag'] : [], ...changes ? ['APC'] : []], ...lines]), as(apc, [top, ...list])], sizes: { name: 'run.Export.Model.Estimates.txt', text: write(sizes) } };
}

test('a year that Joinpoint left out', async () => {
  for (const how of [{ remark: 'Excluded' }, { remark: 'NA' }, { flags: false }, { remark: 'NA', changes: false }, { flags: false, changes: false }]) {
    const { fits, files, sizes } = await without2020(how), r = readFiles(files), say = JSON.stringify(how); close(r, fits, say);
    assert.equal(r.groups[0].points.length, EXAMPLE[0].points.length, say);
    for (const p of r.groups[0].points) assert.ok(Math.abs(rateAt(r.groups[0].segments, p.year) / rateAt(fits.Male.segments, p.year) - 1) < 1e-4, say);
    if (how.changes !== false) { assert.deepEqual(r.leftOut, [2020]); assert.match(r.notes.join(' '), /Joinpoint left out 2020\./); }
    else { assert.deepEqual(r.leftOut, []); assert.match(readFiles([...files, sizes]).notes.join(' '), /Joinpoint left out a year, but the files do not say which/); }
  }
  // The data file alone, and a year that has no height of the line
  for (const how of [{ remark: 'Excluded' }, { remark: 'NA' }, { flags: false }]) { const { fits, files } = await without2020(how); assert.deepEqual(readFiles([files[0]]).groups.map(g => g.segments.map(s => s.to)), Object.values(fits).map(t => t.segments.map(s => s.to)), JSON.stringify(how)); }
  const { fits, files } = await without2020({ remark: 'NA' }), r = readFiles([as(files[0], cells(files[0]).map(r => r[1] === '2020' ? [...r.slice(0, 3), 'NA', ...r.slice(4)] : r)), files[1]]); close(r, fits, 'no height'); assert.deepEqual(r.leftOut, [2020]);
});

test('years that were left out at the end lie beyond the line', async () => {
  const { data, apc } = await exported(6.1), last = EXAMPLE[0].points.at(-1).year, more = cells(data).flatMap((r, i, all) => [r, ...all[i + 1]?.[0] !== r[0] && i ? [[r[0], last + 1, '30.00000', r[3], r[4], 'NA', 'NA', r[7], r[8]]] : []]);
  const r = readFiles([as(data, more), apc]); assert.deepEqual(r.leftOut, [last + 1]);
  for (const g of r.groups) { assert.equal(g.segments.at(-1).to, last); assert.deepEqual(g.points.filter(p => p.out).map(p => p.year), [last + 1]); }
});

test('an APC file that holds every model, and a data file that lost its joinpoints', async () => {
  const { fits, data, apc } = await exported(6.1), [head, ...rows] = cells(apc), other = Object.keys(fits).flatMap(name => [[name, 0, 0, 2000, 2021, '-9.0000', '-9.5000', '-8.5000', 1, '0.000001', '-9.9']]);
  const all = as(apc, [head, ...other, ...rows]), lost = as(data, cells(data).map(r => r.slice(0, 7).map((c, i) => /^Joinpoint \d/.test(c) ? 'NA' : c)));
  const bare = as(data, cells(data).map((r, i) => r.slice(0, 7).map((c, j) => i && j > 4 ? 'NA' : c))); // as in version 6.0.0
  for (const [f, say] of [[data, 'every model'], [lost, 'no flags'], [bare, 'no changes']]) { const r = readFiles([f, all]); close(r, fits, say); assert.deepEqual(r.leftOut, [], say); }
  assert.throws(() => readFiles([lost]), /If you did not use that model, open the APC file too/);
});

test('numbers written with a decimal comma', async () => {
  const { fits, data, apc } = await exported(5.3), comma = f => ({ name: f.name, text: f.text.replaceAll('.', ',') }); close(readFiles([comma(data), comma(apc)]), fits, 'decimal commas');
  const r = read(table(['Year', 'Rate', 'SE'], (y, i) => [y, `${60 - i},${i}`, '1,25'], ';')); assert.deepEqual(r.groups[0].points[3], { year: 2008, rate: 57.3, se: 1.25 });
  assert.equal(read(table(['Year', 'Rate', 'Cases'], (y, i) => [y, `${60 - i}.5`, '1,250'])).groups[0].points[0].rate, 60.5);
});

test('files that do not belong together, and models that the chart cannot show', async () => {
  const { data, apc } = await exported(6.1), [head, ...rows] = cells(apc);
  assert.throws(() => readFiles([data, as(apc, [head, ...rows.map(r => [...r.slice(0, 5), (+r[5] + 3).toFixed(4), ...r.slice(6)])])]), /do not follow the trends in the APC file\. Check that the files come from the same run/);
  assert.match(readFiles([data, as(apc, [head, ...rows.map(r => ['Both', ...r.slice(1)])])]).notes.join(' '), /The APC file is for other groups/);
  assert.throws(() => readFiles([as(data, cells(data).map((r, i) => i ? r : r.map(c => c === 'APC' ? 'Slope' : c)))]), /used a straight line model/);
  assert.throws(() => readFiles([as(data, cells(data).map(r => [...r.slice(0, 5)]))]), /does not have the columns/);
});

test('prepare keeps the weights', () => { const s = prepare([2000, 2001, 2002], [10, 20, 40], [1, 4, 2]); assert.deepEqual([...s.root], [10, 5, 20]); });
