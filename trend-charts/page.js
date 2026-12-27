// The trend chart maker's page, in English and in Spanish. The math is in trends.js, the drawing in figure.js,
// reading tables and Joinpoint files in read.js, saving pictures in save.js, and every sentence in words.js.
// The language is the one that the page itself is written in.
import { compareAverages, comparePair, PAIR_LIMIT, pairWork, prepare, rateAt, roomFor, trend, usualMost } from './trends.js';
import { digitsOf, draw, FONT, signed, sure } from './figure.js';
import { readFiles } from './read.js';
import { detail, fileName, handOver, toCsv, toPng, toSvg } from './save.js';
import { EXAMPLE } from './example.js';
import { listed, stepName, t } from './words.js';
import { ageRows, clusterRows, estimateRows, jumpRows, modelRows, pairRows, pythonCode, showClusters, showMore, showPairs } from './more.js';
import { assign, partOf, readMatrices } from './matrix.js';
import { clusterAges, SEER_AGES, seerCoded } from './ages.js';
import { name, time, useTime } from './time.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const value = id => $('#' + id).value, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MANY = 12, SHUFFLES = 4499, RESAMPLES = 5001;

let data, results = [], figure = null, longTable = false, turn = 0, before = null, nextId = 1;

// ---- what goes into the trends ----

// The points that the person wants left out. They type years, or months, quarters, weeks or days as the table of trends shows them.
function leftOut() {
  const c = time(), typed = c.periods(value('f-out'));
  return new Set(typed.length ? data.groups.flatMap(g => g.points.map(p => p.year)).filter(v => c.within(typed, v)) : []);
}
// The options for special cases. Numbers may be written with a decimal comma.
const number = id => { const v = parseFloat(value(id).replace(',', '.')); return v > 0 ? v : undefined; };
function special() {
  const scale = value('f-scale'), typed = scale === 'log' ? time().periods(value('f-jump')) : [], jump = typed.length === 1 ? typed[0][0] : undefined, ratio = jump !== undefined && number('f-ratio'), phi = value('f-phi');
  // A variance-covariance matrix already says how the errors go together, so errors that carry over are not modeled beside it
  const survey = pasted() ? { matrix: true, ...value('f-errors-as') === 'matrix' ? { errorsAs: 'matrix', ...whole('f-design-df') ? { designDf: whole('f-design-df') } : {} } : {} } : phi !== '0' ? { phi: phi === 'estimate' ? phi : +phi } : {};
  return { scale, ...time().size !== 1 ? { spacing: time().size } : {}, finer: +value('f-finer'), intervals: value('f-intervals'), ...number('f-worth') ? { worth: number('f-worth') } : {}, ...survey, ...jump !== undefined ? { jump } : {}, ...ratio ? { ratio, spread: number('f-spread') ?? 0 } : {}, ...jump !== undefined && !ratio && value('f-jump-as') === 'program' ? { jumpAs: 'program' } : {}, ...rulesNow() };
}
// The variance-covariance matrices that someone pasted for estimates from a survey, or null. Reading them again waits for a new text.
let matrixBox = { text: '', blocks: null };
function pasted() { const text = value('f-matrix'); if (text !== matrixBox.text) matrixBox = { text, blocks: text.trim() ? readMatrices(text) : null }; return matrixBox.blocks?.length ? matrixBox.blocks : null; }
// The matrix of one group for the points in its fit, or what is wrong with it. Groups get the matrices in the order of the chart.
function matrixOf(g, points, use) {
  const shown = data.groups.filter(q => q.on), found = assign(pasted(), shown.map(q => q.name)), mine = found.of(shown.indexOf(g));
  if (!mine) return { problem: t.matrixNone };
  if (mine.problem) return { problem: mine.problem === 'shape' ? t.matrixShape(mine.rows, mine.columns) : t.matrixNumber };
  const part = partOf(mine.matrix, points.length, use.map(p => points.indexOf(p)), points.map(p => p.se));
  return part.problem ? { problem: part.problem === 'size' ? t.matrixSize(part.rows, part.every, part.used) : t.matrixErrors } : part;
}
const matrixSays = { number: 'matrixNumber', diagonal: 'matrixDiagonal', symmetric: 'matrixSymmetric', definite: 'matrixDefinite' };
// The settings that NCI's program keeps on its Method and Parameters tab and in its preferences. They only count where they apply.
const fixedNow = () => !(value('f-choose') in t.rules);
const whole = id => /^\s*\d{1,9}\s*$/.test(value(id)) && +value(id) > 0 ? +value(id) : undefined;  // a seed that someone typed
// The joinpoints, the averages and the jump can have a level of their own. Only those that differ from the main level count.
const LEVELS = [['places', 'f-level-places'], ['means', 'f-level-means'], ['jump', 'f-level-jump']];
const ownLevels = () => { const own = Object.fromEntries(LEVELS.filter(([k, id]) => value(id) && +value(id) !== +value('f-level') && (k !== 'jump' || value('f-jump').trim() && value('f-scale') === 'log')).map(([k, id]) => [k, +value(id)])); return Object.keys(own).length ? { levels: own } : {}; };
const rulesNow = () => ({ level: +value('f-level'), ...ownLevels(), ...+value('f-fewest') && !fixedNow() ? { fewest: +value('f-fewest') } : {}, ...value('f-choose') === 'shuffle' ? { alpha: +value('f-alpha'), draws: +value('f-draws'), ...value('f-early') ? { early: value('f-early') === 'bvalue' ? 'bvalue' : true } : {}, ...whole('f-seed') ? { seed: whole('f-seed') } : {} } : {}, ...value('f-intervals') === 'resampled' ? { resamples: +value('f-resamples'), ...whole('f-reseed') ? { reseed: whole('f-reseed') } : {}, ...value('f-reseed-each') ? { reseedEach: true } : {} } : {} });
const shuffles = () => +value('f-draws') || SHUFFLES, pairDraws = () => +value('c-draws') || SHUFFLES, pairLevel = () => +value('c-alpha') || .05, pct = () => +(100 * +value('f-level')).toFixed(1), edge = () => 1 - +value('f-level') + 1e-12;
// The sentences speak of 95%, which is the usual level. With another level they say that one.
const leveled = (text, level = pct()) => level === 95 ? text : text.replaceAll('95%', level + '%');
// The level of one kind of interval in percent, and a label that names it where it is not the main level
const pctOf = kind => +(100 * (ownLevels().levels?.[kind] ?? +value('f-level'))).toFixed(1), withLevel = (label, kind) => pctOf(kind) === pct() ? label : t.ownLevel(label, pctOf(kind));
// The extra stretches of years for the average change: the last years, or up to seven stretches that the person writes
const lastYears = () => { const pick = value('f-recent'); return pick && pick !== 'own' ? pick.split('+').map(Number) : []; };
// points are the ones that the trend is fitted through, and every holds the ones that were left out too
function span(points, every = points, all = false) {
  const c = time(), e = c.size * 1e-6, first = points[0], last = points.at(-1), out = lastYears().map(n => [last - (n - 1) * c.size, last]).filter(([since]) => since > first + e);
  if (value('f-recent') === 'own') for (const [a, b] of c.periods(value('f-span')).map(p => c.snap(p, every))) if ((all || a >= first - e && b <= last + e) && a < b - e && out.length < 7) out.push([a, b]);
  return out;
}
const fitted = new Map(); // results that are already known, so that only new questions take time
async function work(g, pause) {
  const out = leftOut(), points = g.points.map(p => ({ ...p, out: !!p.out || out.has(p.year) })), r = { id: g.id, name: g.name.trim() || t.noName, points };
  if (data.from === 'joinpoint') return Object.assign(r, { segments: g.segments, averages: g.averages });
  if (g.problem) return Object.assign(r, { problem: g.problem });
  const use = points.filter(p => !p.out), zero = use.filter(p => !(p.rate > 0)).map(p => p.year), n = use.length;
  if (n < 4) return Object.assign(r, { problem: t.tooShort(n) });
  const extra = special(), before = use.filter(p => p.year < extra.jump).length, said = list => list.map(v => name(v, true));
  if (zero.length && extra.scale === 'log') return Object.assign(r, { problem: zero.length > 4 ? t.zero(said(zero.slice(0, 3)), true) : t.zero(said(zero)) });
  if (extra.jump !== undefined && (before < 2 || n - before < 2)) return Object.assign(r, { problem: t.jumpEdge(name(extra.jump, true)) });

  const given = extra.matrix ? matrixOf(g, points, use) : null; if (given?.problem) return Object.assign(r, { problem: given.problem });
  const cov = given?.cov, weighted = !!cov || value('f-weights') !== 'equal' && use.every(p => p.se > 0), least = +value('f-least'), between = +value('f-between'), method = value('f-choose'), room = Math.max(0, Math.min(roomFor(n, least, between), Math.floor((n - (extra.jump !== undefined && !extra.ratio ? 4 : 3)) / 3)));
  const choose = method in t.rules ? method : Math.min(+method, room), most = Math.min(room, value('f-most') === '' ? usualMost(n) : +value('f-most'));
  const ranges = span(use.map(p => p.year), points.map(p => p.year)), series = { years: use.map(p => p.year), rates: use.map(p => p.rate), errors: weighted && !cov ? use.map(p => p.se) : null };
  const key = JSON.stringify([series, choose, most, least, between, extra, ranges, cov]);
  // With a seed for each group, the first group starts from the seed, the second from the seed plus 1 and so on
  const each = extra.reseedEach ? { reseed: (extra.reseed ?? 10000) + Math.max(0, data.groups.indexOf(g)) } : {};
  try { if (!fitted.has(key)) fitted.set(key, await trend(series, { choose, most, ends: least, between, ...extra, ...cov ? { cov } : {}, ...each, ranges, pause })); }
  catch (e) { if (!matrixSays[e?.matrix]) throw e; return Object.assign(r, { problem: t[matrixSays[e.matrix]] }); }
  const f = fitted.get(key);
  // A point without a standard error of its own shows the one that the matrix holds for it
  if (cov) { use.forEach((p, i) => { if (!(p.se > 0)) p.se = Math.sqrt(cov[i][i]); }); Object.assign(r, { cov, matrix: f.matrix }); }
  // What counts as significant follows the level of the intervals
  if (f.level !== .95) for (const q of f.segments) q.sure = q.p < 1 - f.level + 1e-12;
  Object.assign(r, { series, weighted, k: f.k, most: f.most, segments: f.segments, averages: [f.overall, ...f.ranges ?? []], places: f.places, jump: f.jump, phi: f.phi, fits: f.fits, tests: f.tests, estimates: f.estimates, choices: f.choices, check: f.check, parameters: extra.jump !== undefined && !extra.ratio && !extra.jumpAs ? 3 : 2 });
  if (f.most < (method in t.rules ? most : choose)) r.capped = f.most;
  if (method in t.rules && f.fits.length > 1) r.close = closeCall(f, method, n);
  else if (!(method in t.rules) && +method > room) r.short = room;
  return r;
}
// Tells when another number of joinpoints would have been almost as good
function closeCall({ k, fits, tests }, method, n) {
  if (method === 'data') return null;
  if (method === 'shuffle') { const near = tests.find(x => Math.abs(x.p - x.level) < .2 * x.level); return near ? [near.few, near.many] : null; }
  const next = fits.filter(f => f.k !== k).reduce((a, b) => b[method] < a[method] ? b : a), best = fits.find(f => f.k === k);
  return n * (next[method] - best[method]) < 1 ? [k, next.k].sort((a, b) => a - b) : null;
}

