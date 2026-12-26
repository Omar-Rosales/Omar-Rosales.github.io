// The rurality finder: a list gets the codes of the edition of each row, and one place can be looked up in every edition.
import { codeOf } from '../deprivation-index/match.js';
import { downloadButton } from '../assets/download.js';
import { ListTool, american, loadRegions, old } from '../places/list.js';
import { Store, counties as countyNames } from '../places/store.js';
import { $ } from '../places/ui.js';
import { EDITIONS, NAMES, addRurality, columnsOf, groupOf, second } from './match.js';
import * as say from './words.js';

const store = new Store(new URL('data/', import.meta.url)), choice = () => $('choice').value, kindOf = way => (way === 'county' || way === 'zip' ? way : 'tract');
const HEAD = { county: ['Code', 'Year', 'Continuum Code', 'Edition', 'Metro', 'Urban Influence', 'NCHS'], zip: ['Code', 'Year', 'Commuting area', 'Secondary', 'Group', 'Edition', 'Frontier level'], tract: ['Code', 'Year', 'Commuting area', 'Secondary', 'Group', 'Frontier level', 'County code'] };
const PICK = { county: c => [c[0], c[1], c[2], c[3], c[5]], zip: c => [c[0], c[1], c[2], c[3], c[4]], tract: c => [c[0], c[1], c[2], c[4], c[5]] };

const tool = new ListTool({
  // A county keeps the code that the list gives it, because each edition lists the counties under the codes of its time
  codes: { ...american, code: (text, kind, way) => (way === 'county' ? codeOf(text, { level: 'county', long: 5 }) : american.code(text, kind, way)) },
  when: 'year', options: ['choice'], file: 'list-with-rurality.csv',
  example: 'id,county,diagnosis_year\n1,08031,2019\n2,08125,2016\n3,08053,2021\n4,08001,1996\n5,30031,2008\n6,48301,2012',
  need: 'Every row needs a Census code or a ZIP code: 5 digits for a county or a ZIP code, 11 for a census tract, 12 for a block group.',
  columns: way => columnsOf(way),
  run: async ({ rows, way, say: tell }) => { await loadRegions(); return addRurality({ rows, way, choice: choice(), store, old, tell }); },
  head: () => HEAD[kindOf(tool.seen.way)], preview: r => [r.code, r.year, ...PICK[kindOf(tool.seen.way)](r.cells)],
  summary: good => say.summary(good, tool.seen.way),
  remark: good => { const n = good.filter(r => r.cells.at(-1)).length; return n ? `${n.toLocaleString('en-US')} ${n === 1 ? 'row lacks' : 'rows lack'} one of the codes, because the edition for that year does not list the place. The column rural_note says which.` : ''; },
  methods: ({ way, same }) => say.methods({ way, choice: choice(), same }),
});
$('one').replaceChildren(...Array.from({ length: 57 }, (_, i) => Object.assign(document.createElement('option'), { value: 2026 - i, textContent: 2026 - i })));

// ---- one place in every edition ----
const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const strip = (label, pairs, text) => `<div><dt>${esc(label)}</dt><dd>${pairs.map(([year, value]) => `<span><small>${year}</small><b>${value ?? '–'}</b></span>`).join('')}${text ? `<em>${esc(text)}</em>` : ''}</dd></div>`;
const at = (file, id) => { file.at ??= new Map(file.ids.map((c, i) => [c, i])); return file.at.get(id); };
async function countyBlock(code, texts, title) {
  const [file, names] = await Promise.all([store.json('counties.gz'), countyNames()]), i = at(file, code); if (i === undefined) return '';
  const name = names.names[names.ids.indexOf(code)], of = kind => EDITIONS[kind].map(e => [e, file[`${kind}${e}`][i]]), last = kind => of(kind).filter(([, v]) => v != null).at(-1);
  const rucc = last('rucc'), uic = last('uic'), nchs = last('nchs');
  return `<h3>${esc(title ?? `${name ? `${name}, ` : ''}county ${code}`)}</h3><dl class="codes">${strip(NAMES.rucc, of('rucc'), rucc && texts[`rucc${rucc[0]}`]?.[rucc[1]] && `${rucc[0]}: ${texts[`rucc${rucc[0]}`][rucc[1]]}`)}${strip(NAMES.uic, of('uic'), uic && `${uic[0]}: ${texts[`uic${uic[0]}`][uic[1]]}`)}${strip(NAMES.nchs, of('nchs'), nchs && `${nchs[0]}: ${say.NCHS[nchs[1]]}`)}</dl>`;
}
async function lookUp() {
  const text = $('q').value.replace(/\D/g, ''), box = $('found'); box.textContent = '';
  if (text.length < 4) { box.innerHTML = '<p>Type the 5 digits of a county or a ZIP code, or the 11 digits of a census tract.</p>'; return; }
  try {
    const texts = await store.json('texts.json'), parts = [];
    if (text.length <= 5) {
      const code = text.padStart(5, '0'), zips = await store.json('zips.gz'), z = at(zips, code);
      parts.push(await countyBlock(code, texts));
      if (z !== undefined) { const ruca = e => zips[`ruca${e}`][z], last = ruca(2020) ?? ruca(2010); parts.push(`<h3>ZIP code ${code}</h3><dl class="codes">${strip(`${NAMES.ruca}, primary`, EDITIONS.zipRuca.map(e => [e, ruca(e)?.[0]]), last && `${say.RUCA_TEXT[last[0]]}, in the ${groupOf(last[0]) || 'uncoded'} group`)}${strip(`${NAMES.ruca}, secondary`, EDITIONS.zipRuca.map(e => [e, second(ruca(e)?.[1]) || null]))}${strip(NAMES.far, EDITIONS.zipFar.map(e => [e, zips[`far${e}`][z]]))}</dl>`); }
    } else {
      const code = text.padStart(11, '0').slice(0, 11), found = [];
      for (const census of [2000, 2010, 2020]) { try { const file = await store.json(`tracts/${census}/${code.slice(0, 2)}.gz`), i = at(file, code); if (i !== undefined) found.push([census, file.ruca[i], file.second[i], file.far[i]]); } catch (error) { if (error.status !== 404) throw error; } }
      if (found.length) { const last = found.at(-1); parts.push(`<h3>Census tract ${code}</h3><dl class="codes">${strip(`${NAMES.ruca}, primary`, found.map(f => [f[0], f[1]]), `${say.RUCA_TEXT[last[1]]}${groupOf(last[1]) ? `, in the ${groupOf(last[1])} group` : ''}`)}${strip(`${NAMES.ruca}, secondary`, found.map(f => [f[0], second(f[2]) || null]))}${strip(NAMES.far, found.filter(f => f[0] !== 2000).map(f => [f[0], f[3]]))}</dl>`, await countyBlock(code.slice(0, 5), texts, `Its county, ${code.slice(0, 5)}`)); }
    }
    box.innerHTML = parts.join('') || '<p>No county, ZIP code or census tract has this code in the files.</p>';
  } catch (error) { console.error(error); box.innerHTML = '<p>The codes did not load. Check the connection and try again.</p>'; }
}
$('find').onclick = lookUp; $('q').onkeydown = e => { if (e.key === 'Enter') lookUp(); };
lookUp();

