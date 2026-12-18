// Reads a table that someone pastes or opens, whatever program it came from, with its titles in English or in Spanish.
// It finds the columns, skips totals and footnotes, and says in plain words what it did.
import { OPEN, ageProblem, excelDate, noAccents, parseAge } from './rates.js';
import { t } from './words.js';

// These look at titles and labels without capitals and accents
const TOTAL = /^(all( ages?\b.*)?|any age|.*\b(sub)?total(s|es)?\b.*|overall|sum|suma|todos|todas?( las edades)?)$/;
const UNKNOWN = /^(unknown.*|unk|missing|not stated|not reported|unspecified|ns|n\/?a|blank.*|age unknown|(edad )?(desconocid|ignorad|no especificad)[ao]s?.*|se ignora|sin (dato|especificar|informacion).*|n\.?e\.?|s\/?d)$/;
// Columns that hold results or codes rather than counts
const OTHER = /rate|ratio|percent|%|\bper\b|\bstd|standard|error|\bse\b|\bci\b|lower|upper|confid|limit|weight|\bcodes?\b|\brank|trend|\btasas?\b|\brazon\b|porcentaje|estandar|\bee\b|\bic\b|\bic ?9|inferior|superior|\bcodigos?\b|\b(clave|cve)s?\b|tendencia/;
const AGE = /\bage(s|grp|cat|group)?\b|\bedad(es)?\b|\bgrupos? (etario|quinquenal)/;
const PEOPLE = [/\bpop(s|ulations?)?\b|\bpob(lacion(es)?)?\b/, /\bperson years?\b|\bpy\b|\banos persona\b/, /\b(denominator|denom|persons?|people|residents|at risk|births|denominador|personas|habitantes|residentes|en riesgo|nacimientos)\b/];
const CASES = [/\b(cases?|casos?)\b/, /\b(counts?|conteos?)\b/, /\b(deaths?|defuncion(es)?|muertes?|fallecimientos?|decesos?)\b/, /\b(events?|numerator|diagnos[ie]s|incident|observed|obs|eventos?|numerador|diagnosticos?|incidentes|observados)\b/, /\b(n|number|num|no|numero)\b/, /\b(cancers?|tumou?rs?|canceres|tumores)\b/];

// "1,234" to 1234, or NaN when it is not a count
export const toNumber = value => {
  const text = String(value).trim().replace(/(\d)[,\u00a0\u202f ](?=\d{3}(\D|$))/g, '$1');
  return /^(\d+\.?\d*|\.\d+)(e\+?\d+)?$/i.test(text) ? +text : NaN;
};
const isNumber = value => !Number.isNaN(toNumber(value));
const plain = header => noAccents(header).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const word = label => noAccents(label).trim().toLowerCase();

// In Spain and in much of South America 34.567 is 34,567. A column is written that way when every number in it
// has its points where the commas would be, and none from 1,000 up goes without. Gives the first change, or null.
const POINTS = /^[1-9]\d{0,2}(\.\d{3})+$/;
export function withoutPoints(rows) {
  let first = null;
  for (let i = 0; i < Math.max(0, ...rows.map(r => r.length)); i++) {
    const cells = rows.map(r => (r[i] ?? '').trim()).filter(c => /^[\d.]+$/.test(c));
    if (!cells.some(c => POINTS.test(c)) || !cells.every(c => POINTS.test(c) || /^\d{1,3}$/.test(c))) continue;
    for (const r of rows) if (POINTS.test((r[i] ?? '').trim())) { const was = r[i].trim(), now = was.replaceAll('.', ','); r[i] = now; first ??= [was, now]; }
  }
  return first;
}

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

// Merged cells hold a name only on the first of its rows. The rows below get it too, unless two rows would then be
// the same, because in that table an empty cell means something else. Says whether it changed anything.
function fillDown(rows, names, id) {
  let above = [];
  const full = rows.map(cells => {
    const own = names.findIndex(i => cells[i]);
    return above = names.map((i, k) => cells[i] || (own < 0 || k < own ? above[k] : '') || '');
  });
  const changed = rows.some((cells, r) => names.some((i, k) => full[r][k] !== (cells[i] || '')));
  if (!changed || new Set(full.map((name, r) => [...name, id(rows[r])].join('\u0001'))).size < rows.length) return false;
  rows.forEach((cells, r) => names.forEach((i, k) => { cells[i] = full[r][k]; }));
  return true;
}

