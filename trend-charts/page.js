// The trend chart maker's page, in English and in Spanish. The math is in trends.js, the drawing in figure.js,
// reading tables and Joinpoint files in read.js, saving pictures in save.js, and every sentence in words.js.
// The language is the one that the page itself is written in.
import { average, rateAt, roomFor, trend, usualMost } from './trends.js';
import { FONT, draw, signed, sure } from './figure.js';
import { readFiles } from './read.js';
import { detail, fileName, handOver, toCsv, toPng, toSvg } from './save.js';
import { EXAMPLE } from './example.js';
import { listed, t } from './words.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const value = id => $('#' + id).value, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MANY = 12, SHUFFLES = 4499;

let data, results = [], figure = null, longTable = false, turn = 0, before = null, nextId = 1;

// ---- what goes into the trends ----

function leftOut() {
  const years = new Set();
  for (const [, a, b] of value('f-out').matchAll(/(\d{4})(?:\s*(?:-|\u2013|to|a)\s*(\d{4}))?/g)) for (let y = +a; y <= +(b || a) && years.size < 200; y++) years.add(y);
  return years;
}
const fitted = new Map(); // results that are already known, so that only new questions take time
async function work(g, pause) {
  const out = leftOut(), points = g.points.map(p => ({ ...p, out: !!p.out || out.has(p.year) })), r = { id: g.id, name: g.name.trim() || t.noName, points };
  if (data.from === 'joinpoint') return Object.assign(r, { segments: g.segments, averages: g.averages });
  const use = points.filter(p => !p.out), zero = use.filter(p => !(p.rate > 0)).map(p => p.year), n = use.length;
  if (n < 4) return Object.assign(r, { problem: t.tooShort(n) });
  if (zero.length) return Object.assign(r, { problem: zero.length > 4 ? t.zero(zero.slice(0, 3), true) : t.zero(zero) });

  const weighted = use.every(p => p.se > 0), least = +value('f-least'), method = value('f-choose'), room = Math.max(0, Math.min(roomFor(n, least, least), Math.floor((n - 3) / 3)));
  const choose = method in t.rules ? method : Math.min(+method, room), most = Math.min(room, value('f-most') === '' ? usualMost(n) : +value('f-most'));
  const key = JSON.stringify([use.map(p => [p.year, p.rate, weighted ? p.se : 0]), choose, most, least]);
  if (!fitted.has(key)) fitted.set(key, await trend({ years: use.map(p => p.year), rates: use.map(p => p.rate), errors: weighted ? use.map(p => p.se) : null }, { choose, most, ends: least, between: least, draws: SHUFFLES, pause }));
  const f = fitted.get(key), last = use.at(-1).year, since = last - (+value('f-recent') - 1);
  Object.assign(r, { weighted, k: f.k, most: f.most, segments: f.segments, averages: [f.overall, ...value('f-recent') && since > use[0].year ? [average(f.segments, f.df, since, last)] : []] });
  if (method in t.rules && f.fits.length > 1) r.close = closeCall(f, method, n);
  else if (!(method in t.rules) && +method > room) r.short = room;
  return r;
}
// Tells when another number of joinpoints would have been almost as good
function closeCall({ k, fits, tests }, method, n) {
  if (method === 'shuffle') { const near = tests.find(x => Math.abs(x.p - x.level) < .2 * x.level); return near ? [near.few, near.many] : null; }
  const next = fits.filter(f => f.k !== k).reduce((a, b) => b[method] < a[method] ? b : a), best = fits.find(f => f.k === k);
  return n * (next[method] - best[method]) < 1 ? [k, next.k].sort((a, b) => a - b) : null;
}