// ---- age groups clustered by their trends ----

// From counts by age group, the page can put neighboring age groups with the same trend into clusters, as the Multi-Group
// Clustering of NCI's program does. Each cluster then is a group like any other, with an age-adjusted rate of its own.
const clustering = () => !!data.strata && data.from === 'rates' && value('g-ages') === 'cluster';
let clustered = { key: '', tables: [], setting: null };
const clusterSetting = () => {
  const rule = value('g-rule'), least = /^\s*\d{1,9}\s*$/.test(value('g-least')) ? +value('g-least') : 0;
  return { per: data.per, least, backward: value('g-way') === 'back', out: [...leftOut()].sort((a, b) => a - b), weighted: value('f-weights') !== 'equal', scale: value('f-scale'), choose: rule, ...value('f-most') === '' ? {} : { most: +value('f-most') }, fewest: +value('f-fewest') || 0, ends: +value('f-least'), between: +value('f-between'),
    ...value('g-most') ? { clusters: +value('g-most') } : {}, worth: number('g-worth') ?? 0, ...value('g-weights') === 'own' ? { own: true } : {}, ...rule === 'shuffle' ? { alpha: +value('f-alpha'), draws: shuffles(), ...value('f-early') ? { early: value('f-early') === 'bvalue' ? 'bvalue' : true } : {}, ...whole('f-seed') ? { seed: whole('f-seed') } : {} } : {} };
};
// Clusters the age groups of every group of the table, unless that is already known for these settings. The clusters take the place of the groups.
async function clusterNow(pause, say) {
  const s = data.strata, setting = clusterSetting(), key = JSON.stringify([setting, data.stamp]); if (key === clustered.key) return;
  const codes = seerCoded(s.ages), ages = codes ? SEER_AGES : s.ages, groups = [], tables = [];
  for (const [i, q] of s.cohorts.entries()) {
    say(part => t.clusteringNow(i + 1, s.cohorts.length, Math.round(100 * (part || 0))));
    const r = await clusterAges({ ...q, ages }, { ...setting, to: t.to('', '').trim(), pause }), all = data.plain.find(g => g.name === q.name) ?? data.plain[i];
    if (r.problem) { groups.push({ name: all.name, points: all.points, problem: r.problem === 'few' ? t.clusterFew(setting.least) : t.clusterPeople }); continue; }
    for (const c of r.clusters) groups.push({ name: q.name && s.cohorts.length > 1 ? `${q.name}, ${t.agesNamed(c.name, true)}` : t.agesNamed(c.name), points: c.points.map(p => ({ year: p.year, rate: p.rate, se: p.se > 0 ? p.se : NaN })) });
    tables.push({ name: all.name, ...r, joined: r.before.length < ages.length });
  }
  // A cluster that was there before keeps its place in the chart, its name if someone changed it, and whether it is shown
  const before = new Map(data.groups.filter(g => g.was).map(g => [g.was, g])), kept = g => before.get(g.name);
  data.groups = groups.map(g => ({ ...g, was: g.name, id: kept(g)?.id ?? nextId++, on: kept(g)?.on ?? true, name: kept(g)?.name ?? g.name })); clustered = { key, tables, setting, codes }; listGroups();
}

