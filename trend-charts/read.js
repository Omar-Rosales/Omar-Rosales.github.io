// Reads tables of yearly rates, and the files that NCI's Joinpoint exports.
// It finds the columns and says in plain words what it did.

const YEAR = /\b(years?|yr|year of (diagnosis|death)|dx ?year|time|period|date)\b/, RATE = [/\bage ?(adjusted|standardi[sz]ed)\b/, /\b(a[ai]r|asr|as[im]r)\b/, /\b(adj(usted)?|std|standardi[sz]ed) rates?\b/, /\brates?\b/, /\b(incidence|mortality|prevalence|observed|percent(age)?|proportion|value)\b|^%$/];
const ERROR = /\b(se|std ?err(or)?|standard errors?|stderr)\b/, LOW = /\b(lower|low|lcl|lci|lb)\b/, HIGH = /\b(upper|high|ucl|uci|ub)\b/;
const COUNT = /\b(counts?|cases?|deaths?|events?|n)\b/, PEOPLE = /\b(pop(ulation)?s?|person years?|denominator)\b/, OTHER = /\b(codes?|rank|p ?values?|trend|modeled|flag|ratio)\b/;
const NOTHING = /^(na|n\/a|nan|null|\.|-+|~|\^|\*|suppressed|missing|)$/i;

