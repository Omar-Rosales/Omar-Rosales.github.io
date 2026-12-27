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
export function logGamma(a) { const k = Math.round(a * 2); for (let i = halves.length; i <= k; i++) halves[i] = halves[i - 2] + Math.log((i - 2) / 2); return halves[k]; }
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
// Chance of an F value at least this large, and the value that only a share of 1 - level goes over
export const fTail = (f, a, b) => f <= 0 ? 1 : beta(b / (b + a * f), b / 2, a / 2);
export const fLimit = (a, b, level = .95) => inverse(f => fTail(f, a, b), 1 - level);
const known = new Map();
export const tLimit = (df, level = .95) => { const k = df + '/' + level; if (!known.has(k)) known.set(k, inverse(t => tTail(t, df), 1 - level)); return known.get(k); };
const Z95 = 1.959963984540054, zLimit = level => level === .95 ? Z95 : inverse(zTail, 1 - level);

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

// Gets a series ready. With standard errors, each point counts according to how sure its rate is. The options:
// scale   "log" for a percent change per year, "linear" for a change in the rate itself
// phi     how much of one year's chance error is still there a year later, from 0 to 1
// jump    the first year that was counted in a new way. The size of the jump is estimated
// ratio   how many the new way counts for each one that the old way did, when it is known, and spread, its standard error
// finer   how many places between two years a joinpoint can have. With 0 it is always on a year
// spacing how far apart two neighboring points in time are. 1 for years, and 1 / 12 for months that are counted in years.
//         phi is the share that is still there one such step later
export function prepare(years, rates, errors, { scale = 'log', phi = 0, jump, ratio, spread = 0, finer = 0, spacing = 1 } = {}) {
  const x = Float64Array.from(years), mid = x.reduce((a, b) => a + b, 0) / x.length, n = x.length, linear = scale === 'linear';
  const old = i => ratio !== undefined && x[i] < jump, rate = i => old(i) ? rates[i] * ratio : rates[i];
  const error = i => old(i) ? Math.hypot(errors[i] * ratio, rates[i] * spread) : errors[i];
  const root = Float64Array.from(rates, (r, i) => !errors ? 1 : linear ? 1 / error(i) : rate(i) / error(i)), y = Float64Array.from(rates, (r, i) => linear ? rate(i) : Math.log(rate(i)));
  // Errors that carry over from year to year are taken apart first, so that everything below can treat them as independent
  const keep = Float64Array.from(x, (v, i) => i && phi ? phi ** ((v - x[i - 1]) / spacing) : 0);
  const weigh = v => { const w = Float64Array.from(v, (a, i) => a * root[i]); if (phi) for (let i = n - 1; i > 0; i--) w[i] = (w[i] - keep[i] * w[i - 1]) / Math.sqrt(1 - keep[i] ** 2); return w; };
  const ones = weigh(x.map(() => 1)), line = weigh(x.map(v => v - mid)), z = weigh(y), fixed = [ones, line];
  if (jump !== undefined && ratio === undefined) fixed.push(weigh(x.map(v => v >= jump ? 1 : 0)));
  const basis = []; for (const c of fixed) basis.push(unit(strip(c, basis)));
  // Rates that lie exactly on a line leave only rounding errors. Whatever is smaller than this counts as nothing left.
  const floor = 1e-20 * root.reduce((t, v, i) => t + (v * (linear ? rate(i) : 1)) ** 2, 0);
  // A place between two years has a number between theirs, such as 5.5
  const at = j => { const i = Math.floor(j); return j === i ? x[i] : x[i] + (j - i) * (x[i + 1] - x[i]); };
  return { n, x, y, z, mid, root, weigh, ones, line, fixed, basis, at, finer, linear, phi, jump, ratio, floor, hinge: j => weigh(hinge(x, at(j))), parameters: fixed.length };
}
// The years strictly before and after a place
const before = j => Math.ceil(j), after = j => Math.floor(j) + 1;

// Two sets can explain exactly as much, such as a bend right before or right after a jump. Then the earlier one counts,
// so a set has to be better than the best one so far by more than rounding errors.
const TIE = 1e-10;

// Tries every allowed set of joinpoints and keeps the best one of each size.
// Adding a joinpoint to a set takes only a few sums, because the sums for the rest of the set are kept.
function grid(s, most, ends, between) {
  const spots = []; for (let i = 0; i < s.n - 1; i++) for (let f = 0; f <= s.finer; f++) { const j = i + f / (s.finer + 1); if (before(j) >= ends && s.n - after(j) >= ends) spots.push(j); }
  const m = spots.length, h = spots.map(j => strip(s.hinge(j), s.basis)), cross = h.map(a => Float64Array.from(h, b => dot(a, b)));
  // The first place after each one that leaves enough years in between
  const next = spots.map(j => { let k = 0; while (k < m && before(spots[k]) - after(j) < between) k++; return k; });
  return { spots, m, h, cross, next, most: Math.min(most, roomFor(s.n, ends, between)) };
}
// How many sets of each size there are. A long series, such as ten years of months, or places between years can give billions,
// so that fewer joinpoints have to do.
const LIMIT = 3e7;
function affordable(g) {
  let ways = new Array(g.m).fill(1), k = 0;
  for (; k < g.most; k++) { if (k) { const sum = new Array(g.m + 1).fill(0); for (let i = g.m - 1; i >= 0; i--) sum[i] = sum[i + 1] + ways[i]; ways = g.next.map(j => sum[j]); } if (ways.reduce((a, b) => a + b, 0) > LIMIT) break; }
  return k;
}
export function search(s, most, ends = 2, between = 2) {
  const g = grid(s, most, ends, between); g.most = affordable(g); const { m, cross, next, spots } = g, rest = strip(s.z, s.basis), total = dot(rest, rest);
  const t = h => dot(h, rest), t0 = Float64Array.from(g.h, t), best = Array(g.most + 1).fill(-1), at = Array(g.most + 1).fill(null), rows = Array.from({ length: g.most }, () => new Float64Array(m)), u = [], path = [];
  best[0] = 0; at[0] = [];
  if (g.most) (function add(d, from, gain) {
    for (let i = from; i < m; i++) {
      let left = cross[i][i], v = t0[i];
      for (let l = 0; l < d; l++) { const r = rows[l][i]; left -= r * r; v -= r * u[l]; }
      if (!(left > 1e-12 * cross[i][i])) continue;
      const scale = Math.sqrt(left), now = gain + v * v / left; path[d] = i;
      if (now > best[d + 1] + TIE * total || !at[d + 1]) { best[d + 1] = now; at[d + 1] = path.slice(0, d + 1); }
      if (d + 1 < g.most && next[i] < m) {
        const row = rows[d];
        for (let j = next[i]; j < m; j++) { let c = cross[i][j]; for (let l = 0; l < d; l++) c -= rows[l][i] * rows[l][j]; row[j] = c / scale; }
        u[d] = v / scale; add(d + 1, next[i], now);
      }
    }
  })(0, 0, 0);
  const fits = at.map((set, k) => set && fitAt(s, set.map(i => spots[i]), k ? undefined : total)).filter(Boolean), enough = fits.findIndex(f => f.sse <= s.floor);
  return enough < 0 ? fits : fits.slice(0, enough + 1);      // nothing is left for more joinpoints to explain
}
// The model with joinpoints at these places. b is the level, the first slope, the change of the slope at each joinpoint, and the jump
export function fitAt(s, joins, total) {
  const k = joins.length, f = solve([s.ones, s.line, ...joins.map(j => s.hinge(j)), ...s.fixed.slice(2)], s.z);
  return { k, joins, b: f.b.slice(0, k + 2), jump: f.b[k + 2], sse: Math.max(s.floor, total ?? f.sse), rest: f.rest };
}

