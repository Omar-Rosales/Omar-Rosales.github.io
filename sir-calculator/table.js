// Reads a pasted or opened table for the SIR calculator and works out which column is which from its header row.
import { t } from './words.js';

export const toNumber = value => { const text = String(value ?? '').trim().replace(/(\d)[,\u00a0\u202f ](?=\d{3}(\D|$))/g, '$1'); return /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? +text : NaN; };
const plain = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();

// Cells of a line, split at tabs, semicolons or commas, with quoted cells kept whole
function split(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim());
  const mark = lines.some(l => l.includes('\t')) ? '\t' : lines.filter(l => l.includes(';')).length > lines.length / 2 ? ';' : ',';
  return lines.map(line => { const cells = []; let cell = '', quoted = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; } else if (c === mark && !quoted) { cells.push(cell.trim()); cell = ''; } else cell += c; } cells.push(cell.trim()); return cells; });
}

const REF = /\b(ref|reference|standard|std|state|statewide|comparison|national|country|us)\b/, CASES = /\b(obs|observed|cases?|deaths?|events?|counts?|diagnoses)\b/, PEOPLE = /\b(pop|pops|population|populations|person years?|py|people|persons|residents|at risk|denominator)\b/;
const TOTAL = /^(all( ages?)?|total|totals|overall|sum|subtotal)$/, STRATUM = /\b(age|ages|age group|agegrp|age grp|sex|gender|stratum|strata|year|period)\b/;
// What a column is, from its title
export function role(title) {
  const h = plain(title);
  if (/\bexp(ected)?\b/.test(h)) return 'expected';
  if (/\brates?\b/.test(h)) return 'refRate';
  if (REF.test(h) && CASES.test(h)) return 'refCases';
  if (REF.test(h) && PEOPLE.test(h)) return 'refPopulation';
  if (CASES.test(h)) return 'observed';
  if (PEOPLE.test(h)) return 'population';
  if (STRATUM.test(h)) return 'stratum';
  return 'name';
}
// The size of the population that the reference rates are per, from the title or from the rates themselves
export function perOf(title, rates) {
  const m = plain(title).replace(/(\d) (?=\d{3}\b)/g, '$1').match(/\bper (\d+)\b/);
  if (m) return +m[1];
  return Math.max(...rates) <= 1 ? 1 : 100000;
}

// { mode, per, groups: [{ name, rows: [{ label, observed, population, rate, expected }] }], notes }
export function readTable(text, per = 'auto') {
  const table = split(text);
  if (table.length < 2) throw new Error(t.notATable);
  const titles = table[0], roles = titles.map(role), at = what => roles.indexOf(what);
  if (titles.some(c => !Number.isNaN(toNumber(c))) && at('observed') < 0) throw new Error(t.notATable);
  if (at('observed') < 0) throw new Error(t.noObserved);
  const mode = at('expected') >= 0 ? 'expected' : at('refRate') >= 0 ? 'rates' : at('refCases') >= 0 && at('refPopulation') >= 0 ? 'counts' : null;
  if (!mode) throw new Error(at('refCases') >= 0 || at('refPopulation') >= 0 ? t.halfReference : t.noReference);
  if (mode !== 'expected' && at('population') < 0) throw new Error(t.noPopulation);
  const names = roles.flatMap((r, i) => r === 'name' ? [i] : []), strata = roles.flatMap((r, i) => r === 'stratum' ? [i] : []);
  const need = { expected: ['observed', 'expected'], rates: ['observed', 'population', 'refRate'], counts: ['observed', 'population', 'refCases', 'refPopulation'] }[mode];
  const notes = [], groups = new Map(); let totals = 0, used = 0; const rates = [];
  table.slice(1).forEach((cells, i) => {
    const line = i + 2, label = strata.map(k => cells[k] ?? '').filter(Boolean).join(', ');
    if ([...strata, ...names].some(k => TOTAL.test(plain(cells[k] ?? ''))) && mode !== 'expected') { totals++; return; }
    if (need.every(what => !(cells[at(what)] ?? '').trim())) return;
    const row = { label, line };
    for (const what of need) { const v = toNumber(cells[at(what)]); if (Number.isNaN(v)) throw new Error(t.badNumber(line, t.what[what], cells[at(what)] ?? '')); row[what] = v; }
    if (mode === 'counts') { if (row.refPopulation <= 0 && row.refCases > 0) throw new Error(t.noPeople(line)); row.rate = row.refPopulation > 0 ? row.refCases / row.refPopulation : 0; }
    if (mode === 'rates') rates.push(row.refRate);
    const name = names.map(k => cells[k] ?? '').filter(Boolean).join(', ') || (mode === 'expected' && label) || t.everyone;
    if (!groups.has(name)) groups.set(name, { name, rows: [] }); groups.get(name).rows.push(row); used++;
  });
  if (!used) throw new Error(t.notATable);
  let size = 1;
  if (mode === 'rates') { size = per === 'auto' ? perOf(titles[at('refRate')], rates) : +per; for (const g of groups.values()) for (const r of g.rows) r.rate = r.refRate / size; if (per === 'auto') notes.push(t.perGuess(size)); }
  if (totals) notes.push(t.didSkip(totals));
  return { mode, per: size, groups: [...groups.values()], rows: used, strata: Math.max(...[...groups.values()].map(g => g.rows.length)), notes };
}
