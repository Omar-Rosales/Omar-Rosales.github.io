// Reads tables of yearly rates, with their titles in English or in Spanish, and the files that NCI's Joinpoint exports.
// It finds the columns and says in plain words what it did.
import { LANGUAGES, listed, t } from './words.js';
import { adjusted, counted, crude, share as portion } from './counts.js';
import { ageName, ageProblem, parseAge, standardPopulation, STANDARDS } from '../rate-calculator/rates.js';
import { speak as speakOfAges, t as ageWords } from '../rate-calculator/words.js';
import { clock, moment, monthOf, readColumn, time as timeNow, useTime } from './time.js';

// These look at titles without capitals, accents and punctuation
const YEAR = /\b(years?|yr|year of (diagnosis|death)|dx ?year|time|period|date|anos?|periodo|fecha)\b/, RATE = [/\bage ?(adjusted|standardi[sz]ed)\b|\b(ajustad|estandarizad)[ao]s?( por| x)? (la )?edad\b/, /\b(a[ai]r|asr|as[im]r)\b/, /\b(adj(usted)?|std|standardi[sz]ed) rates?\b|\btasas? (ajustada|estandarizada)s?\b/, /\b(rates?|tasas?)\b/, /\b(incidence|mortality|prevalence|observed|percent(age)?|proportion|value|incidencia|mortalidad|prevalencia|observad[ao]|porcentaje|proporcion|valor)\b|^%$/];
const ERROR = /\b(se|std ?err(or)?|standard errors?|stderr|ee|error(es)? estandar|error(es)? est)\b/, LOW = /\b(lower|low|lcl|lci|lb|inferior|inf|minimo)\b/, HIGH = /\b(upper|high|ucl|uci|ub|superior|sup|maximo)\b/;
const COUNT = /\b(counts?|cases?|deaths?|events?|n|casos?|conteos?|defuncion(es)?|muertes?|eventos?)\b/, PEOPLE = /\b(pop(ulation)?s?|person years?|denominator|pob(lacion)?(es)?|habitantes|anos persona|denominador)\b/, OTHER = /\b(codes?|rank|p ?values?|trend|modeled|flag|ratio|codigos?|claves?|cve|valor(es)? p|tendencia|razon)\b/;
const NOTHING = /^(na|n\/a|nan|null|\.|-+|~|\^|\*|suppressed|missing|nd|n\.d\.|s\/d|suprimid[ao]|)$/i;
// Counts by age group, with the standard population and the delay factor that NCI's program takes for rates that it calculates
const AGE = /\b(ages?|age ?groups?|age recode|edad(es)?|grupos? de edad|grupos? etarios?)\b/, STANDARD = /\b(std|standard|estandar|referencia)\b.*\b(pop(ulation)?s?|pob(lacion)?(es)?|million)\b|\b(pop(ulation)?s?|pob(lacion)?(es)?)\b.*\b(std|standard|estandar|referencia)\b|\bstd ?pop\b/, DELAY = /\b(delay|retraso|demora)\b/;
// Time that is not counted in years: what the title of its column can say, and what a column beside the years can hold
const STEPS = { quarter: /\b(quarters?|qtrs?|trimestres?)\b/, month: /\b(months?|mes(es)?)\b/, week: /\b(weeks?|wks?|semanas?)\b/, day: /\b(days?|dias?)\b/ }, TIME = /\b(time|period|date|t|x|step|obs|observations?|tiempo|periodo|fecha|paso|observacion(es)?)\b/;
const PARTS = { quarter: c => +(/^[QqTt]?([1-4])[QqTt]?$/.exec(c.trim())?.[1] ?? NaN), month: c => { const v = toNumber(c); return Number.isInteger(v) ? v >= 1 && v <= 12 ? v : NaN : monthOf(c) || NaN; }, week: c => { const v = toNumber(c.replace(/^\s*[Ww]/, '')); return Number.isInteger(v) && v >= 1 && v <= 53 ? v : NaN; } };
const SAMPLE = /\b(numerators?|numerador(es)?|yes|si|positives?|positiv[ao]s?)\b/, TOTAL = /\b(denominators?|denominador(es)?|sample( size)?|respondents?|total|muestra|encuestad[ao]s?|tamano)\b/;