// ---- how many joinpoints ----

// How much of what is left in two neighboring segments a bend between them explains, from 0 to 1
function bend(s, joins) {
  const edges = [-1, ...joins, s.n - 1];
  return Math.max(...joins.map((j, i) => {
    const { basis, take } = near(s, edges, i), y = strip(take(s.z), basis), z = strip(take(s.hinge(j)), basis), size = dot(y, y) * dot(z, z);
    return size > 0 ? dot(y, z) ** 2 / size : 0;
  }));
}
// The two segments around a joinpoint on their own, and what a straight line through both explains
function near(s, edges, i) {
  const from = after(edges[i]), to = after(edges[i + 2]), take = s.half ? v => { const w = new Float64Array(2 * (to - from)); w.set(v.slice(from, to)); w.set(v.slice(s.half + from, s.half + to), to - from); return w; } : v => v.slice(from, to), basis = []; for (const c of s.fixed) { const v = strip(take(c), basis); if (dot(v, v) > 1e-12 * dot(take(c), take(c))) basis.push(unit(v)); }
  return { take, basis };
}
// How plainly the weakest joinpoint of a model shows, measured against the scatter around the largest model
function plainness(s, fit, scatter) {
  const edges = [-1, ...fit.joins, s.n - 1];
  return fit.k ? Math.min(...fit.joins.map((j, i) => { const { basis, take } = near(s, edges, i), z = strip(take(s.hinge(j)), basis); return fit.b[i + 2] ** 2 * dot(z, z) / scatter; })) : 0;
}
// BIC, the stricter BIC3, the weighted BIC that sits between them, and the modified BIC. The lowest score wins.
export function score(s, fits) {
  const n = s.z.length, cost = Math.log(n) / n, p = s.parameters;
  return fits.map(f => {
    const base = Math.log(f.sse / n), weight = f.k ? bend(s, f.joins) : 0, bic = base + (2 * f.k + p) * cost, basis = []; let size = 0;
    for (const c of [...s.fixed, ...f.joins.map(j => s.hinge(j))]) { const v = strip(c, basis); size += Math.log(dot(v, v)); basis.push(unit(v)); }
    const mbic = n - f.k - 3 > 0 ? bic + size / n - 2 / n * logGamma((n - f.k - 3) / 2) - (f.k + 3) / n * Math.log(f.sse) : Infinity;
    return { ...f, weight, bic, bic3: base + (3 * f.k + p) * cost, wbic: base + ((2 + weight) * f.k + p) * cost, mbic };
  });
}
const least = (fits, by) => fits.reduce((a, b) => b[by] < a[by] - 1e-12 ? b : a);
// BIC finds small changes and BIC3 avoids false ones. Where they disagree, the data decide which of the two to trust.
export function chooseByData(s, fits) {
  const a = least(fits, 'bic'), b = least(fits, 'bic3'); if (a.k === b.k) return a.k;
  const largest = fits.at(-1), scatter = largest.sse / (s.z.length - s.parameters - 2 * largest.k), one = plainness(s, a, scatter), two = plainness(s, b, scatter);
  return Math.max(one, two) <= 10 || Math.abs(one - two) > 200 ? a.k : b.k;
}

// The same random numbers on every computer and in the Python version
export const dice = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---- stopping a permutation test early ----

