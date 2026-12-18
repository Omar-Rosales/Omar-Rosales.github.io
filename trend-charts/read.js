// Reads tables of yearly rates, with their titles in English or in Spanish, and the files that NCI's Joinpoint exports.
// It finds the columns and says in plain words what it did.
import { listed, t } from './words.js';

// These look at titles without capitals, accents and punctuation
const YEAR = /\b(years?|yr|year of (diagnosis|death)|dx ?year|time|period|date|anos?|periodo|fecha)\b/, RATE = [/\bage ?(adjusted|standardi[sz]ed)\b|\b(ajustad|estandarizad)[ao]s?( por| x)? (la )?edad\b/, /\b(a[ai]r|asr|as[im]r)\b/, /\b(adj(usted)?|std|standardi[sz]ed) rates?\b|\btasas? (ajustada|estandarizada)s?\b/, /\b(rates?|tasas?)\b/, /\b(incidence|mortality|prevalence|observed|percent(age)?|proportion|value|incidencia|mortalidad|prevalencia|observad[ao]|porcentaje|proporcion|valor)\b|^%$/];
const ERROR = /\b(se|std ?err(or)?|standard errors?|stderr|ee|error(es)? estandar|error(es)? est)\b/, LOW = /\b(lower|low|lcl|lci|lb|inferior|inf|minimo)\b/, HIGH = /\b(upper|high|ucl|uci|ub|superior|sup|maximo)\b/;
const COUNT = /\b(counts?|cases?|deaths?|events?|n|casos?|conteos?|defuncion(es)?|muertes?|eventos?)\b/, PEOPLE = /\b(pop(ulation)?s?|person years?|denominator|pob(lacion)?(es)?|habitantes|anos persona|denominador)\b/, OTHER = /\b(codes?|rank|p ?values?|trend|modeled|flag|ratio|codigos?|claves?|cve|valor(es)? p|tendencia|razon)\b/;
const NOTHING = /^(na|n\/a|nan|null|\.|-+|~|\^|\*|suppressed|missing|nd|n\.d\.|s\/d|suprimid[ao]|)$/i;