const STALE = Symbol('a newer change came in');
async function update() {
  const mine = ++turn, got = [], busy = $('#busy');
  let last = performance.now(), at = 0, list = [], saying = part => t.fitting(at + 1, list.length, part ? Math.round(part * 100) : 0);
  const pause = async part => {
    if (performance.now() - last < 60) return;
    busy.textContent = saying(part); busy.hidden = false;
    await new Promise(go => setTimeout(go)); last = performance.now();
    if (mine !== turn) throw STALE;
  };
  try {
    if (clustering()) { const fitting = saying; await clusterNow(pause, text => { saying = text; }); saying = fitting; }
    else if (data.plain && data.groups !== data.plain) { data.groups = data.plain; clustered = { key: '', tables: [], setting: null }; listGroups(); }
    if (mine !== turn) return;
    list = data.groups.filter(g => g.on);
    for (const g of list) { got.push(await work(g, pause)); at++; await pause(); }
  } catch (e) { if (e === STALE) return; busy.hidden = true; throw e; }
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
const paperSize = points => f => t.onPaper(f.width / 96, f.height / 96, Math.round(f.dpi * detail(f, f.scale) / f.scale), points, f.height > 960);
const screenSize = shape => f => { const k = detail(f, f.scale); return t.onScreen(Math.round(f.width * k), Math.round(f.height * k), shape, f.height > f.want + 1); };
const SIZES = {
  page: { width: 648, text: 12, least: 10.6, pad: 12, scale: 6.25, dpi: 600, say: paperSize(9) },
  column: { width: 318, text: 10.67, least: 9.4, pad: 9, scale: 6.25, dpi: 600, say: paperSize(8) },
  slide: { width: 1184, height: 624, text: 26, least: 23, pad: 48, share: .35, scale: 2, dpi: 192, say: screenSize(t.slide) },
  post: { width: 1104, height: 1104, text: 36, least: 32, pad: 48, scale: 1.8, dpi: 173, say: screenSize(t.post) },
};
function sizeNow() {
  const w = Math.max(250, $('#drawing').clientWidth);
  return SIZES[value('s-size')] || { width: w - 16, text: 13, pad: 8, scale: 3, dpi: 288, say: () => t.thisScreen };
}
function show() {
  const good = results.filter(r => !r.problem), groups = good.map(r => ({ name: r.name, points: r.points, segments: r.segments, jump: r.jump }));
  // Eight colors are as many as people can tell apart, so a bigger group chart highlights one of them
  let focus = good.findIndex(r => r.id === +value('l-focus')), layout = value('l-layout');
  if (layout === 'auto') layout = good.length > 5 && focus < 0 ? 'many' : 'one';
  const forced = layout === 'one' && focus < 0 && good.length > 8; if (forced) focus = 0;
  chooseFocus(good, forced);
  for (const s of ['#layoutbox', '#focusbox']) $(s).hidden = good.length < 2;
  paper.classList.toggle('none', !good.length); tip.hidden = true;
  if (!good.length) { figure = null; $('#drawing').replaceChildren(make('p', {}, data.groups.some(g => g.on) ? t.noTrend : t.noGroup)); $('#takebar').hidden = true; return; }
  const size = sizeNow();
  figure = draw(groups, { title: value('l-title').trim(), unit: value('l-unit').trim(), source: value('l-source').trim(), layout: focus >= 0 ? 'one' : layout, axis: value('l-axis'), colors: value('l-colors'), focus: focus >= 0 ? groups[focus].name : null, timeline: $('#l-timeline').checked }, size, measure);
  Object.assign(figure, { scale: size.scale, dpi: size.dpi, want: (size.height || 0) + 2 * size.pad });
  const box = $('#drawing'); box.innerHTML = figure.svg; // every name in it is already made safe in figure.js
  const svg = box.firstChild, years = good.flatMap(r => r.points.map(p => p.year));
  svg.style.maxWidth = figure.width + 'px'; svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', t.picture(value('l-title').trim(), value('l-unit').trim(), name(Math.min(...years)), name(Math.max(...years)), good.slice(0, good.length > 6 ? 5 : 6).map(r => r.name), good.length > 6 ? good.length - 5 : 0));
  $('#takebar').hidden = false;
  $('#sizesay').textContent = size.say(figure) + (figure.width > box.clientWidth + 4 ? ' ' + t.smaller : '');
}
function chooseFocus(good, forced) {
  const select = $('#l-focus'), now = select.value;
  select.replaceChildren(...forced ? [] : [make('option', { value: '' }, t.allSame)], ...good.map(r => make('option', { value: r.id }, r.name)));
  select.value = good.some(r => String(r.id) === now) ? now : forced ? good[0].id : '';
}

// Point at a dot or tap it to see its numbers. The bars under the chart answer too.
const round = v => { const d = Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 1 ? 2 : 3; return v.toFixed(d); };
const pText = p => Number.isNaN(p) ? '' : p < .001 ? '<0.001' : p.toFixed(p < .0995 && p > .0005 ? 3 : 2);
const range = (low, high, digits = 1) => Number.isNaN(low) || Number.isNaN(high) ? '' : t.to(signed(low, digits), signed(high, digits));
const chance = q => !Number.isNaN(q.p) ? pText(q.p) : q.sure === undefined ? '' : q.sure ? '<0.05' : t.notSignificant;
function point(e) {
  const svg = $('#drawing svg'); if (!svg || !figure) return;
  const b = svg.getBoundingClientRect(), k = b.width / figure.width, x = (e.clientX - b.left) / k - figure.pad, y = (e.clientY - b.top) / k - figure.pad, reach = 22 / k;
  let best = null, near = reach;
  for (const h of figure.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < near) { near = d; best = { x: h.x, y: h.y, lines: [`${h.group}, ${name(h.year)}`, t.tipObserved(round(h.rate)), t[h.beyond ? 'tipBeyond' : 'tipTrend'](round(h.trend)), ...h.out ? [t.tipOut] : []] }; } }
  if (!best) for (const h of figure.bars) if (x >= h.x0 - 2 && x <= h.x1 + 2 && y >= h.y0 && y <= h.y1) { const own = results.find(r => !r.problem && r.name === h.group).segments, q = own[h.i], d = digitsOf(own), i = range(q.low, q.high, d), p = chance(q); best = { x: (h.x0 + h.x1) / 2, y: h.y0, lines: [`${h.group}, ${spell(q)}`, (q.linear ? t.tipSlope : t.tipChange)(signed(q.apc, d)), ...i ? [t.tipRange(i)].map(leveled) : [], ...p ? [/^\D+$/.test(p) ? t.notSure : `p ${p.startsWith('<') ? '< ' + p.slice(1) : '= ' + p}`] : []] }; }
  tip.hidden = !best; if (!best) return;
  tip.replaceChildren(...best.lines.map((l, i) => make(i ? 'span' : 'b', {}, l)));
  const p = paper.getBoundingClientRect(), left = b.left - p.left + (best.x + figure.pad) * k, top = b.top - p.top + (best.y + figure.pad) * k, w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(6, Math.min(p.width - w - 6, left - w / 2)) + 'px'; tip.style.top = (top - h - 12 < 0 ? top + 14 : top - h - 12) + 'px';
}
paper.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') point(e); });
paper.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') tip.hidden = true; });
paper.addEventListener('click', point);

