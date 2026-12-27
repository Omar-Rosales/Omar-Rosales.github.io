// The tables behind the trends: how the number of joinpoints was chosen, the estimates of the chosen model, every pair of
// groups, and the settings as Python code. page.js shows them. The math is in trends.js and every sentence in words.js.
import { signed } from './figure.js';
import { listed, t } from './words.js';
import { name as year } from './time.js';

const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const none = v => v === undefined || v === null || !Number.isFinite(v);
// Numbers for a file keep ten digits, and numbers for the page are short
const exact = v => none(v) ? '' : String(+v.toPrecision(10));
const short = (v, digits = 4) => none(v) ? '' : (v && (Math.abs(v) >= 1e5 || Math.abs(v) < 10 ** -digits) ? v.toExponential(2) : v.toFixed(digits)).replace(/-/g, '−');  // a true minus sign, as in the rest of the page
const chance = p => none(p) ? '' : p < .001 ? '<0.001' : p.toFixed(p < .0995 ? 3 : 2);
// A p in a sentence, and degrees of freedom that have no limit where the intervals come from the normal distribution
const pSaid = p => p < .001 ? '< 0.001' : '= ' + chance(p), free = df => Number.isFinite(df) ? df : 'Inf';
const sizeOf = r => r.series.years.length;

// ---- for files ----

// One row for every number of joinpoints that was tried, as on the Model Selection tab of Joinpoint
export const modelRows = results => [t.modelHeads, ...results.filter(r => r.fits).flatMap(r => r.fits.map(f => {
  const n = sizeOf(r), parameters = 2 * f.k + r.parameters, df = n - parameters;
  return [r.name, f.k, n, parameters, df, exact(f.sse), exact(f.sse / df), exact(f.bic), exact(f.bic3), exact(f.weight), exact(f.wbic), exact(f.mbic), f.k === r.k ? t.yes : ''];
}))];
// One row for every segment of the chosen model, as on the Model Estimates tab of Joinpoint
export const estimateRows = results => [t.estimateHeads, ...results.filter(r => r.estimates).flatMap(r => r.estimates.map(e =>
  [r.name, e.segment, year(e.from), year(e.to), free(e.df), ...[e.intercept, e.slope, e.change ?? {}].flatMap(v => [exact(v.value), exact(v.se), exact(v.t), exact(v.p)]), exact(e.covariance)]))];
// One row for every group with a jump whose size was estimated, as on the Jump Model tab of Joinpoint: the jump itself, which is the
// logarithm of the ratio, and the ratio with its error and interval by the delta method
export const jumpRows = results => [t.jumpHeads, ...results.filter(r => r.jump && !r.jump.known).map(({ name, jump: j }) =>
  [name, exact(j.at), free(j.df), exact(j.value), exact(j.valueSe), exact(Math.log(j.low)), exact(Math.log(j.high)), exact(j.value / j.valueSe), exact(j.p), exact(j.ratio), exact(j.se), exact(j.ratioLow), exact(j.ratioHigh), exact((j.ratio - 1) / j.se), exact(j.ratioP)])];
// Two rows for every pair of groups, one for each test
export const pairRows = found => [t.pairHeads, ...found.flatMap(({ a, b, tests, apart: [d] }) => tests.map(x =>
  [a.name, b.name, t.testNames[x.test], x.alone[0], x.alone[1], x.together, x.k, exact(x.f), exact(x.p), ...d ? [exact(d.difference), exact(d.low), exact(d.high), exact(d.p)] : ['', '', '', '']]))];

// ---- for the page ----

function table(heads, rows, label) {
  const out = make('table', { className: 'trends' }, make('thead', {}, make('tr', {}, ...heads.map(h => make('th', { scope: 'col' }, h)))),
    make('tbody', {}, ...rows.map(r => make('tr', { className: r.on ? 'on' : '' }, ...r.cells.map((c, i) => make(i ? 'td' : 'th', i ? {} : { scope: 'row' }, String(c)))))));
  // On a narrow screen the table scrolls sideways inside its box, so the box can take the keyboard's focus and carries the table's name
  const box = make('div', { className: 'wide', tabIndex: 0 }, out); for (const part of [out, box]) part.setAttribute('aria-label', label); box.setAttribute('role', 'region');
  return box;
}
const withError = v => none(v.value) ? '' : t.withError(short(v.value, 5), short(v.se, 5), chance(v.p));

