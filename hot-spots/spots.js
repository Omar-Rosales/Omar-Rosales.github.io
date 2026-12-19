// Finds hot and cold spots in space and time. Nothing here needs the page or the network, and hot_spots.py does the same in Python.
// 1. Gi* of Getis and Ord for every place and year: is the sum of a place and its neighbors, now and in the year before, higher than chance?
// 2. A correction for doing that test many times (false discovery rate)
// 3. The Mann-Kendall test: do the Gi* of a place rise or fall over the years?
// 4. The 17 patterns of the Emerging Hot Spot Analysis in ArcGIS Pro, by its published rules

export const PATTERNS = {
  new: 'New', consecutive: 'Consecutive', intensifying: 'Intensifying', persistent: 'Persistent', diminishing: 'Diminishing', sporadic: 'Sporadic', oscillating: 'Oscillating', historical: 'Historical',
};
// Two-sided p of a z score, with the error function of W. J. Cody to about 15 digits for what matters here
export function pOf(z) {
  const x = Math.abs(z) / Math.SQRT2; if (x < .5) { let sum = x, term = x; for (let k = 1; k < 60; k++) { term *= -x * x / k; const add = term / (2 * k + 1); sum += add; if (Math.abs(add) < 1e-18) break; } return 1 - 2 / Math.sqrt(Math.PI) * sum; }
  if (x > 26) return 0; // The continued fraction of the complementary error function, from the end
  let f = 0; for (let k = 160; k > 0; k--) f = k / 2 / (x + f); return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
}
// The largest p that still counts when `tests` of them are done and at most a share alpha of the finds may be false (Benjamini and Hochberg)
export function cutOff(list, alpha) { const p = list.filter(v => !Number.isNaN(v)).sort((a, b) => a - b), n = p.length; for (let k = n; k > 0; k--) if (p[k - 1] <= alpha * k / n) return p[k - 1]; return -1; }

// values: n places x T years, NaN where missing. near: for each place the places around it, without itself
// lag: how many years before count as neighbors. all: compare with all years together, or only with the years of the neighborhood
export function gi(values, n, T, near, { lag = 1, all = true } = {}) {
  const z = new Float64Array(n * T).fill(NaN), part = (from, to) => { let N = 0, sum = 0, square = 0; for (let i = 0; i < n; i++) for (let t = from; t <= to; t++) { const v = values[i * T + t]; if (!Number.isNaN(v)) { N++; sum += v; square += v * v; } } const mean = sum / N; return { N, mean, s: Math.sqrt(Math.max(0, square / N - mean * mean)) }; };
  const whole = all ? part(0, T - 1) : null;
  for (let t = 0; t < T; t++) {
    const from = Math.max(0, t - lag), { N, mean, s } = whole ?? part(from, t); if (!(s > 0)) continue;
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(values[i * T + t])) continue; let w = 0, sum = 0; const add = j => { for (let u = from; u <= t; u++) { const v = values[j * T + u]; if (!Number.isNaN(v)) { w++; sum += v; } } };
      add(i); for (const j of near[i]) add(j); const spread = s * Math.sqrt((N * w - w * w) / (N - 1)); if (spread > 0) z[i * T + t] = (sum - mean * w) / spread;
    }
  }
  return z;
}

// The Mann-Kendall test with the correction for ties and for continuity
export function trend(list) {
  const x = list.filter(v => !Number.isNaN(v)), n = x.length; if (n < 4) return { z: NaN, p: NaN, tau: NaN }; let S = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) S += Math.sign(x[j] - x[i]);
  const ties = new Map(); for (const v of x) ties.set(v, (ties.get(v) || 0) + 1); let variance = n * (n - 1) * (2 * n + 5); for (const t of ties.values()) variance -= t * (t - 1) * (2 * t + 5); variance /= 18;
  const z = S === 0 || variance === 0 ? 0 : (S - Math.sign(S)) / Math.sqrt(variance); return { z, p: pOf(z), tau: S / (n * (n - 1) / 2) };
}

// spots: one number for each year that was tested, 1 for hot, -1 for cold and 0 for neither. Gives { kind: 'hot' or 'cold', pattern } or null
export function pattern(spots, { z, p }, alpha) {
  const n = spots.length, last = spots[n - 1]; if (!n) return null;
  for (const side of [1, -1]) {
    const on = spots.map(s => s === side), many = on.filter(Boolean).length, kind = side === 1 ? 'hot' : 'cold', out = pattern => ({ kind, pattern }); if (!many) continue;
    if (many / n >= .9) { if (last !== side) return out('historical'); return out(p <= alpha ? (z * side > 0 ? 'intensifying' : 'diminishing') : 'persistent'); }
    if (last !== side) continue; let run = 0; while (run < n && on[n - 1 - run]) run++;
    if (run === many) { if (many === 1 && !spots.includes(-side)) return out('new'); if (many > 1 && !spots.includes(-side)) return out('consecutive'); }
    return out(spots.includes(-side) ? 'oscillating' : 'sporadic');
  }
  return null;
}

export function findSpots({ values, n, T, near, lag = 1, all = true, alpha = .05, correct = true }) {
  const z = gi(values, n, T, near, { lag, all }), p = Float64Array.from(z, v => Number.isNaN(v) ? NaN : pOf(v)), cut = correct ? cutOff(Array.from(p), alpha) : alpha, spot = Int8Array.from(z, (v, i) => Number.isNaN(v) ? 9 : p[i] <= cut ? Math.sign(v) : 0), places = [];
  for (let i = 0; i < n; i++) {
    const at = Array.from({ length: T }, (_, t) => i * T + t).filter(k => spot[k] !== 9), spots = at.map(k => spot[k]), t = trend(at.map(k => z[k]));
    places.push({ tested: at.length, last: at.at(-1) === i * T + T - 1, hot: spots.filter(s => s === 1).length, cold: spots.filter(s => s === -1).length, trend: t, ...(at.at(-1) === i * T + T - 1 ? pattern(spots, t, alpha) : null) ?? { kind: null, pattern: null } });
  }
  return { z, p, cut, spot, places };
}

// Rates of small places jump around by chance. This pulls each one towards the rate of all places in that year, the more the fewer people it has.
// The global empirical Bayes smoother of Marshall (1991)
export function smooth(counts, people, n, T) {
  const out = new Float64Array(n * T).fill(NaN);
  for (let t = 0; t < T; t++) {
    const use = []; let O = 0, N = 0; for (let i = 0; i < n; i++) { const c = counts[i * T + t], m = people[i * T + t]; if (m > 0 && !Number.isNaN(c)) { use.push(i); O += c; N += m; } } if (!use.length) continue;
    const mean = O / N, spread = use.reduce((a, i) => { const m = people[i * T + t]; return a + m * (counts[i * T + t] / m - mean) ** 2; }, 0) / N, A = Math.max(0, spread - mean / (N / use.length));
    for (const i of use) { const m = people[i * T + t], r = counts[i * T + t] / m, c = A + mean / m > 0 ? A / (A + mean / m) : 0; out[i * T + t] = mean + c * (r - mean); }
  }
  return out;
}