// ---- the same trends as a table ----

const spell = q => t.to(name(q.from), name(q.to));
function numbers() {
  const box = $('#table'), body = r => {
    const turns = (r.segments || []).slice(1).map(q => q.from), head = make('th', { colSpan: 4, scope: 'rowgroup' }, make('b', {}, r.name), make('span', {}, r.problem || (!turns.length ? t.steady : r.places ? leveled(t.changedWithin(r.places.map(p => [name(p.at, true), name(p.low, true), name(p.high, true)])), pctOf('places')) : t.changed(turns.map(v => name(v, true))))));
    const d = digitsOf(r.segments || []), mark = r.segments?.[0].linear ? '' : '%';
    const row = (q, change, label, mean) => { const th = make('th', { scope: 'row' }, label); return make('tr', { className: mean ? 'mean' : '' }, th, make('td', {}, `${signed(change, d)}${mark}`), make('td', {}, range(q.low, q.high, d)), make('td', {}, chance(q))); };
    const part = v => v === undefined ? NaN : 100 * (v - 1), leap = r.jump && { low: part(r.jump.low), high: part(r.jump.high), p: r.jump.p ?? NaN };
    return make('tbody', {}, make('tr', { className: 'who' + (r.problem ? ' none' : '') }, head), ...r.problem ? [] : [...r.segments.map(q => row(q, q.apc, spell(q))), ...leap ? [row(leap, part(r.jump.ratio), r.jump.known ? t.jumpOnce(name(r.jump.first, true)) : withLevel(t.jumpOnce(name(r.jump.first, true)), 'jump'), true)] : [], ...r.averages.filter((a, i) => r.segments.length > 1 || i).map(a => row(a, a.aapc, withLevel(t.mean(spell(a)), 'means'), true))]);
  };
  const th = label => make('th', { scope: 'col' }, leveled(label));
  const table = make('table', { className: 'trends' }, make('thead', {}, make('tr', {}, ...t.columns.map(th))), ...(longTable ? results : results.slice(0, MANY)).map(body)); table.setAttribute('aria-labelledby', 'h-out');
  const rest = make('button', { type: 'button', className: 'textbtn', onclick: () => { longTable = true; numbers(); } }, t.allGroups(results.length));
  box.replaceChildren(...results.length ? [table] : [], ...results.length > MANY && !longTable ? [rest] : []);
  for (const s of ['#actions', '#take']) $(s).hidden = !results.some(r => !r.problem);

  const notes = [], close = results.filter(r => r.close), short = results.filter(r => r.short !== undefined), tangled = results.filter(r => r.jump && !r.jump.known && r.segments.slice(1).some(q => Math.abs(q.from - r.jump.at) <= 2 * time().size));
  if (tangled.length) notes.push(t.tangled(tangled.slice(0, 3).map(r => r.name)));
  if (value('f-recent') === 'own' && results.some(r => r.series) && !results.some(r => r.averages?.length > 1)) notes.push(t.noSpan(spanExample()));
  if (close.length) notes.push(close.length > 3 ? t.closeMany(close.length, close[0].name) : t.close(close.map(r => [r.name, ...r.close])));
  if (short.length) notes.push(t.short(short.slice(0, 3).map(r => r.name), short.length > 1, [...new Set(short.map(r => r.short))]));
  const capped = results.filter(r => r.capped !== undefined); if (capped.length) notes.push(t.capped(Math.min(...capped.map(r => r.capped))));
  const spare = pasted() && data.from !== 'joinpoint' ? assign(pasted(), data.groups.filter(g => g.on).map(g => g.name)).spare : 0; if (spare) notes.push(t.matrixSpare(spare));
  $('#notes').replaceChildren(...notes.map(n => make('p', {}, n)));
  toCompare(); more();
}
const year = v => name(v);
// How to write a stretch of time, with the first and the last point of the data
const spanExample = () => { const all = data.groups.flatMap(g => g.points.map(p => p.year)); return t.to(name(Math.min(...all)), name(Math.max(...all))); };

// ---- do two groups have the same trend? ----

