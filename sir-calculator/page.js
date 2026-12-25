// The page of the SIR calculator. The arithmetic is in sir.js, reading tables is in table.js, and every sentence is in words.js.
import { ratio } from './sir.js';
import { readTable, toNumber } from './table.js';
import { EXAMPLE, count, fixed, t } from './words.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const whole = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const RULES = { uscs: [0, 15], medicare: [1, 10], wonder: [1, 9], five: [0, 4], none: [0, 0] };
const LIMIT = 60;

let data = null, results = [], sort = '', chosen = 0, isExample = true, source = EXAMPLE;
const option = id => $('#o-' + id).value;
const rule = () => RULES[option('rule')] || [1, Math.max(1, toNumber($('#o-own').value) || 1)];
const flagged = n => { const [from, to] = rule(); return to > 0 && n >= from && n <= to; };
const scale = () => option('hundred') === '100' ? 100 : 1;
const shown = v => fixed(v * scale(), scale() === 100 ? (v * 100 >= 100 ? 0 : 1) : 2);
const percent = () => Math.round(option('level') * 100) + '%';
const pText = p => p < .001 ? '<0.001' : p.toFixed(p < .01 ? 3 : 2);

// ---- the numbers ----
function compute() {
  const level = +option('level'), method = option('method');
  results = data.groups.map((g, id) => {
    const observed = g.rows.reduce((s, r) => s + r.observed, 0);
    const expected = g.rows.reduce((s, r) => s + (data.mode === 'expected' ? r.expected : r.population * r.rate), 0);
    const share = data.mode === 'counts' ? g.rows.reduce((s, r) => s + r.population, 0) / g.rows.reduce((s, r) => s + r.refPopulation, 0) : 0;
    const r = ratio(observed, expected, { level, method });
    return { ...r, id, name: g.name, share, problem: expected > 0 ? '' : t.noExpected, flag: flagged(observed), side: r.low > 1 ? 1 : r.high < 1 ? -1 : 0 };
  });
}