// The B-value rule of Fay, Kim and Hachey (2007) and Kim (2010). After n draws, w of them at least as extreme as the data, the
// B-value is (w - n level) / sqrt(draws level (1 - level)). The test stops once it leaves -c..c, or once the draws that are left
// can no longer change the answer. Its p is the valid one of those papers: the chance, with every true p equally likely, that
// a test stops at a point whose share w / n is at most the share at which this one stopped.
const B_LIMIT = 2.5758293035489004, designs = new Map();
export function bvalue(draws, level, c = B_LIMIT) {
  const key = [draws, level, c].join(); if (designs.has(key)) return designs.get(key);
  const wide = c * Math.sqrt(draws * level * (1 - level)), edge = level * (draws + 1);
  // 1 once the test stops as not significant, -1 once it stops as significant, and 0 while it goes on
  const verdict = (w, n) => 1 + w >= edge || w - n * level >= wide ? 1 : 1 + w + draws - n < edge || w - n * level <= -wide ? -1 : 0;
  // The counts from, from + 1 and so on that are still open after n draws, with the chance of each
  let from = 0, chance = [1]; const stops = [];
  for (let n = 1; n <= draws && chance.length; n++) {
    const next = new Array(chance.length + 1).fill(0);
    for (let i = 0; i < chance.length; i++) { const w = from + i; next[i] += chance[i] * (n - w) / (n + 1); next[i + 1] += chance[i] * (w + 1) / (n + 1); }
    let a = 0, b = next.length;
    while (a < b && verdict(from + a, n)) { stops.push([from + a, n, next[a]]); a++; }
    while (b > a && verdict(from + b - 1, n)) { b--; stops.push([from + b, n, next[b]]); }
    from += a; chance = next.slice(a, b);
  }
  stops.sort((x, y) => x[0] * y[1] - y[0] * x[1]);
  const p = new Map(); let sum = 0;
  for (let i = 0; i < stops.length;) { let j = i; while (j < stops.length && stops[j][0] * stops[i][1] === stops[i][0] * stops[j][1]) sum += stops[j++][2]; for (; i < j; i++) p.set(stops[i][0] + ',' + stops[i][1], Math.min(1, sum)); }
  const design = { verdict, p: (w, n) => p.get(w + ',' + n), points: stops.length };
  designs.set(key, design); return design;
}