export const toNumber = value => {
  const text = String(value).trim().replace(/[\u2212\u2013]/g, '-').replace(/[\^*†‡#]+$/, '').replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/%$/, '').trim();
  return /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? +text : NaN;
};
const isNumber = v => !Number.isNaN(toNumber(v)), isYear = v => { const n = toNumber(v); return n >= 1800 && n < 2200; };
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
  const good = rows => rows.filter(r => r.length > 1 && r.filter(isNumber).length > 1 && r.some(isYear)).length;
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

function readRates(text) {
  let rows = table(text), filled = false;
  if (rows.filter(r => r.filter(isNumber).length > 1).length < 3) throw new Error(t.notATable);
  // Years across the top instead of down the side
  const wideTop = rows.findIndex(r => r.filter(isYear).length > 3 && r.filter(isYear).length >= r.filter(Boolean).length - 4);
  if (wideTop >= 0 && rows.slice(wideTop + 1).some(r => r.filter(isNumber).length > 3 && !r.every(isNumber))) {
    const top = rows[wideTop], names = top.map((c, i) => isYear(c) ? -1 : i).filter(i => i >= 0), below = rows.slice(wideTop + 1);
    filled = fillDown(below.filter(r => r.filter(isNumber).length > 1), names, () => '');
    rows = [['Group', 'Year', 'Rate'], ...below.flatMap(r => top.map((c, i) => isYear(c) ? [names.map(n => r[n]).filter(Boolean).join(', '), c, r[i] ?? ''] : null).filter(Boolean))];
  }
  const first = rows.findIndex(r => r.filter(isNumber).length > 1), above = rows.slice(0, first).filter(r => r.filter(Boolean).length > 1);
  const top = above.findLast(r => r.some(c => YEAR.test(plain(c)))) || above.at(-1), titles = top || [], heads = titles.map(plain);
  const data = rows.slice(first).filter(r => r.filter(Boolean).length > 1), width = Math.max(titles.length, ...data.map(r => r.length)), columns = Array.from({ length: width }, (_, i) => i);
  const column = i => data.map(r => r[i] ?? ''), share = (i, test) => column(i).filter(test).length / data.length, head = i => heads[i] || '';
  const numeric = columns.filter(i => column(i).some(isNumber) && share(i, c => isNumber(c) || NOTHING.test(c)) > .9);

  // A few totals between the years, such as 2010-2015, are fine
  const year = columns.find(i => YEAR.test(head(i)) && share(i, isYear) > .5) ?? columns.find(i => share(i, isYear) > .8);
  if (year === undefined) {
    const codes = numeric.find(i => YEAR.test(head(i)));
    throw new Error(codes === undefined ? t.noYears : t.yearCodes(titles[codes], column(codes)[0]));
  }
  const free = () => numeric.filter(i => ![year, rate, se, low, high, cases, people].includes(i));
  let rate, se, low, high, cases, people;
  const kinds = cols => new Set(data.map(r => cols.map(i => r[i] ?? '').join('\u0001'))).size;
  const rateLike = i => !OTHER.test(head(i)) && !ERROR.test(head(i)) && !LOW.test(head(i)) && !HIGH.test(head(i));
  for (const p of RATE) if ((rate = free().find(i => rateLike(i) && p.test(head(i)) && !PEOPLE.test(head(i)))) !== undefined) break;
  se = free().find(i => ERROR.test(head(i))); low = free().find(i => LOW.test(head(i))); high = free().find(i => HIGH.test(head(i)));
  cases = free().find(i => COUNT.test(head(i)) && !/rate|tasa/.test(head(i))); people = free().find(i => PEOPLE.test(head(i)));
  const words = columns.filter(i => !numeric.includes(i) && i !== year);
  let wide = [], crude = false;
  // One column of rates for each group, with or without a column of standard errors beside each
  const errors = numeric.filter(i => i !== year && ERROR.test(head(i))), several = numeric.filter(i => i !== year && rateLike(i) && !COUNT.test(head(i)) && !PEOPLE.test(head(i)));
  const ratio = several.length > 1 ? median(data.map(r => toNumber(r[several[1]] ?? '') / toNumber(r[several[0]] ?? '')).filter(Number.isFinite)) : 1;
  if (!top && several.length === 2 && ratio < .25) [rate, se] = several;
  else if (several.length > 1 && kinds([year]) === data.length && (errors.length === several.length || (!errors.length && low === undefined))) wide = several.map((i, k) => ({ rate: i, se: errors[k], name: top ? short(titles[i]) : t.newGroup(k + 1) }));
  else if (rate === undefined) {
    if (cases !== undefined && people !== undefined) crude = true;
    else if (several.length === 1) rate = several[0];
    else throw new Error(t.whichRate);
  }

  // Whatever else tells the rows apart names the groups
  let names = [];
  if (!wide.length) for (const i of [...words, ...free().filter(i => !OTHER.test(head(i)) && kinds([i]) < data.length / 2 && column(i).every(c => /^\d{0,4}$/.test(c)))]) if (kinds([...names, i]) > (names.length ? kinds(names) : 1) && kinds([year, i]) > kinds([year])) names.push(i);
  names.sort((a, b) => a - b);
  filled = fillDown(data.filter(r => isYear(r[year] ?? '')), names, r => r[year]) || filled;

  const groups = new Map(), notes = [];
  let blank = 0, ranges = 0, noError = 0;
  for (const r of data) {
    if (!isYear(r[year] ?? '')) { if (r.filter(isNumber).length > 1) ranges++; continue; }
    const when = toNumber(r[year]), cell = i => i === undefined ? NaN : toNumber(r[i] ?? '');
    const cells = wide.length ? wide.map(w => [w.name, cell(w.rate), cell(w.se)]) : [[names.map(i => tidy(r[i] ?? '')).filter(Boolean).join(', '), crude ? cell(cases) / cell(people) * 1e5 : cell(rate), cell(se)]];
    for (const [name, value, given] of cells) {
      if (!Number.isFinite(value)) { blank++; continue; }
      let error = given;
      if (wide.length || se !== undefined) { /* given in the table */ }
      else if (low !== undefined && high !== undefined) error = (cell(high) - cell(low)) / 2 / 1.959964;
      else if (cell(cases) > 0) error = value / Math.sqrt(cell(cases));
      if (!groups.has(name)) groups.set(name, []);
      if (groups.get(name).some(q => q.year === when)) throw new Error(t.twice(name, when));
      groups.get(name).push({ year: when, rate: value, se: error > 0 ? error : NaN });
    }
  }
  const list = [...groups].map(([name, points]) => ({ name, points: points.sort((a, b) => a.year - b.year) }));
  if (!list.length) throw new Error(t.noRows);
  if (list.length === 1 && !list[0].name) list[0].name = words.filter(i => kinds([i]) === 1).map(i => tidy(column(i)[0])).join(', ') || (rate !== undefined && titles[rate]) || t.everyone;
  // A group is weighted only when every rate has its standard error
  for (const g of list) if (g.points.some(p => p.rate > 0 && !(p.se > 0))) { if (g.points.some(p => p.se > 0)) noError++; for (const p of g.points) p.se = NaN; }
  const weighted = list.some(g => g.points.some(p => p.se > 0)), all = list.flatMap(g => g.points.map(p => p.year));
  notes.push(t.didRead(list.length, Math.min(...all), Math.max(...all)));
  if (crude) notes.push(t.didCrude);
  if (weighted && se === undefined && !wide.length) notes.push(low !== undefined && high !== undefined ? t.errorsFromLimits : t.errorsFromCases);
  if (!weighted) notes.push(t.noErrors);
  else if (noError) notes.push(t.errorGaps(noError));
  if (filled) notes.push(t.didFillDown);
  if (blank) notes.push(t.noRate(blank));
  if (ranges) notes.push(t.noYear(ranges));
  const called = rate === undefined || !top ? '' : String(titles[rate]).trim();
  return { from: 'rates', unit: crude ? t.crudeRate : naming(called), groups: list, notes };
}

// ---- files from Joinpoint ----

const kind = text => {
  const top = text.slice(0, 4000);
  if (/Joinpoint Version Info/.test(top)) return 'summary';
  const h = top.split(/\r?\n/)[0];
  if (/Segment Start/i.test(h)) return 'apc';
  if (/AAPC/.test(h) && /Start Obs/i.test(h)) return 'aapc';
  if (/Slope Estimate/i.test(h)) return 'estimates';
  if (/Null Hypothesis|\bBIC3?\b|Test #/i.test(h) || (/"?Model"?\s*$/.test(h) && !/APC|Flag/.test(h))) return 'other';
  if (/\bJoinpoints\b/.test(h) && /\bAPC\b/.test(h) || /\bModeled\b/.test(h) && /\b(Flag|APC|Observed)\b/.test(h)) return 'data';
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
  const [head, ...rows] = sheet(parts.data), at = title => head.findIndex(h => title.test(h)), flag = at(/^Flag$/i), apc = at(/^APC$/i), joins = at(/^Joinpoints$/i), final = at(/^Final Selected Model$/i), se = head.findIndex(h => ERROR.test(plain(h)));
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
  return { from: 'joinpoint', version, unit: naming(head[observed].replace(/^Observed /i, '')), leftOut, groups: list, notes };
}

// files: [{ name, text }]. Pasted text counts as one file.
// Joinpoint's files can also come one after another, so "earlier" holds the ones that are already open.
export function readFiles(files, earlier) {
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
    return { ...readJoinpoint(all), parts: all };
  }
  if (rates.length > 1) throw new Error(t.oneTable);
  return readRates(rates[0].text);
}