// ---- the chart: a list of rows, every position a percentage of the axis ----
const niceStep = x => { const p = 10 ** Math.floor(Math.log10(x)), m = x / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
function chart() {
  const box = $('#forest'), good = results.filter(r => !r.problem), sure = good.filter(r => !r.flag);
  let hi = 1.2; for (const r of good) hi = Math.max(hi, r.sir, r.flag && sure.length ? 0 : Math.min(r.high, 4 * Math.max(r.sir, 1)));
  const step = niceStep(hi * scale() / 4) / scale(); hi = Math.ceil(hi / step - 1e-9) * step;
  const at = v => Math.min(100, Math.max(0, v / hi * 100)), ticks = []; for (let v = 0; v < hi + step / 2; v += step) ticks.push(v);
  let list = [...results];
  if (sort) list.sort((a, b) => !!a.problem - !!b.problem || !!a.flag - !!b.flag || (sort === 'high' ? b.sir - a.sir : a.sir - b.sir));
  const left = list.length - LIMIT; if (left > 0 && !box.dataset.all) list = list.slice(0, LIMIT);
  const rows = list.map(r => {
    const who = make('button', { type: 'button', className: 'who', onclick: () => { chosen = r.id; strata(); $('#strata').open = true; $('#strata').scrollIntoView({ block: 'nearest' }); } }, r.name);
    const plot = make('div', { className: 'plot', ariaHidden: 'true' }, make('div', { className: 'ticks' }, ...ticks.map(v => { const i = make('i'); i.style.setProperty('--t', at(v).toFixed(2)); return i; })), make('i', { className: 'one' }), make('i', { className: 'iv' }), make('i', { className: 'dot' }));
    const el = make('div', { className: 'line' + (r.problem ? ' none' : r.flag ? ' flag' : '') },
      make('div', { className: 'what' }, who, make('span', { className: 'sub' }, r.problem || t.under(r.observed, r.expected)), make('span', { className: 'why' }, r.problem ? '' : r.flag ? t.tooFew : r.side > 0 ? t.higher : r.side < 0 ? t.lower : '')),
      plot, make('div', { className: 'num' }, make('b', { className: 'rate' }, r.problem ? '' : shown(r.sir)), ' ', make('span', { className: 'range' }, r.problem ? '' : `${shown(r.low)} to ${shown(r.high)}`)));
    el.setAttribute('role', 'listitem');
    if (!r.problem) for (const [k, v] of [['--a', r.low], ['--b', r.high], ['--p', r.sir], ['--o', 1]]) el.style.setProperty(k, at(v).toFixed(2));
    return el;
  });
  const axis = () => make('div', { className: 'axis', ariaHidden: 'true' }, make('div', {}, ...ticks.map(v => { const s = make('span', {}, whole(v * scale())); s.style.setProperty('--t', at(v).toFixed(2)); return s; })));
  const table = make('div', { className: 'lines' }, ...rows); table.setAttribute('role', 'list');
  box.replaceChildren(...results.length ? [table] : [make('p', { className: 'empty' }, t.empty)], ...good.length ? [axis()] : []);
  if (good.length && list.length > 8) box.prepend(axis());
  if (left > 0 && !box.dataset.all) box.append(make('button', { type: 'button', className: 'textbtn', onclick: () => { box.dataset.all = 1; update(); } }, `Show ${count(left, 'more group', 'more groups')}`));
}

// ---- the expected cases of one group, stratum by stratum ----
function strata() {
  const g = data.groups[chosen] || data.groups[0], box = $('#strata');
  box.hidden = data.mode === 'expected'; if (box.hidden) return;
  const pick = make('select', { id: 'which', ariaLabel: 'Group', onchange: e => { chosen = +e.target.value; strata(); } }, ...data.groups.map((x, i) => make('option', { value: i, selected: i === chosen }, x.name)));
  const cell = (v, d) => make('td', {}, d === undefined ? v.toLocaleString('en-US') : fixed(v, d));
  const digits = data.per === 1 ? 5 : 1, body = g.rows.map(r => make('tr', {}, make('th', { scope: 'row' }, r.label || 'All'), cell(r.observed), cell(r.population), cell(r.rate * data.per, digits), cell(r.population * r.rate, 2)));
  const sum = k => g.rows.reduce((s, r) => s + k(r), 0);
  const table = make('table', {}, make('thead', {}, make('tr', {}, ...['Stratum', 'Observed', 'Population', data.per === 1 ? 'Reference rate' : `Rate per ${data.per.toLocaleString('en-US')}`, 'Expected'].map((h, i) => make('th', { scope: 'col' }, h)))), make('tbody', {}, ...body),
    make('tfoot', {}, make('tr', {}, make('th', { scope: 'row' }, 'Total'), cell(sum(r => r.observed)), cell(sum(r => r.population)), make('td'), cell(sum(r => r.population * r.rate), 2))));
  $('#stratabox').replaceChildren(...data.groups.length > 1 ? [make('p', { className: 'which' }, pick)] : [], table);
}

// ---- what is said around the chart ----
function update() {
  compute(); chart(); strata();
  const [from, to] = rule(), limit = t.limit(from, to), good = results.filter(r => !r.problem), flags = good.filter(r => r.flag);
  $('#setline').textContent = t.settings(percent(), option('method'), limit, scale() === 100);
  $('#key-level').textContent = t.key(percent());
  $('#ownbox').hidden = option('rule') !== 'own'; $('#perbox').hidden = !data || data.mode !== 'rates';
  $('#hidebox').hidden = !flags.length;
  const notes = [], small = good.filter(r => r.expected < 1).map(r => r.name);
  if (small.length) notes.push(t.smallExpected(small.slice(0, 5)));
  if (results.some(r => r.share > .2)) notes.push(t.bigShare);
  if (flags.length === 1 && good.length > 1 && $('#hide').checked) notes.push(t.oneFlagged(flags[0].name));
  $('#notes').replaceChildren(...notes.map(n => make('p', {}, n)));
  $('#methods').textContent = t.methods({ percent: percent(), method: option('method'), mode: data.mode, strata: data.strata, limit, hidden: $('#hide').checked && flags.length > 0, p: true });
  $('#live').textContent = good.slice(0, 3).map(r => t.spoken(r.name, shown(r.sir), `${shown(r.low)} to ${shown(r.high)}`)).join(' ');
}
const tell = (lines, bad) => { const say = $('#say'); say.className = 'say' + (bad ? ' bad' : ''); say.replaceChildren(...lines.filter(Boolean).map(l => make('p', {}, l))); };
function read(text, example) {
  try { data = readTable(text, example ? 'auto' : option('per')); }
  catch (e) { tell([e.message], true); return false; }
  source = text; isExample = !!example; chosen = 0; delete $('#forest').dataset.all;
  update();
  tell(example ? [t.example] : [t.didRead(data.groups.length, data.rows, data.mode), ...data.notes]);
  return true;
}

// ---- the table to take along ----
function rowsOut() {
  const hide = $('#hide').checked, head = t.heads(percent(), scale() === 100);
  return [head, ...results.map(r => r.problem ? [r.name, r.observed, '', '', '', '', '', r.problem]
    : r.flag && hide ? [r.name, t.suppressed, '', '', '', '', '', t.tooFew]
    : [r.name, r.observed, r.expected.toFixed(2), (r.sir * scale()).toFixed(scale() === 100 ? 1 : 3), (r.low * scale()).toFixed(scale() === 100 ? 1 : 3), (r.high * scale()).toFixed(scale() === 100 ? 1 : 3), pText(r.p), r.flag ? t.tooFew : r.side > 0 ? t.higher : r.side < 0 ? t.lower : ''])];
}
const csvCell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
const done = (button, text) => { const was = button.textContent; button.textContent = text; setTimeout(() => { button.textContent = was; }, 1600); };
async function copy(button, text) { try { await navigator.clipboard.writeText(text); done(button, t.copied); } catch { done(button, t.noCopy); } }
$('#copy').onclick = e => copy(e.target, rowsOut().map(r => r.join('\t')).join('\n'));
$('#copymethods').onclick = e => copy(e.target, $('#methods').textContent);
$('#save').onclick = e => { const a = make('a', { href: URL.createObjectURL(new Blob(['\uFEFF' + rowsOut().map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv' })), download: t.file }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); done(e.target, t.saved); };

// ---- the controls ----
const drawer = $('#drawer'), box = $('#paste'), slide = open => { drawer.hidden = !open; $('#topaste').setAttribute('aria-expanded', open); if (open) box.focus(); };
$('#topaste').onclick = () => slide(drawer.hidden);
const take = text => { if (!text.trim()) return false; const ok = read(text); if (ok) { box.value = ''; slide(false); } return ok; };
box.addEventListener('paste', e => { const text = e.clipboardData?.getData('text/plain'); if (text) { e.preventDefault(); if (!take(text)) box.value = text; } });
box.addEventListener('change', () => take(box.value));
document.addEventListener('paste', e => { if (e.target.closest?.('input, textarea')) return; const text = e.clipboardData?.getData('text/plain') || ''; if (/[\t\n]/.test(text.trim())) { e.preventDefault(); if (!take(text)) { slide(true); box.value = text; } } });
$('#open').onclick = () => $('#file').click();
const openFile = async file => { if (!file) return; if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) return tell([t.spreadsheet], true); take(await file.text()); };
$('#file').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
const sheet = $('.sheet');
sheet.addEventListener('dragover', e => { e.preventDefault(); sheet.classList.add('drop'); });
sheet.addEventListener('dragleave', () => sheet.classList.remove('drop'));
sheet.addEventListener('drop', e => { e.preventDefault(); sheet.classList.remove('drop'); openFile(e.dataTransfer.files[0]); });
$('#example').onclick = () => read(EXAMPLE, true);
for (const b of $$('#sort button')) b.onclick = () => { sort = b.value; for (const o of $$('#sort button')) o.setAttribute('aria-pressed', o === b); update(); };
for (const id of ['level', 'method', 'rule', 'hundred']) $('#o-' + id).onchange = update;
$('#o-own').oninput = update; $('#hide').onchange = update;
$('#o-per').onchange = () => { if (!read(source, false) && isExample) read(EXAMPLE, true); };

read(EXAMPLE, true);
