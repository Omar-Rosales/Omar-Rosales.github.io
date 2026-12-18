// Reads a table that someone pastes or opens, whatever program it came from.
// It finds the columns, skips totals and footnotes, and says in plain words what it did.
import { OPEN, ageName, ageProblem, excelDate, parseAge } from './rates.js';

const TOTAL = /^(all( ages?\b.*)?|any age|(grand |sub ?)?totals?|totals?\b.*\bages?\b.*|overall|sum)$/i;
const UNKNOWN = /^(unknown.*|unk|missing|not stated|not reported|unspecified|ns|n\/?a|blank.*|age unknown)$/i;
// Columns that hold results or codes rather than counts
const OTHER = /rate|ratio|percent|%|\bper\b|\bstd|standard|error|\bse\b|\bci\b|lower|upper|confid|limit|weight|\bcodes?\b|\brank|trend/;
const AGE = /\bage(s|grp|cat|group)?\b/;
const PEOPLE = [/\bpop(s|ulations?)?\b/, /\bperson years?\b|\bpy\b/, /\b(denominator|denom|persons?|people|residents|at risk|births)\b/];
const CASES = [/\bcases?\b/, /\bcounts?\b/, /\bdeaths?\b/, /\b(events?|numerator|diagnos[ie]s|incident|observed|obs)\b/, /\b(n|number|num|no)\b/, /\b(cancers?|tumou?rs?)\b/];

// "1,234" to 1234, or NaN when it is not a count
export const toNumber = value => {
  const text = String(value).trim().replace(/(\d)[,\u00a0\u202f ](?=\d{3}(\D|$))/g, '$1');
  return /^(\d+\.?\d*|\.\d+)(e\+?\d+)?$/i.test(text) ? +text : NaN;
};
const isNumber = value => !Number.isNaN(toNumber(value));
const plain = header => header.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const listed = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);
const count = (n, one, many) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);

// Cuts text into rows and cells at a separator, and understands quotes
function cut(text, separator) {
  const rows = [[]];
  let cell = '', quoted = false;
  const end = () => { rows.at(-1).push(cell.trim()); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === separator) end();
    else if (c === '\n') { end(); rows.push([]); }
    else cell += c;
  }
  end();
  return quoted ? cut(text.replaceAll('"', ''), separator) : rows;
}

// A line copied from a PDF or a web page, where only spaces separate the columns
const LINE = /^(?:(.*?)\s+)??((?:(?:under|over|less than|<|>=?|≥|≤)\s*)?\d{1,3}(?:\s*(?:[-\u2010-\u2015]|to)\s*\d{1,3}|\s*\+|\s+(?:years?\s+)?(?:and|or)\s+(?:over|older|up|above))?(?:\s*(?:years?|yrs?))?)\s+([\d,.]+)\s+([\d,.]+)$/i;

// Tries each way to cut the text and keeps the first one that reads the most rows
function split(text) {
  const lines = text.split('\n').map(line => line.trim());
  const ways = ['\t', ',', ';', '|'].filter(s => text.includes(s)).map(s => () => cut(text, s));
  ways.push(() => lines.map(line => line.split(/\s{2,}/)), () => lines.map(line => { const m = LINE.exec(line); return m ? [m[1] || '', m[2], m[3], m[4]] : [line]; }));
  let best = [], most = 0;
  for (const way of ways) {
    const rows = way(), good = rows.filter(r => r.length > 2 && r.some(c => parseAge(c)) && r.filter(isNumber).length > 1).length;
    if (good > most) { best = rows; most = good; }
  }
  return best;
}

