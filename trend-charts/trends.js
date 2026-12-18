// Finds the years when a trend changed, and how fast the rate rose or fell in between.
// This is joinpoint regression: straight lines on the log scale that meet at the joinpoints.
// It follows the methods that the National Cancer Institute documents for its Joinpoint program.

// ---- distributions ----

// Regularized incomplete beta function, by Lentz's continued fraction
function beta(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - beta(1 - x, b, a);
  const tiny = 1e-300, fix = v => Math.abs(v) < tiny ? tiny : v;
  let c = 1, d = 1 / fix(1 - (a + b) * x / (a + 1)), h = d;
  for (let m = 1; m < 500; m++) {
    let e = m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / fix(1 + e * d); c = fix(1 + e / c); h *= d * c;
    e = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / fix(1 + e * d); c = fix(1 + e / c);
    const step = d * c; h *= step;
    if (Math.abs(step - 1) < 1e-16) break;
  }
  return Math.exp(a * Math.log(x) + b * Math.log1p(-x) - logBeta(a, b)) * h / a;
}
// log of the gamma function at whole and half numbers, the only ones a t distribution needs
const halves = [NaN, Math.log(Math.PI) / 2, 0];
function logGamma(a) { const k = Math.round(a * 2); for (let i = halves.length; i <= k; i++) halves[i] = halves[i - 2] + Math.log((i - 2) / 2); return halves[k]; }
const logBeta = (a, b) => logGamma(a) + logGamma(b) - logGamma(a + b);
// Chance of a t value, or a normal value, at least this far from zero in either direction
export const tTail = (t, df) => beta(df / (df + t * t), df / 2, .5);
export function zTail(z) {
  const x = Math.abs(z) / Math.SQRT2, front = Math.exp(-x * x) / Math.sqrt(Math.PI);
  if (x < 2) { let term = 2 * x, sum = term; for (let n = 1; term > 1e-17 * sum; n++) { term *= 2 * x * x / (2 * n + 1); sum += term; } return 1 - front * sum; }
  let f = x; for (let n = 80; n > 0; n--) f = x + n / 2 / f;
  return front / f;
}
function inverse(tail, p) {
  let lo = 0, hi = 2;
  while (tail(hi) > p) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > 1e-14 * hi; i++) { const mid = (lo + hi) / 2; if (tail(mid) > p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const known = new Map();
export const tLimit = (df, level = .95) => { const k = df + '/' + level; if (!known.has(k)) known.set(k, inverse(t => tTail(t, df), 1 - level)); return known.get(k); };
const Z95 = 1.959963984540054;

// ---- rules for where joinpoints can be ----

// The usual limit for a series of n points: one joinpoint from 7 points, two from 12, and so on up to seven
export const usualMost = n => Math.min(7, Math.max(0, Math.floor((n - 2) / 5)));
// The most that fit at all, with enough points before, between and after them
export const roomFor = (n, ends = 2, between = 2) => { let k = 0; while (2 * ends + k * between + k + 1 <= n) k++; return k; };

// ---- least squares ----

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
// Takes out of v whatever the directions in basis explain. Done twice to keep full precision.
function strip(v, basis) { const r = Float64Array.from(v); for (let pass = 0; pass < 2; pass++) for (const q of basis) { const c = dot(q, r); for (let i = 0; i < r.length; i++) r[i] -= c * q[i]; } return r; }
const unit = v => { const s = Math.sqrt(dot(v, v)); return v.map(x => x / s); };
function solve(columns, y) {
  const q = [], r = columns.map(() => []);
  columns.forEach((c, j) => { const v = strip(c, q), s = Math.sqrt(dot(v, v)); q.forEach((u, i) => { r[i][j] = dot(u, c); }); r[j][j] = s; q.push(v.map(x => x / s)); });
  const rest = strip(y, q), b = q.map(u => dot(u, y));
  for (let i = b.length - 1; i >= 0; i--) { for (let j = i + 1; j < b.length; j++) b[i] -= r[i][j] * b[j]; b[i] /= r[i][i]; }
  return { b, sse: dot(rest, rest), rest };
}
const hinge = (x, at) => x.map(v => Math.max(0, v - at));

// Gets a series ready. With standard errors, each point counts according to how sure its rate is.
export function prepare(years, rates, errors) {
  const x = Float64Array.from(years), mid = x.reduce((a, b) => a + b, 0) / x.length, n = x.length;
  const root = Float64Array.from(rates, (r, i) => errors ? r / errors[i] : 1), y = Float64Array.from(rates, Math.log);
  const weigh = v => Float64Array.from(v, (a, i) => a * root[i]), ones = weigh(x.map(() => 1)), line = weigh(x.map(v => v - mid)), z = weigh(y);
  const basis = [unit(ones)]; basis.push(unit(strip(line, basis)));
  return { n, x, y, z, mid, root, weigh, ones, line, basis };
}

// Tries every allowed set of joinpoints and keeps the best one of each size.
// Adding a joinpoint to a set takes only a few sums, because the sums for the rest of the set are kept.
function grid(s, most, ends, between) {
  const first = ends, last = s.n - 1 - ends, m = Math.max(0, last - first + 1);
  const h = Array.from({ length: m }, (_, i) => strip(s.weigh(hinge(s.x, s.x[first + i])), s.basis));
  const cross = h.map(a => Float64Array.from(h, b => dot(a, b)));
  return { first, m, h, cross, step: between + 1, most: Math.min(most, roomFor(s.n, ends, between)) };
}
export function search(s, most, ends = 2, between = 2) {
  const g = grid(s, most, ends, between), { m, cross, step } = g, rest = strip(s.z, s.basis), total = dot(rest, rest);
  const t = h => dot(h, rest), t0 = Float64Array.from(g.h, t), best = Array(g.most + 1).fill(-1), at = Array(g.most + 1).fill(null), rows = Array.from({ length: g.most }, () => new Float64Array(m)), u = [], path = [];
  best[0] = 0; at[0] = [];
  (function add(d, from, gain) {
    for (let i = from; i < m; i++) {
      let left = cross[i][i], v = t0[i];
      for (let l = 0; l < d; l++) { const r = rows[l][i]; left -= r * r; v -= r * u[l]; }
      if (!(left > 1e-12 * cross[i][i])) continue;
      const scale = Math.sqrt(left), now = gain + v * v / left; path[d] = i;
      if (now > best[d + 1]) { best[d + 1] = now; at[d + 1] = path.slice(0, d + 1); }
      if (d + 1 < g.most && i + step < m) {
        const row = rows[d];
        for (let j = i + step; j < m; j++) { let c = cross[i][j]; for (let l = 0; l < d; l++) c -= rows[l][i] * rows[l][j]; row[j] = c / scale; }
        u[d] = v / scale; add(d + 1, i + step, now);
      }
    }
  })(0, 0, 0);
  return at.map((set, k) => {
    if (!set) return null;
    const joins = set.map(i => i + g.first), f = solve([s.ones, s.line, ...joins.map(i => s.weigh(hinge(s.x, s.x[i])))], s.z);
    return { k, joins, b: f.b, sse: k ? f.sse : total, rest: f.rest };
  }).filter(Boolean);
}

// ---- how many joinpoints ----

// How much of what is left in two neighboring segments a bend between them explains, from 0 to 1
function bend(s, joins) {
  const edges = [-1, ...joins, s.n - 1];
  return Math.max(...joins.map((j, i) => {
    const take = v => v.slice(edges[i] + 1, edges[i + 2] + 1), a = unit(take(s.ones)), basis = [a, unit(strip(take(s.line), [a]))];
    const y = strip(take(s.z), basis), z = strip(take(s.weigh(hinge(s.x, s.x[j]))), basis);
    return dot(y, z) ** 2 / (dot(y, y) * dot(z, z));
  }));
}
// BIC, the stricter BIC3, and the weighted BIC that sits between them. The lowest score wins.
export function score(s, fits) {
  const cost = Math.log(s.n) / s.n;
  return fits.map(f => {
    const base = Math.log(f.sse / s.n), weight = f.k ? bend(s, f.joins) : 0;
    return { ...f, weight, bic: base + (2 * f.k + 2) * cost, bic3: base + (3 * f.k + 2) * cost, wbic: base + ((2 + weight) * f.k + 2) * cost };
  });
}

// The same random numbers on every computer and in the Python version
export const dice = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// Is the bigger model better than shuffled residuals would make it look? Runs in small steps so that a page stays awake.
export async function shuffleTest(s, small, big, { ends = 2, between = 2, draws = 4499, seed = 7160, level = 0, pause } = {}) {
  const g = grid(s, big.k, ends, between), { m, cross, step } = g, want = small.sse / big.sse * (1 - 1e-12);
  const fit = Float64Array.from(s.z, (v, i) => v - small.rest[i]), roll = dice(seed), order = Array(s.n);
  let sets = 0; (function count(d, from) { if (d === big.k) { sets++; return; } for (let i = from; i < m; i++) count(d + 1, i + step); })(0, 0);
  const block = Math.max(8, Math.min(draws, 1024, Math.round(4e7 / (sets || 1))));
  // Room for the sums at every depth, made once because making it again and again takes most of the time
  const space = Array.from({ length: big.k }, () => ({ t: Array.from({ length: m }, () => new Float64Array(block)), gain: new Float64Array(block), u: new Float64Array(block) })), rows = Array.from({ length: big.k }, () => new Float64Array(m));
  const few = new Float64Array(block), many = new Float64Array(block), total = new Float64Array(block);
  let over = 0, done = 0;
  while (done < draws) {
    const p = Math.min(block, draws - done), { t: t0, gain: none } = space[0];
    few.fill(0); many.fill(0); none.fill(0);
    for (let c = 0; c < p; c++) {
      for (let i = 0; i < s.n; i++) order[i] = i;
      for (let i = s.n - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const y = strip(fit.map((v, i) => v + small.rest[order[i]]), s.basis);
      total[c] = dot(y, y); for (let i = 0; i < m; i++) t0[i][c] = dot(g.h[i], y);
    }
    const best = (into, gain, t, u, r, size) => { for (let q = 0; q < p; q++) { const v = t[q] - r * u[q], now = gain[q] + v * v / size; if (now > into[q]) into[q] = now; } };
    (function add(d, from) {
      const { t, gain, u } = space[d], last = d + 1 === big.k, next = space[d + 1];
      for (let i = from; i < m; i++) {
        let left = cross[i][i]; for (let l = 0; l < d; l++) left -= rows[l][i] ** 2;
        if (!(left > 1e-12 * cross[i][i])) continue;
        if (last) { best(many, gain, t[i], u, 0, left); continue; }
        const scale = Math.sqrt(left), row = rows[d], ti = t[i], sum = next.gain;
        for (let c = 0; c < p; c++) { u[c] = ti[c] / scale; sum[c] = gain[c] + u[c] * u[c]; }
        if (d + 1 === small.k) for (let c = 0; c < p; c++) if (sum[c] > few[c]) few[c] = sum[c];
        for (let j = i + step; j < m; j++) {
          let c = cross[i][j]; for (let l = 0; l < d; l++) c -= rows[l][i] * rows[l][j];
          const r = row[j] = c / scale;
          // The last joinpoint needs no sums of its own, only the best answer
          if (d + 2 === big.k) { let size = cross[j][j]; for (let l = 0; l <= d; l++) size -= rows[l][j] ** 2; if (size > 1e-12 * cross[j][j]) best(many, sum, t[j], u, r, size); continue; }
          const was = t[j], to = next.t[j]; for (let q = 0; q < p; q++) to[q] = was[q] - r * u[q];
        }
        if (d + 2 < big.k && i + step < m) add(d + 1, i + step);
      }
    })(0, 0);
    for (let c = 0; c < p; c++) {
      done++; if (total[c] - few[c] >= want * (total[c] - many[c])) over++;
      if (level && 1 + over >= level * (draws + 1)) return { p: (1 + over) / (done + 1), draws: done }; // it can no longer be significant
    }
    if (pause) await pause(done / draws);
  }
  return { p: (1 + over) / (draws + 1), draws };
}
// Starts with none against the most allowed. Each test rules out the smallest or the largest number left.
export async function chooseByShuffling(s, fits, options = {}) {
  const most = fits.at(-1).k, alpha = options.alpha ?? .05, tests = [];
  let a = 0, b = most;
  while (a < b) {
    const level = alpha / (most - a), t = await shuffleTest(s, fits[a], fits[b], { ...options, seed: (options.seed ?? 7160) + tests.length, level });
    tests.push({ few: a, many: b, level, ...t });
    if (t.p < level) a++; else b--;
  }
  return { k: a, tests };
}

// ---- what a model says ----

// Change per year in each segment, with its interval. As in Joinpoint, the standard errors come from separate
// lines for each segment, without the points that sit on the joinpoints.
export function describe(s, fit) {
  const edges = [-1, ...fit.joins, s.n], slopes = [], spread = [];
  let sse = 0, df = 0, slope = 0;
  for (let i = 0; i <= fit.k; i++) {
    slope += fit.b[i + 1]; slopes.push(slope);
    const take = v => v.slice(edges[i] + 1, edges[i + 1]), o = take(s.ones), l = take(s.line), y = take(s.z), a = unit(o);
    const r = y.length > 1 ? strip(l, [a]) : new Float64Array(1), size = dot(r, r);
    sse += dot(strip(y, y.length > 1 ? [a, unit(r)] : [a]), y); df += y.length - Math.min(2, y.length); spread.push(size);
  }
  const square = sse / df, limit = tLimit(df), turn = [0, ...fit.joins, s.n - 1], pct = v => 100 * Math.expm1(v);
  const segments = slopes.map((b, i) => {
    const se = Math.sqrt(square / spread[i]);
    return { from: s.x[turn[i]], to: s.x[turn[i + 1]], slope: b, se, apc: pct(b), low: pct(b - limit * se), high: pct(b + limit * se), p: tTail(b / se, df) };
  });
  // The height of each segment, so that rate = exp(start + slope * (year - from))
  let height = fit.b[0] + fit.b[1] * (s.x[0] - s.mid);
  for (const g of segments) { g.start = height; height += g.slope * (g.to - g.from); }
  return { segments, df };
}
// Average change per year over any stretch of years
export function average(segments, df, from = segments[0].from, to = segments.at(-1).to) {
  const parts = segments.map(g => [g, Math.min(to, g.to) - Math.max(from, g.from)]).filter(([, w]) => w > 1e-9);
  if (!parts.length) return null;
  if (parts.length === 1) { const [g] = parts[0]; return { from, to, aapc: g.apc, low: g.low, high: g.high, p: g.p }; }
  const b = parts.reduce((t, [g, w]) => t + g.slope * w, 0) / (to - from), se = Math.sqrt(parts.reduce((t, [g, w]) => t + (g.se * w) ** 2, 0)) / (to - from), pct = v => 100 * Math.expm1(v);
  return { from, to, aapc: pct(b), low: pct(b - Z95 * se), high: pct(b + Z95 * se), p: zTail(b / se) };
}
export function rateAt(segments, year) { const g = segments.find(g => year <= g.to) || segments.at(-1); return Math.exp(g.start + g.slope * (year - g.from)); }

// Everything for one group. "choose" is wbic, bic, bic3, shuffle or a number of joinpoints.
export async function trend({ years, rates, errors }, { choose = 'wbic', most, ends = 2, between = 2, ...options } = {}) {
  const s = prepare(years, rates, errors), room = roomFor(s.n, ends, between);
  const limit = typeof choose === 'number' ? Math.min(choose, room) : Math.min(most ?? usualMost(s.n), room);
  const fits = score(s, search(s, limit, ends, between));
  let k, tests;
  if (typeof choose === 'number') k = limit;
  else if (choose === 'shuffle') ({ k, tests } = await chooseByShuffling(s, fits, { ends, between, ...options }));
  else k = fits.reduce((a, b) => b[choose] < a[choose] - 1e-12 ? b : a).k;
  const fit = fits.find(f => f.k === k), { segments, df } = describe(s, fit);
  return { k, most: limit, fits, tests, segments, df, overall: average(segments, df) };
}