export const toNumber = value => {
  const text = String(value).trim().replace(/[\u2212\u2013]/g, '-').replace(/[\^*†‡#]+$/, '').replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/%$/, '').trim();
  return /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? +text : NaN;
};
const isNumber = v => !Number.isNaN(toNumber(v)), isYear = v => { const n = toNumber(v); return n >= 1800 && n < 2200; };
const plain = header => String(header).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const listed = words => words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);
const count = (n, one, many = one + 's') => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
const tidy = name => String(name).trim().replace(/_+/g, ' ').replace(/\s+/g, ' ');
// "Male age-adjusted rate" names the group Male
const short = title => tidy(title).replace(/\b(age[- ]?(adjusted|standardi[sz]ed)\s+)?(incidence |mortality )?rates?\b( per [\d,]+)?/i, '').replace(/^[\s,:(-]+|[\s,:)-]+$/g, '') || tidy(title);
// A column title is only good enough for the axis when it was written for people
const naming = title => /^[A-Z].* /.test(title) && !/_/.test(title) ? title[0] + title.slice(1).replace(/\b[A-Z][a-z]+\b/g, w => w.toLowerCase()) : 'Rate';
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
// Some computers write 12,3 for 12.3. A comma that cannot stand between thousands gives them away.
const decimalPoints = rows => {
  const cells = rows.flat();
  if (!cells.some(c => /^-?\d*,(\d{1,2}|\d{4,})[*^]?$/.test(c)) || cells.some(c => /^-?\d*\.\d+[*^]?$/.test(c))) return rows;
  return rows.map(r => r.map(c => /^<?\s*-?\d*,\d+[*^]?$/.test(c) ? c.replace(',', '.') : c));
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

function readRates(text) {
  let rows = table(text);
  if (rows.filter(r => r.filter(isNumber).length > 1).length < 3) throw new Error('This does not look like a table of yearly rates. It needs a year and a rate in every row, and a standard error if you have it.');
  // Years across the top instead of down the side
  const wideTop = rows.findIndex(r => r.filter(isYear).length > 3 && r.filter(isYear).length >= r.filter(Boolean).length - 4);
  if (wideTop >= 0 && rows.slice(wideTop + 1).some(r => r.filter(isNumber).length > 3 && !r.every(isNumber))) {
    const top = rows[wideTop], names = top.map((c, i) => isYear(c) ? -1 : i).filter(i => i >= 0);
    rows = [['Group', 'Year', 'Rate'], ...rows.slice(wideTop + 1).flatMap(r => top.map((c, i) => isYear(c) ? [names.map(n => r[n]).filter(Boolean).join(', '), c, r[i] ?? ''] : null).filter(Boolean))];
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
    throw new Error(codes === undefined ? 'There is no column with years, such as 2005.' : `The column “${titles[codes]}” holds codes such as ${column(codes)[0]} instead of years. Export it again with labels instead of numeric codes.`);
  }
  const free = () => numeric.filter(i => ![year, rate, se, low, high, cases, people].includes(i));
  let rate, se, low, high, cases, people;
  const kinds = cols => new Set(data.map(r => cols.map(i => r[i] ?? '').join('\u0001'))).size;
  const rateLike = i => !OTHER.test(head(i)) && !ERROR.test(head(i)) && !LOW.test(head(i)) && !HIGH.test(head(i));
  for (const p of RATE) if ((rate = free().find(i => rateLike(i) && p.test(head(i)) && !PEOPLE.test(head(i)))) !== undefined) break;
  se = free().find(i => ERROR.test(head(i))); low = free().find(i => LOW.test(head(i))); high = free().find(i => HIGH.test(head(i)));
  cases = free().find(i => COUNT.test(head(i)) && !/rate/.test(head(i))); people = free().find(i => PEOPLE.test(head(i)));
  const words = columns.filter(i => !numeric.includes(i) && i !== year);
  let wide = [], crude = false;
  // One column of rates for each group, with or without a column of standard errors beside each
  const errors = numeric.filter(i => i !== year && ERROR.test(head(i))), several = numeric.filter(i => i !== year && rateLike(i) && !COUNT.test(head(i)) && !PEOPLE.test(head(i)));
  const ratio = several.length > 1 ? median(data.map(r => toNumber(r[several[1]] ?? '') / toNumber(r[several[0]] ?? '')).filter(Number.isFinite)) : 1;
  if (!top && several.length === 2 && ratio < .25) [rate, se] = several;
  else if (several.length > 1 && kinds([year]) === data.length && (errors.length === several.length || (!errors.length && low === undefined))) wide = several.map((i, k) => ({ rate: i, se: errors[k], name: top ? short(titles[i]) : `Group ${k + 1}` }));
  else if (rate === undefined) {
    if (cases !== undefined && people !== undefined) crude = true;
    else if (several.length === 1) rate = several[0];
    else throw new Error('It is not clear which column holds the rates. Give the table a header row with the words year, rate and standard error.');
  }

  // Whatever else tells the rows apart names the groups
  let names = [];
  if (!wide.length) for (const i of [...words, ...free().filter(i => !OTHER.test(head(i)) && kinds([i]) < data.length / 2 && column(i).every(c => /^\d{0,4}$/.test(c)))]) if (kinds([...names, i]) > (names.length ? kinds(names) : 1) && kinds([year, i]) > kinds([year])) names.push(i);
  names.sort((a, b) => a - b);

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
      if (groups.get(name).some(q => q.year === when)) throw new Error(`${name || 'The table'} has two rows for ${when}. Add the column that tells them apart, or leave one of them out.`);
      groups.get(name).push({ year: when, rate: value, se: error > 0 ? error : NaN });
    }
  }
  const list = [...groups].map(([name, points]) => ({ name, points: points.sort((a, b) => a.year - b.year) }));
  if (!list.length) throw new Error('No row has both a year and a rate.');
  if (list.length === 1 && !list[0].name) list[0].name = words.filter(i => kinds([i]) === 1).map(i => tidy(column(i)[0])).join(', ') || (rate !== undefined && titles[rate]) || 'All';
  // A group is weighted only when every rate has its standard error
  for (const g of list) if (g.points.some(p => p.rate > 0 && !(p.se > 0))) { if (g.points.some(p => p.se > 0)) noError++; for (const p of g.points) p.se = NaN; }
  const weighted = list.some(g => g.points.some(p => p.se > 0)), all = list.flatMap(g => g.points.map(p => p.year));
  notes.push(`Read ${list.length > 1 ? count(list.length, 'group') + ', ' : ''}${Math.min(...all)} to ${Math.max(...all)}.`);
  if (crude) notes.push('The rates are crude rates per 100,000, worked out from the cases and the population.');
  if (weighted && se === undefined && !wide.length) notes.push(`There is no standard error column, so it was ${low !== undefined && high !== undefined ? 'worked out from the confidence limits' : 'estimated from the number of cases'}.`);
  if (!weighted) notes.push('There are no standard errors, so every year counts the same.');
  else if (noError) notes.push(`${count(noError, 'group has', 'groups have')} gaps in the standard errors. In those, every year counts the same.`);
  if (blank) notes.push(`Skipped ${count(blank, 'row')} without a rate.`);
  if (ranges) notes.push(`Skipped ${count(ranges, 'row')} without a single year, such as totals.`);
  const called = rate === undefined || !top ? '' : String(titles[rate]).trim();
  return { from: 'rates', unit: crude ? 'Crude rate per 100,000' : naming(called), groups: list, notes };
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
const unitOf = text => { const t = String(text ?? '').replace(/[^\d.]/g, ''); return t ? 10 ** -(t.split('.')[1] || '').length : 0; };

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
  const agrees = i => tails.filter((t, j) => t[i] === undefined || (t[i] >= 0 && t[i] <= 1 && (t[i] <= .0495 ? sure[j] : t[i] < .0505 || !sure[j]))).length >= .9 * tails.length;
  const p = [head.findIndex(c => /^P-?Value$/i.test(c)) - s - 6, 0, 1].find(i => i >= 0 && tails.some(t => t[i] !== undefined) && agrees(i));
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
  const [head, ...rows] = sheet(text), at = t => head.findIndex(c => t.test(c)), a = at(/^Start Obs$/i), p = at(/^P-?Value$/i), star = at(/^Statistically Significant/i), groups = new Map();
  for (const r of rows.filter(r => isNumber(r[a] ?? ''))) {
    const name = byName(r.slice(0, a - 2)), [from, to, aapc, low, high] = r.slice(a, a + 5).map(toNumber);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push({ from, to, aapc, low, high, p: p < 0 ? NaN : chance(r[p] ?? ''), sure: toNumber(r[star] ?? '') === 1 });
  }
  return groups;
}