// Is the bigger model better than shuffled residuals would make it look? Runs in small steps so that a page stays awake.
// With a level above 0 it stops once the test can no longer be significant, and with the rule bvalue it stops by the B-value
// rule above. Without either, every draw is used, so that each p rests on all of them.
export async function shuffleTest(s, small, big, { ends = 2, between = 2, draws = 4499, seed = 7160, level = 0, rule, pause } = {}) {
  const g = grid(s, big.k, ends, between), { m, cross, next } = g, want = small.sse / big.sse * (1 - 1e-12), design = rule === 'bvalue' && level ? bvalue(draws, level) : null;
  const fit = Float64Array.from(s.z, (v, i) => v - small.rest[i]), roll = dice(seed), all = s.z.length, order = Array(all);
  let sets = 0; (function count(d, from) { if (d === big.k) { sets++; return; } for (let i = from; i < m; i++) count(d + 1, next[i]); })(0, 0);
  const block = Math.max(8, Math.min(draws, design ? 128 : 1024, Math.round(4e7 / (sets || 1))));
  // Room for the sums at every depth, made once because making it again and again takes most of the time
  const space = Array.from({ length: big.k }, () => ({ t: Array.from({ length: m }, () => new Float64Array(block)), gain: new Float64Array(block), u: new Float64Array(block) })), rows = Array.from({ length: big.k }, () => new Float64Array(m));
  const few = new Float64Array(block), many = new Float64Array(block), total = new Float64Array(block);
  let over = 0, done = 0;
  while (done < draws) {
    const p = Math.min(block, draws - done), { t: t0, gain: none } = space[0];
    few.fill(0); many.fill(0); none.fill(0);
    for (let c = 0; c < p; c++) {
      for (let i = 0; i < all; i++) order[i] = i;
      for (let i = all - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const y = strip(fit.map((v, i) => v + small.rest[order[i]]), s.basis);
      total[c] = dot(y, y); for (let i = 0; i < m; i++) t0[i][c] = dot(g.h[i], y);
    }
    const best = (into, gain, t, u, r, size) => { for (let q = 0; q < p; q++) { const v = t[q] - r * u[q], now = gain[q] + v * v / size; if (now > into[q]) into[q] = now; } };
    (function add(d, from) {
      const { t, gain, u } = space[d], last = d + 1 === big.k, deeper = space[d + 1];
      for (let i = from; i < m; i++) {
        let left = cross[i][i]; for (let l = 0; l < d; l++) left -= rows[l][i] ** 2;
        if (!(left > 1e-12 * cross[i][i])) continue;
        if (last) { best(many, gain, t[i], u, 0, left); continue; }
        const scale = Math.sqrt(left), row = rows[d], ti = t[i], sum = deeper.gain;
        for (let c = 0; c < p; c++) { u[c] = ti[c] / scale; sum[c] = gain[c] + u[c] * u[c]; }
        if (d + 1 === small.k) for (let c = 0; c < p; c++) if (sum[c] > few[c]) few[c] = sum[c];
        for (let j = next[i]; j < m; j++) {
          let c = cross[i][j]; for (let l = 0; l < d; l++) c -= rows[l][i] * rows[l][j];
          const r = row[j] = c / scale;
          // The last joinpoint needs no sums of its own, only the best answer
          if (d + 2 === big.k) { let size = cross[j][j]; for (let l = 0; l <= d; l++) size -= rows[l][j] ** 2; if (size > 1e-12 * cross[j][j]) best(many, sum, t[j], u, r, size); continue; }
          const was = t[j], to = deeper.t[j]; for (let q = 0; q < p; q++) to[q] = was[q] - r * u[q];
        }
        if (d + 2 < big.k && next[i] < m) add(d + 1, next[i]);
      }
    })(0, 0);
    for (let c = 0; c < p; c++) {
      done++; if (total[c] - few[c] >= want * (total[c] - many[c])) over++;
      if (design) { if (design.verdict(over, done)) return { p: design.p(over, done), draws: done }; }
      else if (level && 1 + over >= level * (draws + 1)) return { p: (1 + over) / (done + 1), draws: done }; // it can no longer be significant
    }
    if (pause) await pause(done / draws);
  }
  return { p: (1 + over) / (draws + 1), draws };
}
// Starts with the fewest against the most allowed. Each test rules out the smallest or the largest number left.
// With early, a test stops as soon as it can no longer be significant, which Joinpoint calls curtailed. With early 'bvalue' it
// stops by the B-value rule. Joinpoint's command-line version has the same three choices: b-value, curtailed and fixed.
export async function chooseByShuffling(s, fits, options = {}) {
  const most = fits.at(-1).k, alpha = options.alpha ?? .05, tests = [];
  let a = Math.min(options.fewest ?? 0, most), b = most;
  while (a < b) {
    const level = alpha / (most - a), t = await shuffleTest(s, fits[a], fits[b], { ...options, seed: (options.seed ?? 7160) + tests.length, level: options.early ? level : 0, rule: options.early === 'bvalue' ? 'bvalue' : undefined });
    tests.push({ few: a, many: b, level, ...t });
    if (t.p < level) a++; else b--;
  }
  return { k: a, tests };
}
// The number of joinpoints by one rule: wbic, bic, bic3, mbic, data, shuffle or a number. fewest is the smallest number allowed.
export async function pick(s, fits, rule, options = {}) {
  const fewest = Math.min(options.fewest ?? 0, fits.at(-1).k), from = fits.filter(f => f.k >= fewest);
  if (typeof rule === 'number') return { k: fits.at(-1).k };
  if (rule === 'shuffle') return chooseByShuffling(s, fits, { ...options, fewest });
  return { k: rule === 'data' ? chooseByData(s, from) : least(from, rule).k };
}

// ---- what a model says ----

// Change per year in each segment, with its interval. As in Joinpoint, the standard errors come from separate
// lines for each segment, without the points that sit on the joinpoints.
function apart(s, fit) {
  const edges = [-1, ...fit.joins, s.n], spread = []; let sse = 0, df = 0;
  for (let i = 0; i <= fit.k; i++) {
    const take = v => v.slice(after(edges[i]), before(edges[i + 1])), y = take(s.z), basis = [unit(take(s.ones))], line = take(s.line);
    for (const c of s.fixed.slice(2)) { const v = take(c), r = strip(v, basis); if (dot(r, r) > 1e-12 * dot(v, v)) basis.push(unit(r)); }
    const r = y.length > 1 ? strip(line, basis) : new Float64Array(1), size = dot(r, r), any = size > 1e-12 * dot(line, line);
    sse += dot(strip(y, any ? [...basis, unit(r)] : basis), y); df += y.length - Math.min(basis.length + 1, y.length); spread.push(any ? size : 0);
  }
  return { errors: spread.map(size => Math.sqrt(Math.max(s.floor, sse) / df / size)), df };
}
// Where a segment is too short for a line of its own next to a jump, the errors come from the whole model at once. Then
// the segments share information, and links says how the errors of their slopes go together.
function allAtOnce(s, fit) {
  const v = covariance([s.ones, s.line, ...fit.joins.map(s.hinge), ...s.fixed.slice(2)]), df = s.n - s.parameters - 2 * fit.k, square = fit.sse / df, each = [...Array(fit.k + 1).keys()];
  const upTo = (i, j) => { let t = 0; for (let a = 1; a <= i + 1; a++) for (let b = 1; b <= j + 1; b++) t += v[a][b]; return square * t; }, links = each.map(i => each.map(j => upTo(i, j)));
  return { errors: each.map(i => Math.sqrt(links[i][i])), df, links, jump: s.fixed.length > 2 ? Math.sqrt(square * v[fit.k + 2][fit.k + 2]) : undefined };
}
// The standard errors of the slopes, their degrees of freedom, how they go together (if they do), and the numbers of the whole
// model at once where those were needed
function errorsOf(s, fit) {
  const onYears = fit.joins.every(Number.isInteger), one = !s.phi || onYears ? apart(s, fit) : null, whole = !one || s.fixed.length > 2 ? allAtOnce(s, fit) : null, use = one && (s.fixed.length === 2 || one.df > 0 && one.errors.every(Number.isFinite)) ? one : whole;
  return { errors: use.errors, df: use.df, links: use.links, whole };
}
export function describe(s, fit, level = .95, jumpLevel = level) {
  const slopes = []; let slope = 0; for (let i = 0; i <= fit.k; i++) { slope += fit.b[i + 1]; slopes.push(slope); }
  const { errors, df, links, whole } = errorsOf(s, fit);
  const limit = tLimit(df, level), turn = [0, ...fit.joins, s.n - 1], per = s.linear ? v => v : v => 100 * Math.expm1(v);
  const segments = slopes.map((b, i) => ({ from: s.at(turn[i]), to: s.at(turn[i + 1]), slope: b, se: errors[i], apc: per(b), low: per(b - limit * errors[i]), high: per(b + limit * errors[i]), p: tTail(b / errors[i], df), ...(s.linear ? { linear: true } : {}) }));
  // The height of each segment, so that rate = exp(start + slope * (year - from)), or without exp on the linear scale.
  // With a known ratio the model is in the new way of counting, and the heights go back to the old one.
  let height = fit.b[0] + fit.b[1] * (s.x[0] - s.mid) - (s.ratio === undefined ? 0 : Math.log(s.ratio));
  for (const g of segments) { g.start = height; height += g.slope * (g.to - g.from); }
  const out = { segments, df }; if (links) out.links = links;
  if (s.jump !== undefined) {
    const i = s.x.findIndex(v => v >= s.jump), at = (s.x[i - 1] + s.x[i]) / 2, known = s.ratio !== undefined, se = known ? undefined : whole.jump, far = tLimit(whole?.df ?? df, jumpLevel);
    out.jump = known ? { at, first: s.x[i], ratio: s.ratio, known } : { at, first: s.x[i], ratio: Math.exp(fit.jump), se: Math.exp(fit.jump) * se, low: Math.exp(fit.jump - far * se), high: Math.exp(fit.jump + far * se), p: tTail(fit.jump / se, whole.df) };
  }
  return out;
}
// The numbers of a model as the Model Estimates tab of Joinpoint lists them. Every segment has an intercept, which is the height of
// its line in year 0 on the fitted scale, and a slope. From the second segment on there is also the change of the slope at its start.
// The standard errors of the slopes are those of describe. Where they come from separate lines for each segment, so do those of the
// intercepts, and the error of a change is the root of the summed squares of the errors of its two slopes, as in Joinpoint.
export function estimates(s, fit) {
  const { errors, df, links } = errorsOf(s, fit), k = fit.k, joins = fit.joins.map(s.at), slopes = [], heights = [];
  let slope = 0, height = fit.b[0] - fit.b[1] * s.mid;
  for (let i = 0; i <= k; i++) { slope += fit.b[i + 1]; if (i) height -= fit.b[i + 1] * joins[i - 1]; slopes.push(slope); heights.push(height); }
  const wide = Array(k + 1).fill(NaN), together = Array(k + 1).fill(NaN), changes = Array(k + 1).fill(NaN);
  if (!links && s.fixed.length === 2) {
    const edges = [-1, ...fit.joins, s.n];
    for (let i = 0; i <= k; i++) {
      const o = s.ones.slice(after(edges[i]), before(edges[i + 1])), l = s.line.slice(after(edges[i]), before(edges[i + 1])), a = dot(o, o), b = dot(o, l), c = dot(l, l), det = a * c - b * b;
      if (!(o.length > 1 && det > 1e-12 * a * c)) continue;
      const scatter = errors[i] ** 2 * (c - b * b / a), v00 = c / det * scatter, v01 = -b / det * scatter, v11 = a / det * scatter;
      wide[i] = Math.sqrt(v00 - 2 * s.mid * v01 + s.mid ** 2 * v11); together[i] = v01 - s.mid * v11;
    }
    for (let i = 1; i <= k; i++) changes[i] = Math.hypot(errors[i], errors[i - 1]);
  } else {
    const v = covariance([s.ones, s.line, ...fit.joins.map(s.hinge), ...s.fixed.slice(2)]), square = fit.sse / (s.z.length - s.parameters - 2 * k);
    const form = (p, q) => { let t = 0; for (let a = 0; a < v.length; a++) for (let b = 0; b < v.length; b++) t += p[a] * v[a][b] * q[b]; return square * t; };
    for (let i = 0; i <= k; i++) {
      const level = v.map(() => 0), tilt = v.map(() => 0); level[0] = 1; level[1] = -s.mid; tilt[1] = 1; for (let l = 0; l < i; l++) { level[2 + l] = -joins[l]; tilt[2 + l] = 1; }
      wide[i] = Math.sqrt(form(level, level)); together[i] = form(level, tilt);
    }
    for (let i = 1; i <= k; i++) changes[i] = links ? Math.sqrt(square * v[1 + i][1 + i]) : Math.hypot(errors[i], errors[i - 1]);
  }
  const turn = [s.x[0], ...joins, s.x[s.n - 1]], test = (value, se) => ({ value, se, t: value / se, p: tTail(value / se, df) });
  return slopes.map((b, i) => ({ segment: i + 1, from: turn[i], to: turn[i + 1], df, intercept: test(heights[i], wide[i]), slope: test(b, errors[i]), change: i ? test(fit.b[i + 1], changes[i]) : null, covariance: together[i] }));
}
// How unsure the numbers of a model are, apart from the size of the scatter
function covariance(columns) {
  const q = [], r = columns.map(() => []), n = columns.length;
  columns.forEach((c, j) => { const v = strip(c, q), size = Math.sqrt(dot(v, v)); q.forEach((u, i) => { r[i][j] = dot(u, c); }); r[j][j] = size; q.push(v.map(x => x / size)); });
  const back = columns.map(() => Array(n).fill(0));
  for (let j = 0; j < n; j++) { back[j][j] = 1 / r[j][j]; for (let i = j - 1; i >= 0; i--) { let t = 0; for (let l = i + 1; l <= j; l++) t += r[i][l] * back[l][j]; back[i][j] = -t / r[i][i]; } }
  return back.map(a => back.map(b => dot(a, b)));
}
// Average change per year over any stretch of years. links says how the errors of the slopes go together, if they do.
export function average(segments, df, from = segments[0].from, to = segments.at(-1).to, links, level = .95) {
  const parts = segments.map((g, i) => [g, Math.min(to, g.to) - Math.max(from, g.from), i]).filter(([, w]) => w > 1e-9);
  if (!parts.length) return null;
  if (parts.length === 1) { const [g] = parts[0]; return { from, to, aapc: g.apc, low: g.low, high: g.high, p: g.p, slope: g.slope, se: g.se }; }
  const b = parts.reduce((t, [g, w]) => t + g.slope * w, 0) / (to - from), per = segments[0].linear ? v => v : v => 100 * Math.expm1(v);
  const square = links ? parts.reduce((t, [, w, i]) => t + parts.reduce((u, [, v, j]) => u + w * v * links[i][j], 0), 0) : parts.reduce((t, [g, w]) => t + (g.se * w) ** 2, 0), se = Math.sqrt(square) / (to - from);
  const far = zLimit(level);
  return { from, to, aapc: per(b), low: per(b - far * se), high: per(b + far * se), p: zTail(b / se), slope: b, se };
}
// Is the average change of two groups different? a and b are two averages over the same years. As in Joinpoint, the groups count as
// independent, and the interval of the difference comes from the standard errors of both. z and p are the test that goes with it.
export function compareAverages(a, b, level = .95, linear = false) {
  const far = zLimit(level), apart = linear ? a.slope - b.slope : a.aapc - b.aapc, error = linear ? Math.hypot(a.se, b.se) : 100 * Math.sqrt(Math.exp(2 * a.slope) * a.se ** 2 + Math.exp(2 * b.slope) * b.se ** 2);
  return { from: a.from, to: a.to, first: a.aapc, second: b.aapc, difference: apart, low: apart - far * error, high: apart + far * error, z: apart / error, p: zTail(apart / error) };
}
export function rateAt(segments, year, jump) {
  const g = segments.find(g => year <= g.to) || segments.at(-1), v = g.start + g.slope * (year - g.from);
  return g.linear ? v : Math.exp(v) * (jump && year > jump.at ? jump.ratio : 1);
}

// ---- where the joinpoints could also be ----

// Every set of joinpoints that fits about as well as the best one, by the F distribution. The interval of a joinpoint goes from
// the first to the last place that it has in any of these sets, and one place further on both sides, as in Joinpoint. It never
// goes beyond the places that the joinpoint may have at all.
export function placeIntervals(s, fit, { ends = 2, between = 2, level = .95 } = {}) {
  if (!fit.k) return [];
  const g = grid(s, fit.k, ends, between), { m, cross, next, spots } = g, rest = strip(s.z, s.basis), total = dot(rest, rest), df = s.n - s.parameters - 2 * fit.k;
  const least = total - fit.sse * (1 + fit.k / df * fLimit(fit.k, df, level)) - 1e-12 * total, t0 = g.h.map(h => dot(h, rest)), rows = Array.from({ length: fit.k }, () => new Float64Array(m)), u = [], path = [], low = fit.joins.map(j => spots.indexOf(j)), high = low.slice(), first = [0], last = [m - 1];
  for (let l = 1; l < fit.k; l++) { first.push(next[first[l - 1]]); let i = last[0]; while (next[i] > last[0]) i--; last.unshift(i); }
  (function add(d, from, gain) {
    for (let i = from; i < m; i++) {
      let left = cross[i][i], v = t0[i]; for (let l = 0; l < d; l++) { const r = rows[l][i]; left -= r * r; v -= r * u[l]; }
      if (!(left > 1e-12 * cross[i][i])) continue; const now = gain + v * v / left; path[d] = i;
      if (d + 1 === fit.k) { if (now >= least) path.forEach((q, l) => { low[l] = Math.min(low[l], q); high[l] = Math.max(high[l], q); }); continue; }
      const scale = Math.sqrt(left), row = rows[d]; for (let j = next[i]; j < m; j++) { let c = cross[i][j]; for (let l = 0; l < d; l++) c -= rows[l][i] * rows[l][j]; row[j] = c / scale; }
      u[d] = v / scale; add(d + 1, next[i], now);
    }
  })(0, 0, 0);
  return fit.joins.map((j, i) => ({ at: s.at(j), low: s.at(spots[Math.max(first[i], low[i] - 1)]), high: s.at(spots[Math.min(last[i], high[i] + 1)]) }));
}

// ---- many series at once ----

// The best k joinpoints for every column of y, where y[i] holds the i-th number of all columns
function bestOfMany(s, g, k, y, columns) {
  const { m, cross, next, h, spots } = g, t0 = Array.from({ length: m }, () => new Float64Array(columns)), best = new Float64Array(columns), won = Array.from({ length: k }, () => new Int32Array(columns));
  const total = new Float64Array(columns), n = y.length, clean = y.map(r => Float64Array.from(r));
  for (let pass = 0; pass < 2; pass++) for (const q of s.basis) { const c = new Float64Array(columns); for (let i = 0; i < n; i++) { const v = q[i], r = clean[i]; for (let p = 0; p < columns; p++) c[p] += v * r[p]; } for (let i = 0; i < n; i++) { const v = q[i], r = clean[i]; for (let p = 0; p < columns; p++) r[p] -= v * c[p]; } }
  for (const r of clean) for (let p = 0; p < columns; p++) total[p] += r[p] * r[p];
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const v = h[j][i], r = clean[i], t = t0[j]; if (v) for (let p = 0; p < columns; p++) t[p] += v * r[p]; }
  const rows = Array.from({ length: k }, () => new Float64Array(m)), path = [], space = Array.from({ length: k }, (_, d) => ({ t: d ? Array.from({ length: m }, () => new Float64Array(columns)) : t0, gain: new Float64Array(columns), u: new Float64Array(columns) }));
  if (k) (function add(d, from) {
    const { t, gain, u } = space[d], deeper = space[d + 1];
    for (let i = from; i < m; i++) {
      let left = cross[i][i]; for (let l = 0; l < d; l++) left -= rows[l][i] ** 2;
      if (!(left > 1e-12 * cross[i][i])) continue; path[d] = i; const ti = t[i];
      if (d + 1 === k) { for (let p = 0; p < columns; p++) { const now = gain[p] + ti[p] * ti[p] / left; if (now > best[p] + TIE * total[p]) { best[p] = now; for (let l = 0; l < k; l++) won[l][p] = path[l]; } } continue; }
      const scale = Math.sqrt(left), row = rows[d], sum = deeper.gain; for (let p = 0; p < columns; p++) { u[p] = ti[p] / scale; sum[p] = gain[p] + u[p] * u[p]; }
      for (let j = next[i]; j < m; j++) { let c = cross[i][j]; for (let l = 0; l < d; l++) c -= rows[l][i] * rows[l][j]; const r = row[j] = c / scale, was = t[j], to = deeper.t[j]; for (let p = 0; p < columns; p++) to[p] = was[p] - r * u[p]; }
      if (next[i] < m) add(d + 1, next[i]);
    }
  })(0, 0);
  return { sse: total.map((v, p) => v - best[p]), joins: p => won.map(w => spots[w[p]]) };
}
// How many columns fit into one round without taking too much memory or time
const perRound = (g, k, draws) => { let sets = 0; (function count(d, from) { if (d === k) { sets++; return; } for (let i = from; i < g.m; i++) count(d + 1, g.next[i]); })(0, 0); return Math.max(8, Math.min(draws, 1024, Math.round(4e7 / (sets || 1)))); };