export const toNumber = value => {
  const text = String(value).trim().replace(/[\u2212\u2013]/g, '-').replace(/[\^*†‡#]+$/, '').replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/%$/, '').trim();
  return /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? +text : NaN;
};
const isNumber = v => !Number.isNaN(toNumber(v)), isYear = v => { const n = toNumber(v); return n >= 1800 && n < 2200; };
// A cell that says a quarter, a month, a week, a day or a period, and how many cells of a row hold a number or one of those
const isMoment = v => !isNumber(v) && moment(v) !== null, values = r => r.filter(c => isNumber(c) || isMoment(c)).length;
const plain = header => String(header).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const tidy = name => String(name).trim().replace(/_+/g, ' ').replace(/\s+/g, ' ');
// "Male age-adjusted rate" names the group Male, and so does "Tasa ajustada por edad en hombres"
const short = title => tidy(title).replace(/\b(age[- ]?(adjusted|standardi[sz]ed)\s+)?(incidence |mortality )?rates?\b( per [\d,]+)?/i, '').replace(/\btasas?\b( de (incidencia|mortalidad))?( (ajustada|estandarizada|cruda)s?( por edad)?)?( por [\d,]+( hab\w*\.?)?)?( (en|de)\b)?/i, '').replace(/^[\s,:(-]+|[\s,:)-]+$/g, '') || tidy(title);
// A column title is only good enough for the axis when it was written for people. Titles in Spanish have no extra capitals to take out.
const naming = title => /^[A-Z].* /.test(title) && !/_/.test(title) ? /^tasa/i.test(title) ? title : title[0] + title.slice(1).replace(/\b[A-Z][a-z]+\b/g, w => w.toLowerCase()) : t.rate;
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 1;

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
// Some computers write 12,3 for 12.3, and 1.234,5 for 1,234.5. A comma that cannot stand between thousands gives them away.
const POINTS = /^-?[1-9]\d{0,2}(\.\d{3})+$/;
const decimalPoints = rows => {
  const cells = rows.flat();
  if (!cells.some(c => /^-?[\d.]*,(\d{1,2}|\d{4,})[*^]?$/.test(c)) || cells.some(c => /^-?\d*\.\d+[*^]?$/.test(c) && !POINTS.test(c))) return rows;
  return rows.map(r => r.map(c => POINTS.test(c) || /^<?\s*-?[\d.]*,\d+[*^]?$/.test(c) ? c.replaceAll('.', '').replace(',', '.') : c));
};
// Keeps whichever separator gives the most rows with at least two cells that hold something
function table(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\0/g, '').replace(/\r\n?/g, '\n').trimEnd();
  const ways = ['\t', ';', ',', '|'].filter(s => text.includes(s)).map(s => decimalPoints(cut(text, s)));
  for (const gap of [/\s{2,}/, /\s+/]) ways.push(text.split('\n').map(l => l.trim().split(gap).map(c => c.replace(/^"(.*)"$/, '$1'))));
  const good = rows => rows.filter(r => r.length > 1 && (r.filter(isNumber).length > 1 && r.some(isYear) || r.some(isNumber) && r.some(isMoment))).length;
  return ways.reduce((a, b) => good(b) > good(a) * 1.02 ? b : a).filter(r => r.some(Boolean));
}

// ---- a plain table of rates ----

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

function readRates(text, options = {}) {
  let rows = table(text), filled = false;
  if (rows.filter(r => values(r) > 1).length < 3) throw new Error(t.notATable);
  // Years across the top instead of down the side
  const wideTop = rows.findIndex(r => r.filter(isYear).length > 3 && r.filter(isYear).length >= r.filter(Boolean).length - 4);
  if (wideTop >= 0 && rows.slice(wideTop + 1).some(r => r.filter(isNumber).length > 3 && !r.every(isNumber))) {
    const top = rows[wideTop], names = top.map((c, i) => isYear(c) ? -1 : i).filter(i => i >= 0), below = rows.slice(wideTop + 1);
    filled = fillDown(below.filter(r => r.filter(isNumber).length > 1), names, () => '');
    rows = [['Group', 'Year', 'Rate'], ...below.flatMap(r => top.map((c, i) => isYear(c) ? [names.map(n => r[n]).filter(Boolean).join(', '), c, r[i] ?? ''] : null).filter(Boolean))];
  }
  const first = rows.findIndex(r => values(r) > 1 && r.some(isNumber)), above = rows.slice(0, first).filter(r => r.filter(Boolean).length > 1);
  const timed = h => YEAR.test(h) || TIME.test(h) || Object.values(STEPS).some(p => p.test(h));
  const top = above.findLast(r => r.some(c => timed(plain(c)))) || above.at(-1), titles = top || [], heads = titles.map(plain);
  const data = rows.slice(first).filter(r => r.filter(Boolean).length > 1), width = Math.max(titles.length, ...data.map(r => r.length)), columns = Array.from({ length: width }, (_, i) => i);
  const column = i => data.map(r => r[i] ?? ''), share = (i, test) => column(i).filter(test).length / data.length, head = i => heads[i] || '';
  const numeric = columns.filter(i => column(i).some(isNumber) && share(i, c => isNumber(c) || NOTHING.test(c)) > .9);

  // ---- the column of time ----
  // Written quarters, months, weeks and days come first, then years, then periods of several years, then plain numbers under a
  // title that says time. stamp holds the number of each row, counted in steps of its own kind, or NaN where the row has none.
  let guessed; const step = options.step || '', spanishDates = t === LANGUAGES.spanish, read = columns.map(i => share(i, isYear) > .5 ? null : readColumn(column(i), { dayFirst: spanishDates, number: toNumber }));
  const whole = i => read[i] && read[i].n.filter(Number.isFinite).length > .8 * data.length && (!read[i].bare || timed(head(i)));
  let year = columns.find(i => whole(i) && !read[i].span), partner, stamp, time;
  if (year !== undefined) { const { n, unit, calendar, weeks, dayFirst } = read[year]; stamp = n; time = { unit, calendar, ...weeks ? { weeks } : {}, ...dayFirst !== undefined ? { dayFirst } : {} }; }
  // A few totals between the years, such as 2010-2015, are fine
  else if ((year = columns.find(i => YEAR.test(head(i)) && share(i, isYear) > .5) ?? columns.find(i => share(i, isYear) > .8)) !== undefined) {
    stamp = column(year).map(c => isYear(c) ? toNumber(c) : NaN); time = { unit: 'year', calendar: false };
    // A column of months, quarters or weeks beside the years makes one point of each row, unless the person wants years
    if (step !== 'year') for (const unit of ['month', 'quarter', 'week']) {
      const j = columns.find(i => i !== year && STEPS[unit].test(head(i)) && share(i, c => !Number.isNaN(PARTS[unit](c))) > .8); if (j === undefined) continue;
      const both = readColumn(data.map(r => { const y = toNumber(r[year] ?? ''), v = PARTS[unit](r[j] ?? ''); return Number.isInteger(y) && isYear(y) && !Number.isNaN(v) ? `${y}${unit === 'month' ? 'M' : unit === 'quarter' ? 'Q' : '-W'}${v}` : ''; }));
      if (both) { partner = j; stamp = both.n; time = { unit, calendar: true, ...both.weeks ? { weeks: both.weeks } : {} }; break; }
    }
  } else if ((year = columns.find(whole)) !== undefined) { stamp = read[year].n; time = { unit: 'year', calendar: false }; }
  else {
    // Numbers that are not years: months counted from 1, weeks of a study, or any other number that the rates follow
    const rises = i => column(i).map(toNumber).every((v, k, l) => !k || v > l[k - 1]);
    year = numeric.find(i => timed(head(i))) ?? (!top && numeric.length > 1 && rises(numeric[0]) ? numeric[0] : undefined);
    // Waves of a survey, decades or visits: a first column of numbers that rises within each group, under a title that does not
    // say rates, counts or anything else the page knows, is taken as the time, and the page says so
    const known = h => RATE.some(p => p.test(h)) || [ERROR, LOW, HIGH, COUNT, PEOPLE, OTHER, AGE].some(p => p.test(h));
    const inRuns = i => { const v = column(i).map(toNumber); let size = 1; for (let k = 1; k < v.length; k++) { if (v[k] > v[k - 1]) size++; else if (size < 4) return false; else size = 1; } return size >= 4 && v.every(Number.isFinite); };
    if (year === undefined && numeric.length > 1 && !known(head(numeric[0])) && inRuns(numeric[0])) { year = numeric[0]; guessed = titles[year] || ''; }
    if (year === undefined) throw new Error(t.noYears);
    stamp = column(year).map(toNumber); time = { unit: Object.keys(STEPS).find(u => STEPS[u].test(head(year))) || 'other', calendar: false };
    // Under a title that says years, other numbers are most likely codes from SEER*Stat, unless the person has said what they are
    if (!step && /\b(years?|anos?)\b/.test(head(year))) throw new Error(t.yearCodes(titles[year], column(year)[0]));
  }
  // The person can say what one step is, as with the interval type of NCI's program. Written dates keep what they say.
  const wrongStep = step && step !== time.unit && time.calendar; if (step && !time.calendar && !(read[year]?.span)) time.unit = step;
  const span = !!read[year]?.span && partner === undefined, said = new Map(), label = r => partner === undefined ? tidy(r[year] ?? '') : `${tidy(r[year] ?? '')} ${tidy(r[partner] ?? '')}`, at = new Map(data.map((r, k) => [r, stamp[k]]));
  const free = () => numeric.filter(i => ![year, partner, rate, se, low, high, cases, people, standard, delay, adjusting ? age : undefined].includes(i));
  let rate, se, low, high, cases, people, adjusting = false;
  // Counts by age group come with a column of age groups, and maybe with a standard population and a delay factor
  const age = columns.find(i => i !== year && i !== partner && AGE.test(head(i)) && !/rate|tasa|adjusted|ajustad/.test(head(i))), standard = numeric.find(i => i !== year && STANDARD.test(head(i))), delay = numeric.find(i => i !== year && DELAY.test(head(i)));
  const kinds = cols => new Set(data.map(r => cols.map(i => r[i] ?? '').join('\u0001'))).size;
  const rateLike = i => !OTHER.test(head(i)) && !ERROR.test(head(i)) && !LOW.test(head(i)) && !HIGH.test(head(i));
  for (const p of RATE) if ((rate = free().find(i => rateLike(i) && p.test(head(i)) && !PEOPLE.test(head(i)))) !== undefined) break;
  se = free().find(i => ERROR.test(head(i))); low = free().find(i => LOW.test(head(i))); high = free().find(i => HIGH.test(head(i)));
  cases = free().find(i => (COUNT.test(head(i)) || SAMPLE.test(head(i))) && !/rate|tasa/.test(head(i))); people = free().find(i => PEOPLE.test(head(i)) || TOTAL.test(head(i)));
  const words = columns.filter(i => !numeric.includes(i) && i !== year && i !== partner), when = partner === undefined ? [year] : [year, partner];
  let wide = [];
  // One column of rates for each group, with or without a column of standard errors beside each
  const errors = numeric.filter(i => i !== year && ERROR.test(head(i))), several = numeric.filter(i => i !== year && i !== partner && rateLike(i) && !COUNT.test(head(i)) && !PEOPLE.test(head(i)) && ![age, standard, delay].includes(i));
  const ratio = several.length > 1 ? median(data.map(r => toNumber(r[several[1]] ?? '') / toNumber(r[several[0]] ?? '')).filter(Number.isFinite)) : 1;
  // What the numbers are. Without a choice, counts with a population are crude rates, and counts alone are counts.
  const wanted = options.kind || '', per = options.per > 0 ? options.per : 100000, source = options.standard ?? '';
  const fromCounts = cases !== undefined && (wanted === 'count' || rate === undefined || (wanted && people !== undefined));
  if (wanted && wanted !== 'count' && fromCounts && people === undefined) throw new Error(t.needPeople);
  let kind = '';
  if (!top && several.length === 2 && ratio < .25) [rate, se] = several;
  else if (several.length > 1 && kinds(when) === data.length && (errors.length === several.length || (!errors.length && low === undefined)) && !fromCounts) wide = several.map((i, k) => ({ rate: i, se: errors[k], name: top ? short(titles[i]) : t.newGroup(k + 1) }));
  else if (fromCounts && (people !== undefined || wanted === 'count' || several.length !== 1)) { kind = wanted || (people === undefined ? 'count' : 'rate'); rate = undefined; }
  else if (rate === undefined) {
    if (several.length === 1) rate = several[0];
    else throw new Error(t.whichRate);
  }
  // Age groups are put together into one age-adjusted rate when the table has a standard population, or when one was chosen
  const adjust = kind === 'rate' && age !== undefined && source !== 'none' && (source in STANDARDS || standard !== undefined);
  adjusting = adjust;

  // Whatever else tells the rows apart names the groups
  let names = [];
  const naming_ = i => !(adjust && i === age) && i !== standard && i !== delay;
  if (!wide.length) for (const i of [...words, ...free().filter(i => !OTHER.test(head(i)) && kinds([i]) < data.length / 2 && column(i).every(c => /^\d{0,4}$/.test(c)))].filter(naming_)) if (kinds([...names, i]) > (names.length ? kinds(names) : 1) && kinds([...when, i]) > kinds(when)) names.push(i);
  names.sort((a, b) => a - b);
  filled = fillDown(data.filter(r => Number.isFinite(at.get(r))), names, r => at.get(r)) || filled;

  const groups = new Map(), notes = [], byAge = new Map();
  let blank = 0, ranges = 0, noError = 0, halves = 0;
  for (const r of data) {
    const when = at.get(r);
    if (!Number.isFinite(when)) { if (values(r) > 1) ranges++; continue; }
    const cell = i => i === undefined ? NaN : toNumber(r[i] ?? ''), name = names.map(i => tidy(r[i] ?? '')).filter(Boolean).join(', '); said.set(when, label(r));
    if (adjust) {
      // One row for each age group: they are put together after the last row
      const key = name + '\u0001' + when; if (!byAge.has(key)) byAge.set(key, { name, when, rows: [] });
      byAge.get(key).rows.push({ age: tidy(r[age] ?? ''), count: cell(cases), people: cell(people), standard: cell(standard), ...delay === undefined ? {} : { delay: cell(delay) } });
      continue;
    }
    let made;
    if (kind) {
      // A count of 0 has no logarithm and no standard error. NCI's program takes it as half a case, for counts and for crude rates.
      let n = cell(cases); const all = cell(people);
      if (n === 0 && (kind === 'count' || kind === 'rate')) { n = .5; halves++; }
      if (n < 0 || (kind !== 'count' && !(all > 0)) || (kind !== 'count' && kind !== 'rate' && n > all)) throw new Error(kind === 'count' || kind === 'rate' ? t.badCount(name, said.get(when)) : t.badShare(name, said.get(when)));
      made = kind === 'count' ? counted(n) : kind === 'rate' ? crude(n, all, per) : portion(n, all, kind === 'percent');
    }
    const cells = wide.length ? wide.map(w => [w.name, cell(w.rate), cell(w.se)]) : [[name, kind ? made.value : cell(rate), kind ? made.se : cell(se)]];
    for (const [name, value, given] of cells) {
      if (!Number.isFinite(value)) { blank++; continue; }
      let error = given;
      if (wide.length || kind || se !== undefined) { /* given in the table, or worked out with the value */ }
      else if (low !== undefined && high !== undefined) error = (cell(high) - cell(low)) / 2 / 1.959964;
      else if (cell(cases) > 0) error = value / Math.sqrt(cell(cases));
      if (!groups.has(name)) groups.set(name, []);
      if (groups.get(name).some(q => q.year === when)) throw new Error(t.twice(name, said.get(when)));
      groups.get(name).push({ year: when, rate: value, se: error > 0 ? error : NaN });
    }
  }
  let ages = [], strata = null;
  if (adjust) {
    // Every group and year needs the same age groups, as in NCI's program. A standard population that the page brings is split to fit them.
    const first = [...byAge.values()][0], labels = first.rows.map(r => r.age), same = list => list.length === labels.length && list.every((a, i) => a === labels[i]);
    let shares = null;
    if (source in STANDARDS) {
      speakOfAges(t === LANGUAGES.spanish ? 'es' : 'en');
      const parsed = labels.map(parseAge), order = parsed.map((a, i) => i).sort((a, b) => parsed[a]?.[0] - parsed[b]?.[0]);
      if (parsed.some(a => !a)) throw new Error(t.notAnAge(labels[parsed.findIndex(a => !a)]));
      const sorted = order.map(i => parsed[i]), problem = ageProblem(sorted); if (problem) throw new Error(problem);
      const people = standardPopulation(sorted, source), missing = people.findIndex(n => n === null);
      if (missing >= 0) throw new Error(t.cannotSplit(ageWords.standards[source][0], ageName(sorted[missing])));
      shares = labels.map((_, i) => people[order.indexOf(i)]);
    }
    // The cases of every age group stay at hand, so that the age groups can be clustered by their trends
    const kept = new Map();
    for (const { name, when, rows } of byAge.values()) {
      const mine = rows.map(r => r.age); if (new Set(mine).size !== mine.length) throw new Error(t.twice(name, said.get(when)));
      if (!same(mine)) { const sorted = [...mine].sort(), wanted = [...labels].sort(); if (sorted.length !== wanted.length || sorted.some((a, i) => a !== wanted[i])) throw new Error(t.otherAges(name, said.get(when))); }
      const lined = (same(mine) ? rows : labels.map(a => rows.find(r => r.age === a))).map((r, i) => ({ ...r, standard: shares ? shares[i] : r.standard }));
      const made = adjusted(lined, per);
      if (made.problem) throw new Error(t.cannotAdjust[made.problem](name, said.get(when)));
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push({ year: when, rate: made.value, se: made.se > 0 ? made.se : NaN });
      if (!kept.has(name)) kept.set(name, []); kept.get(name).push({ when, lined });
    }
    ages = labels;
    // From youngest to oldest where the names of the age groups say so, and otherwise in the order of the table
    speakOfAges(t === LANGUAGES.spanish ? 'es' : 'en');
    const starts = labels.map(a => parseAge(a)?.[0]), order = labels.map((_, i) => i); if (starts.every(Number.isFinite)) order.sort((a, b) => starts[a] - starts[b]);
    strata = { ages: order.map(i => labels[i]), cohorts: [...kept].map(([name, list]) => { list.sort((a, b) => a.when - b.when); const cell = pick => order.map(i => list.map(q => pick(q.lined[i])));
      return { name, whens: list.map(q => q.when), count: cell(r => r.count), people: cell(r => r.people), standard: order.map(i => list[0].lined[i].standard), ...delay === undefined ? {} : { delay: cell(r => r.delay) } }; }) };
  }
  const list = [...groups].map(([name, points]) => ({ name, points: points.sort((a, b) => a.year - b.year) }));
  if (!list.length) throw new Error(t.noRows);
  if (list.length === 1 && !list[0].name) list[0].name = words.filter(i => kinds([i]) === 1).map(i => tidy(column(i)[0])).join(', ') || (rate !== undefined && titles[rate]) || t.everyone;
  // A group is weighted only when every rate has its standard error
  for (const g of list) if (g.points.some(p => p.rate > 0 && !(p.se > 0))) { if (g.points.some(p => p.se > 0)) noError++; for (const p of g.points) p.se = NaN; }
  // From here on a point in time is one number: counted in steps, or in years if the changes are to be per year, and moved by the shift
  const shift = options.shift > 0 && options.shift <= 1 ? +options.shift : 0, spec = { ...time, per: options.pace === 'year' ? 'year' : 'step', shift }, raw = clock(spec);
  if (span) spec.names = Object.fromEntries([...said].map(([n, text]) => [raw.key(raw.x(n)), text]));
  const c = useTime(spec), example = span && [...said].find(([n, text]) => String(n) !== text);
  for (const g of list) for (const p of g.points) p.year = c.x(p.year);
  const weighted = list.some(g => g.points.some(p => p.se > 0)), all = list.flatMap(g => g.points.map(p => p.year));
  const perText = per.toLocaleString('en-US'), delayed = adjust && delay !== undefined;
  notes.push(t.didRead(list.length, c.name(Math.min(...all)), c.name(Math.max(...all))));
  if (c.unit !== 'year') notes.push(c.yearly ? t.didTimeYearly() : t.didTime());
  if (wrongStep) notes.push(t.otherStep());
  if (guessed) notes.push(t.tookTime(guessed));
  if (example) notes.push(t.didSpan(example[1], +example[0].toFixed(2)));
  if (time.dayFirst !== undefined && read[year]?.guessed) notes.push(t.dayOrder(read[year].guessed, time.dayFirst));
  if (shift) notes.push(t.didShift(shift));
  if (adjust) notes.push(t.didAdjust(source in STANDARDS ? ageWords.standards[source][0] : t.ownStandard, ages.length, perText, delayed));
  else if (kind === 'rate') notes.push(t.didCrude(perText));
  else if (kind) notes.push(t.didKind[kind]);
  if (kind === 'rate' && !adjust && age !== undefined && names.includes(age)) notes.push(t.agesApart);
  if (halves) notes.push(t.halfCount(halves));
  if (weighted && !kind && se === undefined && !wide.length) notes.push(low !== undefined && high !== undefined ? t.errorsFromLimits : t.errorsFromCases);
  if (!weighted) notes.push(t.noErrors);
  else if (noError) notes.push(t.errorGaps(noError));
  if (filled) notes.push(t.didFillDown);
  if (blank) notes.push(t.noRate(blank));
  if (ranges) notes.push(t.noYear(ranges));
  const called = rate === undefined || !top ? '' : String(titles[rate]).trim();
  const unit = adjust ? t.unitOf[delayed ? 'delay' : 'adjusted'](perText) : kind === 'rate' ? t.unitOf.crude(perText) : kind ? t.unitOf[kind] : naming(called);
  const method = adjust ? t.methodOf.adjusted(source in STANDARDS ? ageWords.standards[source][0] : t.ownStandard, perText, delayed) : kind === 'rate' ? t.methodOf.rate(perText) : kind ? t.methodOf[kind] : '';
  // The age groups keep their points in time as the same numbers that the groups have
  if (strata) for (const q of strata.cohorts) { q.years = q.whens.map(c.x); delete q.whens; }
  return { from: 'rates', unit, kind: adjust ? (delayed ? 'delay' : 'adjusted') : kind || 'given', per, method, time: c.spec, groups: list, notes, ...strata ? { strata } : {} };
}

// ---- files from Joinpoint ----

const kind = text => {
  const top = text.slice(0, 4000);
  if (/Joinpoint Version Info/.test(top)) return 'summary';
  const h = top.split(/\r?\n/)[0];
  if (/Segment Start/i.test(h)) return 'apc';
  if (/A[A-Z]PC/.test(h) && /Start Obs/i.test(h)) return 'aapc';
  if (/Slope Estimate/i.test(h)) return 'estimates';
  if (/Null Hypothesis|\bBIC3?\b|Test #/i.test(h) || (/"?Model"?\s*$/.test(h) && !/APC|Flag/.test(h))) return 'other';
  if (/\bJoinpoints\b/.test(h) && /\b[A-Z]PC\b/.test(h) || /\bModeled\b/.test(h) && /\b(Flag|APC|Observed)\b/.test(h)) return 'data';
  return 'rates';
};
const sheet = text => { const line = text.replace(/^\uFEFF/, '').split(/\r?\n/)[0], s = ['\t', ';', ','].reduce((a, b) => line.split(b).length > line.split(a).length ? b : a); return decimalPoints(cut(text.replace(/^\uFEFF/, '').replace(/\0/g, '').replace(/\r\n?/g, '\n').trimEnd(), s)).filter(r => r.some(Boolean)); };
const pct = v => 100 * Math.expm1(v);
// How far apart two numbers are that look the same after rounding, such as 0.01 for 12.34
const unitOf = text => { const digits = String(text ?? '').replace(/[^\d.]/g, ''); return digits ? 10 ** -(digits.split('.')[1] || '').length : 0; };

// Where the two years of a segment stand in the APC file. Version 6.1 runs two of its titles together, so the numbers
// decide. Before the years come the number of joinpoints and the number of the segment.
function yearsAt(rows, guess) {
  const fits = (s, test) => s > 1 && rows.every(r => { const [k, i] = [r[s - 2], r[s - 1]].map(c => toNumber(c ?? '')); return Number.isInteger(k) && Number.isInteger(i) && i <= k + 1 && test(r[s] ?? '', r[s + 1] ?? ''); });
  const near = [guess, guess + 1, guess - 1];
  return near.find(s => fits(s, (a, b) => isYear(a) && isYear(b))) ?? near.find(s => fits(s, (a, b) => toNumber(a) < toNumber(b))) ?? guess;
}
// A p-value can be written as <0.001
const chance = text => { const m = /^<\s*(\d*\.\d+)$/.exec(text.trim()); return m && +m[1] <= .001 ? 0 : toNumber(text); };
const byName = cells => cells.map(tidy).join(', ');

// The percent changes with their intervals and p-values, for each group and each number of joinpoints
function readApc(text) {
  const [head, ...all] = sheet(text), rows = all.filter(r => r.filter(isNumber).length > 4); // the titles can come again before each group
  const s = yearsAt(rows, head.findIndex(c => /Segment Start/i.test(c))), sure = rows.map(r => toNumber(r[s + 5] ?? '') === 1), tails = rows.map(r => r.slice(s + 6).map(chance).filter(v => !Number.isNaN(v)));
  // After the star come a test statistic and a p-value, in an order that depends on the version. The p-value is the one that agrees with the star.
  // With resampled intervals a few can sit on either side of the limit.
  const agrees = i => tails.filter((tail, j) => tail[i] === undefined || (tail[i] >= 0 && tail[i] <= 1 && (tail[i] <= .0495 ? sure[j] : tail[i] < .0505 || !sure[j]))).length >= .9 * tails.length;
  const p = [head.findIndex(c => /^P-?Value$/i.test(c)) - s - 6, 0, 1].find(i => i >= 0 && tails.some(tail => tail[i] !== undefined) && agrees(i));
  const groups = new Map();
  rows.forEach((r, j) => {
    const name = byName(r.slice(0, s - 2)), k = toNumber(r[s - 2]), [from, to, apc, low, high] = r.slice(s, s + 5).map(toNumber);
    if (!groups.has(name)) groups.set(name, { models: new Map(), best: NaN });
    const g = groups.get(name); if (/\*\s*$/.test(r[s - 2])) g.best = k; // an asterisk can mark the chosen model
    if (!g.models.has(k)) g.models.set(k, []);
    g.models.get(k).push({ from, to, apc, low, high, unit: unitOf(r[s + 2]), sure: sure[j], p: p === undefined ? NaN : tails[j][p] ?? NaN });
  });
  return groups;
}
function readAapc(text) {
  const [head, ...rows] = sheet(text), at = title => head.findIndex(c => title.test(c)), a = at(/^Start Obs$/i), p = at(/^P-?Value$/i), star = at(/^Statistically Significant/i), groups = new Map();
  for (const r of rows.filter(r => isNumber(r[a] ?? ''))) {
    const name = byName(r.slice(0, a - 2)), [from, to, aapc, low, high] = r.slice(a, a + 5).map(toNumber);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push({ from, to, aapc, low, high, p: p < 0 ? NaN : chance(r[p] ?? ''), sure: toNumber(r[star] ?? '') === 1 });
  }
  return groups;
}

function readJoinpoint(parts) {
  if ([parts.data, parts.apc].some(text => text && sheet(text)[0].some(h => /^Slope\b/i.test(h)))) throw new Error(t.straight);
  if (!parts.data) throw new Error(t.needData(!!parts.apc));
  const [head, ...rows] = sheet(parts.data), at = title => head.findIndex(h => title.test(h)), flag = at(/^Flag$/i), apc = at(/^[A-Z]PC$/i), joins = at(/^Joinpoints$/i), final = at(/^Final Selected Model$/i), se = head.findIndex(h => ERROR.test(plain(h)));
  let model = at(/^Modeled\b/i); if (model < 0) model = head.findIndex((h, i) => /^Model$/i.test(h) && i < (joins < 0 ? 99 : joins));
  const observed = at(/^Observed\b/i) >= 0 ? at(/^Observed\b/i) : model - 1, x = observed - 1;
  if (head.filter(h => /^Modeled\b/i.test(h)).length > 1) throw new Error(t.manyModels);
  if (model < 2 || x < 0 || (flag < 0 && apc < 0 && !parts.apc)) throw new Error(t.noColumns);
  const groups = new Map();
  let blank = 0;
  for (const r of rows) {
    if (final >= 0 && joins >= 0 && toNumber(r[final]) !== toNumber(r[joins])) continue; // a model that was not chosen
    const [year, rate, fitted] = [x, observed, model].map(i => toNumber(r[i] ?? '')), name = byName(r.slice(0, x)), remark = flag < 0 ? '' : r[flag] || '', change = apc < 0 ? '' : r[apc] || '';
    if (Number.isNaN(year)) continue;
    if (Number.isNaN(rate)) { blank++; continue; }
    if (!groups.has(name)) groups.set(name, { points: [], best: final < 0 ? NaN : toNumber(r[final]) });
    const { points } = groups.get(name);
    if (points.some(q => q.year === year)) throw new Error(t.manyRows(name, year));
    // A joinpoint has a flag. In files without flags, its percent change is empty.
    points.push({ year, rate, se: se < 0 ? NaN : toNumber(r[se] ?? ''), fitted, text: r[model], apc: toNumber(change), apcText: change, unit: unitOf(change), star: /[*^]\s*$/.test(change), turn: flag < 0 ? NOTHING.test(change) : /^\W*joinpoint\b/i.test(remark), skipped: Number.isNaN(fitted) || /exclu|omit|left out|not (used|included|in)/i.test(remark) });
  }
  for (const [name, g] of groups) if (g.points.every(q => q.skipped)) groups.delete(name);
  if (!groups.size) throw new Error(t.noRates);

  const changes = parts.apc ? readApc(parts.apc) : new Map(), means = parts.aapc ? readAapc(parts.aapc) : new Map(), used = new Map(), skipped = new Set();
  // The file with the model estimates tells how many years went into each fit
  if (parts.estimates) { const [h, ...list] = sheet(parts.estimates), n = h.findIndex(c => /^#\s*Obs/i.test(c)), m = h.findIndex(c => /^Model$/i.test(c)); if (n > 0 && m >= 0) for (const r of list) if (toNumber(r[n] ?? '') > 0) used.set(byName(r.slice(0, m)), toNumber(r[n])); }
  let unknown = 0, matched = false;
  const list = [...groups].map(([name, { points, best }]) => {
    points.sort((a, b) => a.year - b.year);
    const fit = points.filter(q => !q.skipped), known = changes.get(name), side = (i, step) => { for (let j = i + step; fit[j]; j += step) if (!fit[j].turn) return fit[j].apcText; };
    // Without flags, a year that Joinpoint left out looks like a joinpoint, but the change is the same on both sides of it
    const turns = fit.filter((q, i) => q.turn && i && i < fit.length - 1 && (flag >= 0 || side(i, -1) !== side(i, 1))).map(q => q.year);
    const lay = own => {
      const edges = own ? [own[0].from, ...own.map(q => q.to)] : [fit[0].year, ...turns, fit.at(-1).year], at = y => points.find(q => q.year === y)?.fitted;
      const segments = edges.slice(1).map((to, i) => {
        const from = edges[i], q = own?.[i], inner = fit.find(p => p.year > from && p.year < to && !Number.isNaN(p.apc)) ?? fit.find(p => p.year >= from && p.year <= to && !Number.isNaN(p.apc));
        const apc = q?.apc ?? inner?.apc ?? pct(Math.log(at(to) / at(from)) / (to - from));
        return { from, to, apc, low: q?.low ?? NaN, high: q?.high ?? NaN, p: q?.p ?? NaN, sure: q?.sure ?? !!inner?.star, slope: Math.log1p(apc / 100) };
      });
      // The export rounds the modeled rates, so the height of the line comes from all of them together.
      // Rounding hurts small rates the most, so the large ones count more.
      let height = 0; for (const q of segments) { q.start = height; height += q.slope * (q.to - q.from); }
      const rise = y => { const q = segments.find(q => y <= q.to) || segments.at(-1); return q.start + q.slope * (y - q.from); }, inside = points.filter(q => q.fitted > 0 && q.year >= edges[0] && q.year <= edges.at(-1)), total = inside.reduce((s, q) => s + q.fitted ** 2, 0);
      const level = inside.reduce((s, q) => s + (Math.log(q.fitted) - rise(q.year)) * q.fitted ** 2, 0) / total, digits = Math.max(...(own || points).map(q => q.unit));
      for (const q of segments) q.start += level;
      return { edges, segments, inside, fine: inside.every(q => Math.abs(Math.exp(rise(q.year)) - q.fitted) <= 1.5 * unitOf(q.text) + q.fitted * (.002 + digits / 100 * (edges.at(-1) - edges[0]))) };
    };
    // The APC file can hold several models. The chosen one is the one that the modeled rates follow.
    const models = known ? [...new Set([best, known.best, turns.length, ...known.models.keys()])].filter(k => known.models.has(k)).map(k => known.models.get(k).sort((a, b) => a.from - b.from)) : [undefined];
    let found; for (const own of models) if ((found = lay(own)).fine) break;
    if (!found.fine) throw new Error(known ? t.otherRun(name) : t.jump(name));
    const { edges, segments, inside } = found, beyond = q => q.year < edges[0] || q.year > edges.at(-1);
    // A year without a percent change that is not a joinpoint was left out. Version 6.0.0 leaves the changes of whole groups out.
    const empty = q => Number.isNaN(q.apc), told = fit.filter(empty).length < fit.length / 2;
    for (const q of points) if (q.skipped || beyond(q) || (told && empty(q) && !edges.includes(q.year))) { q.skipped = true; skipped.add(q.year); }
    matched ||= !!known; unknown = Math.max(unknown, inside.filter(q => !q.skipped).length - (used.get(name) ?? Infinity));
    return { name, points: points.map(q => ({ year: q.year, rate: q.rate, se: q.se, out: beyond(q) })), segments, averages: means.get(name) || [] };
  });
  if (list.length === 1 && !list[0].name) list[0].name = head[observed].replace(/^Observed /i, '');
  const version = /Program Version\s*=\s*V?([\d.]+)/.exec(parts.summary || '')?.[1]?.replace(/(\.0)+$/, '') || '', all = list.flatMap(g => g.points.map(p => p.year)), leftOut = [...skipped].sort((a, b) => a - b);
  const notes = [t.didJoinpoint(list.length, Math.min(...all), Math.max(...all))];
  if (parts.apc && !matched) notes.push(t.otherGroups);
  if (!parts.apc) notes.push(t.openBoth);
  if (leftOut.length) notes.push(t.joinpointLeftOut(leftOut));
  else if (unknown > 0) notes.push(t.joinpointHid(unknown));
  if (blank) notes.push(t.noObserved(blank));
  return { from: 'joinpoint', version, unit: naming(head[observed].replace(/^Observed /i, '')), time: timeNow().spec, leftOut, groups: list, notes };
}

// files: [{ name, text }]. Pasted text counts as one file.
// Joinpoint's files can also come one after another, so "earlier" holds the ones that are already open.
export function readFiles(files, earlier, options) {
  const was = timeNow().spec;
  try { return readAny(files, earlier, options); } catch (e) { useTime(was); throw e; }   // a table that cannot be read leaves the page as it was
}
function readAny(files, earlier, options) {
  const parts = {}, rates = [];
  for (const f of files) {
    if (/\.jp[os]$/i.test(f.name)) throw new Error(t.binary);
    const k = kind(f.text);
    if (k === 'rates') rates.push(f);
    else if (parts[k] && k !== 'other') throw new Error(t.oneRun);
    else parts[k] = f.text;
  }
  if (Object.keys(parts).length) {
    const all = !parts.data && earlier ? { ...earlier, ...parts } : parts;
    // NCI's program writes whatever numbers it was given. Years stay years, and other numbers are plain numbers.
    const head = (all.data || '').split(/\r?\n/)[0], letter = /\b([QMWD])PC\b/.exec(head)?.[1]; useTime({ unit: { Q: 'quarter', M: 'month', W: 'week', D: 'day' }[letter] || 'year' });
    return { ...readJoinpoint(all), parts: all };
  }
  if (rates.length > 1) throw new Error(t.oneTable);
  return readRates(rates[0].text, options);
}
