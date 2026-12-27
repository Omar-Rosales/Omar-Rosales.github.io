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