const fits = () => results.filter(r => r.series);
let pairsFound = [];
function toCompare() {
  const list = fits(), was = [value('c-one'), value('c-two')]; $('#comparebox').hidden = list.length < 2; $('#verdict').replaceChildren(); $('#pairs').replaceChildren(); pairsFound = [];
  $('#compareall').hidden = list.length < 3; $('#pairscsv').hidden = true;
  ['#c-one', '#c-two'].forEach((s, i) => { $(s).replaceChildren(...list.map(r => make('option', { value: r.id }, r.name))); $(s).value = list.some(r => String(r.id) === was[i]) ? was[i] : String((list[i] ?? list[0])?.id ?? ''); });
  if (value('c-one') === value('c-two') && list.length > 1) $('#c-two').value = String(list.find(r => String(r.id) !== value('c-one')).id);
}
// Both tests for two groups on the years that both have, and how far apart their average changes are. As in NCI's program, the
// number of joinpoints in a test is the largest of three: what each group gets alone and what both get together.
async function testPair(a, b, pause) {
  const years = a.series.years.filter(y => b.series.years.includes(y)), weighted = a.weighted && b.weighted, extra = special(), method = value('f-choose');
  const ready = r => { const keep = r.series.years.map((y, i) => i).filter(i => years.includes(r.series.years[i])), pick = v => keep.map(i => v[i]); return prepare(pick(r.series.years), pick(r.series.rates), weighted && r.series.errors ? pick(r.series.errors) : null, { ...extra, phi: extra.phi === 'estimate' ? Math.max(a.phi, b.phi) : extra.phi, ...r.cov ? { cov: keep.map(i => keep.map(j => r.cov[i][j])) } : {} }); };
  const tests = await comparePair(ready(a), ready(b), { choose: method in t.rules ? method : +method, ...value('f-most') === '' ? {} : { most: +value('f-most') }, ends: +value('f-least'), between: +value('f-between'), fewest: extra.fewest ?? 0, alpha: pairLevel(), draws: pairDraws(), selectAlpha: +value('f-alpha'), selectDraws: shuffles(), ...extra.seed ? { seed: extra.seed } : {}, pause });
  const apart = a.averages.map((m, i) => { const o = b.averages[i]; return o && m.slope !== undefined && o.from === m.from && o.to === m.to ? compareAverages(m, o, pctOf('means') / 100, extra.scale === 'linear') : null; }).filter(Boolean);
  return { a, b, tests, apart };
}
const waiting = (box, mine, say) => { let last = performance.now(); return async part => { if (performance.now() - last < 60) return; box.replaceChildren(make('p', {}, say(part))); await new Promise(go => setTimeout(go)); last = performance.now(); if (mine !== turn) throw STALE; }; };
$('#compare').onclick = async e => {
  const box = $('#verdict'), [a, b] = ['c-one', 'c-two'].map(id => fits().find(r => String(r.id) === value(id))), mine = turn; if (!a || a === b) return box.replaceChildren(make('p', {}, t.twoGroups));
  e.target.disabled = true;
  try {
    const { tests: [same, side], apart: [d] } = await testPair(a, b, waiting(box, mine, part => t.comparing(Math.round(100 * (part ?? 0))))), p = v => v.p < .001 ? '< 0.001' : '= ' + pText(v.p);
    // The answers come first, and how the tests were run follows in smaller print
    const [slopes, line, how] = t.verdict(a.name, b.name, same.p < pairLevel(), side.p < pairLevel(), p(same), p(side), [same.k, side.k], pairDraws().toLocaleString('en-US'));
    const answers = [slopes, line, ...d ? [t.apartLine(signed(d.difference, 2), signed(d.low, 2), signed(d.high, 2), p(d), pctOf('means'), special().scale === 'linear')] : []], notes = [how, ...value('f-choose') in t.rules ? [t.fromData] : []];
    box.replaceChildren(...answers.map(text => make('p', {}, text)), ...notes.map(text => make('p', { className: 'note' }, text)));
  } catch (error) { if (error?.tooLong) box.replaceChildren(make('p', {}, t.pairsTooLong(error.tooLong))); else if (error !== STALE) throw error; } finally { e.target.disabled = false; }
};
$('#compareall').onclick = async e => {
  const list = fits(), box = $('#pairs'), mine = turn, all = list.flatMap((a, i) => list.slice(i + 1).map(b => [a, b])), found = []; if (!all.length) return;
  e.target.disabled = true;
  try {
    for (const [a, b] of all) { box.replaceChildren(make('p', {}, t.comparingAll(found.length + 1, all.length))); await new Promise(go => setTimeout(go)); found.push(await testPair(a, b, waiting(box, mine, () => t.comparingAll(found.length + 1, all.length)))); if (mine !== turn) throw STALE; }
    pairsFound = found; showPairs(box, found, { pct: pctOf('means'), draws: pairDraws().toLocaleString('en-US'), linear: special().scale === 'linear', edge: pairLevel(), chosen: value('f-choose') in t.rules }); $('#pairscsv').hidden = false;
  } catch (error) { if (error?.tooLong) box.replaceChildren(make('p', {}, t.pairsTooLong(error.tooLong))); else if (error !== STALE) throw error; } finally { e.target.disabled = false; }
};
$('#pairscsv').onclick = e => give(e.target, named(t.pairsFile), toCsv(pairRows(pairsFound)));

// ---- the tables behind the trends, and the same settings for Python ----

function more() {
  const good = results.filter(r => r.fits), method = value('f-choose'), extra = good.length ? special() : {};
  const groupsNow = clustering() ? clustered : null; $('#clusterbox').hidden = !groupsNow?.tables.length;
  if (groupsNow?.tables.length) showClusters($('#clusters'), groupsNow, { rule: t.ruleNames[groupsNow.setting.choose], linear: groupsNow.setting.scale === 'linear', own: !!groupsNow.setting.own });
  $('#morebox').hidden = $('#codebox').hidden = !good.length; if (!good.length) return;
  showMore($('#more'), longTable ? good : good.slice(0, MANY), shuffles()); $('#jumpcsv').hidden = !good.some(r => r.jump && !r.jump.known);
  // The comparison of groups in the Python code would take hours for long series, so the code leaves it out then
  const longPairs = good.length > 1 && !extra.finer && pairWork(Math.max(...good.map(r => r.series.years.length)), Math.max(...good.map(r => r.k)), +value('f-least'), +value('f-between'), pairDraws()) > PAIR_LIMIT;
  $('#code').textContent = pythonCode({ ...extra, longPairs, time: time(), first: good[0].points[0].year, out: [...leftOut()].sort((a, b) => a - b), choose: method in t.rules ? method : +method, most: value('f-most') === '' ? undefined : +value('f-most'), ends: +value('f-least'), between: +value('f-between'),
    recent: lastYears(), periods: value('f-recent') === 'own' ? span(good[0].series.years, good[0].points.map(p => p.year), true) : [], alpha: +value('f-alpha'), draws: +value('f-draws'), resamples: +value('f-resamples'), equal: value('f-weights') === 'equal', pairAlpha: pairLevel(), pairDraws: pairDraws(), fromCounts: data.kind && data.kind !== 'given', matrices: good.filter(r => r.cov).map(r => [r.name, r.cov]), ...clustering() && clustered.setting ? { cluster: { ...clustered.setting, codes: clustered.codes, several: data.strata.cohorts.length > 1, delayed: data.kind === 'delay' } } : {} }, good.length);
}
for (const id of ['c-alpha', 'c-draws']) $('#' + id).addEventListener('input', more);  // the code names the level and the permutations of the comparison

