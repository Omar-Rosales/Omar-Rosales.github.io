// The calculator's page. The arithmetic is in rates.js, and reading pasted tables is in table.js.
import { OPEN, ageAdjust, ageName, standardPopulation } from './rates.js';
import { readTable, toNumber } from './table.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const fixed = (n, d = 1) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const whole = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const listed = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- what the page starts with ----

const five = (from, to) => { const list = []; for (let a = from; a <= to; a += 5) list.push([a, a + 4]); return list; };
const ten = [[0, 0], [1, 4], [5, 14], [15, 24], [25, 34], [35, 44], [45, 54], [55, 64], [65, 74], [75, 84], [85, OPEN]];
const BLANK = {
  18: [...five(0, 80), [85, OPEN]],
  19: [[0, 0], [1, 4], ...five(5, 80), [85, OPEN]],
  20: [[0, 0], [1, 4], ...five(5, 85), [90, OPEN]],
  11: ten,
};
const EXAMPLE = {
  ages: ten,
  groups: [
    { name: 'Alder', cases: [0, 0, 1, 3, 6, 10, 16, 34, 47, 37, 16], population: [360, 1312, 3446, 10440, 6545, 4741, 3427, 3211, 2491, 1474, 617] },
    { name: 'Birch', cases: [0, 0, 1, 2, 6, 12, 24, 58, 91, 57, 19], population: [575, 2354, 6490, 6794, 7196, 6839, 6277, 6539, 5281, 2673, 947] },
    { name: 'Chestnut', cases: [0, 0, 0, 0, 1, 2, 6, 22, 59, 38, 11], population: [107, 465, 1362, 1326, 1366, 1610, 1800, 3057, 4002, 2245, 659] },
    { name: 'Dogwood', cases: [0, 0, 0, 0, 0, 0, 1, 2, 4, 3, 1], population: [15, 65, 175, 167, 162, 188, 241, 325, 320, 154, 48] },
  ],
};
const STANDARD = {
  us2000: ['the 2000 U.S. standard population', 'the 2000 U.S. standard population (Census P25-1130)'],
  who: ['the WHO world standard', 'the WHO world standard population (2000 to 2025)'],
  segi: ['the Segi world standard', 'the Segi world standard population (1960)'],
};
const RULES = { uscs: [0, 15], medicare: [1, 10], wonder: [1, 9] };

const NOTHING = 'No numbers yet.';

let data, chosen = 0, before = null, sort = '', results = [], nextId = 1;
const option = id => $('#o-' + id).value;
const rule = () => RULES[option('rule')] || [1, Math.max(1, toNumber($('#o-own').value) || 1)];
const ruleText = () => { const [a, b] = rule(); return a ? `from 1 to ${b}` : `under ${b + 1}`; };

// ---- the numbers ----

function work() {
  const { ages, groups } = data, people = standardPopulation(ages, option('standard')), [from, to] = rule();
  const settings = { per: +option('per'), level: +option('level'), method: option('method') };
  return groups.map(g => {
    const cases = g.cases.map(toNumber), population = g.population.map(toNumber), r = { id: g.id, name: g.name || 'Unnamed group' };
    const where = test => ages.filter((_, i) => test(i)).map(ageName);
    const empty = where(i => Number.isNaN(cases[i]) || Number.isNaN(population[i])), nobody = where(i => cases[i] > 0 && population[i] === 0);
    r.each = ages.map((_, i) => population[i] > 0 ? cases[i] / population[i] * settings.per : NaN);
    if (people.includes(null)) r.problem = `${option('standard') === 'segi' ? 'The Segi standard comes in 5-year age groups' : 'The standard population stops at 90+'}, so it cannot be split into ages ${ageName(ages[people.indexOf(null)])}.`;
    else if (empty.length === ages.length) r.problem = NOTHING;
    else if (empty.length) r.problem = `Still needs numbers for ages ${listed(empty.length > 4 ? [...empty.slice(0, 3), `${empty.length - 3} more age groups`] : empty)}.`;
    else if (nobody.length) r.problem = `Ages ${listed(nobody)} have cases but a population of 0.`;
    else if (!population.some(Boolean)) r.problem = 'The population is 0 in every age group.';
    else {
      Object.assign(r, ageAdjust(cases, population, people, settings));
      r.flag = r.cases >= from && r.cases < to + 1;
    }
    return r;
  });
}