// A line copied from a PDF or a web page, where only spaces separate the columns
const LINE = /^(?:(.*?)\s+)??((?:(?:under|over|less than|<|>=?|≥|≤|(?:menor(?:es)?|mayor(?:es)?|menos|m[aá]s) de|de)\s*)?(?:\d{1,3}|un(?=\s+a[nñ]o))(?:\s*(?:[-\u2010-\u2015]|to|a)\s*\d{1,3}|\s*\+|\s+(?:(?:years?|a[nñ]os?)\s+)?(?:and|or|y|o)\s+(?:over|older|up|above|m[aá]s))?(?:\s*(?:years?|yrs?|a[nñ]os?))?)\s+([\d,.]+)\s+([\d,.]+)$/i;

// Tries each way to cut the text and keeps the first one that reads the most rows
function split(text) {
  const lines = text.split('\n').map(line => line.trim());
  const ways = ['\t', ',', ';', '|'].filter(s => text.includes(s)).map(s => () => cut(text, s));
  ways.push(() => lines.map(line => line.split(/\s{2,}/)), () => lines.map(line => { const m = LINE.exec(line); return m ? [m[1] || '', m[2], m[3], m[4]] : [line]; }));
  let best = [], most = 0;
  for (const way of ways) {
    const rows = way(), good = rows.filter(r => r.length > 2 && r.some(c => parseAge(c)) && r.filter(c => isNumber(c) || POINTS.test(c)).length > 1).length;
    if (good > most) { best = rows; most = good; }
  }
  return best;
}