// ---- intervals from resampling ----

// Draws new residuals from the ones that the model left, fits the model again with its joinpoints wherever they fall now, and
// takes the middle 95% of the answers. Joinpoint calls this the empirical quantile method.
export async function resample(s, fit, { ends = 2, between = 2, draws = 5001, seed = 10000, ranges = [], level = .95, levels = {}, pause } = {}) {
  const g = grid(s, fit.k, ends, between), roll = dice(seed), n = s.n, rest = Float64Array.from(fit.rest).sort(), fitted = Float64Array.from(s.z, (v, i) => v - fit.rest[i]), block = perRound(g, fit.k, draws);
  // The residuals as a smooth curve from the smallest to the largest, with a little room beyond both
  const quantile = q => { const at = q * (n - 1), i = Math.floor(at); return rest[i] + (at - i) * ((rest[i + 1] ?? rest[i]) - rest[i]); }, room = Math.log(3 + Math.log(n)) * (quantile(.75) - quantile(.25)), steps = Float64Array.from([rest[0] - room, ...rest, rest[n - 1] + room]);
  const draw = () => { const u = roll() * (n + 1), i = Math.min(n, Math.floor(u)); return steps[i] + (u - i) * (steps[i + 1] - steps[i]); };
  const slopes = Array.from({ length: fit.k + 1 }, () => []), places = Array.from({ length: fit.k }, () => []), means = ranges.map(() => []), jumps = [];
  for (let done = 0; done < draws;) {
    const columns = Math.min(block, draws - done), y = Array.from({ length: n }, () => new Float64Array(columns));
    for (let p = 0; p < columns; p++) for (let i = 0; i < n; i++) y[i][p] = fitted[i] + draw();
    const found = bestOfMany(s, g, fit.k, y, columns);
    for (let p = 0; p < columns; p++) {
      const joins = found.joins(p), f = solve([s.ones, s.line, ...joins.map(s.hinge), ...s.fixed.slice(2)], y.map(r => r[p])); let b = 0; const turn = [s.x[0], ...joins.map(s.at), s.x[n - 1]], each = joins.concat(0).map((_, i) => b += f.b[i + 1]);
      each.forEach((v, i) => slopes[i].push(v)); joins.forEach((j, i) => places[i].push(s.at(j))); if (s.fixed.length > 2) jumps.push(f.b[fit.k + 2]);
      ranges.forEach(([from, to], r) => { let t = 0; each.forEach((v, i) => { t += v * Math.max(0, Math.min(to, turn[i + 1]) - Math.max(from, turn[i])); }); means[r].push(t / (to - from)); });
    }
    done += columns; if (pause) await pause(done / draws);
  }
  // The 2.5% and 97.5% points, and how often the answers fall on the other side of zero
  const say = (list, own = level) => { const v = Float64Array.from(list).sort(), at = q => { const a = q * (v.length - 1), i = Math.floor(a); return v[i] + (a - i) * ((v[i + 1] ?? v[i]) - v[i]); }, down = v.findIndex(x => x >= 0), under = down < 0 ? v.length : down; return { low: at((1 - own) / 2), high: at((1 + own) / 2), p: Math.min(1, 2 * Math.min(under, v.length - under) / v.length) }; };
  return { slopes: slopes.map(v => say(v)), places: places.map(v => say(v, levels.places ?? level)), means: means.map(v => say(v, levels.means ?? level)), jump: jumps.length ? say(jumps, levels.jump ?? level) : null, draws };
}

