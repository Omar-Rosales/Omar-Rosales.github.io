// Points in time other than whole years. A table can count by quarter, month, week or day, give periods of several years,
// or count in plain numbers. Here every point in time becomes a number, so that the trend math stays as it is, and a number
// becomes words again for the chart, the tables and the sentences.
import { t, timed } from './words.js';

const DAY = 864e5;
// Days since January 1, 1970, and back
export const dayOf = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY);
export const dateOf = day => { const d = new Date(Math.round(day) * DAY); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
const real = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31 && dateOf(dayOf(y, m, d))[2] === d;   // February 30 is not a day
const full = y => y > 99 ? y : y < 70 ? 2000 + y : 1900 + y;                                        // 12 is 2012, and 99 is 1999

// Week 1 is the week that holds January 4. ISO weeks begin on Monday, and the weeks of CDC's MMWR on Sunday.
const weekday = day => ((day % 7) + 11) % 7;       // 0 is Sunday
const weekOne = (y, sunday) => { const d = dayOf(y, 1, 4); return d - (weekday(d) + (sunday ? 0 : 6)) % 7; };
export const weeksIn = (y, sunday) => (weekOne(y + 1, sunday) - weekOne(y, sunday)) / 7;
export const weekStart = (y, w, sunday) => weekOne(y, sunday) + 7 * (w - 1);
export const weekOf = (day, sunday) => { let y = dateOf(day)[0] + 1; while (weekOne(y, sunday) > day) y--; return [y, Math.floor((day - weekOne(y, sunday)) / 7) + 1]; };

// The month that a word names, from 1 to 12, or 0. Three letters are enough, in English or in Spanish: Mar, ene, sept.
const NAMES = ['january enero', 'february febrero', 'march marzo', 'april abril', 'may mayo', 'june junio', 'july julio', 'august agosto', 'september septiembre setiembre', 'october octubre', 'november noviembre', 'december diciembre'].map(s => s.split(' '));
const flat = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const monthOf = word => { const w = flat(word).replace(/\.$/, ''); return w.length < 3 ? 0 : NAMES.findIndex(list => list.some(m => m.startsWith(w))) + 1; };

// ---- what a cell of a table says ----

const Y = '(1[89]\\d\\d|2[01]\\d\\d)', W = '([A-Za-z\\u00C0-\\u024F]{3,10})\\.?', D = '(\\d{1,2})', YY = '(\\d{4}|\\d{2})';
// Each way of writing a point in time, with what it gives. Days and weeks are counted in days, months in months and quarters in quarters.
const day = (y, m, d) => real(y, m, d) ? { unit: 'day', day: dayOf(y, m, d) } : null;
const month = (y, m) => m >= 1 && m <= 12 ? { unit: 'month', n: y * 12 + m - 1 } : null;
const quarter = (y, q) => ({ unit: 'quarter', n: y * 4 + q - 1 });
const WAYS = [
  [`${Y}[-/]${D}[-/]${D}(?:[T ][\\d:.]+(?:Z|[+-]\\d\\d:?\\d\\d)?)?`, m => day(+m[1], +m[2], +m[3])],                    // 2012-03-15
  [`${D}([/.-])${D}\\2${YY}`, m => ({ unit: 'day', open: [+m[1], +m[3], full(+m[4])] })],                               // 3/15/2012 or 15/3/2012: the column decides
  [`${D}(?:[- ]| de )${W}(?:[-, ]+| de )${YY}`, m => monthOf(m[2]) ? day(full(+m[3]), monthOf(m[2]), +m[1]) : null],    // 15 Mar 2012, 15 de marzo de 2012
  [`${W} ${D},? ${Y}`, m => monthOf(m[1]) ? day(+m[3], monthOf(m[1]), +m[2]) : null],                                   // March 15, 2012
  [`${Y}[- ]?(?:[Ww]|[Ss][Ee])[- ]?${D}`, m => +m[2] >= 1 && +m[2] <= 53 ? { unit: 'week', year: +m[1], week: +m[2] } : null],  // 2012-W11, 2012 SE 11
  [`${Y}[-/: ]?[QqTt]([1-4])`, m => quarter(+m[1], +m[2])],                                                             // 2012 Q1, 2012-T1
  [`(?:[QqTt]([1-4])|([1-4])[QqTt])[-/ ]?${Y}`, m => quarter(+m[3], +(m[1] || m[2]))],                                  // Q1 2012, 1T 2012
  [`${Y} ?(?:-|/|to|a|al) ?${Y}`, m => +m[2] > +m[1] ? { unit: 'span', n: (+m[1] + +m[2]) / 2, from: +m[1], to: +m[2] } : null],  // 1999-2000
  // 2012-03 is a month, and 2011-12 can also be the school year that ends in 2012: the column decides
  [`${Y}[-/](\\d\\d)`, m => ({ unit: 'month', n: +m[2] >= 1 && +m[2] <= 12 ? +m[1] * 12 + +m[2] - 1 : NaN, year: +m[1], next: +m[2] })],
  [`${Y}(?:[-/]|[-/ ]?[Mm])${D}`, m => month(+m[1], +m[2])],                                                            // 2012-3, 2012M03
  [`${D}[-/]${Y}`, m => month(+m[2], +m[1])],                                                                           // 03/2012
  [`${W}(?:[-/, ]+| de )${YY}`, m => monthOf(m[1]) ? month(full(+m[2]), monthOf(m[1])) : null],                         // Mar 2012, Mar-12, marzo de 2012
  [`${Y}[-/ ]${W}`, m => monthOf(m[2]) ? month(+m[1], monthOf(m[2])) : null],                                           // 2012 Mar
  [`${Y}(\\d\\d)(\\d\\d)`, m => { const d = day(+m[1], +m[2], +m[3]); return d && { ...d, bare: true }; }],              // 20120315
  [`${Y}(\\d\\d)`, m => { const v = month(+m[1], +m[2]); return v && { ...v, bare: true }; }],                           // 201203
].map(([pattern, read]) => [new RegExp('^' + pattern + '$'), new RegExp(pattern, 'y'), read]);
const clean = text => String(text).trim().replace(/[\u2212\u2013\u2014]/g, '-').replace(/\s+/g, ' ');

// What one cell says. A plain number, such as 2012 or 7, is left to whoever reads the table.
export function moment(text) {
  const s = clean(text);
  for (const [whole, , read] of WAYS) { const m = whole.exec(s), got = m && read(m); if (got) return got; }
  return null;
}

// Reads a whole column. Each cell gets its number, or NaN where it says something else, such as a total.
// dayFirst says how to read 3/4/2012 when nothing in the column settles it. number reads a plain number.
export function readColumn(cells, { dayFirst = false, number = Number } = {}) {
  const found = cells.map(moment), tally = {}; for (const m of found) if (m) tally[m.unit] = (tally[m.unit] || 0) + 1;
  let unit = Object.keys(tally).reduce((a, b) => tally[b] > (tally[a] || 0) ? b : a, ''); if (!unit) return null;
  const mine = found.map(m => m && m.unit === unit ? m : null), some = mine.filter(Boolean), out = { unit, calendar: true, bare: some.every(m => m.bare) };
  let n = mine.map(m => m ? m.n ?? NaN : NaN);
  if (unit === 'day') {
    // The month comes first in the United States and the day nearly everywhere else. A number above 12 gives the order away.
    const open = some.filter(m => m.open).map(m => m.open), first = open.some(([a]) => a > 12) ? true : open.some(([, b]) => b > 12) ? false : !!dayFirst;
    const days = mine.map(m => !m ? NaN : m.open ? (([a, b, y]) => (first ? real(y, b, a) : real(y, a, b)) ? (first ? dayOf(y, b, a) : dayOf(y, a, b)) : NaN)(m.open) : m.day);
    const all = [...new Set(days.filter(Number.isFinite))].sort((a, b) => a - b), parts = all.map(dateOf), gaps = all.slice(1).map((v, i) => v - all[i]);
    const months = parts.map(([y, m]) => y * 12 + m - 1), steps = months.slice(1).map((v, i) => v - months[i]);
    // The same day of every month, or always its last day, means that the dates stand for months, quarters or years
    const monthly = all.length > 1 && steps.every(s => s > 0) && (parts.every(p => p[2] === parts[0][2]) || all.every(d => dateOf(d + 1)[2] === 1));
    if (open.length) { out.dayFirst = first; if (!open.some(([a, b]) => a > 12 || b > 12)) out.guessed = clean(cells[mine.findIndex(m => m?.open)]); }
    if (monthly && steps.every(s => s % 12 === 0)) { out.unit = 'year'; out.calendar = false; n = days.map(d => Number.isFinite(d) ? dateOf(d)[0] : NaN); }
    else if (monthly && steps.every(s => s % 3 === 0)) { out.unit = 'quarter'; n = days.map(d => { if (!Number.isFinite(d)) return NaN; const [y, m] = dateOf(d); return y * 4 + Math.floor((m - 1) / 3); }); }
    else if (monthly) { out.unit = 'month'; n = days.map(d => { if (!Number.isFinite(d)) return NaN; const [y, m] = dateOf(d); return y * 12 + m - 1; }); }
    else if (all.length > 2 && gaps.every(g => g % 7 === 0)) { out.unit = 'week'; out.weeks = 'date'; n = days.map(d => d / 7); }
    else n = days;
  } else if (unit === 'week') {
    // Week 53 exists in other years for ISO weeks than for CDC's MMWR weeks, which tells the two apart
    const over = sunday => some.some(m => m.week > weeksIn(m.year, sunday)), sunday = over(false) && !over(true);
    out.weeks = sunday ? 'mmwr' : 'iso'; n = mine.map(m => m && m.week <= weeksIn(m.year, sunday) ? weekStart(m.year, m.week, sunday) / 7 : NaN);
  } else if (unit === 'month' && some.every(m => m.next !== undefined && m.next === (m.year + 1) % 100)) {
    out.unit = unit = 'span'; mine.forEach((m, i) => { if (m) mine[i] = { from: m.year, to: m.year + 1, n: m.year + .5 }; }); n = mine.map(m => m ? m.n : NaN);
  }
  if (unit === 'span') {
    // A single year among the periods is a period of one year. A period that holds several others is a total.
    cells.forEach((c, i) => { const v = number(clean(c)); if (!mine[i] && Number.isInteger(v) && v >= 1800 && v < 2200) { mine[i] = { from: v, to: v, n: v }; n[i] = v; } });
    const spans = [...new Map(mine.filter(Boolean).map(m => [m.from + '-' + m.to, m])).values()];
    mine.forEach((m, i) => { if (m && spans.filter(o => o !== m && o.from >= m.from && o.to <= m.to && (o.from !== m.from || o.to !== m.to)).length > 1) n[i] = NaN; });
    out.unit = 'year'; out.calendar = false; out.span = true; out.names = cells.map((c, i) => Number.isFinite(n[i]) ? clean(c) : '');
  }
  return { ...out, n };
}

// ---- one way of counting time ----

const PER_YEAR = { quarter: 4, month: 12, week: 365.25 / 7, day: 365.25 };
const pad = v => String(v).padStart(2, '0');

// unit      year, quarter, month, week, day or other
// calendar  whether the numbers stand for dates. Months can also be plain numbers from 1 on
// per       "year" when a change is per year although the points are closer together
// shift     moves every point by a share of one step, as NCI's program can
// weeks     how a table names its weeks: by date, or as ISO or MMWR week numbers
// names     what periods of several years are called, by their number
export function clock({ unit = 'year', calendar = false, per = 'step', shift = 0, weeks = 'date', names = null, dayFirst = false } = {}) {
  const dated = calendar && unit in PER_YEAR, yearly = dated && per === 'year', size = yearly ? 1 / PER_YEAR[unit] : 1, origin = yearly && (unit === 'week' || unit === 'day') ? 1970 : 0;
  const inDays = unit === 'week' || unit === 'day', perWhole = unit === 'week' ? 7 : 1;
  // A number from a quarter, a month, or a day, and back. Weeks are counted in days here.
  const place = w => origin + (w / perWhole + shift) * size, whole = v => Math.floor(((v - origin) / size - shift) * perWhole + 1e-6);
  const plain = v => String(+(+v).toFixed(unit === 'year' ? 2 : 4));
  const pace = yearly ? 'year' : unit, kind = dated ? unit === 'week' ? weeks === 'date' ? 'weekOf' : 'week' : unit : unit === 'year' ? 'year' : unit === 'other' ? 'other' : 'count';

  function name(v, long) {
    const known = names?.[plain(v)]; if (known) return known;
    if (!dated) return plain(v);
    const k = whole(v);
    if (unit === 'quarter') return t.quarterName(k % 4 + 1, Math.floor(k / 4));
    if (unit === 'month') return t.monthName(k % 12, Math.floor(k / 12), long);
    if (unit === 'week' && weeks !== 'date') { const [y, w] = weekOf(k, weeks === 'mmwr'); return `${y}-W${pad(w)}`; }
    const [y, m, d] = dateOf(k); return `${y}-${pad(m)}-${pad(d)}`;
  }

  // The same point for the Python code, written so that to_time reads it back to the same number
  function code(v) {
    const known = names?.[plain(v)]; if (known) return known;
    if (!dated) return String(v);
    const k = whole(v);
    return unit === 'quarter' ? `${Math.floor(k / 4)}-Q${k % 4 + 1}` : unit === 'month' ? `${Math.floor(k / 12)}-${pad(k % 12 + 1)}` : name(v);
  }
  // A shorter name for a small chart: the month of a week or a day
  const brief = v => { if (!dated || !inDays) return name(v); const [y, m] = dateOf(whole(v)); return t.monthName(m - 1, y); };

  // Where the axis gets a tick and what it says there. wide measures a label.
  function ticks(from, to, width, wide) {
    const each = width / (to - from || 1), ends = [from, to].map(v => ({ at: v, text: name(v) })), room = list => Math.max(...list.map(v => wide(v.text))) * 1.35;
    if (!dated) {
      // The first and the last point always show, with round numbers between them where they fit
      const range = to - from, steps = unit === 'year' ? range > 12 ? [5, 10, 20, 25, 50, 100] : [1, 2, 5, 10] : [];
      if (!steps.length) for (let e = Math.floor(Math.log10(range || 1)) - 1; steps.length < 15; e++) for (const m of [1, 2, 5]) steps.push(+(m * 10 ** e).toPrecision(1));
      const size = room(ends);
      for (const step of steps) {
        if (each * step < size) continue;
        const list = []; for (let i = Math.ceil(from / step - 1e-9); i * step <= to + 1e-9 * step; i++) list.push(+(i * step).toPrecision(12));
        const gap = size / each, inner = list.filter(v => v - from >= gap && to - v >= gap);
        return [from, ...inner, to].filter((v, i, l) => l.indexOf(v) === i).map(v => ({ at: v, text: name(v) }));
      }
      return from === to ? [ends[0]] : ends;
    }
    const k0 = whole(from), k1 = whole(to), yearOf = k => unit === 'quarter' ? Math.floor(k / 4) : unit === 'month' ? Math.floor(k / 12) : dateOf(k)[0];
    const yearAt = y => unit === 'quarter' ? y * 4 : unit === 'month' ? y * 12 : dayOf(y, 1, 1), spot = w => origin + w / perWhole * size;
    const fit = list => list.length > 1 && Math.min(...list.slice(1).map((v, i) => v.at - list[i].at)) * each >= room(list);
    // A long stretch shows its years, at the start of each
    const y0 = yearOf(k0) + (yearAt(yearOf(k0)) < k0 ? 1 : 0), y1 = yearOf(k1);
    for (const step of [1, 2, 5, 10, 20, 25, 50]) {
      const list = []; for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) list.push({ at: spot(yearAt(y)), text: String(y) });
      if (list.length < 2) break; if (fit(list)) return list;
    }
    // A shorter one shows quarters or months
    const m0 = inDays ? (([y, m, d]) => y * 12 + m - 1 + (d > 1 ? 1 : 0))(dateOf(k0)) : unit === 'month' ? k0 : null, m1 = inDays ? (([y, m]) => y * 12 + m - 1)(dateOf(k1)) : k1;
    if (unit === 'quarter') for (const step of [1, 2]) { const list = []; for (let q = Math.ceil(k0 / step) * step; q <= k1; q += step) list.push({ at: spot(q), text: t.quarterName(q % 4 + 1, Math.floor(q / 4)) }); if (fit(list)) return list; }
    else for (const step of [1, 2, 3, 6]) {
      const list = []; for (let m = Math.ceil(m0 / step) * step; m <= m1; m += step) list.push({ at: spot(inDays ? dayOf(Math.floor(m / 12), m % 12 + 1, 1) : m), text: t.monthName(m % 12, Math.floor(m / 12)) });
      if (list.length < 2) break; if (fit(list)) return list;
    }
    // A few weeks or days show their dates
    if (inDays) for (const step of [1, 2, 7, 14, 28, 56]) { const list = []; for (let d = k0; d <= k1; d += step) list.push({ at: spot(d), text: name(spot(d) + shift * size) }); if (fit(list)) return list; }
    return k0 === k1 ? [ends[0]] : ends;
  }

  // What a person types in the options, such as 2020, Mar 2020, 2020-03 to 2020-06, Q1 2020, 2020-W11 or 2020-03-12.
  // Gives the first and the last number of each stretch. A year stands for all of its months, and a month for all of its days.
  // People type the years of their table, so a shift moves what they type along with the points, as in NCI's program.
  function periods(text) {
    const s = clean(text), out = [];
    if (!dated) {
      const one = unit === 'year' ? '(\\d{4}(?:\\.\\d+)?)' : '(\\d+(?:\\.\\d+)?)';
      for (const [, a, b] of s.matchAll(new RegExp(`${one}(?: ?(?:-|\\.\\.+|to|through|thru|until|a|al|hasta) ?${one})?`, 'g'))) if (out.length < 200) out.push([+a + shift * size, +(b ?? a) + shift * size]);
      return out;
    }
    const sunday = weeks === 'mmwr', span = m => {
      // The first and the last quarter, month or day that the words cover
      if (m.unit === 'year') return unit === 'quarter' ? [m.y * 4, m.y * 4 + 3] : unit === 'month' ? [m.y * 12, m.y * 12 + 11] : [dayOf(m.y, 1, 1), dayOf(m.y, 12, 31)];
      if (m.unit === 'quarter') return unit === 'quarter' ? [m.n, m.n] : unit === 'month' ? [m.n * 3, m.n * 3 + 2] : [dayOf(Math.floor(m.n / 4), m.n % 4 * 3 + 1, 1), dayOf(Math.floor(m.n / 4), m.n % 4 * 3 + 4, 1) - 1];
      if (m.unit === 'month') return unit === 'quarter' ? [Math.floor(m.n / 3), Math.floor(m.n / 3)] : unit === 'month' ? [m.n, m.n] : [dayOf(Math.floor(m.n / 12), m.n % 12 + 1, 1), dayOf(Math.floor(m.n / 12), m.n % 12 + 2, 1) - 1];
      const d = m.unit === 'week' ? [weekStart(m.year, m.week, sunday), weekStart(m.year, m.week, sunday) + 6] : [m.day, m.day];
      return inDays ? d : d.map(v => { const [y, mo] = dateOf(v); return unit === 'quarter' ? y * 4 + Math.floor((mo - 1) / 3) : y * 12 + mo - 1; });
    };
    const at = i => {
      for (const [, sticky, read] of WAYS) {
        sticky.lastIndex = i; const m = sticky.exec(s); if (!m || /\w/.test(s[sticky.lastIndex] ?? '')) continue;
        let got = read(m); if (!got || got.bare || Number.isNaN(got.n)) continue;
        if (got.open) { const [a, b, y] = got.open, [mo, d] = dayFirst ? [b, a] : [a, b]; if (!real(y, mo, d)) continue; got = { unit: 'day', day: dayOf(y, mo, d) }; }
        if (got.unit === 'span') continue;
        return [span(got), sticky.lastIndex];
      }
      const y = new RegExp(Y + '(?![\\w.])', 'y'); y.lastIndex = i; const m = y.exec(s);
      return m ? [span({ unit: 'year', y: +m[1] }), y.lastIndex] : null;
    };
    const link = /\s*(?:-|\.\.+|to|through|thru|until|a|al|hasta)\s*/y;
    for (let i = 0; i < s.length && out.length < 200;) {
      const first = /[\w\u00C0-\u024F]/.test(s[i - 1] ?? '') ? null : at(i); if (!first) { i++; continue; }
      let [[lo, hi], end] = first; link.lastIndex = end;
      const then = link.exec(s) && at(link.lastIndex); if (then && then[0][1] >= lo) { hi = then[0][1]; end = then[1]; }
      out.push([place(lo), place(hi)]); i = end;
    }
    return out;
  }
  // A stretch for an average begins and ends on points of the series. Where a week or a month was typed, those are the first and
  // the last point inside it. Years and plain numbers stay as they were typed.
  const snap = ([a, b], points) => { if (!dated) return [a, b]; const e = size * 1e-6, inside = points.filter(v => v >= a - e && v <= b + e); return inside.length ? [inside[0], inside.at(-1)] : [a, b]; };
  // Whether a point lies in one of those stretches
  const within = (list, v) => { const e = size * 1e-6; return list.some(([a, b]) => v >= a - e && v <= b + e); };

  return { spec: { unit, calendar, per, shift, weeks, names, dayFirst }, unit, pace, kind, size, shift, dated, yearly, span: !!names, x: n => origin + (n + shift) * size, name, brief, code, key: plain, ticks, periods, snap, within, at: list => t.moment[kind](list) };
}

// The way of counting that the page uses now. Every label and sentence asks it.
let now = clock();
export function useTime(time) { now = clock(time ?? {}); timed(now.unit, now.pace, now.kind); return now; }
export const time = () => now;
export const name = (v, long) => now.name(v, long);