// ---- left side, the numbers people put in ----

function showTabs() {
  const box = $('#tabs'), { groups } = data;
  const pick = i => { chosen = i; showTabs(); showGrid(); update(); };
  box.replaceChildren();
  if (groups.length > 6) {
    const select = make('select', { id: 'which', onchange: e => pick(+e.target.value) }, ...groups.map((g, i) => make('option', { value: i, selected: i === chosen }, g.name || 'Unnamed group')));
    box.append(make('p', { className: 'which' }, make('label', { htmlFor: 'which' }, `Showing one of ${groups.length} groups`), select));
  } else if (groups.length > 1) {
    const chips = make('div', { className: 'chips onwhite' }, ...groups.map((g, i) => { const b = make('button', { type: 'button', onclick: () => pick(i) }, g.name || 'Unnamed group'); b.setAttribute('aria-pressed', i === chosen); return b; }));
    chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Group to show');
    box.append(chips);
  }
}

function showGrid() {
  const g = data.groups[chosen], box = $('#grid');
  const name = make('input', { id: 'name', value: g.name, autocomplete: 'off', oninput: e => { g.name = e.target.value; const b = $$('#tabs button, #tabs option')[chosen]; if (b) b.textContent = g.name || 'Unnamed group'; update(); } });
  const cell = (what, i) => {
    const input = make('input', { value: pretty(g[what][i]), inputMode: 'numeric', autocomplete: 'off', oninput: e => { g[what][i] = e.target.value; mark(e.target); update(); }, onblur: e => { e.target.value = pretty(e.target.value); } });
    input.dataset.at = what + i; input.setAttribute('aria-label', `${what === 'cases' ? 'Cases' : 'Population'}, ages ${ageName(data.ages[i])}`);
    mark(input);
    return make('td', {}, input);
  };
  const head = label => { const th = make('th', {}, label); th.scope = 'col'; return th; }, side = label => { const th = make('th', {}, label); th.scope = 'row'; return th; };
  const body = make('tbody', {}, ...data.ages.map((a, i) => make('tr', {}, side(ageName(a)), cell('cases', i), cell('population', i), make('td', { className: 'each' }))));
  const foot = make('tfoot', {}, make('tr', { id: 'sum' }, side('Crude'), make('td'), make('td'), make('td')), make('tr', { id: 'adj' }, side('Age-adjusted'), make('td', { colSpan: 2 }), make('td')));
  const add = make('button', { type: 'button', className: 'textbtn', onclick: () => { keep(); data.groups.push(blankGroup(`Group ${data.groups.length + 1}`)); chosen = data.groups.length - 1; showAll(); $('#name').select(); } }, 'Add a group');
  const remove = make('button', { type: 'button', className: 'textbtn', onclick: () => { keep(); const [gone] = data.groups.splice(chosen, 1); chosen = Math.max(0, chosen - 1); showAll(); tell([`Removed ${gone.name || 'the group'}.`], true); } }, 'Remove this group');
  box.replaceChildren(
    make('p', { className: 'name' }, make('label', { htmlFor: 'name' }, 'Group'), name),
    make('table', {}, make('thead', {}, make('tr', {}, head('Age'), head('Cases'), head('Population'), head('Rate'))), body, foot),
    make('p', { className: 'manage' }, add, ...data.groups.length > 1 ? [remove] : []),
  );
}
const pretty = v => { const n = toNumber(v); return Number.isNaN(n) ? String(v).trim() : whole(n); };
const mark = input => input.classList.toggle('bad', !!input.value.trim() && Number.isNaN(toNumber(input.value)));
const blankGroup = name => ({ id: nextId++, name, cases: data.ages.map(() => ''), population: data.ages.map(() => '') });

// ---- right side, the answers ----

