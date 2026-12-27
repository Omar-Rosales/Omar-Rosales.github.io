// Clusters age groups whose trends run side by side, as the Multi-Group Clustering of NCI's Joinpoint program does: age groups
// with few cases are put together first, neighbors with the same trend form a cluster, and each cluster gets an age-adjusted
// rate of its own. page.js shows what this finds. The math of the clustering is in trends.js.
import { cluster, prepare } from './trends.js';
import { ageSpan, compress, pooled } from './counts.js';

// SEER*Stat numbers its 19 age groups from 0 to 18 where a table has no names for them. A table whose age groups are exactly
// those numbers is taken as SEER's, so that the clusters can be named by their ages.
export const SEER_AGES = ['0', '1-4', ...Array.from({ length: 16 }, (_, i) => `${5 * i + 5}-${5 * i + 9}`), '85+'];
export const seerCoded = ages => ages.length === 19 && ages.every((a, i) => String(a) === String(i));

// One group of people, such as men: ages holds the names of its age groups in order, years its points in time, count[a][t] and
// people[a][t] the cases and the population of age group a in year t, standard[a] the standard population of each age group,
// and delay[a][t] the delay factors if there are any. The options:
// per       rates are per this many people
// least     age groups are put together until every count is above this number, from the youngest on, or backward from the oldest
// out       years that stay out of the fits
// weighted  false gives every year the same weight. Otherwise the standard errors of the rates are the weights
// scale, choose, most, fewest, ends, between, clusters, worth and the settings of the permutation test are those of cluster()
// to       the word between two names of age groups that have no numbers
// The answer has the age groups after putting together (before), what cluster() found (found), the clusters with their rates for
// every year (clusters), or a problem: "few" when all age groups together have too few cases, "people" when an age group has no population.
export async function clusterAges({ ages, years, count, people, standard, delay }, { per = 100000, least = 0, backward = false, out = [], weighted = true, scale = 'log', to = 'to', ...options } = {}) {
  const left = new Set(out), used = years.map((y, t) => t).filter(t => !left.has(years[t]));
  const made = compress(count.map(row => used.map(t => row[t])), least, backward); if (made.problem) return { problem: made.problem };
  // What each new age group has in a year: the cases, their spread, the people and the standard population
  const span = ([first, last]) => Array.from({ length: last - first + 1 }, (_, i) => first + i), factor = (a, t) => delay ? delay[a][t] : 1;
  const parts = made.parts.map(part => ({ part, name: ageSpan(ages[part[0]], ages[part[1]], to), standard: standard ? span(part).reduce((sum, a) => sum + standard[a], 0) : undefined,
    rows: years.map((_, t) => ({ count: span(part).reduce((s, a) => s + count[a][t], 0), cases: span(part).reduce((s, a) => s + count[a][t] * factor(a, t), 0), spread: span(part).reduce((s, a) => s + count[a][t] * factor(a, t) ** 2, 0), people: span(part).reduce((s, a) => s + people[a][t], 0) })) }));
  if (parts.some(p => used.some(t => !(p.rows[t].people > 0)))) return { problem: 'people' };
  const before = parts.map(p => { const counts = used.map(t => p.rows[t].count); return { name: p.name, first: p.part[0], last: p.part[1], least: Math.min(...counts), mean: counts.reduce((a, b) => a + b, 0) / counts.length, most: Math.max(...counts) }; });
  const list = parts.map(p => { const rates = used.map(t => pooled([p.rows[t]], per)); return prepare(used.map(t => years[t]), rates.map(r => r.value), weighted ? rates.map(r => r.se) : null, { scale }); });
  const found = await cluster(list, options), final = found.rows[found.final - 1]; before.forEach((b, i) => { b.scatter = found.scatter[i]; });
  // Each cluster gets one rate for every year, age-adjusted over the age groups that it holds
  const clusters = final.parts.map(([i, j], c) => ({ name: ageSpan(ages[parts[i].part[0]], ages[parts[j].part[1]], to), first: i, last: j, joinpoints: final.joinpoints[c],
    points: years.map((year, t) => { const r = pooled(parts.slice(i, j + 1).map(p => ({ ...p.rows[t], standard: p.standard })), per); return { year, rate: r.value, se: r.se }; }) }));
  const names = row => row.parts.map(([i, j]) => ageSpan(ages[parts[i].part[0]], ages[parts[j].part[1]], to));
  return { before, found, clusters, names };
}
