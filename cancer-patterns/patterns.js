// Space-time patterns in the cancer rates that CDC publishes by county. Nothing here needs the page or the network,
// and cancer_patterns.py does the same in Python.
// 1. Gi* of Getis and Ord for every county in every five-year period, against all counties of the same period
// 2. A correction for doing that test many times (false discovery rate)
// 3. A test of change between the first and the last period, which share no year, from the confidence limits that CDC publishes.
//    It takes the place of the Mann-Kendall test, which is not valid for periods that overlap.
// 4. The patterns of the Emerging Hot Spot Analysis in ArcGIS Pro, by its published rules
import { cutOff, gi, pattern, pOf } from '../hot-spots/spots.js';

export const LEAST = 5;                 // a pattern needs a rate in the last period and in at least this many periods
export const HALF = .5;                 // hot spots are looked for when at least this share of the counties has a rate in the last period
export const ROUNDING = .1 ** 2 / 12;   // CDC prints one decimal, and rounding to it has this variance
export const LEVELS = [.01, .05, .1];

// The standard error of a published rate, from its 95% confidence limits
export const errorOf = (low, high) => Math.sqrt(((high - low) / 3.92) ** 2 + ROUNDING);
// The share of the counties with a rate in the last period
export function shown(rate, n, T) { let k = 0; for (let i = 0; i < n; i++) if (!Number.isNaN(rate[i * T + T - 1])) k++; return k / n; }

// Each county's own change from the first period to the last. z tests the ratio of the two rates on the log scale.
export function ownChange({ rate, low, high, n, T }, a = 0, b = T - 1) {
  const percent = new Float64Array(n).fill(NaN), z = new Float64Array(n).fill(NaN), p = new Float64Array(n).fill(NaN);
  const spread = k => low[k] > 0 ? (Math.log(high[k]) - Math.log(low[k])) / 3.92 : errorOf(low[k], high[k]) / rate[k];
  for (let i = 0; i < n; i++) {
    const A = i * T + a, B = i * T + b; if (Number.isNaN(rate[A]) || Number.isNaN(rate[B]) || !(rate[A] > 0) || !(rate[B] > 0)) continue;
    percent[i] = (rate[B] / rate[A] - 1) * 100; z[i] = (Math.log(rate[B]) - Math.log(rate[A])) / Math.hypot(spread(A), spread(B)); p[i] = pOf(z[i]);
  }
  return { percent, z, p };
}

// The change of a county and its neighbors together, measured against the country: the average of their rates, each divided by the
// rate of the whole country in the same period. us: the rate of the country in every period. near: the neighbors of each county, without itself.
export function changeAround({ rate, low, high, n, T, near, us }, a = 0, b = T - 1) {
  const before = new Float64Array(n).fill(NaN), after = new Float64Array(n).fill(NaN), z = new Float64Array(n).fill(NaN), p = new Float64Array(n).fill(NaN), size = new Int32Array(n);
  if (!(us[a] > 0) || !(us[b] > 0)) return { before, after, z, p, size };
  const both = i => !Number.isNaN(rate[i * T + a]) && !Number.isNaN(rate[i * T + b]);
  for (let i = 0; i < n; i++) {
    if (!both(i)) continue; let m = 0, first = 0, last = 0, variance = 0;
    const add = j => { const A = j * T + a, B = j * T + b; m++; first += rate[A] / us[a]; last += rate[B] / us[b]; variance += (errorOf(low[A], high[A]) / us[a]) ** 2 + (errorOf(low[B], high[B]) / us[b]) ** 2; };
    add(i); for (const j of near[i]) if (both(j)) add(j);
    before[i] = first / m; after[i] = last / m; size[i] = m; z[i] = (after[i] - before[i]) / (Math.sqrt(variance) / m); p[i] = pOf(z[i]);
  }
  return { before, after, z, p, size };
}

// rate, low, high: n counties x T periods, NaN where CDC gives no rate. near: the neighbors of each county. us: the country's rate in every period.
export function analyze({ rate, low, high, n, T, near, us, alpha = .05, correct = true, people = null }) {
  const z = gi(rate, n, T, near, { lag: 0, all: false }), p = Float64Array.from(z, v => Number.isNaN(v) ? NaN : pOf(v)), list = Array.from(p);
  const cut = correct ? cutOff(list, alpha) : alpha, cuts = LEVELS.map(a => correct ? cutOff(list, a) : a);
  const spot = Int8Array.from(z, (v, k) => Number.isNaN(v) ? 9 : p[k] <= cut ? Math.sign(v) : 0);
  // How sure a hot or cold spot is: 3 for 99%, 2 for 95%, 1 for 90%, with the sign of the spot
  const level = Int8Array.from(z, (v, k) => Number.isNaN(v) ? 9 : (p[k] <= cuts[0] ? 3 : p[k] <= cuts[1] ? 2 : p[k] <= cuts[2] ? 1 : 0) * Math.sign(v));
  const own = ownChange({ rate, low, high, n, T }), around = changeAround({ rate, low, high, n, T, near, us });
  own.cut = correct ? cutOff(Array.from(own.p), alpha) : alpha; own.sign = Int8Array.from(own.z, (v, i) => Number.isNaN(v) ? 9 : own.p[i] <= own.cut ? Math.sign(v) : 0);
  // The patterns. A spot that lasted is tested for a change against the country, and that test is corrected among the spots that lasted.
  const places = [], lasting = [];
  for (let i = 0; i < n; i++) {
    const at = []; for (let t = 0; t < T; t++) if (spot[i * T + t] !== 9) at.push(t);
    const place = { tested: at.length, hot: 0, cold: 0, kind: null, pattern: null, few: false }; places.push(place);
    for (const t of at) { if (spot[i * T + t] === 1) place.hot++; if (spot[i * T + t] === -1) place.cold++; }
    if (!at.length) continue; if (at.at(-1) !== T - 1 || at.length < LEAST) { place.few = true; continue; }
    place.spots = at.map(t => spot[i * T + t]); Object.assign(place, pattern(place.spots, { z: 0, p: 2 }, alpha));
    if (place.pattern === 'persistent' && !Number.isNaN(around.z[i])) lasting.push(i);
  }
  around.cut = correct ? cutOff(lasting.map(i => around.p[i]), alpha) : alpha; around.tested = lasting.length;
  for (const i of lasting) Object.assign(places[i], pattern(places[i].spots, { z: around.z[i], p: around.p[i] }, around.cut));
  const tally = { hot: {}, cold: {}, none: 0, few: 0, missing: 0, people: { hot: 0, cold: 0 } }, periods = [];
  places.forEach((q, i) => { if (q.kind) { tally[q.kind][q.pattern] = (tally[q.kind][q.pattern] || 0) + 1; if (people) tally.people[q.kind] += people[i]; } else if (q.few) tally.few++; else if (!q.tested) tally.missing++; else tally.none++; });
  for (let t = 0; t < T; t++) { const q = { tested: 0, hot: 0, cold: 0 }; for (let i = 0; i < n; i++) { const s = spot[i * T + t]; if (s !== 9) { q.tested++; if (s === 1) q.hot++; if (s === -1) q.cold++; } } periods.push(q); }
  return { z, p, cut, cuts, spot, level, own, around, places, tally, periods };
}