// ---- the words that go with the figure ----

function words() {
  const good = results.filter(r => !r.problem), joinpoint = data.from === 'joinpoint', out = [...leftOut()].filter(y => good.some(r => r.points.some(p => p.year === y))).sort((a, b) => a - b), gone = out.length ? t.gone(out.length > 6 ? null : out.map(v => name(v, true)), good.length > 1) : '';
  const years = good.flatMap(r => r.points.map(p => p.year)), from = Math.min(...years), to = Math.max(...years), star = good.some(r => r.segments.some(sure)), hollow = good.some(r => r.segments.some(q => !sure(q)));
  $('#fitbox').hidden = $('#specialbox').hidden = joinpoint;
  const extra = joinpoint ? {} : special(), linear = extra.scale === 'linear', jumped = good.filter(r => r.jump); if (jumped.length === 1) extra.found = jumped[0].jump; if (extra.phi === 'estimate') extra.phiFound = good.map(r => r.phi); extra.draws = extra.resamples ?? RESAMPLES; extra.between = +value('f-between');
  const most = [...new Set(good.map(r => r.most))], method = value('f-choose'), open = method in t.rules, equal = good.filter(r => !r.weighted).map(r => r.name), weighted = !equal.length || equal.length < good.length && equal;
  $('#setline').textContent = !good.length ? '' : joinpoint ? t.byJoinpoint(data.version) : [open ? t.chosen(t.rules[method][0], Math.max(...most)) : t.fixed(+method), gone, extra.phiFound && t.carried(extra.phiFound)].filter(Boolean).join(' ');
  if (!good.length) return;
  const rings = good.some(r => r.points.some(p => p.out));
  $('#caption').textContent = t.caption(value('l-unit').trim() || t.rate, name(from, true), name(to, true), $('#l-timeline').checked, star, hollow, rings, good.length > 1, linear, jumped[0] && name(jumped[0].jump.first, true), +(1 - (joinpoint ? .95 : +value('f-level'))).toFixed(3));
  const c = clustering() && clustered.setting, grouped = c ? t.methodCluster({ least: c.least, back: c.backward, joined: clustered.tables.some(q => q.joined), rule: c.choose === 'shuffle' ? t.shuffled(shuffles().toLocaleString('en-US'), value('f-alpha')) : t.rules[c.choose][1], most: c.clusters, worth: c.worth, own: c.own, linear }) + ' ' : '';
  $('#methods').textContent = joinpoint ? t.methodsJoinpoint(data.version) : grouped + (data.method ? data.method + ' ' : '') + t.methods(weighted, !open ? '' : method === 'shuffle' ? t.shuffled(shuffles().toLocaleString('en-US'), value('f-alpha')) : t.rules[method][1], most, good[0].k, +value('f-least'), good[0].averages.map(q => t.to(name(q.from, true), name(q.to, true))), gone, { ...extra, ...extra.jump !== undefined ? { jump: name(extra.jump, true) } : {}, yearly: time().yearly, shift: time().shift, kind: data.kind });
}

// ---- taking it away ----

