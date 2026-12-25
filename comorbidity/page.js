// What people press on the comorbidity calculator. The arithmetic is in score.js and the sentences are in words.js.
import { bundle, downloadButton, showDictionary } from '../assets/download.js';
import { toCsv } from '../trend-charts/save.js';
import { FLAGS, SCORES, score } from './score.js';
import { readClaims } from './table.js';
import { barHead, barsHtml, peopleHtml, sayHtml } from './view.js';
import { DICTIONARY, EXAMPLE, SHORT, methods, setLine, shown, summary } from './words.js';

const $ = id => document.getElementById(id), make = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const state = { text: EXAMPLE, own: false, index: 'nci', table: null, result: null, more: false, version: 'date', plain: '10' };

const ERRORS = {
  empty: 'The table needs a first line with the names of the columns and at least one claim below it.',
  id: 'No column names the person. Call it id or patient_id.',
  code: 'No column holds diagnosis codes. Call them dx1, dx2 and so on, or code.',
};

function settings() {
  const has = state.table.has, months = Math.min(60, Math.max(1, Math.round(+$('o-months').value) || 12));
  return { version: has.dates ? state.version : state.plain, confirm: has.dates && $('o-rule').value === 'confirm', has, months };
}

function say() {
  const { table } = state, box = $('say');
  box.classList.toggle('bad', !!table.error);
  box.innerHTML = table.error ? `<p>${ERRORS[table.error]}</p>` : sayHtml(table, state.own);
}

function people(rows) {
  const box = $('people');
  box.innerHTML = peopleHtml(rows, state.index, state.more);
  const rest = box.querySelector('button');
  if (rest) rest.onclick = () => { state.more = !state.more; people(rows); };
}

function draw() {
  const { table } = state;
  $('out').classList.toggle('none', !!table.error);
  if (table.error) { state.result = null; $('sum').textContent = ''; $('bars').replaceChildren(); $('people').replaceChildren(); return; }
  const set = settings(), result = state.result = score(table.claims, set), rows = result.rows;
  $('datebox').hidden = !table.has.dates; $('monthbox').hidden = !table.has.index;
  // Without dates the version cannot follow the claim, so that choice is closed and the page remembers the other one apart
  $('o-version').options[0].disabled = !table.has.dates; $('o-version').value = set.version;
  $('setline').textContent = setLine(set);
  const notes = [];
  if (result.leftOut) notes.push(`${result.leftOut.toLocaleString('en-US')} ${result.leftOut === 1 ? 'claim was' : 'claims were'} left out because a date could not be read.`);
  if (table.has.dates && !table.has.type && set.confirm) notes.push('The table has no type of claim, so no claim counts as a hospital stay and every condition needs two claims.');
  if (!table.has.dates) notes.push('The table has no dates, so every code counts and all codes are read in one version. Choose ICD-9-CM in the settings if the codes are older.');
  $('notes').replaceChildren(...notes.map(n => make('p', n)));
  $('sum').textContent = summary(rows, state.index);
  $('barhead').textContent = barHead(state.index);
  $('bars').innerHTML = barsHtml(rows, state.index); people(rows);
  $('methods').textContent = methods(set);
  $('take').hidden = !rows.length;
  $('live').textContent = summary(rows, state.index);
}

function read(text, example = false) {
  state.text = text; state.own = !example; state.more = false;
  state.table = readClaims(text);
  say(); draw();
}

const csvOf = rows => toCsv([['id', ...SCORES, ...FLAGS], ...rows.map(r => [String(r.id), ...SCORES.map(s => String(r[s])), ...FLAGS.map(f => String(r[f]))])]);
const copyText = rows => [['Person', ...SCORES.map(s => SHORT[s])], ...rows.map(r => [r.id, ...SCORES.map(s => shown(s, r[s]))])].map(line => line.join('\t')).join('\n');

function wire() {
  const drawer = $('drawer'), box = $('paste'), slide = open => { drawer.hidden = !open; $('topaste').setAttribute('aria-expanded', open); if (open) box.focus(); };
  $('topaste').onclick = () => slide(drawer.hidden);
  let wait; box.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { if (box.value.trim()) read(box.value); }, 250); };
  $('open').onclick = () => $('file').click();
  $('file').onchange = async e => { const file = e.target.files[0]; e.target.value = ''; if (file) read(await file.text()); };
  $('example').onclick = () => { box.value = ''; slide(false); read(EXAMPLE, true); };
  $('o-version').onchange = e => { state[state.table.has?.dates ? 'version' : 'plain'] = e.target.value; draw(); };
  $('o-rule').onchange = draw;
  $('o-months').onchange = () => { state.table = readClaims(state.text, { months: settings().months }); draw(); };
  for (const chip of $('index').children) chip.onclick = () => { state.index = chip.value; for (const c of $('index').children) c.setAttribute('aria-pressed', c === chip); draw(); };
  $('copy').onclick = async () => { await navigator.clipboard.writeText(copyText(state.result.rows)); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy the scores'; }, 2500); };
  $('copymethods').onclick = async () => { await navigator.clipboard.writeText($('methods').textContent); $('copymethods').textContent = 'Copied'; setTimeout(() => { $('copymethods').textContent = 'Copy this text'; }, 2500); };
  downloadButton($('save'), $('savesay'), () => bundle({ csv: csvOf(state.result.rows), dictionary: DICTIONARY.map(d => ({ ...d })), words: {
    title: 'Comorbidity scores', name: 'comorbidity-scores', path: 'comorbidity/', codes: ['id'], tool: 'Comorbidity calculator',
    about: ['One row for each person who has a claim in the window, with six comorbidity scores and 1 or 0 for each of 64 conditions. It was calculated in your browser from the table that you gave. Nothing was uploaded.'],
    know: [setLine(settings()), 'A milder form of a condition is shown as found, but it does not count in a score beside the severe form.', 'The NCI index and the Charlson score without cancer follow NCI.comorbidity.macro.sas of 2021. This is independent work and not a product of NCI.'],
    sources: ['Code lists: Quan H, et al. Med Care 2005;43:1130-9', 'NCI Comorbidity Index: https://healthcaredelivery.cancer.gov/seermedicare/considerations/comorbidity.html', 'Weights: Charlson 1987, Quan 2011 and van Walraven 2009, as cited on the page'],
  } }));
  showDictionary($('dictionary'), DICTIONARY);
}

wire();
read(EXAMPLE, true);