// ---- comparing two groups ----

// Two groups as one model: the same line for both, or lines that run side by side
function together(a, b, parallel) {
  const join = (u, v) => { const w = new Float64Array(u.length + v.length); w.set(u); w.set(v, u.length); return w; }, none = new Float64Array(a.n), fixed = a.fixed.map((c, i) => join(c, b.fixed[i])); if (parallel) fixed.push(join(none, b.ones));
  const basis = []; for (const c of fixed) basis.push(unit(strip(c, basis)));
  return { n: a.n, half: a.n, x: a.x, z: join(a.z, b.z), floor: a.floor + b.floor, at: a.at, finer: a.finer, basis, fixed, ones: fixed[0], line: fixed[1], hinge: j => join(a.hinge(j), b.hinge(j)), parameters: fixed.length };
}
// Do two groups have the same trend? test is "same" for one line for both and "parallel" for lines with the same slopes.
// k is the number of joinpoints in all models. The chance comes from shuffling what the shared model leaves.
export async function compare(a, b, { test = 'parallel', k, ends = 2, between = 2, draws = 4499, seed = 7160, pause } = {}) {
  if (a.n !== b.n || a.x.some((v, i) => v !== b.x[i])) throw new Error('Both groups need the same years');
  const c = together(a, b, test === 'parallel'), gc = grid(c, k, ends, between), ga = grid(a, k, ends, between), gb = grid(b, k, ends, between), n = a.n, all = 2 * n, more = 2 * (2 * k + a.parameters) - (2 * k + c.parameters), df = all - 2 * (2 * k + a.parameters);
  const one = z => Array.from(z, v => Float64Array.of(v)), f = (shared, apart) => { const left = Math.max(c.floor, apart); return (Math.max(left, shared) - left) / more / (left / df); }, shared = bestOfMany(c, gc, k, one(c.z), 1), joins = shared.joins(0), model = fitAt(c, joins);
  const apart = bestOfMany(a, ga, k, one(a.z), 1).sse[0] + bestOfMany(b, gb, k, one(b.z), 1).sse[0], seen = f(model.sse, apart), fitted = Float64Array.from(c.z, (v, i) => v - model.rest[i]), roll = dice(seed), order = Array(all), block = perRound(gc, k, draws);
  let over = 0;
  for (let done = 0; done < draws;) {
    const columns = Math.min(block, draws - done), y = Array.from({ length: all }, () => new Float64Array(columns));
    for (let p = 0; p < columns; p++) { for (let i = 0; i < all; i++) order[i] = i; for (let i = all - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } for (let i = 0; i < all; i++) y[i][p] = fitted[i] + model.rest[order[i]]; }
    const s0 = bestOfMany(c, gc, k, y, columns).sse, s1 = bestOfMany(a, ga, k, y.slice(0, n), columns).sse, s2 = bestOfMany(b, gb, k, y.slice(n), columns).sse;
    for (let p = 0; p < columns; p++) if (f(s0[p], s1[p] + s2[p]) >= seen * (1 - 1e-9)) over++;
    done += columns; if (pause) await pause(done / draws);
  }
  return { test, k, joins: joins.map(a.at), f: seen, p: (1 + over) / (draws + 1), draws };
}

