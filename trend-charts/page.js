// The trend chart maker's page. The math is in trends.js, the drawing in figure.js,
// reading tables and Joinpoint files in read.js, and saving pictures in save.js.
import { average, rateAt, roomFor, trend, usualMost } from './trends.js';
import { FONT, draw, signed, sure } from './figure.js';
import { readFiles } from './read.js';
import { detail, fileName, handOver, toCsv, toPng, toSvg } from './save.js';
import { EXAMPLE } from './example.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const listed = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const value = id => $('#' + id).value, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TOOL = 'Trend Chart Maker (omar-rosales.github.io/trend-charts)', MANY = 12, SHUFFLES = 4499;

let data, results = [], figure = null, longTable = false, turn = 0, before = null, nextId = 1;

// ---- what goes into the trends ----

function leftOut() {
  const years = new Set();
  for (const [, a, b] of value('f-out').matchAll(/(\d{4})(?:\s*(?:-|\u2013|to)\s*(\d{4}))?/g)) for (let y = +a; y <= +(b || a) && years.size < 200; y++) years.add(y);
  return years;
}
const METHOD = {
  wbic: ['the weighted BIC', 'the weighted Bayesian information criterion'],
  shuffle: ['a permutation test', `a permutation test with ${SHUFFLES.toLocaleString('en-US')} permutations and an overall significance level of 0.05`],
  bic: ['BIC', 'the Bayesian information criterion'],
  bic3: ['BIC3', 'the BIC3 criterion'],
};
const fitted = new Map(); // results that are already known, so that only new questions take time
async function work(g, pause) {
  const out = leftOut(), points = g.points.map(p => ({ ...p, out: !!p.out || out.has(p.year) })), r = { id: g.id, name: g.name.trim() || 'Unnamed group', points };
  if (data.from === 'joinpoint') return Object.assign(r, { segments: g.segments, averages: g.averages });
  const use = points.filter(p => !p.out), zero = use.filter(p => !(p.rate > 0)).map(p => p.year), n = use.length;
  if (n < 4) return Object.assign(r, { problem: `It needs at least 4 years with a rate, and it has ${n}.` });
  if (zero.length) return Object.assign(r, { problem: `The rate is 0 in ${listed(zero.length > 4 ? [...zero.slice(0, 3), 'other years'] : zero)}. The fit works on the logarithm of the rate, and 0 has none. Combine years or areas, or leave ${zero.length > 1 ? 'those years' : 'that year'} out.` });

  const weighted = use.every(p => p.se > 0), least = +value('f-least'), method = value('f-choose'), room = Math.max(0, Math.min(roomFor(n, least, least), Math.floor((n - 3) / 3)));
  const choose = method in METHOD ? method : Math.min(+method, room), most = Math.min(room, value('f-most') === '' ? usualMost(n) : +value('f-most'));
  const key = JSON.stringify([use.map(p => [p.year, p.rate, weighted ? p.se : 0]), choose, most, least]);
  if (!fitted.has(key)) fitted.set(key, await trend({ years: use.map(p => p.year), rates: use.map(p => p.rate), errors: weighted ? use.map(p => p.se) : null }, { choose, most, ends: least, between: least, draws: SHUFFLES, pause }));
  const t = fitted.get(key), last = use.at(-1).year, since = last - (+value('f-recent') - 1);
  Object.assign(r, { weighted, k: t.k, most: t.most, segments: t.segments, averages: [t.overall, ...value('f-recent') && since > use[0].year ? [average(t.segments, t.df, since, last)] : []] });
  if (method in METHOD && t.fits.length > 1) r.close = closeCall(t, method, n);
  else if (!(method in METHOD) && +method > room) r.short = room;
  return r;
}
// Tells when another number of joinpoints would have been almost as good
function closeCall(t, method, n) {
  if (method === 'shuffle') { const near = t.tests.find(x => Math.abs(x.p - x.level) < .2 * x.level); return near ? [near.few, near.many] : null; }
  const next = t.fits.filter(f => f.k !== t.k).reduce((a, b) => b[method] < a[method] ? b : a), best = t.fits.find(f => f.k === t.k);
  return n * (next[method] - best[method]) < 1 ? [t.k, next.k].sort((a, b) => a - b) : null;
}