// Gives { ages, groups: [{ name, cases, population }], notes }. Throws an Error that says what to fix.
export function readTable(text) {
  const table = split(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimEnd());
  if (!table.length) throw new Error('This does not look like a table with ages, cases and a population. Each row needs an age group such as 45-49, a number of cases and a number of people.');

  // ---- header ----
  const top = table.findIndex(r => r.filter(isNumber).length < 2 && r.filter(Boolean).length > 1 && r.some(c => AGE.test(plain(c)) || [...PEOPLE, ...CASES].some(p => p.test(plain(c)))));
  const firstRow = table.findIndex(r => r.some(c => parseAge(c)) && r.filter(isNumber).length > 1);
  const hasHeader = top >= 0 && top < firstRow;
  const titles = hasHeader ? table[top] : [], heads = titles.map(plain);
  const rows = table.slice(hasHeader ? top + 1 : firstRow).map((cells, i) => ({ cells, line: i + 1 + (hasHeader ? top + 1 : firstRow) }));
  const data = rows.filter(r => r.cells.filter(Boolean).length > 1);
  const width = Math.max(titles.length, ...data.map(r => r.cells.length)), columns = Array.from({ length: width }, (_, i) => i);
  const wide = hasHeader && data.find(r => r.cells.slice(titles.length).some(Boolean));
  if (wide) throw new Error(`Row ${wide.line} has more columns than the header. If your numbers have commas in them, such as 1,234, copy the cells straight from Excel instead.`);
  const column = i => data.map(r => r.cells[i] || '');
  const share = (i, test) => column(i).filter(test).length / data.length;

  // ---- which column is which ----
  const useful = columns.filter(i => !OTHER.test(heads[i] || ''));
  const ageLike = c => parseAge(c) || TOTAL.test(c) || UNKNOWN.test(c);
  let age = useful.find(i => AGE.test(heads[i] || '') && share(i, ageLike) > .5);
  if (age === undefined) age = useful.map(i => [share(i, c => parseAge(c) && !isNumber(c)), i]).filter(x => x[0] > .3).sort((a, b) => b[0] - a[0])[0]?.[1];
  if (age === undefined) throw new Error('There is no column with age groups. They should look like 45-49 or 85+.');
  const pick = (patterns, from) => { for (const p of patterns) { const i = from.find(c => p.test(heads[c] || '')); if (i !== undefined) return i; } };
  const year = i => share(i, c => /^(19|20)\d\d$/.test(c)) > .9;
  let people = pick(PEOPLE, useful.filter(i => i !== age)), cases = pick(CASES, useful.filter(i => i !== age && i !== people));
  if (people === undefined || cases === undefined) {
    const numeric = useful.filter(i => ![age, people, cases].includes(i) && share(i, isNumber) > .5 && !year(i));
    const needed = (people === undefined) + (cases === undefined);
    if (numeric.length < needed) throw new Error(`There is no column with ${people === undefined ? 'a population' : 'a number of cases'}.`);
    if (numeric.length > needed) throw new Error('It is not clear which columns hold the cases and the population. Add a header row that names them.');
    if (needed === 1) { if (people === undefined) people = numeric[0]; else cases = numeric[0]; }
    else { const total = i => column(i).reduce((s, c) => s + (toNumber(c) || 0), 0); [cases, people] = numeric.sort((a, b) => total(a) - total(b)); }
  }

  // ---- what names the groups ----
  // Any other column that tells rows apart, such as county, sex or year. Codes and columns that only repeat another one are left out.
  const kept = data.filter(r => parseAge(r.cells[age] || ''));
  const key = (r, cols) => cols.map(i => r.cells[i] || '').join('\u0001'), kinds = cols => new Set(kept.map(r => key(r, cols))).size;
  const rest = useful.filter(i => ![age, people, cases].includes(i)), words = i => kept.some(r => r.cells[i] && !isNumber(r.cells[i]));
  let names = [];
  for (const i of [...rest.filter(words), ...rest.filter(i => !words(i))]) {
    const repeatsAge = kinds([age, i]) === kinds([age]) && kinds([i]) > 1, rowNumber = kinds([age]) > 1 && kinds([i]) === kept.length;
    if (!repeatsAge && !rowNumber && kinds([...names, i]) > (names.length ? kinds(names) : 1)) names.push(i);
  }
  names.sort((a, b) => a - b);

  // ---- rows ----
  const groups = new Map(), ages = new Map();
  let heading = '', totals = 0, unknown = 0, repeats = 0, dates = 0;
  for (const { cells, line } of rows) {
    const label = cells[age] || '', numbers = [cases, people].map(i => cells[i] || '');
    let range = parseAge(label);
    if (range && range[0] === 0 && range[1] === OPEN && kept.length > 1) { totals++; continue; }
    if (!range) {
      if (TOTAL.test(label) || (!label && numbers.every(isNumber))) totals++;
      else if (UNKNOWN.test(label)) unknown++;
      else if (/^[<>≤≥]?\s*\d{1,3}\b|^\w{3}-\d\d?$/.test(label) && numbers.some(isNumber)) throw new Error(`Row ${line} says “${label}” where an age group should be. Use labels such as 45-49 or 85+.`);
      else if (label && !names.length) heading = label; // a place name on a line of its own, above its age groups
      continue;
    }
    if (excelDate(label)) dates++;
    const name = names.length ? names.map(i => cells[i]).filter(Boolean).join(', ') : heading;
    if (!groups.has(name)) groups.set(name, new Map());
    const group = groups.get(name), id = range.join(), seen = group.get(id);
    ages.set(id, range);
    if (!seen) group.set(id, numbers);
    else { repeats++; group.set(id, seen.map((n, i) => isNumber(n) && isNumber(numbers[i]) ? String(toNumber(n) + toNumber(numbers[i])) : isNumber(n) ? numbers[i] : n)); }
  }

  const order = [...ages.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]), problem = ageProblem(order);
  if (problem) throw new Error(problem + (/overlap/.test(problem) ? ' Every group needs the same age groups.' : ' If nobody got sick at those ages, add the row with 0 cases. Its population still counts.'));
  const result = [...groups].map(([name, byAge]) => ({
    name,
    cases: order.map(a => byAge.get(a.join())?.[0] ?? ''),
    population: order.map(a => byAge.get(a.join())?.[1] ?? ''),
  }));
  if (result.length === 1 && !result[0].name) result[0].name = rest.filter(i => words(i) && kinds([i]) === 1).map(i => kept[0].cells[i]).join(', ') || 'All';

  // ---- what happened, in plain words ----
  const notes = [`Read ${result.length > 1 ? count(result.length, 'group', 'groups') + ' with ' : ''}${count(order.length, 'age group', 'age groups')}${result.length > 1 && names.length && hasHeader ? ', grouped by ' + listed(names.map(i => titles[i].toLowerCase())) : ''}.`];
  if (totals || unknown) notes.push(`Left out ${listed([totals && count(totals, 'row of totals', 'rows of totals'), unknown && count(unknown, 'row with an unknown age', 'rows with an unknown age')].filter(Boolean))}.`);
  if (repeats) notes.push('Some groups had more than one row for an age group. Those rows were added together.');
  if (dates) notes.push('Excel had turned some age groups into dates, such as 9-May for 5-9. They were read as ages.');
  if (order.every(a => a[0] === a[1]) && order.length > 9 && order.length < 22) notes.push('The ages were read as single years. If they are codes for age groups, replace them with labels such as 45-49.');
  return { ages: order, groups: result, notes };
}