function readJoinpoint(parts) {
  if ([parts.data, parts.apc].some(t => t && sheet(t)[0].some(h => /^Slope\b/i.test(h)))) throw new Error('This run used a straight line model. The chart shows percent changes, so run it again in Joinpoint with the log transformation.');
  if (!parts.data) throw new Error(`That is Joinpoint's ${parts.apc ? 'APC' : 'results'} file. The chart also needs the one whose name ends in Export.Data.txt, which holds the rates. You can choose several files at once.`);
  const [head, ...rows] = sheet(parts.data), at = t => head.findIndex(h => t.test(h)), flag = at(/^Flag$/i), apc = at(/^APC$/i), joins = at(/^Joinpoints$/i), final = at(/^Final Selected Model$/i), se = head.findIndex(h => ERROR.test(plain(h)));
  let model = at(/^Modeled\b/i); if (model < 0) model = head.findIndex((h, i) => /^Model$/i.test(h) && i < (joins < 0 ? 99 : joins));
  const observed = at(/^Observed\b/i) >= 0 ? at(/^Observed\b/i) : model - 1, x = observed - 1;
  if (head.filter(h => /^Modeled\b/i.test(h)).length > 1) throw new Error('This Joinpoint file has a column for each model. Export it again with only the final selected model.');
  if (model < 2 || x < 0 || (flag < 0 && apc < 0 && !parts.apc)) throw new Error('This Joinpoint file does not have the columns for the observed rate, the model and the joinpoints. Export it again with those columns, or open the APC file with it.');
  const groups = new Map();
  let blank = 0;
  for (const r of rows) {
    if (final >= 0 && joins >= 0 && toNumber(r[final]) !== toNumber(r[joins])) continue; // a model that was not chosen
    const [year, rate, fitted] = [x, observed, model].map(i => toNumber(r[i] ?? '')), name = byName(r.slice(0, x)), remark = flag < 0 ? '' : r[flag] || '', change = apc < 0 ? '' : r[apc] || '';
    if (Number.isNaN(year)) continue;
    if (Number.isNaN(rate)) { blank++; continue; }
    if (!groups.has(name)) groups.set(name, { points: [], best: final < 0 ? NaN : toNumber(r[final]) });
    const { points } = groups.get(name);
    if (points.some(q => q.year === year)) throw new Error(`${name || 'The file'} has more than one row for ${year}. If it holds several models, export only the final selected model.`);
    // A joinpoint has a flag. In files without flags, its percent change is empty.
    points.push({ year, rate, se: se < 0 ? NaN : toNumber(r[se] ?? ''), fitted, text: r[model], apc: toNumber(change), apcText: change, unit: unitOf(change), star: /[*^]\s*$/.test(change), turn: flag < 0 ? NOTHING.test(change) : /^\W*joinpoint\b/i.test(remark), skipped: Number.isNaN(fitted) || /exclu|omit|left out|not (used|included|in)/i.test(remark) });
  }
  for (const [name, g] of groups) if (g.points.every(q => q.skipped)) groups.delete(name);
  if (!groups.size) throw new Error('This Joinpoint file has no rates in it.');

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
    if (!found.fine) throw new Error(known ? `The modeled rates for ${name || 'this run'} do not follow the trends in the APC file. Check that the files come from the same run. This page cannot draw Joinpoint's jump model yet.` : `The modeled rates for ${name || 'this run'} do not form one connected line, as happens with Joinpoint's jump model, which this page cannot draw yet. If you did not use that model, open the APC file too.`);
    const { edges, segments, inside } = found, beyond = q => q.year < edges[0] || q.year > edges.at(-1);
    // A year without a percent change that is not a joinpoint was left out. Version 6.0.0 leaves the changes of whole groups out.
    const empty = q => Number.isNaN(q.apc), told = fit.filter(empty).length < fit.length / 2;
    for (const q of points) if (q.skipped || beyond(q) || (told && empty(q) && !edges.includes(q.year))) { q.skipped = true; skipped.add(q.year); }
    matched ||= !!known; unknown = Math.max(unknown, inside.filter(q => !q.skipped).length - (used.get(name) ?? Infinity));
    return { name, points: points.map(q => ({ year: q.year, rate: q.rate, se: q.se, out: beyond(q) })), segments, averages: means.get(name) || [] };
  });
  if (list.length === 1 && !list[0].name) list[0].name = head[observed].replace(/^Observed /i, '');
  const version = /Program Version\s*=\s*V?([\d.]+)/.exec(parts.summary || '')?.[1]?.replace(/(\.0)+$/, '') || '', all = list.flatMap(g => g.points.map(p => p.year)), leftOut = [...skipped].sort((a, b) => a - b);
  const notes = [`Read Joinpoint's results for ${list.length > 1 ? count(list.length, 'group') + ', ' : ''}${Math.min(...all)} to ${Math.max(...all)}. The trends are Joinpoint's own.`];
  if (parts.apc && !matched) notes.push('The APC file is for other groups, so there are no confidence intervals.');
  if (!parts.apc) notes.push('To get the confidence intervals too, open the files that end in Export.Data.txt and Export.APC.txt together.');
  if (leftOut.length) notes.push(`Joinpoint left out ${listed(leftOut)}.`);
  else if (unknown > 0) notes.push(`Joinpoint left out ${unknown === 1 ? 'a year' : unknown + ' years'}, but the files do not say which. Type ${unknown === 1 ? 'it' : 'them'} in the chart options, under Years that Joinpoint left out.`);
  if (blank) notes.push(`Skipped ${count(blank, 'row')} without an observed rate.`);
  return { from: 'joinpoint', version, unit: naming(head[observed].replace(/^Observed /i, '')), leftOut, groups: list, notes };
}

// files: [{ name, text }]. Pasted text counts as one file.
// Joinpoint's files can also come one after another, so "earlier" holds the ones that are already open.
export function readFiles(files, earlier) {
  const parts = {}, rates = [];
  for (const f of files) {
    if (/\.jp[os]$/i.test(f.name)) throw new Error('That file only opens in Joinpoint. In its output window, choose Export and tick the data and the APC. Then open the text files it makes.');
    const k = kind(f.text);
    if (k === 'rates') rates.push(f);
    else if (parts[k] && k !== 'other') throw new Error('Open the files of one Joinpoint run at a time.');
    else parts[k] = f.text;
  }
  if (Object.keys(parts).length) {
    const all = !parts.data && earlier ? { ...earlier, ...parts } : parts;
    return { ...readJoinpoint(all), parts: all };
  }
  if (rates.length > 1) throw new Error('Open one table of rates at a time.');
  return readRates(rates[0].text);
}