const done = (button, text) => { const was = button.dataset.was ||= button.textContent; button.textContent = text; clearTimeout(button.timer); button.timer = setTimeout(() => { button.textContent = was; }, 1800); };
const named = end => fileName(value('l-title'), end);
async function give(button, name, blob) { try { done(button, await handOver(name, await blob) ? t.saved : t.notSaved); } catch (e) { done(button, t.notSaved); tell([e.message], false, true); } }
$('#png').onclick = e => give(e.target, named('.png'), toPng(figure, figure.scale, figure.dpi));
$('#svg').onclick = e => give(e.target, named('.svg'), toSvg(figure));
$('#copypic').onclick = async e => {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(figure, Math.min(figure.scale, 3), 288) })]); done(e.target, t.copied); } catch { done(e.target, t.blocked); }
};
async function copy(button, text, html) {
  try {
    // With HTML, the table stays a table in Word and Outlook
    if (html && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    else await navigator.clipboard.writeText(text);
    done(button, t.copied);
  } catch { try { await navigator.clipboard.writeText(text); done(button, t.copied); } catch { done(button, t.blocked); } }
}
// The same rows for Word and for a CSV file, rounded for reading or with every digit
function rows(pretty) {
  const n = (v, d) => Number.isNaN(v) || v === undefined ? '' : pretty ? signed(v, d) : String(+v.toFixed(5));
  const line = (r, kind, q, change, d = digitsOf(r.segments)) => [r.name, pretty ? spell(q) : name(q.from), ...pretty ? [] : [name(q.to)], kind, n(change, d), ...pretty ? [range(q.low, q.high, d)] : [n(q.low), n(q.high)], pretty ? chance(q) : Number.isNaN(q.p) || q.p === undefined ? '' : q.p === 0 ? '<0.001' : String(+q.p.toPrecision(5))];
  // A joinpoint has years in the columns of its interval, and a jump has the ratio of the new counts to the old ones
  // With levels of their own, the file gets a column with the level of each row, and the table for Word names it beside the measure
  const mixed = ['places', 'means', 'jump'].some(k => pctOf(k) !== pct()), lv = kind => mixed && !pretty ? [String(pctOf(kind) / 100)] : [], tag = (label, kind) => mixed && pretty && pctOf(kind) !== pct() ? `${label} (${pctOf(kind)}%)` : label;
  const more = r => [...(r.places ?? []).map(p => [r.name, year(p.at), ...pretty ? [] : [year(p.at)], tag(t.joinpoint, 'places'), '', ...pretty ? [t.to(year(p.low), year(p.high))] : [year(p.low), year(p.high)], '', ...lv('places')]), ...r.jump ? [[...line(r, tag(t.jumpRatio, 'jump'), { from: r.jump.first, to: r.jump.first, low: r.jump.low ?? NaN, high: r.jump.high ?? NaN, p: r.jump.p ?? NaN }, r.jump.ratio, 3), ...lv('jump')]] : []];
  const [group, years, from, to, measure, percent, interval, low, high, p] = t.heads.map(h => mixed && !pretty ? h.replace(/\s*95%\s*/, ' ').trim() : leveled(h)), linear = results.some(r => r.segments?.[0].linear), [own, mean] = linear ? t.slopes : t.pace.short, change = linear ? t.slopePerYear : percent;
  return [[group, ...pretty ? [years] : [from, to], measure, change, ...pretty ? [interval] : [low, high], p, ...mixed && !pretty ? [t.levelHead] : []],
    ...results.filter(r => !r.problem).flatMap(r => [...r.segments.map(q => [...line(r, own, q, q.apc), ...lv('apc')]), ...r.averages.map(q => [...line(r, tag(mean, 'means'), q, q.aapc), ...lv('means')]), ...more(r)])];
}
$('#copy').onclick = e => {
  const list = rows(true), safe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  copy(e.target, list.map(r => r.join('\t')).join('\n'), '<table>' + list.map((r, i) => '<tr>' + r.map(c => i ? `<td>${safe(c)}</td>` : `<th>${safe(c)}</th>`).join('') + '</tr>').join('') + '</table>');
};
$('#csv').onclick = e => give(e.target, named(t.trendsFile), toCsv(rows(false)));
// Where a point in time is more than a number, the file has both: what it is called and the number that the trend math used
const worded = () => time().dated || time().span;
$('#yearly').onclick = e => { const both = worded(), [group, when, ...rest] = t.yearly; give(e.target, named(t.yearlyFile), toCsv([[group, when, ...both ? [t.timeHead] : [], ...rest], ...results.filter(r => !r.problem).flatMap(r => r.points.map(p => [r.name, ...both ? [name(p.year)] : [], p.year, p.rate, p.se > 0 ? p.se : '', +rateAt(r.segments, p.year, r.jump).toPrecision(8), p.out ? t.yes : '']))])); };
$('#modelscsv').onclick = e => give(e.target, named(t.modelsFile), toCsv(modelRows(results)));
$('#estimatescsv').onclick = e => give(e.target, named(t.estimatesFile), toCsv(estimateRows(results)));
$('#jumpcsv').onclick = e => give(e.target, named(t.jumpFile), toCsv(jumpRows(results)));
$('#clustercsv').onclick = e => give(e.target, named(t.clusterFile), toCsv(clusterRows(clustered.tables)));
$('#agescsv').onclick = e => give(e.target, named(t.agesFile), toCsv(ageRows(clustered.tables)));
$('#copycode').onclick = e => copy(e.target, $('#code').textContent);
$('#copycaption').onclick = e => copy(e.target, $('#caption').textContent);
$('#copymethods').onclick = e => copy(e.target, $('#methods').textContent);

// ---- the groups ----

function listGroups() {
  counted();
  $('#allnone').hidden = data.groups.length < 3;
  $('#groups').replaceChildren(...data.groups.map(g => {
    const pick = make('input', { type: 'checkbox', checked: g.on, onchange: e => { g.on = e.target.checked; counted(); update(); } }), name = make('input', { value: g.name, autocomplete: 'off', oninput: e => { g.name = e.target.value; pick.setAttribute('aria-label', t.showGroup(g.name)); update(); } });
    pick.setAttribute('aria-label', t.showGroup(g.name)); name.setAttribute('aria-label', t.nameOf(g.name));
    return make('li', {}, pick, name);
  }));
}
const counted = () => { const n = data.groups.length; $('#groupsbox summary').textContent = t.groupsTitle + (n > 1 ? t.groupsShown(data.groups.filter(g => g.on).length, n) : ''); };
$('#allnone').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; for (const g of data.groups) g.on = b.value === 'all'; listGroups(); update(); });

// ---- putting numbers in ----