// What each rule would have chosen, the steps of the permutation test, and both tables for every group
export function showMore(box, list, draws) {
  const parts = list.map(r => {
    const picks = Object.entries(r.choices ?? {}), same = picks.every(([, k]) => k === picks[0][1]);
    return make('section', {}, make('h3', {}, r.name),
      table(t.modelColumns, r.fits.map(f => ({ on: f.k === r.k, cells: [f.k, short(f.sse, 5), short(f.bic), short(f.bic3), short(f.weight, 3), short(f.wbic), short(f.mbic)] })), t.modelsOf(r.name)),
      ...picks.length ? [make('p', {}, same ? t.rulesAgree(picks[0][1]) : t.everyRule(listed(picks.map(([rule, k]) => `${t.ruleNames[rule]} ${k}`))))] : [],
      ...r.tests?.length ? [make('p', {}, t.steps(r.tests.map(s => t.step(s.few, s.many, s.p < .001 ? '< 0.001' : '= ' + chance(s.p), +s.level.toPrecision(3), s.draws < draws ? s.draws.toLocaleString('en-US') : ''))))] : [],
      table(t.estimateColumns, r.estimates.map(e => ({ cells: [t.to(year(e.from), year(e.to)), withError(e.intercept), withError(e.slope), e.change ? withError(e.change) : ''] })), t.estimatesOf(r.name)),
      ...r.jump && !r.jump.known ? [make('p', {}, t.jumpSaid(short(r.jump.value, 5), short(r.jump.valueSe, 5), pSaid(r.jump.p), short(r.jump.ratio), short(r.jump.se), short(r.jump.ratioLow), short(r.jump.ratioHigh), r.jump.df))] : []);
  });
  // With a matrix, the question is whether the scatter around the trend is what the matrix says. Without one, it is whether the errors carry over.
  const flagged = list.filter(r => r.check?.flagged), survey = list.filter(r => r.matrix && r.matrix.df > 0);
  const notes = [...survey.map(r => t.scatterSaid(r.name, short(r.matrix.scatter, 2), pSaid(r.matrix.p), r.matrix.p < .05 ? 1 : r.matrix.p > .95 ? -1 : 0, r.matrix.given)),
    ...flagged.length ? flagged.map(r => t.carries(r.name, r.check.lag1.toFixed(2), r.k, r.check.other)) : list.some(r => r.check && !r.matrix) ? [t.noCarry] : []];
  box.replaceChildren(...parts, ...notes.map(n => make('p', { className: 'check' }, n)));
}

// Every pair of groups: both tests, and how far apart the average changes are
export function showPairs(box, found, { pct, draws, linear, edge, chosen }) {
  const plain = x => `p ${x.p < .001 ? '< 0.001' : '= ' + chance(x.p)}`, test = x => plain(x) + (x.p < edge ? ' *' : '');
  const rows = found.map(({ a, b, tests: [same, side], apart: [d] }) => ({ cells: [t.pairOf(a.name, b.name), test(same), test(side), d ? `${signed(d.difference, 2)} (${t.to(signed(d.low, 2), signed(d.high, 2))}), ${plain(d)}` : ''] }));
  box.replaceChildren(table(t.pairColumns, rows, t.pairColumns[0]), make('p', { className: 'note' }, t.pairsNote(draws, pct, linear, edge)), ...chosen ? [make('p', { className: 'note' }, t.fromData)] : []);
}

// ---- the same settings for the Python version ----