const STALE = Symbol('a newer change came in');
async function update() {
  const mine = ++turn, list = data.groups.filter(g => g.on), got = [], busy = $('#busy');
  let last = performance.now(), at = 0;
  const pause = async part => {
    if (performance.now() - last < 60) return;
    busy.textContent = `Fitting ${list.length > 1 ? `trend ${at + 1} of ${list.length}` : 'the trend'}${part ? `, this test ${Math.round(part * 100)}%` : ''}`; busy.hidden = false;
    await new Promise(go => setTimeout(go)); last = performance.now();
    if (mine !== turn) throw STALE;
  };
  try { for (const g of list) { got.push(await work(g, pause)); at++; await pause(); } } catch (e) { if (e === STALE) return; busy.hidden = true; throw e; }
  if (mine !== turn) return;
  results = got; busy.hidden = true;
  show(); numbers(); words();
}

// ---- the chart ----

const pen = document.createElement('canvas').getContext('2d'), widths = new Map();
function measure(text, size, bold) {
  const key = (bold ? 'b' : '') + text;
  if (!widths.has(key)) { pen.font = `${bold ? '700 ' : ''}100px ${FONT}`; widths.set(key, pen.measureText(text).width / 100); if (widths.size > 4000) widths.clear(); }
  return (widths.get(key) ?? pen.measureText(text).width / 100) * size;
}
const paper = $('#paper'), tip = $('#tip');
// Sizes are in pixels, 96 to the inch. Journals want 600 dots per inch.
const paperSize = points => f => `${+(f.width / 96).toFixed(1)} by ${+(f.height / 96).toFixed(1)} inches at ${Math.round(f.dpi * detail(f, f.scale) / f.scale)} dots per inch, with ${points}-point text.${f.height > 960 ? ' That is taller than a journal page, so show fewer groups.' : ''}`;
const screenSize = shape => f => { const k = detail(f, f.scale); return `${Math.round(f.width * k)} by ${Math.round(f.height * k)} dots. ${f.height > f.want + 1 ? `So many groups do not fit ${shape}, so show fewer of them.` : `It fills ${shape}.`}`; };
const SIZES = {
  page: { width: 648, text: 12, least: 10.6, pad: 12, scale: 6.25, dpi: 600, say: paperSize(9) },
  column: { width: 318, text: 10.67, least: 9.4, pad: 9, scale: 6.25, dpi: 600, say: paperSize(8) },
  slide: { width: 1184, height: 624, text: 26, least: 23, pad: 48, share: .35, scale: 2, dpi: 192, say: screenSize('a slide') },
  post: { width: 1104, height: 1104, text: 36, least: 32, pad: 48, scale: 1.8, dpi: 173, say: screenSize('a square post') },
};
function sizeNow() {
  const w = Math.max(250, $('#drawing').clientWidth);
  return SIZES[value('s-size')] || { width: w - 16, text: 13, pad: 8, scale: 3, dpi: 288, say: () => 'Drawn to fit this screen.' };
}
function show() {
  const good = results.filter(r => !r.problem), groups = good.map(r => ({ name: r.name, points: r.points, segments: r.segments }));
  // Eight colors are as many as people can tell apart, so a bigger group chart highlights one of them
  let focus = good.findIndex(r => r.id === +value('l-focus')), layout = value('l-layout');
  if (layout === 'auto') layout = good.length > 5 && focus < 0 ? 'many' : 'one';
  const forced = layout === 'one' && focus < 0 && good.length > 8; if (forced) focus = 0;
  chooseFocus(good, forced);
  for (const s of ['#layoutbox', '#focusbox']) $(s).hidden = good.length < 2;
  paper.classList.toggle('none', !good.length); tip.hidden = true;
  if (!good.length) { figure = null; $('#drawing').replaceChildren(make('p', {}, data.groups.some(g => g.on) ? 'No group has a trend to draw yet. The reason is listed below.' : 'Choose at least one group to draw.')); $('#takebar').hidden = true; return; }
  const size = sizeNow();
  figure = draw(groups, { title: value('l-title').trim(), unit: value('l-unit').trim(), source: value('l-source').trim(), layout: focus >= 0 ? 'one' : layout, axis: value('l-axis'), colors: value('l-colors'), focus: focus >= 0 ? groups[focus].name : null, timeline: $('#l-timeline').checked }, size, measure);
  Object.assign(figure, { scale: size.scale, dpi: size.dpi, want: (size.height || 0) + 2 * size.pad });
  const box = $('#drawing'); box.innerHTML = figure.svg; // every name in it is already made safe in figure.js
  const svg = box.firstChild, years = good.flatMap(r => r.points.map(p => p.year));
  svg.style.maxWidth = figure.width + 'px'; svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${value('l-title').trim() || 'Trend chart'}. ${value('l-unit').trim() || 'Rate'} from ${Math.min(...years)} to ${Math.max(...years)} for ${listed(good.length > 6 ? [...good.slice(0, 5).map(r => r.name), `${good.length - 5} other groups`] : good.map(r => r.name))}. The table below has the same trends in numbers.`);
  $('#takebar').hidden = false;
  $('#sizesay').textContent = size.say(figure) + (figure.width > box.clientWidth + 4 ? ' It is shown smaller here.' : '');
}
function chooseFocus(good, forced) {
  const select = $('#l-focus'), now = select.value;
  select.replaceChildren(...forced ? [] : [make('option', { value: '' }, 'All the same')], ...good.map(r => make('option', { value: r.id }, r.name)));
  select.value = good.some(r => String(r.id) === now) ? now : forced ? good[0].id : '';
}

// Point at a dot or tap it to see its numbers. The bars under the chart answer too.
const round = v => { const d = Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 1 ? 2 : 3; return v.toFixed(d); };
const pText = p => Number.isNaN(p) ? '' : p < .001 ? '<0.001' : p.toFixed(p < .0995 && p > .0005 ? 3 : 2);
const range = (low, high) => Number.isNaN(low) || Number.isNaN(high) ? '' : `${signed(low)} to ${signed(high)}`;
const chance = q => !Number.isNaN(q.p) ? pText(q.p) : q.sure === undefined ? '' : q.sure ? '<0.05' : 'not significant';
function point(e) {
  const svg = $('#drawing svg'); if (!svg || !figure) return;
  const b = svg.getBoundingClientRect(), k = b.width / figure.width, x = (e.clientX - b.left) / k - figure.pad, y = (e.clientY - b.top) / k - figure.pad, reach = 22 / k;
  let best = null, near = reach;
  for (const h of figure.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < near) { near = d; best = { x: h.x, y: h.y, lines: [`${h.group}, ${h.year}`, `Observed ${round(h.rate)}`, `${h.beyond ? 'The trend, continued' : 'Trend'} ${round(h.trend)}`, ...h.out ? ['Left out of the trend'] : []] }; } }
  if (!best) for (const h of figure.bars) if (x >= h.x0 - 2 && x <= h.x1 + 2 && y >= h.y0 && y <= h.y1) { const q = results.find(r => !r.problem && r.name === h.group).segments[h.i], i = range(q.low, q.high), p = chance(q); best = { x: (h.x0 + h.x1) / 2, y: h.y0, lines: [`${h.group}, ${q.from} to ${q.to}`, `${signed(q.apc)}% per year`, ...i ? [`95% interval ${i}`] : [], ...p ? [/^\D+$/.test(p) ? 'Not significant' : `p ${p.startsWith('<') ? '< ' + p.slice(1) : '= ' + p}`] : []] }; }
  tip.hidden = !best; if (!best) return;
  tip.replaceChildren(...best.lines.map((l, i) => make(i ? 'span' : 'b', {}, l)));
  const p = paper.getBoundingClientRect(), left = b.left - p.left + (best.x + figure.pad) * k, top = b.top - p.top + (best.y + figure.pad) * k, w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(6, Math.min(p.width - w - 6, left - w / 2)) + 'px'; tip.style.top = (top - h - 12 < 0 ? top + 14 : top - h - 12) + 'px';
}
paper.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') point(e); });
paper.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') tip.hidden = true; });
paper.addEventListener('click', point);

// ---- the same trends as a table ----

const spell = q => `${q.from} to ${q.to}`;
function numbers() {
  const box = $('#table'), body = r => {
    const turns = (r.segments || []).slice(1).map(q => q.from), head = make('th', { colSpan: 4, scope: 'rowgroup' }, make('b', {}, r.name), make('span', {}, r.problem || (turns.length ? `The trend changed in ${listed(turns)}` : 'One steady trend')));
    const row = (q, change, label, mean) => { const th = make('th', { scope: 'row' }, label); return make('tr', { className: mean ? 'mean' : '' }, th, make('td', {}, `${signed(change)}%`), make('td', {}, range(q.low, q.high)), make('td', {}, chance(q))); };
    return make('tbody', {}, make('tr', { className: 'who' + (r.problem ? ' none' : '') }, head), ...r.problem ? [] : [...r.segments.map(q => row(q, q.apc, spell(q))), ...r.averages.filter((a, i) => r.segments.length > 1 || i).map(a => row(a, a.aapc, `Average, ${spell(a)}`, true))]);
  };
  const th = label => make('th', { scope: 'col' }, label);
  const table = make('table', { className: 'trends' }, make('thead', {}, make('tr', {}, th('Years'), th('Change per year'), th('95% interval'), th('p'))), ...(longTable ? results : results.slice(0, MANY)).map(body)); table.setAttribute('aria-labelledby', 'h-out');
  const rest = make('button', { type: 'button', className: 'textbtn', onclick: () => { longTable = true; numbers(); } }, `Show all ${results.length} groups`);
  box.replaceChildren(...results.length ? [table] : [], ...results.length > MANY && !longTable ? [rest] : []);
  for (const s of ['#actions', '#take']) $(s).hidden = !results.some(r => !r.problem);

  const notes = [], close = results.filter(r => r.close), short = results.filter(r => r.short !== undefined);
  if (close.length) notes.push(close.length > 3 ? `For ${close.length} groups, such as ${close[0].name}, another number of joinpoints fits almost as well. Small changes in the rates could move the joinpoints.` : `${listed(close.map(r => `${r.name} fits almost as well with ${r.close[0]} as with ${count(r.close[1], 'joinpoint')}`))}. Small changes in the rates could tip the choice.`);
  if (short.length) notes.push(`${listed(short.slice(0, 3).map(r => r.name))} ${short.length > 1 ? 'have' : 'has'} too few years for that many joinpoints, so the fit uses ${listed([...new Set(short.map(r => r.short))])}.`);
  $('#notes').replaceChildren(...notes.map(n => make('p', {}, n)));
}

// ---- the words that go with the figure ----

function words() {
  const good = results.filter(r => !r.problem), joinpoint = data.from === 'joinpoint', out = [...leftOut()].filter(y => good.some(r => r.points.some(p => p.year === y))), gone = out.length ? `${listed(out.length > 6 ? ['Some years'] : out)} ${out.length > 1 ? 'were' : 'was'} left out of the ${good.length > 1 ? 'trends' : 'trend'}.` : '';
  const years = good.flatMap(r => r.points.map(p => p.year)), from = Math.min(...years), to = Math.max(...years), star = good.some(r => r.segments.some(sure)), hollow = good.some(r => r.segments.some(q => !sure(q)));
  $('#fitbox').hidden = joinpoint;
  const most = [...new Set(good.map(r => r.most))], method = value('f-choose'), open = method in METHOD, weighted = good.every(r => r.weighted);
  $('#setline').textContent = !good.length ? '' : joinpoint ? `These are the trends that Joinpoint${data.version ? ' ' + data.version : ''} found.` : `${open ? `Joinpoints chosen by ${METHOD[method][0]}, up to ${Math.max(...most)}.` : `Fitted with ${count(+method, 'joinpoint')}.`}${gone ? ' ' + gone : ''}`;
  if (!good.length) return;
  const unit = value('l-unit').trim() || 'Rate', rings = good.some(r => r.points.some(p => p.out));
  $('#caption').textContent = `${unit}, ${from} to ${to}. Dots are observed rates and lines are joinpoint trends.${$('#l-timeline').checked ? ` The numbers below the chart are the percent change per year in each period${star ? ', and an asterisk marks those that differ from zero (p < 0.05)' : ''}${hollow ? star ? '. Hollow bars mark the others' : '. None of them differ from zero' : ''}.` : ''}${rings ? ` Open circles were left out of the ${good.length > 1 ? 'trends' : 'trend'}.` : ''}`;
  const least = +value('f-least'), spans = good[0].averages.map(a => spell(a));
  $('#methods').textContent = joinpoint
    ? `Trends were fitted with the Joinpoint Regression Program${data.version ? `, version ${data.version}` : ''} (National Cancer Institute). The figure was drawn with the ${TOOL}.`
    : `Trends were fitted by joinpoint regression on the logarithm of the rates${weighted ? ', weighted by their standard errors' : ', with every year weighted equally'}. ${open ? `Up to ${most.length > 1 ? `${Math.min(...most)} to ${Math.max(...most)}` : count(most[0], 'joinpoint')}${most.length > 1 ? ' joinpoints' : ''} ${most.length === 1 && most[0] === 1 ? 'was' : 'were'} allowed, and the number was chosen with ${METHOD[method][1]}` : `The number of joinpoints was set to ${good[0].k}`}. At least ${least} observations were required before, between and after joinpoints. The results are the annual percent change (APC) in each segment and the average annual percent change (AAPC) over ${listed(spans)}, with parametric 95% confidence intervals.${gone ? ' ' + gone : ''} The calculations follow the methods that the National Cancer Institute documents for its Joinpoint program and were done with the ${TOOL}.`;
}

// ---- taking it away ----

const done = (button, text) => { const was = button.dataset.was ||= button.textContent; button.textContent = text; clearTimeout(button.timer); button.timer = setTimeout(() => { button.textContent = was; }, 1800); };
const named = end => fileName(value('l-title'), end);
async function give(button, name, blob) { try { done(button, await handOver(name, await blob) ? 'Saved' : 'Not saved'); } catch (e) { done(button, 'Not saved'); tell([e.message], false, true); } }
$('#png').onclick = e => give(e.target, named('.png'), toPng(figure, figure.scale, figure.dpi));
$('#svg').onclick = e => give(e.target, named('.svg'), toSvg(figure));
$('#copypic').onclick = async e => {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(figure, Math.min(figure.scale, 3), 288) })]); done(e.target, 'Copied'); } catch { done(e.target, 'Blocked by this browser'); }
};
async function copy(button, text, html) {
  try {
    // With HTML, the table stays a table in Word and Outlook
    if (html && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    else await navigator.clipboard.writeText(text);
    done(button, 'Copied');
  } catch { try { await navigator.clipboard.writeText(text); done(button, 'Copied'); } catch { done(button, 'Blocked by this browser'); } }
}
// The same rows for Word and for a CSV file, rounded for reading or with every digit
function rows(pretty) {
  const n = v => Number.isNaN(v) || v === undefined ? '' : pretty ? signed(v) : String(+v.toFixed(5));
  const line = (r, kind, q, change) => [r.name, pretty ? spell(q) : q.from, ...pretty ? [] : [q.to], kind, n(change), ...pretty ? [range(q.low, q.high)] : [n(q.low), n(q.high)], pretty ? chance(q) : Number.isNaN(q.p) ? '' : q.p === 0 ? '<0.001' : String(+q.p.toPrecision(5))];
  return [['Group', ...pretty ? ['Years'] : ['From', 'To'], 'Measure', 'Percent change per year', ...pretty ? ['95% CI'] : ['95% CI low', '95% CI high'], 'p'],
    ...results.filter(r => !r.problem).flatMap(r => [...r.segments.map(q => line(r, 'APC', q, q.apc)), ...r.averages.map(q => line(r, 'AAPC', q, q.aapc))])];
}
$('#copy').onclick = e => {
  const list = rows(true), safe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  copy(e.target, list.map(r => r.join('\t')).join('\n'), '<table>' + list.map((r, i) => '<tr>' + r.map(c => i ? `<td>${safe(c)}</td>` : `<th>${safe(c)}</th>`).join('') + '</tr>').join('') + '</table>');
};
$('#csv').onclick = e => give(e.target, named('-trends.csv'), toCsv(rows(false)));
$('#yearly').onclick = e => give(e.target, named('-by-year.csv'), toCsv([['Group', 'Year', 'Observed rate', 'Standard error', 'Trend', 'Left out'], ...results.filter(r => !r.problem).flatMap(r => r.points.map(p => [r.name, p.year, p.rate, p.se > 0 ? p.se : '', +rateAt(r.segments, p.year).toPrecision(8), p.out ? 'yes' : '']))]));
$('#copycaption').onclick = e => copy(e.target, $('#caption').textContent);
$('#copymethods').onclick = e => copy(e.target, $('#methods').textContent);

// ---- the groups ----

function listGroups() {
  const on = data.groups.filter(g => g.on).length;
  $('#groupsbox summary').textContent = `Choose or rename the groups${data.groups.length > 1 ? ` (${on} of ${data.groups.length})` : ''}`;
  $('#allnone').hidden = data.groups.length < 3;
  $('#groups').replaceChildren(...data.groups.map(g => {
    const pick = make('input', { type: 'checkbox', checked: g.on, onchange: e => { g.on = e.target.checked; counted(); update(); } }), name = make('input', { value: g.name, autocomplete: 'off', oninput: e => { g.name = e.target.value; pick.setAttribute('aria-label', `Show ${g.name}`); update(); } });
    pick.setAttribute('aria-label', `Show ${g.name}`); name.setAttribute('aria-label', `Name of ${g.name}`);
    return make('li', {}, pick, name);
  }));
}
const counted = () => { const n = data.groups.filter(g => g.on).length; $('#groupsbox summary').textContent = `Choose or rename the groups${data.groups.length > 1 ? ` (${n} of ${data.groups.length})` : ''}`; };
$('#allnone').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; for (const g of data.groups) g.on = b.value === 'all'; listGroups(); update(); });

// ---- putting numbers in ----

const CONTROLS = ['l-title', 'l-unit', 'l-source', 'l-layout', 'l-focus', 'l-axis', 'l-colors', 'f-out', 'f-choose', 'f-most', 'f-least', 'f-recent', 's-size'];
const snapshot = () => JSON.stringify({ data, controls: Object.fromEntries(CONTROLS.map(id => [id, value(id)])), timeline: $('#l-timeline').checked });
function restore(text) {
  const s = JSON.parse(text, (k, v) => v === null ? NaN : v); // JSON writes a missing number as null
  data = s.data; nextId = 1 + Math.max(0, ...data.groups.map(g => g.id));
  $('#l-focus').replaceChildren(make('option', { value: s.controls['l-focus'] }));
  for (const id of CONTROLS) $('#' + id).value = s.controls[id];
  $('#l-timeline').checked = s.timeline;
  setUp(); return update();
}
const choosing = () => { $('#mostbox').hidden = !(value('f-choose') in METHOD); $('#choose-help').hidden = value('f-choose') !== 'shuffle'; };
// Joinpoint has already fitted the trends, so there a year can only be marked as left out
function setUp() {
  const ready = data.from === 'joinpoint';
  $('#out-label').textContent = ready ? 'Years that Joinpoint left out' : 'Years to leave out of the trend';
  $('#out-help').textContent = ready ? 'They show as open circles. The trends do not change.' : 'SEER and CDC leave 2020 out of cancer incidence trends.';
  choosing(); listGroups();
}
const keep = () => { before = { was: snapshot(), say: [...$('#say').childNodes] }; };
function tell(lines, undo, bad) {
  const box = $('#say'); box.className = 'say' + (bad ? ' bad' : '');
  box.replaceChildren(...lines.map(l => make('p', {}, l)));
  if (undo) box.lastChild.append(' ', make('button', { type: 'button', className: 'textbtn', onclick: () => { const { was, say } = before; box.className = 'say'; box.replaceChildren(...say); restore(was); } }, 'Undo'));
}
function start(table, controls) {
  longTable = false;
  data = { from: table.from, version: table.version || '', parts: table.parts, groups: table.groups.map((g, i) => ({ ...g, id: nextId++, on: i < MANY })) };
  for (const [id, v] of Object.entries({ 'l-title': '', 'l-source': '', 'l-unit': table.unit || 'Rate', 'l-layout': 'auto', 'l-focus': '', 'l-axis': 'auto', 'f-out': (table.leftOut || []).join(', '), 'f-most': '', ...controls })) $('#' + id).value = v;
  setUp(); return update();
}
function take(files) {
  try {
    const table = readFiles(files, data.from === 'joinpoint' ? data.parts : null), more = table.groups.length - MANY;
    keep(); start(table);
    tell([...table.notes, ...more > 0 ? [`The chart shows the first ${MANY} of ${table.groups.length} groups. Choose others in the chart options.`] : []], true);
    return true;
  } catch (e) { tell([e.message], false, true); return false; }
}

const box = $('#paste'), drawer = $('#drawer'), opener = $('#topaste');
const slide = open => { drawer.hidden = !open; opener.setAttribute('aria-expanded', open); if (open) box.focus(); };
const paste = text => take([{ name: '', text }]);
opener.onclick = () => slide(drawer.hidden);
const read = text => { if (paste(text)) { box.value = ''; slide(false); } else box.value = text; };
box.addEventListener('paste', e => { const text = e.clipboardData?.getData('text/plain'); if (text) { e.preventDefault(); read(text); } });
box.addEventListener('change', () => { if (box.value.trim()) read(box.value); });
document.addEventListener('paste', e => { if (e.target.closest?.('input, textarea')) return; const text = e.clipboardData?.getData('text/plain') || ''; if (/[\t\n]/.test(text.trim())) { e.preventDefault(); if (!paste(text)) { slide(true); box.value = text; } } });

// Joinpoint and SEER*Stat can write files in the older Windows encoding
async function textOf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()), wide = bytes[0] === 0xFF && bytes[1] === 0xFE ? 'utf-16le' : bytes[0] === 0xFE && bytes[1] === 0xFF ? 'utf-16be' : '';
  if (wide) return new TextDecoder(wide).decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
async function openFiles(list) {
  const files = [...list]; if (!files.length) return;
  if (files.some(f => /\.(xlsx?|xlsm|numbers|ods)$/i.test(f.name))) return tell(['That is a spreadsheet file. Save it as CSV first, or copy the cells and paste them.'], false, true);
  take(await Promise.all(files.map(async f => ({ name: f.name, text: await textOf(f) }))));
}
$('#open').onclick = () => $('#file').click();
$('#file').onchange = async e => { await openFiles(e.target.files); e.target.value = ''; };
const sheet = $('.sheet');
sheet.addEventListener('dragover', e => { e.preventDefault(); sheet.classList.add('drop'); });
sheet.addEventListener('dragleave', e => { if (!sheet.contains(e.relatedTarget)) sheet.classList.remove('drop'); });
sheet.addEventListener('drop', e => { sheet.classList.remove('drop'); const { files } = e.dataTransfer, text = e.dataTransfer.getData('text/plain'); if (files.length || text) e.preventDefault(); if (files.length) openFiles(files); else if (text && e.target !== box) paste(text); });

// ---- the options ----

const redraw = () => { show(); words(); };
for (const id of ['l-title', 'l-unit', 'l-source', 'l-layout', 'l-focus', 'l-axis', 'l-colors', 'l-timeline', 's-size']) $('#' + id).addEventListener('input', redraw);
$('#l-layout').addEventListener('input', () => { if (value('l-layout') === 'many') { $('#l-focus').value = ''; redraw(); } });
for (const id of ['f-out', 'f-choose', 'f-most', 'f-least', 'f-recent']) $('#' + id).addEventListener('input', update);
$('#f-choose').addEventListener('input', choosing);

let wide = 0;
new ResizeObserver(() => { const w = paper.clientWidth; if (w === wide || !data) return; wide = w; if (results.length) show(); }).observe(paper);

// A phone starts with a chart drawn for its own screen, and a computer with the size of a journal page
$('#s-size').value = paper.clientWidth < 600 ? 'screen' : 'page';
start({ from: 'rates', groups: EXAMPLE }, { 'l-title': 'Colorectal cancer has been falling more slowly since 2012', 'l-unit': 'New cases per 100,000 people, age-adjusted', 'l-source': 'Source: SEER registries, from the sample data for Joinpoint', 'f-out': '2020' });
tell(['This is an example with colorectal cancer in the SEER registries. Bring your own rates to replace it.']);
window.trendCharts = { save: snapshot, load: restore };