// Both tests for two groups. As in Joinpoint, all models of a test have the same number of joinpoints, the largest of three: what
// each group gets alone, and what both get together when the tested assumption holds. choose says how those three are found.
// alpha and draws belong to the two tests. With the permutation test as the rule, the three numbers use selectAlpha and selectDraws.
export async function comparePair(a, b, { choose = 'wbic', most, ends = 2, between = 2, fewest = 0, alpha = .05, draws = 4499, seed = 7160, selectAlpha = alpha, selectDraws = draws, pause } = {}) {
  const fixed = typeof choose === 'number', room = Math.max(0, Math.min(roomFor(a.n, ends, between), Math.floor((a.n - 3) / 3))), limit = Math.min(room, fixed ? choose : most ?? usualMost(a.n));
  const number = async s => (await pick(s, score(s, search(s, limit, ends, between)), choose, { ends, between, fewest, alpha: selectAlpha, draws: selectDraws, seed })).k, alone = [await number(a), await number(b)], out = [];
  for (const [i, test] of ['same', 'parallel'].entries()) {
    const both = await number(together(a, b, test === 'parallel')), r = await compare(a, b, { test, k: Math.max(both, ...alone), ends, between, draws, seed, pause: pause && (part => pause((i + part) / 2)) });
    out.push({ ...r, alone, together: both, different: r.p < alpha });
  }
  return out;
}