const STALE = Symbol('a newer change came in');
async function update() {
  const mine = ++turn, list = data.groups.filter(g => g.on), got = [], busy = $('#busy');
  let last = performance.now(), at = 0;
  const pause = async part => {
    if (performance.now() - last < 60) return;
    busy.textContent = t.fitting(at + 1, list.length, part ? Math.round(part * 100) : 0); busy.hidden = false;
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
  const good = results.filter(r => !r.problem), groups = good.map(r => ({ name: r.name, points: r.points, segments: r.segments }));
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
  svg.setAttribute('aria-label', t.picture(value('l-title').trim(), value('l-unit').trim(), Math.min(...years), Math.max(...years), good.slice(0, good.length > 6 ? 5 : 6).map(r => r.name), good.length > 6 ? good.length - 5 : 0));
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
const range = (low, high) => Number.isNaN(low) || Number.isNaN(high) ? '' : t.to(signed(low), signed(high));
const chance = q => !Number.isNaN(q.p) ? pText(q.p) : q.sure === undefined ? '' : q.sure ? '<0.05' : t.notSignificant;
function point(e) {
  const svg = $('#drawing svg'); if (!svg || !figure) return;
  const b = svg.getBoundingClientRect(), k = b.width / figure.width, x = (e.clientX - b.left) / k - figure.pad, y = (e.clientY - b.top) / k - figure.pad, reach = 22 / k;
  let best = null, near = reach;
  for (const h of figure.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d < near) { near = d; best = { x: h.x, y: h.y, lines: [`${h.group}, ${h.year}`, t.tipObserved(round(h.rate)), t[h.beyond ? 'tipBeyond' : 'tipTrend'](round(h.trend)), ...h.out ? [t.tipOut] : []] }; } }
  if (!best) for (const h of figure.bars) if (x >= h.x0 - 2 && x <= h.x1 + 2 && y >= h.y0 && y <= h.y1) { const q = results.find(r => !r.problem && r.name === h.group).segments[h.i], i = range(q.low, q.high), p = chance(q); best = { x: (h.x0 + h.x1) / 2, y: h.y0, lines: [`${h.group}, ${spell(q)}`, t.tipChange(signed(q.apc)), ...i ? [t.tipRange(i)] : [], ...p ? [/^\D+$/.test(p) ? t.notSure : `p ${p.startsWith('<') ? '< ' + p.slice(1) : '= ' + p}`] : []] }; }
  tip.hidden = !best; if (!best) return;
  tip.replaceChildren(...best.lines.map((l, i) => make(i ? 'span' : 'b', {}, l)));
  const p = paper.getBoundingClientRect(), left = b.left - p.left + (best.x + figure.pad) * k, top = b.top - p.top + (best.y + figure.pad) * k, w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(6, Math.min(p.width - w - 6, left - w / 2)) + 'px'; tip.style.top = (top - h - 12 < 0 ? top + 14 : top - h - 12) + 'px';
}
paper.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') point(e); });
paper.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') tip.hidden = true; });
paper.addEventListener('click', point);

// ---- the same trends as a table ----

const spell = q => t.to(q.from, q.to);
function numbers() {
  const box = $('#table'), body = r => {
    const turns = (r.segments || []).slice(1).map(q => q.from), head = make('th', { colSpan: 4, scope: 'rowgroup' }, make('b', {}, r.name), make('span', {}, r.problem || (turns.length ? t.changed(turns) : t.steady)));
    const row = (q, change, label, mean) => { const th = make('th', { scope: 'row' }, label); return make('tr', { className: mean ? 'mean' : '' }, th, make('td', {}, `${signed(change)}%`), make('td', {}, range(q.low, q.high)), make('td', {}, chance(q))); };
    return make('tbody', {}, make('tr', { className: 'who' + (r.problem ? ' none' : '') }, head), ...r.problem ? [] : [...r.segments.map(q => row(q, q.apc, spell(q))), ...r.averages.filter((a, i) => r.segments.length > 1 || i).map(a => row(a, a.aapc, t.mean(spell(a)), true))]);
  };
  const th = label => make('th', { scope: 'col' }, label);
  const table = make('table', { className: 'trends' }, make('thead', {}, make('tr', {}, ...t.columns.map(th))), ...(longTable ? results : results.slice(0, MANY)).map(body)); table.setAttribute('aria-labelledby', 'h-out');
  const rest = make('button', { type: 'button', className: 'textbtn', onclick: () => { longTable = true; numbers(); } }, t.allGroups(results.length));
  box.replaceChildren(...results.length ? [table] : [], ...results.length > MANY && !longTable ? [rest] : []);
  for (const s of ['#actions', '#take']) $(s).hidden = !results.some(r => !r.problem);

  const notes = [], close = results.filter(r => r.close), short = results.filter(r => r.short !== undefined);
  if (close.length) notes.push(close.length > 3 ? t.closeMany(close.length, close[0].name) : t.close(close.map(r => [r.name, ...r.close])));
  if (short.length) notes.push(t.short(short.slice(0, 3).map(r => r.name), short.length > 1, [...new Set(short.map(r => r.short))]));
  $('#notes').replaceChildren(...notes.map(n => make('p', {}, n)));
}

// ---- the words that go with the figure ----

function words() {
  const good = results.filter(r => !r.problem), joinpoint = data.from === 'joinpoint', out = [...leftOut()].filter(y => good.some(r => r.points.some(p => p.year === y))), gone = out.length ? t.gone(out.length > 6 ? null : out, good.length > 1) : '';
  const years = good.flatMap(r => r.points.map(p => p.year)), from = Math.min(...years), to = Math.max(...years), star = good.some(r => r.segments.some(sure)), hollow = good.some(r => r.segments.some(q => !sure(q)));
  $('#fitbox').hidden = joinpoint;
  const most = [...new Set(good.map(r => r.most))], method = value('f-choose'), open = method in t.rules, weighted = good.every(r => r.weighted);
  $('#setline').textContent = !good.length ? '' : joinpoint ? t.byJoinpoint(data.version) : (open ? t.chosen(t.rules[method][0], Math.max(...most)) : t.fixed(+method)) + (gone ? ' ' + gone : '');
  if (!good.length) return;
  const rings = good.some(r => r.points.some(p => p.out));
  $('#caption').textContent = t.caption(value('l-unit').trim() || t.rate, from, to, $('#l-timeline').checked, star, hollow, rings, good.length > 1);
  $('#methods').textContent = joinpoint ? t.methodsJoinpoint(data.version) : t.methods(weighted, open ? t.rules[method][1] : '', most, good[0].k, +value('f-least'), good[0].averages.map(spell), gone);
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
  const n = v => Number.isNaN(v) || v === undefined ? '' : pretty ? signed(v) : String(+v.toFixed(5));
  const line = (r, kind, q, change) => [r.name, pretty ? spell(q) : q.from, ...pretty ? [] : [q.to], kind, n(change), ...pretty ? [range(q.low, q.high)] : [n(q.low), n(q.high)], pretty ? chance(q) : Number.isNaN(q.p) ? '' : q.p === 0 ? '<0.001' : String(+q.p.toPrecision(5))];
  const [group, years, from, to, measure, change, interval, low, high, p] = t.heads;
  return [[group, ...pretty ? [years] : [from, to], measure, change, ...pretty ? [interval] : [low, high], p],
    ...results.filter(r => !r.problem).flatMap(r => [...r.segments.map(q => line(r, 'APC', q, q.apc)), ...r.averages.map(q => line(r, 'AAPC', q, q.aapc))])];
}
$('#copy').onclick = e => {
  const list = rows(true), safe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  copy(e.target, list.map(r => r.join('\t')).join('\n'), '<table>' + list.map((r, i) => '<tr>' + r.map(c => i ? `<td>${safe(c)}</td>` : `<th>${safe(c)}</th>`).join('') + '</tr>').join('') + '</table>');
};
$('#csv').onclick = e => give(e.target, named(t.trendsFile), toCsv(rows(false)));
$('#yearly').onclick = e => give(e.target, named(t.yearlyFile), toCsv([t.yearly, ...results.filter(r => !r.problem).flatMap(r => r.points.map(p => [r.name, p.year, p.rate, p.se > 0 ? p.se : '', +rateAt(r.segments, p.year).toPrecision(8), p.out ? t.yes : '']))]));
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
const choosing = () => { $('#mostbox').hidden = !(value('f-choose') in t.rules); $('#choose-help').hidden = value('f-choose') !== 'shuffle'; };
// Joinpoint has already fitted the trends, so there a year can only be marked as left out
function setUp() {
  const ready = data.from === 'joinpoint';
  $('#out-label').textContent = ready ? t.outTitleJoinpoint : t.outTitle;
  $('#out-help').textContent = ready ? t.outHelpJoinpoint : t.outHelp;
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
  data = { from: table.from, version: table.version || '', parts: table.parts, groups: table.groups.map((g, i) => ({ ...g, id: nextId++, on: i < MANY })) };
  for (const [id, v] of Object.entries({ 'l-title': '', 'l-source': '', 'l-unit': table.unit || t.rate, 'l-layout': 'auto', 'l-focus': '', 'l-axis': 'auto', 'f-out': (table.leftOut || []).join(', '), 'f-most': '', ...controls })) $('#' + id).value = v;
  setUp(); return update();
}
function take(files) {
  try {
    const table = readFiles(files, data.from === 'joinpoint' ? data.parts : null), more = table.groups.length - MANY;
    keep(); start(table);
    tell([...table.notes, ...more > 0 ? [t.firstOnes(MANY, table.groups.length)] : []], true);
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
for (const id of ['f-out', 'f-choose', 'f-most', 'f-least', 'f-recent']) $('#' + id).addEventListener('input', update);
$('#f-choose').addEventListener('input', choosing);

let wide = 0;
new ResizeObserver(() => { const w = paper.clientWidth; if (w === wide || !data) return; wide = w; if (results.length) show(); }).observe(paper);

// A phone starts with a chart drawn for its own screen, and a computer with the size of a journal page
$('#s-size').value = paper.clientWidth < 600 ? 'screen' : 'page';
const { groups: names, title, unit, source, say } = t.example;
start({ from: 'rates', groups: EXAMPLE.map((g, i) => ({ ...g, name: names[i] })) }, { 'l-title': title, 'l-unit': unit, 'l-source': source, 'f-out': '2020' });
tell([say]);
window.trendCharts = { save: snapshot, load: restore };