function update(arrive) {
  results = work();
  const per = +option('per'), percent = option('level') * 100 + '%', now = results[chosen], hidden = $('#hide').checked;

  // beside the numbers
  $$('#grid .each').forEach((td, i) => { td.textContent = Number.isNaN(now.each[i]) ? '' : fixed(now.each[i]); });
  const [sum, adj] = ['#sum', '#adj'].map(s => $$(s + ' td'));
  sum[0].textContent = now.problem ? '' : whole(now.cases); sum[1].textContent = now.problem ? '' : whole(now.population); sum[2].textContent = now.problem ? '' : fixed(now.crude);
  adj[0].textContent = now.problem ? '' : `${fixed(now.low)} to ${fixed(now.high)}`; adj[1].textContent = now.problem ? '' : fixed(now.adjusted);

  // the settings in words
  $('#setline').textContent = `Rates per ${whole(per)}, adjusted to ${STANDARD[option('standard')][0]}. Counts ${ruleText()} are flagged.`;
  $('#key-level').textContent = `Age-adjusted rate and ${percent} interval`;
  $('#ownbox').hidden = option('rule') !== 'own';

  const good = results.filter(r => !r.problem), flagged = good.filter(r => r.flag);
  chart(arrive);

  // things to know before using the table
  const notes = [], [first, last] = [data.ages[0][0], data.ages.at(-1)[1]];
  if (good.length && (first > 0 || last !== OPEN)) notes.push(`These rates cover ages ${first} ${last === OPEN ? 'and over' : 'to ' + last} only. Compare them only with rates for the same ages.`);
  if (flagged.length === 1 && good.length > 1) notes.push(`Only ${flagged[0].name} is flagged. If you also give a total, readers can subtract the other groups to find its count. Leave out the total or hold back a second group.`);
  const odd = results.filter(r => !r.problem && r.each.some(x => x > per));
  if (odd.length) notes.push(`${odd[0].name} has an age group with more cases than people. Check that the two columns are not swapped.`);
  $('#notes').replaceChildren(...notes.map(n => make('p', {}, n)));

  $('#take').hidden = !good.length; $('#hidebox').hidden = !flagged.length;
  const span = first > 0 || last !== OPEN ? `, for ages ${first} ${last === OPEN ? 'and over' : 'to ' + last}` : '', method = option('method') === 'tiwari' ? ' as modified by Tiwari and colleagues (2006)' : '';
  $('#methods').textContent = `Rates are per ${whole(per)} and were age-adjusted by the direct method to ${STANDARD[option('standard')][1]}, using ${data.ages.length} age ${data.ages.length === 1 ? 'group' : 'groups'}${span}. The ${percent} confidence intervals use the gamma method of Fay and Feuer (1997)${method}.${flagged.length && hidden ? ` Counts ${ruleText()} and the rates based on them are not shown.` : ''}`;
}