// ---- the whole county table ----
downloadButton($('whole'), $('wholesay'), async () => {
  const [{ bundle }, { toCsv }, file, names] = await Promise.all([import('../assets/download.js'), import('../trend-charts/save.js'), store.json('counties.gz'), countyNames()]);
  const kinds = ['rucc', 'uic', 'nchs'], columns = kinds.flatMap(k => EDITIONS[k].map(e => `${k}_${e}`)), name = new Map(names.ids.map((c, i) => [c, names.names[i]]));
  const csv = toCsv([['fips', 'county', ...columns], ...file.ids.map((id, i) => [id, name.get(id) ?? '', ...kinds.flatMap(k => EDITIONS[k].map(e => String(file[`${k}${e}`][i] ?? '')))])]);
  const dictionary = [{ column: 'fips', meaning: 'County code as the editions list it. A county that was renamed appears under both codes.', unit: 'text', values: '5 digits', example: '08031' }, { column: 'county', meaning: 'Name of the county in 2020. Empty for codes that are no longer in use, for Puerto Rico and for other territories.', unit: 'text', values: '', example: 'Denver County' },
    ...kinds.flatMap(k => EDITIONS[k].map(e => ({ column: `${k}_${e}`, meaning: `${NAMES[k]}, edition of ${e}. Empty when the edition does not list the county.`, unit: 'code', values: k === 'nchs' ? '1 to 6' : k === 'uic' ? (e === 2003 || e === 2013 ? '1 to 12' : '1 to 9') : e < 2003 ? '0 to 9' : '1 to 9', example: '1' })))];
  return bundle({ csv, dictionary, words: { title: 'Rural and urban codes of U.S. counties, 1974 to 2024', name: 'rurality-counties', path: 'rurality/', codes: ['fips'],
    about: ['One row for each county, with every edition of the Rural-Urban Continuum Codes and the Urban Influence Codes of USDA and of the Urban-Rural Classification Scheme of NCHS. The numbers are those of the source files, without any change.'],
    know: ['The scales changed between editions. The Continuum Codes ran from 0 to 9 before 2003, and the limits for the urban population changed in 2023. Read the documentation of each edition before comparing codes over time.', 'Connecticut has its eight counties through 2013 and its nine planning regions from 2023 on.'],
    sources: ['Economic Research Service, U.S. Department of Agriculture: https://www.ers.usda.gov/data-products/rural-urban-continuum-codes and https://www.ers.usda.gov/data-products/urban-influence-codes', 'National Center for Health Statistics: https://www.cdc.gov/nchs/data-analysis-tools/urban-rural.html'],
    license: 'The source files are works of the U.S. Government and are in the public domain. This table may be used without restriction. Please credit the agencies and cite the tool.' } });
});
$('dictionary').closest('details').addEventListener('toggle', async () => { const [{ showDictionary }, words] = await Promise.all([import('../assets/download.js'), import('./dictionary.js')]); showDictionary($('dictionary'), words.default); }, { once: true });