// Gives { ages, groups: [{ name, cases, population }], notes }. Throws an Error that says what to fix.
export function readTable(text) {
  const table = split(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimEnd());
  if (!table.length) throw new Error(t.notATable);
  const points = withoutPoints(table);

  // ---- header ----
  const top = table.findIndex(r => r.filter(isNumber).length < 2 && r.filter(Boolean).length > 1 && r.some(c => AGE.test(plain(c)) || [...PEOPLE, ...CASES].some(p => p.test(plain(c)))));
  const firstRow = table.findIndex(r => r.some(c => parseAge(c)) && r.filter(isNumber).length > 1);
  const hasHeader = top >= 0 && top < firstRow;
  const titles = hasHeader ? table[top] : [], heads = titles.map(plain);
  const rows = table.slice(hasHeader ? top + 1 : firstRow).map((cells, i) => ({ cells, line: i + 1 + (hasHeader ? top + 1 : firstRow) }));
  const data = rows.filter(r => r.cells.filter(Boolean).length > 1);
  const width = Math.max(titles.length, ...data.map(r => r.cells.length)), columns = Array.from({ length: width }, (_, i) => i);
  const wide = hasHeader && data.find(r => r.cells.slice(titles.length).some(Boolean));
  if (wide) throw new Error(t.moreColumns(wide.line));
  const column = i => data.map(r => r.cells[i] || '');
  const share = (i, test) => column(i).filter(test).length / data.length;

  // ---- which column is which ----
  const useful = columns.filter(i => !OTHER.test(heads[i] || ''));
  const ageLike = c => parseAge(c) || TOTAL.test(word(c)) || UNKNOWN.test(word(c));
  let age = useful.find(i => AGE.test(heads[i] || '') && share(i, ageLike) > .5);
  if (age === undefined) age = useful.map(i => [share(i, c => parseAge(c) && !isNumber(c)), i]).filter(x => x[0] > .3).sort((a, b) => b[0] - a[0])[0]?.[1];
  if (age === undefined) throw new Error(t.noAges);
  const pick = (patterns, from) => { for (const p of patterns) { const i = from.find(c => p.test(heads[c] || '')); if (i !== undefined) return i; } };
  const year = i => share(i, c => /^(19|20)\d\d$/.test(c)) > .9;
  let people = pick(PEOPLE, useful.filter(i => i !== age)), cases = pick(CASES, useful.filter(i => i !== age && i !== people));
  if (people === undefined || cases === undefined) {
    const numeric = useful.filter(i => ![age, people, cases].includes(i) && share(i, isNumber) > .5 && !year(i));
    const needed = (people === undefined) + (cases === undefined);
    if (numeric.length < needed) throw new Error(people === undefined ? t.noPopulation : t.noCases);
    if (numeric.length > needed) throw new Error(t.whichColumns);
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
  const filled = fillDown(kept.map(r => r.cells), names, cells => cells[age]);

  // ---- rows ----
  const groups = new Map(), ages = new Map(), everyAge = range => range[0] === 0 && range[1] === OPEN && kept.length > 1;
  let heading = '', totals = 0, unknown = 0, repeats = 0, dates = 0;
  // A place can have a line of its own above its age groups, with its totals on it. Then the ages start again
  // below it, and together they are no larger than the totals. Any other label beside numbers is an age that
  // cannot be read, and leaving it out in silence would make the rates wrong.
  const isPlace = at => {
    const below = [], seen = groups.get(heading);
    for (let i = at + 1; i < rows.length; i++) {
      const { cells } = rows[i], label = cells[age] || '', range = parseAge(label);
      if (range) { if (!everyAge(range)) below.push([range.join(), cells]); }
      else if (label && ![TOTAL, UNKNOWN].some(p => p.test(word(label))) && !AGE.test(plain(label))) break;
    }
    const sum = i => below.reduce((s, [, cells]) => s + (toNumber(cells[i] || '') || 0), 0);
    return !names.length && below.length > 0 && (!seen || below.some(([id]) => seen.has(id))) && [cases, people].every(i => !(toNumber(rows[at].cells[i] || '') < .9 * sum(i)));
  };
  // A row with a name that no row with an age has, such as Female below a merged age cell
  const isNew = cells => rest.some(i => cells[i] && words(i) && !TOTAL.test(word(cells[i])) && !kept.some(r => r.cells[i] === cells[i]));
  for (const [at, { cells, line }] of rows.entries()) {
    const label = cells[age] || '', numbers = [cases, people].map(i => cells[i] || ''), counts = numbers.some(c => isNumber(c) || /^[^a-z\d]+$|^[<>]/i.test(c)); // or a mark such as * or <16
    let range = parseAge(label);
    if (range && everyAge(range)) { totals++; continue; }
    if (!range) {
      if (!label && numbers.every(isNumber) && isNew(cells)) throw new Error(t.noAge(line));
      if (TOTAL.test(word(label)) || (!label && numbers.every(isNumber))) totals++;
      else if (UNKNOWN.test(word(label))) unknown++;
      else if (label && counts && !isPlace(at)) throw new Error(t.badAge(line, label));
      else if (label && !names.length && (counts || !AGE.test(plain(label)))) heading = label; // but not the titles, which can come again above each place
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
  if (problem) throw new Error(problem);
  const result = [...groups].map(([name, byAge]) => ({
    name,
    cases: order.map(a => byAge.get(a.join())?.[0] ?? ''),
    population: order.map(a => byAge.get(a.join())?.[1] ?? ''),
  }));
  if (result.length === 1 && !result[0].name) result[0].name = rest.filter(i => words(i) && kinds([i]) === 1).map(i => kept[0].cells[i]).join(', ') || t.everyone;

  // ---- what happened, in plain words ----
  const notes = [t.didRead(result.length, order.length, result.length > 1 && hasHeader ? names.map(i => titles[i].toLowerCase()) : [])];
  if (totals || unknown) notes.push(t.didSkip(totals, unknown));
  if (filled) notes.push(t.didFillDown);
  if (repeats) notes.push(t.didAdd);
  if (dates) notes.push(t.didDates);
  if (points) notes.push(t.didPoints(...points));
  if (order.every(a => a[0] === a[1]) && order.length > 9 && order.length < 22) notes.push(t.singleYears);
  return { ages: order, groups: result, notes };
}