// The chart is a list of rows. Every position is a percentage, so it fits any width.
const niceStep = x => { const p = 10 ** Math.floor(Math.log10(x)), m = x / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
const LIMIT = 60;
function chart(arrive) {
  const box = $('#forest'), good = results.filter(r => !r.problem), sure = good.filter(r => !r.flag);
  let lo = Infinity, hi = 0;
  for (const r of good) for (const v of [r.adjusted, r.crude, ...(r.flag && sure.length ? [] : [r.low, r.high])]) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (!good.length) { lo = 0; hi = 1; } else if (lo < hi * .4) lo = 0;
  const step = niceStep((hi - lo || 1) / 4); lo = Math.floor(lo / step) * step; hi = Math.max(lo + step, Math.ceil(hi / step - 1e-9) * step);
  const at = v => Math.min(100, Math.max(0, (v - lo) / (hi - lo) * 100)), ticks = []; for (let t = lo; t < hi + step / 2; t += step) ticks.push(t);

  let list = [...results];
  if (sort) list.sort((a, b) => !!a.problem - !!b.problem || !!a.flag - !!b.flag || b.adjusted - a.adjusted);
  const left = list.length - LIMIT; if (left > 0 && !box.dataset.all) list = list.slice(0, LIMIT);

  const old = new Map($$('.line', box).map(el => [el.dataset.id, el]));
  const rows = list.map(r => {
    const el = arrive ? newRow(r) : old.get(String(r.id)) || newRow(r), set = (s, text) => { const t = $(s, el); if (t.textContent !== text) t.textContent = text; };
    el.className = 'line' + (r.problem ? ' none' : r.flag ? ' flag' : '');
    set('.who', r.name);
    set('.sub', r.problem || `${whole(r.cases)} ${r.cases === 1 ? 'case' : 'cases'}, crude ${fixed(r.crude)}`);
    set('.why', r.flag ? 'Too few cases to publish' : '');
    set('.rate', r.problem ? '' : fixed(r.adjusted));
    set('.range', r.problem ? '' : `${fixed(r.low)} to ${fixed(r.high)}`);
    if (!r.problem) {
      for (const [k, v] of [['--a', r.low], ['--b', r.high], ['--p', r.adjusted], ['--c', r.crude]]) el.style.setProperty(k, at(v).toFixed(2));
      // A new row starts at the crude rate and moves to the adjusted one, which is what adjusting does
      if ((arrive || !old.has(String(r.id))) && !calm) { el.classList.add('wait'); setTimeout(() => el.classList.remove('wait'), arrive ? 650 : 30); }
    }
    $('.ticks', el).replaceChildren(...ticks.map(t => { const i = make('i'); i.style.setProperty('--t', at(t).toFixed(2)); return i; }));
    return el;
  });
  const axis = () => make('div', { className: 'axis', ariaHidden: 'true' }, make('div', {}, ...ticks.map((t, i) => { const s = make('span', { className: i ? i === ticks.length - 1 ? 'end' : '' : 'start' }, whole(t)); s.style.setProperty('--t', at(t).toFixed(2)); return s; })));
  const table = make('div', { className: 'lines' }, ...rows); table.setAttribute('role', 'list');
  box.replaceChildren(...results.some(r => r.problem !== NOTHING) ? [table] : [make('p', { className: 'empty' }, 'Your rates will appear here once every age group has its cases and population. Put 0 where there were no cases.')], ...good.length ? [axis()] : []);
  if (good.length && list.length > 8) box.prepend(axis());
  if (left > 0 && !box.dataset.all) box.append(make('button', { type: 'button', className: 'textbtn', onclick: () => { box.dataset.all = 1; update(); } }, `Show ${left} more`));
}
function newRow(r) {
  const who = make('button', { type: 'button', className: 'who', title: 'Show its numbers', onclick: () => { chosen = data.groups.findIndex(g => g.id === r.id); showTabs(); showGrid(); update(); unfold(true); $('#numbers').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); $('#name').focus({ preventScroll: true }); } });
  const plot = make('div', { className: 'plot', ariaHidden: 'true' }, make('div', { className: 'ticks' }), make('i', { className: 'shift' }), make('i', { className: 'iv' }), make('i', { className: 'ring' }), make('i', { className: 'dot' }));
  const el = make('div', { className: 'line' }, make('div', { className: 'what' }, who, make('span', { className: 'sub' }), make('span', { className: 'why' })), plot, make('div', { className: 'num' }, make('b', { className: 'rate' }), ' ', make('span', { className: 'range' })));
  el.dataset.id = r.id; el.setAttribute('role', 'listitem');
  return el;
}

// ---- taking the answers away ----