const CONTROLS = ['l-title', 'l-unit', 'l-source', 'l-layout', 'l-focus', 'l-axis', 'l-colors', 'f-out', 'f-choose', 'f-most', 'f-fewest', 'f-least', 'f-between', 'd-step-name', 'f-intervals', 'f-level', 'f-level-places', 'f-level-means', 'f-level-jump', 'f-resamples', 'f-reseed', 'f-reseed-each', 'f-alpha', 'f-draws', 'f-early', 'f-seed', 'f-weights', 'c-alpha', 'c-draws', 'f-recent', 'f-span', 'f-scale', 'f-jump', 'f-ratio', 'f-spread', 'f-jump-as', 'f-phi', 'f-matrix', 'f-errors-as', 'f-design-df', 'f-finer', 'f-worth', 'g-ages', 'g-least', 'g-way', 'g-rule', 'g-weights', 'g-most', 'g-worth', 's-size', 'd-kind', 'd-per', 'd-standard', 'd-step', 'd-pace', 'd-shift'];
const snapshot = () => JSON.stringify({ data, files: lastFiles, controls: Object.fromEntries(CONTROLS.map(id => [id, value(id)])), timeline: $('#l-timeline').checked });
function restore(text) {
  const s = JSON.parse(text, (k, v) => v === null ? NaN : v); // JSON writes a missing number as null
  data = s.data; useTime(data.time); nextId = 1 + Math.max(0, ...data.groups.map(g => g.id)); lastFiles = Array.isArray(s.files) ? s.files : null;
  $('#l-focus').replaceChildren(make('option', { value: s.controls['l-focus'] }));
  for (const id of CONTROLS) if (s.controls[id] !== undefined) $('#' + id).value = s.controls[id];
  $('#l-timeline').checked = s.timeline;
  setUp(); return update();
}
const choosing = () => { $('#mostbox').hidden = $('#fewestbox').hidden = !(value('f-choose') in t.rules); $('#choose-help').hidden = value('f-choose') !== 'shuffle'; for (const q of $$('.perms')) q.hidden = value('f-choose') !== 'shuffle' && !(data && clustering() && value('g-rule') === 'shuffle'); $('#resamplebox').hidden = $('#reseedbox').hidden = $('#reseedeachbox').hidden = value('f-intervals') !== 'resampled'; $('#spanbox').hidden = value('f-recent') !== 'own'; for (const p of $$('.jumps')) p.hidden = value('f-scale') !== 'log'; for (const p of $$('.surveys')) p.hidden = !value('f-matrix').trim(); $('#designbox').hidden = !value('f-matrix').trim() || value('f-errors-as') !== 'matrix'; $('#clusterpick').hidden = !data?.strata || data.from !== 'rates'; for (const p of $$('.clusters')) p.hidden = !data || !clustering(); };
// Joinpoint has already fitted the trends, so there a year can only be marked as left out
function setUp() {
  // Plain numbers can have a name of the person's own for one step, which has to be known before any sentence is made
  const ready = data.from === 'joinpoint', c = time(); $('#stepnamebox').hidden = c.unit !== 'other' || ready; stepName($('#stepnamebox').hidden ? '' : value('d-step-name'));
  const all = data.groups.flatMap(g => g.points.map(p => p.year)), last = Math.max(...all), L = t.labels(), plainYears = c.unit === 'year' && !c.span;
  $('#out-label').textContent = ready ? t.outTitleJoinpoint : t.outTitle;
  $('#out-help').textContent = ready ? t.outHelpJoinpoint : t.outHelp(name(last));
  // The settings speak of years, quarters, months, weeks, days or observations, whichever the table has
  const say = (s, text) => { $(s).textContent = text; }, options = (id, texts) => $$(`#${id} option`).forEach((o, i) => { o.textContent = texts[i]; });
  say('label[for="f-least"]', L.least); say('label[for="f-between"]', L.between); say('#between-help', L.betweenHelp); say('#weights-help', L.weightsHelp); options('f-recent', L.recent);
  say('label[for="f-span"]', L.span); say('#span-help', L.spanHelp); say('label[for="f-scale"]', L.scale); say('label[for="f-jump"]', L.jump); say('#jump-help', L.jumpHelp);
  say('#phi-help', L.phiHelp); say('#worth-help', L.worthHelp); say('#g-worth-help', L.clusterWorthHelp); say('#g-least-help', L.clusterLeastHelp); options('f-finer', L.finer); say('#choose-help', L.chooseHelp); say('#yearly', L.csv);
  $('#f-span').placeholder = plainYears ? $('#f-span').dataset.years ??= $('#f-span').placeholder : spanExample(); $('#f-jump').inputMode = c.dated || c.span ? 'text' : 'numeric';
  // Changes can be per year only where the table says its quarters, months, weeks or days as dates
  $('#pacebox').hidden = !(c.dated && data.from === 'rates');
  choosing(); listGroups();
}
const keep = () => { before = { was: snapshot(), say: [...$('#say').childNodes] }; };
function tell(lines, undo, bad) {
  const box = $('#say'); box.className = 'say' + (bad ? ' bad' : '');
  box.replaceChildren(...lines.map(l => make('p', {}, l)));
  if (undo) box.lastChild.append(' ', make('button', { type: 'button', className: 'textbtn', onclick: () => { const { was, say } = before; box.className = 'say'; box.replaceChildren(...say); restore(was); } }, t.undo));
}
function start(table, controls) {
  longTable = false;
  data = { from: table.from, version: table.version || '', parts: table.parts, kind: table.kind || 'given', method: table.method || '', time: table.time || {}, groups: table.groups.map((g, i) => ({ ...g, id: nextId++, on: i < MANY })), per: table.per, stamp: ++stamps, ...table.strata ? { strata: table.strata } : {} };
  data.plain = data.groups;   // the groups as the table has them, which clusters of age groups can take the place of
  useTime(data.time);
  for (const [id, v] of Object.entries({ 'l-title': '', 'l-source': '', 'l-unit': table.unit || t.rate, 'l-layout': 'auto', 'l-focus': '', 'l-axis': 'auto', 'f-out': (table.leftOut || []).join(', '), 'f-most': '', 'f-span': '', 'f-jump': '', 'f-ratio': '', 'f-spread': '', 'f-worth': '', 'f-matrix': '', 'g-ages': '', ...controls })) $('#' + id).value = v;
  setUp(); return update();
}
// How to read a table: what to work out from counts, per how many people, what to do with age groups, what one step of time is,
// whether changes are per step or per year, and how far to move the points
const reading = () => ({ kind: value('d-kind'), per: +value('d-per'), standard: value('d-standard'), step: value('d-step'), pace: value('d-pace'), shift: parseFloat(value('d-shift').replace(',', '.')) || 0 });
let lastFiles = null, stamps = 0;   // the table as it came, so that a new choice can read it again, and a number for each table that was read
function take(files, again) {
  try {
    const table = readFiles(files, data.from === 'joinpoint' ? data.parts : null, reading()), more = table.groups.length - MANY;
    if (!again) keep();
    lastFiles = table.from === 'rates' ? files : null;
    // Reading the same table another way keeps what was typed for the chart and the trend
    // What was typed as points in time stays only while it still means the same
    const same = again && table.time.unit === data.time.unit && !!table.time.calendar === !!data.time.calendar;
    start(table, again ? Object.fromEntries(['l-title', 'l-source', 'l-layout', 'l-axis', 'f-most', 'f-ratio', 'f-spread', 'f-worth', 'f-matrix', 'g-ages', ...same ? ['f-out', 'f-span', 'f-jump'] : []].map(id => [id, value(id)])) : undefined);
    tell([...table.notes, ...more > 0 ? [t.firstOnes(MANY, table.groups.length)] : []], !again);
    return true;
  } catch (e) { tell([e.message], false, true); return false; }
}
$('#d-step-name').addEventListener('change', () => { setUp(); update(); });
for (const id of ['d-kind', 'd-per', 'd-standard', 'd-step', 'd-pace', 'd-shift']) $('#' + id).addEventListener(id === 'd-shift' ? 'change' : 'input', () => { if (lastFiles) take(lastFiles, true); });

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
  if (files.some(f => /\.(xlsx?|xlsm|numbers|ods)$/i.test(f.name))) return tell([t.spreadsheet], false, true);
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
// A matrix is typed or pasted as many lines, so the trends wait until the typing pauses
let typing = 0;
for (const id of CONTROLS.filter(id => id.startsWith('f-'))) $('#' + id).addEventListener('input', id === 'f-matrix' ? () => { clearTimeout(typing); typing = setTimeout(() => { choosing(); update(); }, 400); } : () => { choosing(); update(); });
for (const id of ['g-ages', 'g-least', 'g-way', 'g-rule', 'g-weights', 'g-most', 'g-worth']) $('#' + id).addEventListener(id === 'g-least' || id === 'g-worth' ? 'change' : 'input', () => { choosing(); update(); });
$('#matrixopen').onclick = () => $('#matrixfile').click();
$('#matrixfile').onchange = async e => { const [file] = e.target.files; e.target.value = ''; if (!file) return; if (/\.(xlsx?|xlsm|numbers|ods)$/i.test(file.name)) return tell([t.spreadsheet], false, true); $('#f-matrix').value = await textOf(file); choosing(); update(); };

let wide = 0;
new ResizeObserver(() => { const w = paper.clientWidth; if (w === wide || !data) return; wide = w; if (results.length) show(); }).observe(paper);

// A phone starts with a chart drawn for its own screen, and a computer with the size of a journal page
$('#s-size').value = paper.clientWidth < 600 ? 'screen' : 'page';
const { groups: names, title, unit, source, say } = t.example;
start({ from: 'rates', groups: EXAMPLE.map((g, i) => ({ ...g, name: names[i] })) }, { 'l-title': title, 'l-unit': unit, 'l-source': source, 'f-out': '2020' });
tell([say]);
window.trendCharts = { save: snapshot, load: restore };
