// Rates, proportions, percents and counts worked out from counts, with the standard errors that NCI's Joinpoint program
// gives them when it calculates the dependent variable itself. read.js uses these, and trend_charts.py has the same.

// What each kind is called in the settings
export const KINDS = ['rate', 'proportion', 'percent', 'count'];
export const PER = [100, 1000, 10000, 100000, 1000000];

// A crude rate. The standard error takes the count as a Poisson count.
export const crude = (count, people, per = 100000) => ({ value: count / people * per, se: Math.sqrt(count) / people * per });

// A proportion or a percent of a sample, with the standard error of a sample proportion
export function share(count, people, percent = false) {
  const p = count / people, by = percent ? 100 : 1;
  return { value: p * by, se: Math.sqrt(p * (1 - p) / people) * by };
}

// A count by itself, with the standard error of a Poisson count
export const counted = count => ({ value: count, se: Math.sqrt(count) });

// An age-adjusted rate from the counts, populations and standard populations of the age groups. With delay factors, the
// counts are first adjusted for reporting delay, and the factor enters the standard error squared.
// rows: [{ count, people, standard, delay }]. Gives { value, se }, or { problem } with the name of what is wrong.
export function adjusted(rows, per = 100000) {
  const all = rows.reduce((sum, r) => sum + r.standard, 0), delayed = rows.some(r => r.delay !== undefined);
  if (rows.length < 2) return { problem: 'oneAge' };
  if (rows.some(r => !(r.standard > 0)) || !(all > 0)) return { problem: 'standard' };
  if (rows.some(r => !(r.count >= 0) || !(r.people >= 0))) return { problem: 'negative' };
  if (delayed && rows.some(r => !(r.delay >= 1 && r.delay <= 20))) return { problem: 'delay' };
  let value = 0, variance = 0;
  for (const r of rows) {
    // An empty age group adds nothing. Cases without people are counted against as many people, as NCI's program does
    // for rates without delay. With delay it does not work the rate out.
    if (!r.count && !r.people) continue;
    if (!r.people && delayed) return { problem: 'noPeople' };
    const people = r.people || r.count, w = r.standard / all, factor = r.delay ?? 1;
    value += w * r.count * factor / people; variance += w * w * r.count * factor * factor / (people * people);
  }
  return { value: value * per, se: Math.sqrt(variance) * per };
}

// ---- age groups before and after clustering ----

// Before age groups are clustered, neighbors are put together until every count is above the least one allowed, in every year.
// counts[a][t] is the count of age group a in year t. Going forward, an age group with too few cases joins the group before
// it, and going backward the group after it, as in the count compression of NCI's program. Gives the first and the last
// age group of each new group, or a problem when even all age groups together have too few cases.
export function compress(counts, least = 0, backward = false) {
  const order = counts.map((_, a) => a); if (backward) order.reverse();
  const small = list => counts[0].some((_, t) => !(list.reduce((sum, a) => sum + counts[a][t], 0) > least)), parts = []; let now = [order[0]];
  for (const a of order.slice(1)) { if (small(now) || small([a])) now.push(a); else { parts.push(now); now = [a]; } }
  parts.push(now);
  if (small(parts.at(-1))) return { problem: 'few' };
  return { parts: parts.map(p => [Math.min(...p), Math.max(...p)]).sort((a, b) => a[0] - b[0]) };
}

// What to call age groups that were put together, in the way the table writes its ages: 5-9 with 80-84 is 5-84, 10-14 with 85+
// is 10+, and "05-09 years" with "80-84 years" is "05-84 years", as in NCI's program. Names without numbers are joined with a
// word such as "to".
export function ageSpan(first, last, to = 'to') {
  if (first === last) return first;
  const under = /^\s*(<|under|less than|menos de|menores de)/i.test(first), start = /\d+/.exec(first), numbers = [...last.matchAll(/\d+/g)];
  if (!start || !numbers.length) return `${first} ${to} ${last}`;
  // The first age as the table writes it, with what stands before it, and what follows the last age of the oldest group
  const lead = under ? '' : first.slice(0, start.index), from = under ? '0' : start[0], end = numbers.at(-1), tail = last.slice(end.index + end[0].length);
  if (/^\s*(≥|>=|>)/.test(last)) return `${lead}${from}+`;
  if (/^\s*\+/.test(tail)) return `${lead}${from}+${tail.replace(/^\s*\+/, '')}`;
  return /\b(and|or) (over|older|more)\b|\b[yo] m[aá]s\b|\bplus\b/i.test(tail) ? `${lead}${from}${tail}` : `${lead}${from}-${end[0]}${tail}`;
}

// The rate of one or several age groups in one year. rows: [{ cases, spread, people, standard }], where cases is the count
// (times its delay factor) and spread the count times the factor squared. One row gives a crude rate. Several rows are weighted
// by their standard populations, which gives an age-adjusted rate. Without standard populations the rows are added up.
export function pooled(rows, per = 100000) {
  const all = rows.reduce((sum, r) => sum + (r.standard ?? 0), 0);
  if (rows.length === 1 || !(all > 0)) { const cases = rows.reduce((s, r) => s + r.cases, 0), spread = rows.reduce((s, r) => s + r.spread, 0), people = rows.reduce((s, r) => s + r.people, 0); return { value: cases / people * per, se: Math.sqrt(spread) / people * per }; }
  let value = 0, variance = 0;
  for (const r of rows) { const w = r.standard / all; value += w * r.cases / r.people; variance += w * w * r.spread / (r.people * r.people); }
  return { value: value * per, se: Math.sqrt(variance) * per };
}