export function pythonCode(o, many) {
  // shared goes to both functions, only to fit_trends and pairs to compare_groups, whose alpha and draws belong to its two tests
  const list = v => `[${v.join(', ')}]`, text = v => `"${v}"`, fixed = typeof o.choose === 'number', shared = [], only = [], pairs = [];
  const add = (to, name, v) => to.push(`${name}=${v}`);
  // Where time is not plain years, the table names each point, and to_time turns the names into numbers. The points that the
  // settings name go through the same function, so that they are the very same numbers.
  const c = o.time, worded = c && (c.dated || c.span), other = c && !worded && c.unit !== 'year', num = v => String(+(+v).toPrecision(12));
  const steps = !worded ? [] : [...c.dated ? [`step="${c.unit}"`] : [], ...c.yearly ? ['per="year"'] : [], ...c.dated && c.unit === 'week' && c.spec.weeks !== 'date' ? [`weeks="${c.spec.weeks}"`] : [], ...c.shift ? [`shift=${c.shift}`] : []];
  const when = points => worded ? `when(${points.map(v => text(c.code(v))).join(', ')})` : list(points.map(String));
  if (worded || other) add(shared, 'year', text('time'));
  if (o.equal) add(shared, 'se', 'None');
  if (o.out.length) add(shared, 'leave_out', when(o.out));
  if (o.choose !== 'wbic') add(shared, 'choose', fixed ? o.choose : text(o.choose));
  if (o.most !== undefined && !fixed) add(shared, 'most', o.most);
  if (o.fewest && !fixed) add(shared, 'fewest', o.fewest);
  if (o.ends !== o.between) { add(shared, 'ends', o.ends); add(shared, 'between', o.between); } else if (o.ends !== 2) add(shared, 'least', o.ends);
  if (o.scale === 'linear') add(shared, 'scale', text('linear'));
  if (o.choose === 'shuffle') {
    if (o.alpha !== .05) add(only, 'alpha', o.alpha); if (o.draws !== 4499) add(only, 'draws', o.draws); if (o.early) add(only, 'stop_early', o.early === 'bvalue' ? text('bvalue') : 'True');
    if (o.seed && o.seed !== 7160) add(shared, 'seed', o.seed);
    if (o.alpha !== o.pairAlpha) add(pairs, 'select_alpha', o.alpha); if (o.draws !== o.pairDraws) add(pairs, 'select_draws', o.draws);
  }
  if (o.pairAlpha !== .05) add(pairs, 'alpha', o.pairAlpha); if (o.pairDraws !== 4499) add(pairs, 'draws', o.pairDraws);
  if (o.recent.length) add(only, 'recent', o.recent.length > 1 ? list(o.recent) : o.recent[0]);
  if (o.periods.length) add(only, 'periods', list(o.periods.map(p => worded ? when(p) : `(${p.join(', ')})`)));
  if (o.intervals === 'resampled') { add(only, 'intervals', text('resampled')); if (o.resamples !== 5001 || o.choose === 'shuffle' && o.draws !== 4499) add(only, 'resamples', o.resamples); if (o.reseed && o.reseed !== 10000) add(only, 'resample_seed', o.reseed); if (o.reseedEach) add(only, 'resample_seed_varies', 'True'); }
  if (o.level !== .95) add(only, 'level', o.level);
  for (const [kind, word] of [['places', 'joinpoint_level'], ['means', 'average_level'], ['jump', 'jump_level']]) if (o.levels?.[kind] !== undefined) add(only, word, o.levels[kind]);
  if (o.phi !== undefined) add(only, 'phi', o.phi === 'estimate' ? text('estimate') : o.phi);
  // The matrices are part of the code, so that it runs as it stands. One group has one matrix, and several have one under each name.
  const survey = o.matrices?.length ? o.matrices : null, rowsOf = (m, pad) => m.map(row => `${pad}[${row.map(v => String(+v.toPrecision(10))).join(', ')}],`);
  if (survey) { add(shared, 'covariance', many > 1 ? 'matrices' : 'matrix'); if (o.errorsAs) { add(only, 'errors_as', text(o.errorsAs)); if (o.designDf) add(only, 'design_df', o.designDf); } }
  if (c && c.size !== 1 && (o.recent.length || o.phi !== undefined)) add(only, 'spacing', String(c.size));
  if (o.jump !== undefined) { add(only, 'jump', worded ? `${when([o.jump])}[0]` : String(o.jump)); if (o.ratio) { add(only, 'ratio', o.ratio); if (o.spread) add(only, 'ratio_se', o.spread); } else if (o.jumpAs) add(only, 'jump_as', text(o.jumpAs)); }
  if (o.finer) add(only, 'finer', o.finer);
  if (o.worth) add(only, 'worth', o.worth);
  // A call with its arguments on as many lines as they need
  const call = (start, args) => { const lines = [start]; for (const a of args) { const next = lines.at(-1) + (lines.at(-1).endsWith('(') ? '' : ', ') + a; if (next.length > 96 && !lines.at(-1).endsWith('(')) { lines[lines.length - 1] += ','; lines.push(' '.repeat(start.length) + a); } else lines[lines.length - 1] = next; } return lines.join('\n') + ')'; };
  return [
    ...survey ? ['import numpy as np'] : [],
    'import pandas as pd',
    `from trend_charts import ${many > 1 ? 'compare_averages, compare_groups, ' : ''}fit_trends${worded ? ', to_time' : ''}`,
    '',
    ...o.fromCounts ? [`# ${t.codeCounts}`] : [],
    `rates = pd.read_csv("rates.csv")    # ${t.codeTable(worded ? 'period' : other ? 'time' : 'year')}`,
    ...!worded && c?.shift ? [`rates["${other ? 'time' : 'year'}"] = rates["${other ? 'time' : 'year'}"] + ${c.shift}    # ${t.codeShift}`] : [],
    ...worded ? [`when = lambda *names: list(to_time(names${steps.map(s => ', ' + s).join('')}))    # ${t.codeTime(year(o.first), num(o.first))}`, 'rates["time"] = when(*rates["period"])'] : [],
    ...!survey ? [] : many > 1 ? [`# ${t.codeMatrix}`, 'matrices = {', ...survey.flatMap(([name, m]) => [`    ${JSON.stringify(name)}: np.array([`, ...rowsOf(m, '        '), '    ]),']), '}'] : [`# ${t.codeMatrix}`, 'matrix = np.array([', ...rowsOf(survey[0][1], '    '), '])'],
    call('trends = fit_trends(', ['rates', ...many > 1 ? ['by="group"'] : [], ...shared, ...only]),
    'print(trends.segments)',
    `print(trends.models)       # ${t.codeModels}`,
    `print(trends.estimates)    # ${t.codeEstimates}`,
    ...many > 1 ? ['', ...o.longPairs ? [`# ${t.codeLong}`, ...(call('print(compare_groups(', ['rates', '"group"', ...shared, ...pairs]) + ')').split('\n').map(line => '# ' + line)] : [`# ${t.codePairs}`, call('print(compare_groups(', ['rates', '"group"', ...shared, ...pairs]) + ')'], `# ${t.codeAverages}`, 'print(compare_averages(trends))'] : [],
  ].join('\n');
}