// How much of one year's error is still there in the next year, from what the largest model leaves
export function carryOver(s, fit) { if (fit.sse <= s.floor) return 0; let a = 0, b = 0; for (let i = 0; i < s.n; i++) { b += fit.rest[i] ** 2; if (i) a += fit.rest[i] * fit.rest[i - 1]; } return Math.max(0, Math.min(.95, a / b)); }

// Everything for one group. "choose" is wbic, bic, bic3, mbic, data, shuffle or a number of joinpoints. ranges are stretches of
// years for the average change. intervals is "parametric" or "resampled". worth is the smallest change of the trend that is worth
// a joinpoint, in the unit of the results. The other options are those of prepare().
// ends and between are the fewest years from a joinpoint to either end and between two joinpoints. fewest is the smallest number of
// joinpoints allowed. level is the level of all intervals. alpha, draws and seed belong to the permutation test, and resamples is
// how often the intervals from resampling are drawn. Besides the trend, the answer has what Joinpoint shows on its other tabs:
// fits for every number of joinpoints, estimates for the chosen model, tests for the steps of the permutation test, and two things
// that Joinpoint does not have: choices, what each rule would have chosen, and check, whether the errors carry over between years.
export async function trend({ years, rates, errors }, { choose = 'wbic', most, ends = 2, between = 2, scale, phi = 0, jump, ratio, spread, finer, spacing, ranges = [], intervals = 'parametric', worth = 0, draws, seed, fewest = 0, level = .95, levels = {}, resamples, reseed, ...options } = {}) {
  const ready = phi => prepare(years, rates, errors, { scale, phi, jump, ratio, spread, finer, spacing }); let s = ready(phi === 'estimate' ? 0 : phi); const room = roomFor(s.n, ends, between), fixed = typeof choose === 'number';
  const limit = fixed ? Math.min(choose, room) : Math.min(most ?? usualMost(s.n), room);
  if (phi === 'estimate') { const largest = search(s, Math.min(most ?? usualMost(s.n), room), ends, between).at(-1); s = ready(carryOver(s, largest)); }
  const fits = score(s, search(s, limit, ends, between)), low = Math.min(fewest, fits.at(-1).k);
  let { k, tests } = await pick(s, fits, choose, { ends, between, fewest: low, ...(draws ? { draws } : {}), ...(seed ? { seed } : {}), ...options });
  const first = k;
  if (worth && !fixed) while (k > low && describe(s, fits[k]).segments.some((g, i, list) => i && Math.abs(g.apc - list[i - 1].apc) < worth)) k--;
  // The joinpoints, the averages and the jump can each have a level of their own, as in NCI's program
  const own = { places: levels.places ?? level, means: levels.means ?? level, jump: levels.jump ?? level };
  const fit = fits.find(f => f.k === k), said = describe(s, fit, level, own.jump), { segments, df, links } = said, whole = [s.x[0], s.x[s.n - 1]], all = [whole, ...ranges], means = all.map(([from, to]) => average(segments, df, from, to, links, own.means));
  const places = placeIntervals(s, fit, { ends, between, level: own.places });
  if (intervals === 'resampled' && fit.sse > s.floor) {
    const r = await resample(s, fit, { ends, between, ranges: all, pause: options.pause, level, levels: own, ...(resamples ?? draws ? { draws: resamples ?? draws } : {}), ...(reseed ? { seed: reseed } : {}) }), per = s.linear ? v => v : v => 100 * Math.expm1(v);
    segments.forEach((g, i) => Object.assign(g, { low: per(r.slopes[i].low), high: per(r.slopes[i].high), p: r.slopes[i].p })); means.forEach((m, i) => Object.assign(m, { low: per(r.means[i].low), high: per(r.means[i].high), p: r.means[i].p }));
    places.forEach((q, i) => Object.assign(q, { low: r.places[i].low, high: r.places[i].high })); if (r.jump) Object.assign(said.jump, { low: Math.exp(r.jump.low), high: Math.exp(r.jump.high), p: r.jump.p });
  }
  const out = { k, most: fits.at(-1).sse > s.floor ? fits.at(-1).k : limit, fits, tests, segments, df, overall: means[0], level, levels: own, estimates: estimates(s, fit) };
  if (ranges.length) out.ranges = means.slice(1); if (places.length) out.places = places; if (said.jump) out.jump = said.jump; if (s.phi || phi === 'estimate') out.phi = s.phi; if (s.linear) out.linear = true;
  if (!fixed) { out.choices = {}; for (const rule of ['wbic', 'bic', 'bic3', 'mbic', 'data']) out.choices[rule] = (await pick(s, fits, rule, { fewest: low })).k; if (choose === 'shuffle') out.choices.shuffle = first; }
  // Do the errors carry over from year to year? If so, what the rule would choose once they are allowed for
  let near = 0, size = 0; for (let i = 0; i < s.n; i++) { size += fit.rest[i] ** 2; if (i) near += fit.rest[i] * fit.rest[i - 1]; }
  const lag1 = fit.sse > s.floor ? near / size : 0, edge = 2 / Math.sqrt(s.n);
  out.check = { lag1, limit: edge, flagged: lag1 > edge && !s.phi };
  if (out.check.flagged && !fixed && choose !== 'shuffle') { const again = ready(carryOver(s, fits.at(-1))); out.check.other = (await pick(again, score(again, search(again, limit, ends, between)), choose, { fewest: low })).k; }
  return out;
}
