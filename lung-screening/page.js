// What people press on the lung screening checker. The rules are in rules.js and the sentences are in words.js.
import { bundle, downloadButton, showDictionary } from '../assets/download.js';
import { toCsv } from '../trend-charts/save.js';
import { RULES, check } from './rules.js';
import { readPeople } from './table.js';
import { peopleHtml, reasonsHtml, rulesHtml, sayHtml } from './view.js';
import { DICTIONARY, EXAMPLE, changes, methods, percent, setLine, summary } from './words.js';

const $ = id => document.getElementById(id), make = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
const state = { text: EXAMPLE, own: false, table: null, result: null, more: false };
const ERRORS = {
  empty: 'The table needs a first line with the names of the columns and at least one person below it.',
  age: 'No column holds the age. Call it age.',
  smoking: 'The table needs pack-years, or cigarettes a day together with years smoked. Call the columns pack_years, cigarettes_per_day and years_smoked.',
};

function settings() {
  const { table } = state, weightName = table.columns?.find(c => c.role === 'weight')?.name;
  return { within: $('o-within').value === 'yes', weights: $('o-weights').checked, weightName, has: table.has ?? {} };
}

function people(rows) {
  const box = $('people');
  box.innerHTML = peopleHtml(rows, state.more);
  const rest = box.querySelector('button');
  if (rest) rest.onclick = () => { state.more = !state.more; people(rows); };
}

function draw() {
  const { table } = state, box = $('say');
  box.classList.toggle('bad', !!table.error);
  box.innerHTML = table.error ? `<p>${ERRORS[table.error]}</p>` : sayHtml(table, state.own);
  $('out').classList.toggle('none', !!table.error);
  if (table.error) { state.result = null; for (const id of ['sum', 'rules', 'changes', 'reasons', 'people']) $(id).replaceChildren(); return; }
  const set = settings(), result = state.result = check(table.people, set), { rows, totals } = result;
  set.weighted = totals.weighted;
  $('weightbox').hidden = !table.has.weight;
  $('setline').textContent = setLine(set);
  const notes = [];
  if (!table.has.status && !table.has.quitYears && !table.has.quitAge) notes.push('The table has no smoking status and no years since quitting, so only the criteria without a limit on quitting can be answered.');
  if (totals.weighted && rows.some(r => r.weight < 0)) notes.push('Some weights are below 0. Check the weight column.');
  $('notes').replaceChildren(...notes.map(n => make('p', n)));
  $('sum').textContent = summary(totals);
  $('rules').innerHTML = rulesHtml(totals);
  $('changes').textContent = changes(totals);
  $('reasons').innerHTML = reasonsHtml(totals, RULES.find(r => r.key === $('o-rule').value), set.within);
  people(rows);
  $('methods').textContent = methods(set);
  $('take').hidden = !rows.length;
  $('live').textContent = summary(totals);
}

function read(text, example = false) {
  state.text = text; state.own = !example; state.more = false;
  state.table = readPeople(text);
  draw();
}

const COLUMNS = ['id', 'age', 'smoking', 'pack_years', 'years_since_quit', ...RULES.flatMap(r => [r.key, `${r.key}_why`])];
const cell = (r, name) => (name === 'smoking' ? r.status ?? '' : name.endsWith('_why') ? r[name].join(' ') : r[name] == null ? '' : String(typeof r[name] === 'number' ? Math.round(r[name] * 1000) / 1000 : r[name]));
const csvOf = rows => toCsv([COLUMNS, ...rows.map(r => COLUMNS.map(name => cell(r, name)))]);
const copyText = totals => [['Criteria', 'Eligible', 'Not eligible', 'Unknown', 'Percent eligible'], ...RULES.map(r => { const t = totals.rules[r.key]; return [r.name, t.eligible, t.not, t.unknown, percent(t.share)]; })].map(line => line.join('\t')).join('\n');

function wire() {
  const drawer = $('drawer'), box = $('paste'), slide = open => { drawer.hidden = !open; $('topaste').setAttribute('aria-expanded', open); if (open) box.focus(); };
  $('topaste').onclick = () => slide(drawer.hidden);
  let wait; box.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { if (box.value.trim()) read(box.value); }, 250); };
  $('open').onclick = () => $('file').click();
  $('file').onchange = async e => { const file = e.target.files[0]; e.target.value = ''; if (file) read(await file.text()); };
  $('example').onclick = () => { box.value = ''; slide(false); read(EXAMPLE, true); };
  for (const id of ['o-within', 'o-weights', 'o-rule']) $(id).onchange = draw;
  $('copy').onclick = async () => { await navigator.clipboard.writeText(copyText(state.result.totals)); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy the summary'; }, 2500); };
  $('copymethods').onclick = async () => { await navigator.clipboard.writeText($('methods').textContent); $('copymethods').textContent = 'Copied'; setTimeout(() => { $('copymethods').textContent = 'Copy this text'; }, 2500); };
  downloadButton($('save'), $('savesay'), () => bundle({ csv: csvOf(state.result.rows), dictionary: DICTIONARY.map(d => ({ ...d })), words: {
    title: 'Lung screening eligibility', name: 'lung-screening-eligibility', path: 'lung-screening/', codes: ['id'], tool: 'Lung screening eligibility checker',
    about: ['One row for each person, with pack-years, years since quitting and the answer under six sets of criteria for lung cancer screening. It was calculated in your browser from the table that you gave. Nothing was uploaded.'],
    know: [setLine({ ...settings(), weighted: false }), 'The criteria on symptoms, health status and shared decision-making are not assessed.', 'This is an independent tool for research and program planning. It is not medical advice and not a product of the USPSTF, Medicare or the American Cancer Society.'],
    sources: ['USPSTF 2021: https://doi.org/10.1001/jama.2021.1117', 'USPSTF 2013: https://doi.org/10.7326/M13-2771', 'Medicare: National Coverage Determination 210.14, https://www.cms.gov/medicare-coverage-database/view/ncd.aspx?NCDId=364', 'American Cancer Society 2023: https://doi.org/10.3322/caac.21811'],
  } }));
  showDictionary($('dictionary'), DICTIONARY);
}

wire();
read(EXAMPLE, true);