function answers(digits) {
  const hide = $('#hide').checked, percent = option('level') * 100 + '%', per = 'per ' + whole(+option('per')), n = v => digits ? fixed(v) : String(+v.toFixed(4));
  return [['Group', 'Cases', 'Population', `Crude rate ${per}`, `Age-adjusted rate ${per}`, `${percent} CI low`, `${percent} CI high`, ...digits ? [] : ['Standard error'], 'Note'],
    ...results.map(r => {
      if (r.problem) return [r.name, '', '', '', '', '', '', ...digits ? [] : [''], r.problem];
      const s = r.flag && hide ? () => 'Suppressed' : f => f();
      return [r.name, s(() => digits ? whole(r.cases) : String(r.cases)), digits ? whole(r.population) : String(r.population), s(() => n(r.crude)), s(() => n(r.adjusted)), s(() => n(r.low)), s(() => n(r.high)), ...digits ? [] : [s(() => n(r.se))], r.flag ? `Counts ${ruleText()} are too small to publish` : ''];
    })];
}
const done = (button, text) => { const was = button.dataset.was ||= button.textContent; button.textContent = text; clearTimeout(button.timer); button.timer = setTimeout(() => { button.textContent = was; }, 1800); };
async function copy(button, text, html) {
  try {
    // With HTML, the table stays a table in Word and Outlook
    if (html && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    else await navigator.clipboard.writeText(text);
    done(button, 'Copied');
  } catch { try { await navigator.clipboard.writeText(text); done(button, 'Copied'); } catch { done(button, 'This browser blocked the copy'); } }
}
$('#copy').onclick = e => {
  const rows = answers(true), safe = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  copy(e.target, rows.map(r => r.join('\t')).join('\n'), '<table>' + rows.map((r, i) => '<tr>' + r.map(c => i ? `<td>${safe(c)}</td>` : `<th>${safe(c)}</th>`).join('') + '</tr>').join('') + '</table>');
};
$('#copymethods').onclick = e => copy(e.target, $('#methods').textContent);
$('#save').onclick = async e => {
  const button = e.target, text = '\ufeff' + answers(false).map(r => r.map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\r\n') + '\r\n', name = 'age-adjusted-rates.csv';
  if (window.saveFile) return done(button, await window.saveFile(name, text) ? 'Saved' : 'Not saved');
  const a = make('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// ---- putting numbers in ----

// On small screens the numbers are folded away, so that the results come first
const reveal = $('#reveal'), unfold = open => { $('#numbers').classList.toggle('open', open); reveal.setAttribute('aria-expanded', open); reveal.textContent = open ? 'Hide the numbers' : 'See and edit the numbers'; };
reveal.onclick = () => unfold(reveal.getAttribute('aria-expanded') !== 'true');
const showAll = arrive => { showTabs(); showGrid(); delete $('#forest').dataset.all; update(arrive); };
const snapshot = () => JSON.stringify({ data, chosen });
const keep = () => { before = { was: snapshot(), say: [...$('#say').childNodes] }; };
const restore = s => { ({ data, chosen } = JSON.parse(s)); };
function tell(lines, undo, bad) {
  const box = $('#say'); box.className = 'say' + (bad ? ' bad' : '');
  box.replaceChildren(...lines.map(l => make('p', {}, l)));
  if (undo) box.lastChild.append(' ', make('button', { type: 'button', className: 'textbtn', onclick: () => { restore(before.was); box.className = 'say'; box.replaceChildren(...before.say); showAll(true); } }, 'Undo'));
}
function load(table, lines) {
  keep();
  data = { ages: table.ages, groups: table.groups.map(g => ({ ...g, id: nextId++ })) }; chosen = 0;
  showAll(true); tell(lines, true);
}
function take(text) {
  // Two columns of numbers alone fill the group on screen
  const rows = text.trim().split(/\r?\n/).map(l => l.split('\t'));
  if (rows.length === data.ages.length && rows.every(r => r.length === 2 && r.every(c => !Number.isNaN(toNumber(c))))) { keep(); fill(rows, 0, 0); tell(['Filled in the cases and the population.'], true); return true; }
  try { const t = readTable(text); load(t, t.notes); return true; } catch (e) { tell([e.message], false, true); return false; }
}
function fill(rows, top, left) {
  const g = data.groups[chosen], whats = ['cases', 'population'];
  rows.forEach((r, i) => r.forEach((c, j) => { const what = whats[left + j]; if (what && top + i < data.ages.length) g[what][top + i] = c.trim(); }));
  showGrid(); update();
}

const box = $('#paste'), drawer = $('#drawer'), opener = $('#topaste');
const slide = open => { drawer.hidden = !open; opener.setAttribute('aria-expanded', open); if (open) box.focus(); };
opener.onclick = () => slide(drawer.hidden);
const read = text => { if (take(text)) { box.value = ''; slide(false); } else box.value = text; };
box.addEventListener('paste', e => { const text = e.clipboardData?.getData('text/plain'); if (text) { e.preventDefault(); read(text); } });
box.addEventListener('change', () => { if (box.value.trim()) read(box.value); });
document.addEventListener('paste', e => { if (e.target.closest?.('input, textarea')) return; const text = e.clipboardData?.getData('text/plain') || ''; if (/[\t\n]/.test(text.trim())) { e.preventDefault(); if (!take(text)) { slide(true); box.value = text; } } });
const grid = $('#grid'), cellAt = t => /^(cases|population)(\d+)$/.exec(t.dataset?.at || '');
grid.addEventListener('paste', e => {
  const at = cellAt(e.target), text = e.clipboardData?.getData('text/plain') || '';
  if (!at || !/[\t\n]/.test(text.trim())) return;
  e.preventDefault();
  const rows = text.trim().split(/\r?\n/).map(r => r.split('\t'));
  if (rows.every(r => r.length < 3 && r.every(c => !c.trim() || !Number.isNaN(toNumber(c))))) { keep(); fill(rows, +at[2], at[1] === 'cases' ? 0 : 1); } else take(text);
});
grid.addEventListener('keydown', e => {
  const at = cellAt(e.target), move = { ArrowDown: 1, Enter: 1, ArrowUp: -1 }[e.key];
  if (!at || !move) return;
  const next = $(`[data-at="${at[1]}${+at[2] + move}"]`, grid);
  if (next) { e.preventDefault(); next.focus(); next.select(); }
});
grid.addEventListener('focusin', e => { if (cellAt(e.target)) e.target.select(); });

const openFile = async file => {
  if (!file) return;
  if (/\.(xlsx?|xlsm|numbers|ods)$/i.test(file.name)) return tell(['That is a spreadsheet file. Save it as CSV first, or copy the cells and paste them.'], false, true);
  take(await file.text());
};
$('#open').onclick = () => $('#file').click();
$('#file').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
const sheet = $('.sheet');
sheet.addEventListener('dragover', e => { e.preventDefault(); sheet.classList.add('drop'); });
sheet.addEventListener('dragleave', e => { if (!sheet.contains(e.relatedTarget)) sheet.classList.remove('drop'); });
sheet.addEventListener('drop', e => { sheet.classList.remove('drop'); const file = e.dataTransfer.files[0], text = e.dataTransfer.getData('text/plain'); if (file || text) e.preventDefault(); if (file) openFile(file); else if (text && e.target !== box) take(text); });
$('#blank').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  keep(); data = { ages: BLANK[b.value], groups: [] }; data.groups.push(blankGroup('Group 1')); chosen = 0;
  $('#blank').open = false; showAll(); unfold(true); tell(['This is a blank table. Put 0 where there were no cases.'], true); $('[data-at="cases0"]').focus();
});
document.addEventListener('click', e => { const m = $('#blank'); if (m.open && !m.contains(e.target)) m.open = false; });
document.addEventListener('keydown', e => { const m = $('#blank'); if (e.key === 'Escape' && m.open) { m.open = false; $('summary', m).focus(); } });

$('#settings').addEventListener('input', () => update());
$('#hide').addEventListener('change', () => update());
$('#sort').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; sort = b.value; $$('button', $('#sort')).forEach(x => x.setAttribute('aria-pressed', x === b)); update(); });

// Say the new rate out loud to screen readers, once typing stops
let quiet; grid.addEventListener('input', () => { clearTimeout(quiet); quiet = setTimeout(() => { const r = results[chosen]; $('#live').textContent = r.problem ? `${r.name}. ${r.problem}` : `${r.name}, age-adjusted rate ${fixed(r.adjusted)}, ${fixed(r.low)} to ${fixed(r.high)}.`; }, 900); });

data = { ages: EXAMPLE.ages, groups: EXAMPLE.groups.map(g => ({ ...g, id: nextId++ })) };
showAll(true);
tell(['This is an example with four made-up counties. Type over any number, or bring your own table.']);
window.rateCalculator = { save: snapshot, load: s => { restore(s); nextId = 1 + Math.max(...data.groups.map(g => g.id)); showAll(); } };
