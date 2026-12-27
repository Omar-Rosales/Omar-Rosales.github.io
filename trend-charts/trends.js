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
export const tTail = (t, df) => Number.isFinite(df) ? beta(df / (df + t * t), df / 2, .5) : zTail(t);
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
export const tLimit = (df, level = .95) => { if (!Number.isFinite(df)) return zLimit(level); const k = df + '/' + level; if (!known.has(k)) known.set(k, inverse(t => tTail(t, df), 1 - level)); return known.get(k); };
const Z95 = 1.959963984540054, zLimit = level => level === .95 ? Z95 : inverse(zTail, 1 - level);
// Chance of a chi-square value at least this large: a series for small values and a continued fraction for large ones
export function chiTail(x, df) {
  if (!(x > 0)) return 1;
  const a = df / 2, h = x / 2, front = Math.exp(a * Math.log(h) - h - logGamma(a)), tiny = 1e-300;
  if (h < a + 1) { let term = 1 / a, sum = term; for (let n = 1; n < 100000 && term > 1e-17 * sum; n++) { term *= h / (a + n); sum += term; } return Math.max(0, 1 - front * sum); }
  let b = h + 1 - a, c = 1 / tiny, d = 1 / b, f = d;
  for (let i = 1; i < 100000; i++) { const step = -i * (i - a); b += 2; d = step * d + b; if (Math.abs(d) < tiny) d = tiny; c = b + step / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; f *= d * c; if (Math.abs(d * c - 1) < 1e-16) break; }
  return front * f;
}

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
// cov     the variance-covariance matrix of the rates, as survey software gives it for estimates that share sampled units from
//         year to year. It takes the place of the standard errors, and row i belongs to the i-th rate
// errorsAs "matrix" to take the standard errors of the results from the matrix as it is, which is right when the matrix is the
//         whole truth about the errors. Without it they are scaled by the scatter around the trend, as weighted least squares
//         does. designDf is then the degrees of freedom of the survey design, usually the number of sampled clusters minus the
//         number of strata. Without it the intervals come from the normal distribution
// jumpAs  "program" to compute everything around an estimated jump as NCI's program does. It fits the jump with the trend, but
//         leaves it out of the standard errors of the trend, of the weighted BIC, of the count of parameters and of the
//         residuals that the permutation test shuffles. Without it, the jump counts everywhere, as its paper describes.
// finer   how many places between two years a joinpoint can have. With 0 it is always on a year
// spacing how far apart two neighboring points in time are. 1 for years, and 1 / 12 for months that are counted in years.
//         phi is the share that is still there one such step later
export function prepare(years, rates, errors, { scale = 'log', phi = 0, jump, ratio, spread = 0, finer = 0, spacing = 1, jumpAs, cov, errorsAs, designDf } = {}) {
  const x = Float64Array.from(years), mid = x.reduce((a, b) => a + b, 0) / x.length, n = x.length, linear = scale === 'linear';
  const old = i => ratio !== undefined && x[i] < jump, rate = i => old(i) ? rates[i] * ratio : rates[i];
  // The error of a rate times a ratio that has an error of its own. The last part is tiny, and NCI's program has it too.
  const error = i => old(i) ? Math.hypot(errors[i] * ratio, rates[i] * spread, errors[i] * spread) : errors[i];
  const y = Float64Array.from(rates, (r, i) => linear ? rate(i) : Math.log(rate(i)));
  // With a matrix, the errors of the logarithms follow from those of the rates: every entry is divided by its two rates, which is
  // how NCI's program takes it. A known ratio scales the old rates and their entries, and its own error widens their variances.
  if (cov) checkMatrix(cov, n);
  const part = !cov ? null : cov.map((row, i) => Float64Array.from({ length: n }, (_, j) => {
    let v = (row[j] + cov[j][i]) / 2 * (old(i) ? ratio : 1) * (old(j) ? ratio : 1); if (i === j && old(i)) v += (rates[i] ** 2 + row[i]) * spread ** 2;
    return linear ? v : v / (rate(i) * rate(j));
  })), tri = part && cholesky(part);
  // Takes the errors apart with a lower triangle, starting at the place from
  const forward = (low, v, from = 0) => { const m = low.length, w = new Float64Array(m); for (let i = 0; i < m; i++) { let a = v[from + i]; const row = low[i]; for (let j = 0; j < i; j++) a -= row[j] * w[j]; w[i] = a / row[i]; } return w; };
  const root = Float64Array.from(rates, (r, i) => part ? 1 / Math.sqrt(part[i][i]) : !errors ? 1 : linear ? 1 / error(i) : rate(i) / error(i));
  // Errors that go together are taken apart first, so that everything below can treat them as independent. With a matrix that is
  // its lower triangle, and with errors that carry over from year to year it is one step back.
  const keep = Float64Array.from(x, (v, i) => i && phi && !part ? phi ** ((v - x[i - 1]) / spacing) : 0);
  const weigh = part ? v => forward(tri, v)
    : v => { const w = Float64Array.from(v, (a, i) => a * root[i]); if (phi) for (let i = n - 1; i > 0; i--) w[i] = (w[i] - keep[i] * w[i - 1]) / Math.sqrt(1 - keep[i] ** 2); return w; };
  const ones = weigh(x.map(() => 1)), line = weigh(x.map(v => v - mid)), z = weigh(y), fixed = [ones, line];
  if (jump !== undefined && ratio === undefined) fixed.push(weigh(x.map(v => v >= jump ? 1 : 0)));
  const basis = []; for (const c of fixed) basis.push(unit(strip(c, basis)));
  // What the numbers around the fit count as the model: everything, or only the line where the jump is left out of them
  const program = jumpAs === 'program' && fixed.length > 2, aux = program ? fixed.slice(0, 2) : fixed;
  // Rates that lie exactly on a line leave only rounding errors. Whatever is smaller than this counts as nothing left.
  const floor = 1e-20 * root.reduce((t, v, i) => t + (v * (linear ? rate(i) : 1)) ** 2, 0);
  // A stretch of the series on its own, from one place up to another. With a matrix, the errors of the stretch are those of its own
  // part of the matrix, so a prepared column goes back to what it was and is taken apart again with that part alone. With errors
  // that carry over, only the first point of the stretch changes: it no longer has a point before it to lean on.
  const parts = new Map(), back = w => { const v = new Float64Array(n); for (let i = 0; i < n; i++) { let a = 0; const row = tri[i]; for (let j = 0; j <= i; j++) a += row[j] * w[j]; v[i] = a; } return v; };
  const window = part ? (from, to) => {
    const key = from + ',' + to; if (!parts.has(key)) parts.set(key, cholesky(part.slice(from, to).map(row => row.slice(from, to))));
    return v => forward(parts.get(key), back(v), from);
  } : phi ? (from, to) => v => { const w = v.slice(from, to); let u = v[0]; for (let i = 1; i <= from; i++) u = v[i] * Math.sqrt(1 - keep[i] ** 2) + keep[i] * u; if (to > from) w[0] = u; return w; }
    : (from, to) => v => v.slice(from, to);
  // A place between two years has a number between theirs, such as 5.5
  const at = j => { const i = Math.floor(j); return j === i ? x[i] : x[i] + (j - i) * (x[i + 1] - x[i]); };
  return { n, x, y, z, mid, root, weigh, ones, line, fixed, basis, aux, program, counted: aux.length, at, finer, linear, phi: part ? 0 : phi, dense: !!part, given: !!part && errorsAs === 'matrix', free: designDf > 0 ? +designDf : Infinity, window, jump, ratio, floor, hinge: j => weigh(hinge(x, at(j))), parameters: fixed.length };
}
// A matrix of variances and covariances has one row and one column for every rate, the same number on both sides of its diagonal,
// and variances above zero. The error says which of these fails, and where.
export function checkMatrix(v, n) {
  const fail = (why, text, at) => { throw Object.assign(new Error(text), { matrix: why, at }); };
  if (!Array.isArray(v) || v.length !== n || v.some(row => row.length !== n)) fail('size', `The matrix needs ${n} rows and ${n} columns, one for every rate`);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!Number.isFinite(v[i][j])) fail('number', 'The matrix has an entry that is not a number', [i, j]);
  for (let i = 0; i < n; i++) if (!(v[i][i] > 0)) fail('diagonal', 'The variances on the diagonal of the matrix have to be above zero', [i, i]);
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (Math.abs(v[i][j] - v[j][i]) > 1e-6 * Math.sqrt(v[i][i] * v[j][j])) fail('symmetric', 'The matrix has to be the same on both sides of its diagonal', [i, j]);
}
// The lower triangle whose product with itself, turned over, gives the matrix. Only a matrix that can be the variances and
// covariances of real numbers has one, which is called positive definite.
export function cholesky(v) {
  const n = v.length, low = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let a = v[i][j]; for (let l = 0; l < j; l++) a -= low[i][l] * low[j][l];
    if (i > j) low[i][j] = a / low[j][j];
    else if (a > 1e-10 * v[i][i]) low[i][i] = Math.sqrt(a);
    else throw Object.assign(new Error('The matrix cannot be the variances and covariances of real numbers, because it is not positive definite'), { matrix: 'definite', at: [i, i] });
  }
  return low;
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
// With quick, a series that is too long for that is built knot by knot instead, which finds the same sets. The work is written as
// steps, so that a page can stay awake between them: search runs them all at once, and searchSlowly pauses in between.
function* searching(s, most, ends, between, quick) {
  const light = places(s, most, ends, between), rest = strip(s.z, s.basis), total = dot(rest, rest);
  if (quick && canBuild(s, ends, between) && (quick === 'always' || affordable(light) < light.most)) {
    const sets = yield* buildBest(s, light, total, rest), fits = sets.map((set, k) => set && fitAt(s, set.map(i => light.spots[i]), k ? undefined : total)).filter(Boolean), enough = fits.findIndex(f => f.sse <= s.floor);
    return enough < 0 ? fits : fits.slice(0, enough + 1);
  }
  const g = grid(s, most, ends, between); g.most = affordable(g); const { m, cross, next, spots } = g;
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
const finish = steps => { let r = steps.next(); while (!r.done) r = steps.next(); return r.value; };
const slowly = async (steps, pause) => { let r = steps.next(); while (!r.done) { if (pause) await pause(r.value); r = steps.next(); } return r.value; };
export const search = (s, most, ends = 2, between = 2, quick = false) => finish(searching(s, most, ends, between, quick));
export const searchSlowly = (s, most, ends = 2, between = 2, quick = false, pause) => slowly(searching(s, most, ends, between, quick), pause);
// ---- long series ----

// Trying every set is out of reach for a long series: 7 joinpoints among 120 months are billions of sets. The same answer comes
// from building the line knot by knot. With the joinpoints so far fixed, the smallest error up to the last of them depends only on
// the height of the line there, and it is a parabola in that height. Of all the ways to arrive at a place, only those whose
// parabola is the lowest one for some height can still be part of the best set, and these are few. Fearnhead, Maidstone and
// Letchford (2019) describe this idea for changes of slope. The result is the set that trying every set would find.
// It works for joinpoints on the observations, with at least 2 observations before the first and after the last joinpoint and at
// least 1 between two, without a jump whose size is estimated, and without a matrix of errors, which ties all years together.
const canBuild = (s, ends, between) => s.parameters === 2 && !s.finer && !s.dense && ends >= 2 && between >= 1;
// The places where a joinpoint can be, without the sums that trying every set needs
function places(s, most, ends, between) {
  const spots = []; for (let i = 0; i < s.n - 1; i++) for (let f = 0; f <= s.finer; f++) { const j = i + f / (s.finer + 1); if (before(j) >= ends && s.n - after(j) >= ends) spots.push(j); }
  const m = spots.length, next = spots.map(j => { let k = 0; while (k < m && before(spots[k]) - after(j) < between) k++; return k; });
  return { spots, m, next, most: Math.min(most, roomFor(s.n, ends, between)) };
}
// The lowest of several parabolas a v² + b v + c: stretches of v, each with the parabola that is lowest there. The new one joins
// where it is lower than the others by more than tol. Returns the same list if that is nowhere.
function lower(list, q, tol) {
  const out = []; let won = false;
  const put = (lo, hi, p) => { if (!(hi > lo)) return; const last = out.at(-1); if (last && last.p === p) last.hi = hi; else out.push({ lo, hi, p }); if (p === q) won = true; };
  for (const { lo, hi, p } of list) {
    const da = q.a - p.a, db = q.b - p.b, dc = q.c - p.c + tol; // the new one is lower where da v² + db v + dc < 0
    let from = NaN, to = NaN, outside = false;                 // that is between from and to, or outside of them
    if (da === 0) { if (db === 0) { if (dc < 0) { from = -Infinity; to = Infinity; } } else if (db > 0) { from = -Infinity; to = -dc / db; } else { from = -dc / db; to = Infinity; } }
    else {
      const disc = db * db - 4 * da * dc;
      if (disc > 0) { const r = Math.sqrt(disc), h = -.5 * (db + (db < 0 ? -r : r)), r1 = h / da, r2 = dc / h; from = Math.min(r1, r2); to = Math.max(r1, r2); outside = da < 0; }
      else if (da < 0) { from = -Infinity; to = Infinity; }
    }
    if (Number.isNaN(from)) put(lo, hi, p);
    else if (outside) { const a = Math.min(hi, from), b = Math.max(lo, to); put(lo, a, q); put(Math.max(lo, a), Math.min(hi, b), p); put(b, hi, q); }
    else { const a = Math.max(lo, from), b = Math.min(hi, to); if (b > a) { put(lo, a, p); put(a, b, q); put(b, hi, p); } else put(lo, hi, p); }
  }
  return won ? out : list;
}
// The series as the builder reads it, from the start to the end or the other way round
const forwards = (s, rest) => ({ n: s.n, x: s.x, mid: s.mid, o: s.ones, l: s.line, z: rest });
const backwards = q => { const turn = (v, sign = 1) => Float64Array.from(v, (_, i) => sign * v[q.n - 1 - i]); return { n: q.n, x: Float64Array.from(q.x, (_, i) => q.mid - q.x[q.n - 1 - i]), mid: 0, o: turn(q.o), l: turn(q.l, -1), z: turn(q.z) }; };
// The last place before b that leaves enough observations in between, in both directions
const reaches = g => { const reach = new Int32Array(g.m).fill(-1); for (let b = 0, a = -1; b < g.m; b++) { while (a + 1 < g.m && g.next[a + 1] <= b) a++; reach[b] = a; } return reach; };
const turned = (g, n) => ({ m: g.m, spots: g.spots.map(j => n - 1 - j).reverse(), reach: Int32Array.from(g.spots, (_, b) => g.m - 1 - g.next[g.m - 1 - b]) });
// The smallest error that the observations from i on can have with at most r + 1 separate straight lines, for r up to most - 1.
// No set of r joinpoints after i can do better there, because its line is straight between them and has to be continuous too.
function freeLines(q, most) {
  const { n, x, mid, o, l, z } = q, D = Array.from({ length: Math.max(1, most) }, () => new Float64Array(n + 1)), cost = new Float64Array(n + 1);
  for (let i = n - 1; i >= 0; i--) {
    let s11 = 0, s1l = 0, sll = 0, s1z = 0, slz = 0, szz = 0; const t = x[i] - mid;
    for (let j = i; j < n; j++) {     // cost[j + 1] is the error of one line through the observations i to j
      const L = l[j] - t * o[j]; s11 += o[j] * o[j]; s1l += o[j] * L; sll += L * L; s1z += o[j] * z[j]; slz += L * z[j]; szz += z[j] * z[j];
      const det = s11 * sll - s1l * s1l; cost[j + 1] = det > 1e-12 * s11 * sll ? Math.max(0, szz - (s1z * s1z * sll - 2 * s1z * slz * s1l + slz * slz * s11) / det) : 0;
    }
    D[0][i] = cost[n];
    for (let r = 1; r < D.length; r++) { let least = D[r - 1][i]; for (let j = i + 1; j < n; j++) { const v = cost[j] + D[r - 1][j]; if (v < least) least = v; } D[r][i] = least; }
  }
  return D;
}
// Is the parabola a v² + b v + c lower than the lowest ones of the list somewhere by more than tol? Most are not, and this
// finds that out without building anything.
function wins(list, a, b, c, tol) {
  for (let i = 0; i < list.length; i++) {
    const { lo, hi, p } = list[i], da = a - p.a, db = b - p.b, dc = c - p.c + tol;
    if (lo > -Infinity ? (da * lo + db) * lo + dc < 0 : da < 0 || da === 0 && db > 0) return true;
    if (hi < Infinity ? (da * hi + db) * hi + dc < 0 : da < 0 || da === 0 && db < 0) return true;
    if (da > 0) { const v = -db / (2 * da); if (v > lo && v < hi && dc - db * db / (4 * da) < 0) return true; } else if (da === 0 && db === 0 && dc < 0) return true;
  }
  return false;
}
// For every place b, the parabolas that are left when the last of d joinpoints is at b: the error of everything up to b as a
// function of the height v of the line at b. first and last are the parabolas of a straight line from the start to b and from b
// to the end. Nothing whose error is above the limit of its place is kept, because it cannot be part of an answer.
// own says whether the observation at a joinpoint counts with the part before it (1) or with the part after it (0).
function builder(q, g, tol, own = 1) {
  const { n, x, mid, o, l, z } = q, { spots, m, reach } = g, tau = spots.map(j => x[j] - mid), cut = spots.map(j => j + own);
  const free = (from, to, t) => { let s11 = 0, s1l = 0, sll = 0, s1z = 0, slz = 0, szz = 0; for (let i = from; i < to; i++) { const L = l[i] - t * o[i]; s11 += o[i] * o[i]; s1l += o[i] * L; sll += L * L; s1z += o[i] * z[i]; slz += L * z[i]; szz += z[i] * z[i]; } return { a: s11 - s1l * s1l / sll, b: -2 * (s1z - s1l * slz / sll), c: szz - slz * slz / sll }; };
  const first = spots.map((j, b) => free(0, cut[b], tau[b])), last = spots.map((j, b) => free(cut[b], n, tau[b])), least = p => p.c - p.b * p.b / (4 * p.a);
  const levels = [];
  // The next level, from the one before it. limit(b) is the largest error up to b that still matters
  function* grow(limit) {
    const d = levels.length;
    if (!d) { levels.push(first.map((p, b) => least(p) < limit(b) ? [{ ...p, from: -1, piece: -1 }] : [])); return; }
    const was = levels[d - 1], now = [];
    for (let b = 0; b < m; b++) {
      const most = limit(b), top = { a: 0, b: 0, c: most }, t = tau[b]; let list = null, i = cut[b] - 1, s11 = 0, s1l = 0, sll = 0, s1z = 0, slz = 0, szz = 0;
      if (most > 0) for (let a = reach[b]; a >= 0; a--) {
        // The observations between a and b, with time counted from b
        for (; i >= cut[a]; i--) { const L = l[i] - t * o[i]; s11 += o[i] * o[i]; s1l += o[i] * L; sll += L * L; s1z += o[i] * z[i]; slz += L * z[i]; szz += z[i] * z[i]; }
        const from = was[a]; if (!from.length) continue;
        // The line between the two joinpoints is set by its heights u at a and v at b, and its error is
        // AA u² + BB v² + 2 AB u v - 2 Az u - 2 Bz v + szz
        const D = x[spots[b]] - x[spots[a]], AA = sll / (D * D), BB = s11 + 2 * s1l / D + AA, AB = -s1l / D - AA, Az = -slz / D, Bz = s1z + slz / D;
        for (let k = 0; k < from.length; k++) {
          const p = from[k], A = p.a + AA, e = p.b - 2 * Az, qa = BB - AB * AB / A, qb = -2 * Bz - AB * e / A, qc = p.c + szz - e * e / (4 * A);
          if (qc - qb * qb / (4 * qa) < most && wins(list ??= [{ lo: -Infinity, hi: Infinity, p: top }], qa, qb, qc, tol)) list = lower(list, { a: qa, b: qb, c: qc, from: a, piece: k }, tol);
        }
      }
      now.push(list ? [...new Set(list.map(v => v.p))].filter(p => p !== top) : []);
      yield (b + 1) / m;
    }
    levels.push(now);
  }
  // The error of the whole series for each parabola of a level, with a straight line after its last joinpoint
  const whole = d => levels[d].flatMap((pieces, b) => pieces.map((p, k) => { const A = p.a + last[b].a, B = p.b + last[b].b; return [p.c + last[b].c - B * B / (4 * A), b, k]; }));
  const walk = (d, b, k) => { const set = []; for (; d >= 0; d--) { set.unshift(b); const p = levels[d][b][k]; b = p.from; k = p.piece; } return set; };
  return { levels, grow, whole, walk, last, cut };
}
// The best set of each size, as trying every set finds it. Sets that are equally good within rounding count as the same, and
// then the earliest one is taken, as there. What makes this quick is that most of what could be built is never needed: a start
// of d joinpoints up to a place matters only if its error, plus the least that the rest of the series can add, stays within the
// error of a set that is already known. Such sets come from adding the best single joinpoint to the best smaller set.
function* buildBest(s, g, total, rest) {
  const q = forwards(s, rest), { grow, whole, walk, cut } = builder(q, { ...g, reach: reaches(g) }, 1e-13 * total), slack = TIE * total, at = [[]], fits = set => fitAt(s, set.map(i => g.spots[i])).sse, after = freeLines(q, g.most);
  const allowed = set => set.every((v, i) => !i || g.next[set[i - 1]] <= v), plus = (set, v) => [...set, v].sort((u, w) => u - w);
  // The best place for one more joinpoint in a set. What it explains is its share of what the set leaves over, once the set is
  // taken out of it as well
  const more = set => {
    const have = [...s.basis]; for (const v of set) have.push(unit(strip(s.hinge(g.spots[v]), have)));
    const left = strip(rest, have); let gain = -1, which = null;
    for (let v = 0; v < g.m; v++) { if (set.includes(v) || !allowed(plus(set, v))) continue; const h = strip(s.hinge(g.spots[v]), have), size = dot(h, h), part = dot(h, left); if (size > 1e-12 && part * part / size > gain) { gain = part * part / size; which = v; } }
    return which === null ? [Infinity, null] : [fits(plus(set, which)), plus(set, which)];
  };
  // known[k] is the error of some set of k joinpoints, so the best set of that size is no worse
  const known = new Array(g.most + 1).fill(total); for (let k = 1, set = []; k <= g.most && set; k++) { const [sse, all] = more(set); set = all; if (all) known[k] = Math.min(total, sse); }
  for (let d = 0; d < g.most; d++) {
    if (d && at[d]) { const [sse] = more(at[d]); known[d + 1] = Math.min(known[d + 1], sse); }
    // A start of d + 1 joinpoints that ends at b can become a set of k, with k - d - 1 joinpoints after b
    for (const part of grow(b => { let limit = -Infinity; for (let k = d + 1; k <= g.most; k++) limit = Math.max(limit, known[k] - after[k - d - 1][cut[b]]); return limit + slack; })) yield (d + part) / g.most;
    const ends = whole(d), least = Math.min(Infinity, ...ends.map(e => e[0]));
    const close = ends.filter(e => e[0] <= least + slack).map(e => walk(d, e[1], e[2])).sort((u, v) => { for (let i = 0; i < u.length; i++) if (u[i] !== v[i]) return u[i] - v[i]; return 0; });
    at.push(close[0] ?? null); if (close[0]) known[d + 1] = Math.min(known[d + 1], least);
  }
  return at;
}
// For each joinpoint of a model, the first and the last place that it has in any set whose error is at most the limit. The
// series is built from the start and from the end, and the two meet at each place.
function* buildRanges(s, g, k, total, rest, limit) {
  const q = forwards(s, rest), back = backwards(q), tol = 1e-13 * total, slack = TIE * total, F = builder(q, { ...g, reach: reaches(g) }, tol, 1), B = builder(back, turned(g, s.n), tol, 0), after = freeLines(q, k), before = freeLines(back, k);
  for (let d = 0; d < k; d++) {
    for (const part of F.grow(b => limit - after[k - d - 1][F.cut[b]] + slack)) yield (d + part) / (2 * k);
    for (const part of B.grow(b => limit - before[k - d - 1][B.cut[b]] + slack)) yield (k + d + part) / (2 * k);
  }
  const low = new Array(k).fill(Infinity), high = new Array(k).fill(-Infinity);
  for (let i = 0; i < k; i++) for (let b = 0; b < g.m; b++) {
    const ahead = F.levels[i][b], behind = B.levels[k - i - 1][g.m - 1 - b]; let least = Infinity;
    for (const f of ahead) for (const e of behind) { const A = f.a + e.a, v = f.b + e.b, cost = f.c + e.c - v * v / (4 * A); if (cost < least) least = cost; }
    if (least <= limit) { low[i] = Math.min(low[i], b); high[i] = Math.max(high[i], b); }
  }
  return { low, high };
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
  const take = s.window(after(edges[i]), after(edges[i + 2])), basis = []; for (const c of s.aux ?? s.fixed) { const whole = take(c), v = strip(whole, basis); if (dot(v, v) > 1e-12 * dot(whole, whole)) basis.push(unit(v)); }
  return { take, basis };
}
// How plainly the weakest joinpoint of a model shows, measured against the scatter around the largest model
function plainness(s, fit, scatter) {
  const edges = [-1, ...fit.joins, s.n - 1];
  return fit.k ? Math.min(...fit.joins.map((j, i) => { const { basis, take } = near(s, edges, i), z = strip(take(s.hinge(j)), basis); return fit.b[i + 2] ** 2 * dot(z, z) / scatter; })) : 0;
}
// BIC, the stricter BIC3, the weighted BIC that sits between them, and the modified BIC. The lowest score wins.
export function score(s, fits) {
  const n = s.z.length, cost = Math.log(n) / n, p = s.counted ?? s.parameters;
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
  const largest = fits.at(-1), scatter = largest.sse / (s.z.length - (s.counted ?? s.parameters) - 2 * largest.k), one = plainness(s, a, scatter), two = plainness(s, b, scatter);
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
  // NCI's program shuffles what is left after the trend alone, so the jump is still in it
  const rest = s.program && small.jump !== undefined ? Float64Array.from(small.rest, (v, i) => v + small.jump * s.fixed[2][i]) : small.rest;
  const fit = Float64Array.from(s.z, (v, i) => v - rest[i]), roll = dice(seed), all = s.z.length, order = Array(all);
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
      const y = strip(fit.map((v, i) => v + rest[order[i]]), s.basis);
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
// lines for each segment, without the points that sit on the joinpoints. With a jump whose size is estimated, the segment
// that holds the jump has it in its line, as the paper of the jump model says (Chen and others 2020), and the error of the jump
// comes from that line too. NCI's program takes the errors of the slopes from lines without the jump instead. With jumpAs
// "program" this does the same, which gives the numbers of the program.
function apart(s, fit) {
  const edges = [-1, ...fit.joins, s.n], leap = s.fixed.slice(2), plain = { sse: 0, df: 0, spread: [] }, full = { sse: 0, df: 0, spread: [] }; let room = 0;
  for (let i = 0; i <= fit.k; i++) {
    const take = v => v.slice(after(edges[i]), before(edges[i + 1])), y = take(s.z), ones = unit(take(s.ones)), line = take(s.line);
    for (const [into, extra] of leap.length ? [[plain, []], [full, leap]] : [[plain, []]]) {
      const basis = [ones];
      for (const c of extra) { const v = take(c), r = strip(v, basis); if (dot(r, r) > 1e-12 * dot(v, v)) basis.push(unit(r)); }
      const r = y.length > 1 ? strip(line, basis) : new Float64Array(1), size = dot(r, r), any = size > 1e-12 * dot(line, line);
      into.sse += dot(strip(y, any ? [...basis, unit(r)] : basis), y); into.df += y.length - Math.min(basis.length + 1, y.length); into.spread.push(any ? size : 0);
    }
    // What this segment knows about the jump beyond its own line. Only the segment that the jump falls into knows anything.
    if (leap.length) { const v = take(leap[0]), slope = y.length > 1 ? strip(line, [ones]) : new Float64Array(1), q = strip(v, dot(slope, slope) > 1e-12 * dot(line, line) ? [ones, unit(slope)] : [ones]); if (dot(q, q) > 1e-12 * dot(v, v)) room = dot(q, q); }
  }
  const use = leap.length && !s.program ? full : plain, last = leap.length ? full : plain;
  return { errors: use.spread.map(size => Math.sqrt(Math.max(s.floor, use.sse) / use.df / size)), df: use.df, jump: room && last.df > 0 ? { se: Math.sqrt(Math.max(s.floor, last.sse) / last.df / room), df: last.df } : null };
}
// With a matrix, or with errors that carry over, the errors of the years go together, so the lines of the segments cannot be fitted
// one by one. They are fitted together instead. Each segment has a level and a slope of its own, and every point that sits on a joinpoint gets a level of its
// own, which leaves that point out. Without correlation this gives the numbers of apart(). links says how the errors of the
// slopes go together, and lines holds what estimates() needs for the intercepts.
function joined(s, fit) {
  const edges = [-1, ...fit.joins, s.n], k = fit.k, leap = s.fixed.slice(2), each = [...Array(k + 1).keys()], level = [], slope = [], columns = []; let hold = -1;
  const column = pick => s.weigh(Float64Array.from(s.x, (v, t) => pick(v, t)));
  for (const i of each) {
    const from = after(edges[i]), to = before(edges[i + 1]), inside = t => t >= from && t < to;
    level[i] = to > from ? columns.push(column((v, t) => inside(t) ? 1 : 0)) - 1 : -1; slope[i] = to - from > 1 ? columns.push(column((v, t) => inside(t) ? v - s.mid : 0)) - 1 : -1;
    if (leap.length && to > from && s.x[from] < s.jump && s.x[to - 1] >= s.jump) hold = i;      // this segment has years before and after the jump
  }
  // The jump as its own segment sees it, so that the levels of the later segments stay their own
  const step = hold < 0 ? null : column((v, t) => t > edges[hold] && t < edges[hold + 1] && v >= s.jump ? 1 : 0);
  for (const j of fit.joins) if (Number.isInteger(j)) columns.push(column((v, t) => t === j ? 1 : 0));
  const read = (list, tail) => {
    const all = tail ? [...list, tail] : list, v = covariance(all), basis = []; for (const c of all) basis.push(unit(strip(c, basis)));
    const rest = strip(s.z, basis), left = s.n - all.length, square = s.given ? 1 : Math.max(s.floor, dot(rest, rest)) / left, at = (a, b) => a < 0 || b < 0 ? NaN : square * v[a][b];
    return { left, df: s.given ? s.free : left, at, last: tail ? Math.sqrt(square * v[all.length - 1][all.length - 1]) : NaN };
  };
  // The jump is part of these lines where its segment can tell it from its own line, unless NCI's way of leaving it out is asked for.
  // A segment of two years around the jump cannot, and then its slope has no error of its own.
  const basis = []; for (const c of columns) basis.push(unit(strip(c, basis)));
  const tail = step && dot(strip(step, basis), step) > 1e-12 * dot(step, step) ? step : null, plain = read(columns), full = tail ? read(columns, tail) : plain, use = s.program ? plain : full, lost = hold >= 0 && !tail && !s.program;
  return { errors: each.map(i => slope[i] < 0 || (lost && i === hold) ? Infinity : Math.sqrt(use.at(slope[i], slope[i]))), df: use.df, links: each.map(i => each.map(j => slope[i] >= 0 && slope[j] >= 0 ? use.at(slope[i], slope[j]) : i === j ? Infinity : 0)),
    lines: { wide: each.map(i => Math.sqrt(use.at(level[i], level[i]) - 2 * s.mid * use.at(level[i], slope[i]) + s.mid ** 2 * use.at(slope[i], slope[i]))), together: each.map(i => use.at(level[i], slope[i]) - s.mid * use.at(slope[i], slope[i])) },
    jump: tail && (s.given || full.left > 0) ? { se: full.last, df: full.df } : null };
}
// Where a segment is too short for a line of its own next to a jump, the errors come from the whole model at once. Then
// the segments share information, and links says how the errors of their slopes go together.
function allAtOnce(s, fit) {
  const v = covariance([s.ones, s.line, ...fit.joins.map(s.hinge), ...s.fixed.slice(2)]), left = s.n - s.parameters - 2 * fit.k, df = s.given ? s.free : left, square = s.given ? 1 : fit.sse / left, each = [...Array(fit.k + 1).keys()];
  const upTo = (i, j) => { let t = 0; for (let a = 1; a <= i + 1; a++) for (let b = 1; b <= j + 1; b++) t += v[a][b]; return square * t; }, links = each.map(i => each.map(j => upTo(i, j)));
  return { errors: each.map(i => Math.sqrt(links[i][i])), df, links, jump: s.fixed.length > 2 ? Math.sqrt(square * v[fit.k + 2][fit.k + 2]) : undefined };
}
// The standard errors of the slopes, their degrees of freedom, how they go together (if they do), and the numbers of the whole
// model at once where those were needed
function errorsOf(s, fit) {
  const leap = s.fixed.length > 2, one = s.dense || s.phi ? joined(s, fit) : apart(s, fit), whole = leap ? allAtOnce(s, fit) : null;
  const use = one && (!leap || s.program || one.df > 0 && one.errors.every(Number.isFinite)) ? one : whole;
  // The jump: from the lines where one of them holds it. Where a joinpoint sits right beside the jump, no line does, and the
  // error comes from the whole model at once. NCI's program then divides by the degrees of freedom that it counts without the jump.
  const jump = !leap ? undefined : one?.jump ?? (s.program && !s.given ? { se: whole.jump * Math.sqrt(whole.df / (s.n - 2 - 2 * fit.k)), df: one && one.df > 0 ? one.df : whole.df } : { se: whole.jump, df: whole.df });
  return { errors: use.errors, df: use.df, links: use.links, lines: use.lines, whole, jump };
}
export function describe(s, fit, level = .95, jumpLevel = level) {
  const slopes = []; let slope = 0; for (let i = 0; i <= fit.k; i++) { slope += fit.b[i + 1]; slopes.push(slope); }
  const { errors, df, links, jump } = errorsOf(s, fit);
  const limit = tLimit(df, level), turn = [0, ...fit.joins, s.n - 1], per = s.linear ? v => v : v => 100 * Math.expm1(v);
  const segments = slopes.map((b, i) => ({ from: s.at(turn[i]), to: s.at(turn[i + 1]), slope: b, se: errors[i], apc: per(b), low: per(b - limit * errors[i]), high: per(b + limit * errors[i]), p: tTail(b / errors[i], df), ...(s.linear ? { linear: true } : {}) }));
  // The height of each segment, so that rate = exp(start + slope * (year - from)), or without exp on the linear scale.
  // With a known ratio the model is in the new way of counting, and the heights go back to the old one.
  let height = fit.b[0] + fit.b[1] * (s.x[0] - s.mid) - (s.ratio === undefined ? 0 : Math.log(s.ratio));
  for (const g of segments) { g.start = height; height += g.slope * (g.to - g.from); }
  const out = { segments, df }; if (links) out.links = links;
  if (s.jump !== undefined) {
    const i = s.x.findIndex(v => v >= s.jump), at = (s.x[i - 1] + s.x[i]) / 2, known = s.ratio !== undefined;
    if (known) out.jump = { at, first: s.x[i], ratio: s.ratio, known };
    else {
      // The interval of the ratio comes from the interval of its logarithm, so it agrees with the test. NCI's program also shows
      // an interval that is the same distance to both sides of the ratio, which is ratioLow and ratioHigh here.
      const { se, df: free } = jump, far = tLimit(free, jumpLevel), size = Math.exp(fit.jump);
      out.jump = { at, first: s.x[i], ratio: size, se: size * se, low: Math.exp(fit.jump - far * se), high: Math.exp(fit.jump + far * se), p: tTail(fit.jump / se, free), value: fit.jump, valueSe: se, df: free, ratioLow: size - far * size * se, ratioHigh: size + far * size * se, ratioP: tTail((size - 1) / (size * se), free) };
    }
  }
  return out;
}
// The numbers of a model as the Model Estimates tab of Joinpoint lists them. Every segment has an intercept, which is the height of
// its line in year 0 on the fitted scale, and a slope. From the second segment on there is also the change of the slope at its start.
// The standard errors of the slopes are those of describe. Where they come from separate lines for each segment, so do those of the
// intercepts, and the error of a change is the root of the summed squares of the errors of its two slopes, as in Joinpoint.
export function estimates(s, fit) {
  const { errors, df, links, lines } = errorsOf(s, fit), k = fit.k, joins = fit.joins.map(s.at), slopes = [], heights = [];
  let slope = 0, height = fit.b[0] - fit.b[1] * s.mid;
  for (let i = 0; i <= k; i++) { slope += fit.b[i + 1]; if (i) height -= fit.b[i + 1] * joins[i - 1]; slopes.push(slope); heights.push(height); }
  const wide = Array(k + 1).fill(NaN), together = Array(k + 1).fill(NaN), changes = Array(k + 1).fill(NaN);
  if (lines) {
    // Lines that were fitted together: the errors of two neighboring slopes go together, which the error of their difference takes in
    lines.wide.forEach((v, i) => { wide[i] = v; together[i] = lines.together[i]; });
    for (let i = 1; i <= k; i++) changes[i] = Math.sqrt(errors[i] ** 2 + errors[i - 1] ** 2 - 2 * links[i][i - 1]);
  } else if (!links) {
    // The same lines as for the slopes: one for each segment, with the jump in the segment that holds it unless it is left out
    const edges = [-1, ...fit.joins, s.n], leap = s.program ? [] : s.fixed.slice(2);
    for (let i = 0; i <= k; i++) {
      const take = v => v.slice(after(edges[i]), before(edges[i + 1])), o = take(s.ones), l = take(s.line), a = dot(o, o), c = dot(l, l);
      if (!(o.length > 1)) continue;
      const columns = [o, l]; for (const j of leap) { const v = take(j), r = strip(v, [unit(o)]); if (dot(r, r) > 1e-12 * dot(v, v)) columns.push(v); }
      const slope = strip(l, columns.filter(q => q !== l).reduce((basis, q) => { const r = strip(q, basis); basis.push(unit(r)); return basis; }, [])), size = dot(slope, slope);
      if (!(size > 1e-12 * c) || !(a > 0)) continue;
      const v = covariance(columns), scatter = errors[i] ** 2 * size;       // the error of the slope squared times its size is the scatter of all segments
      wide[i] = Math.sqrt(scatter * (v[0][0] - 2 * s.mid * v[0][1] + s.mid ** 2 * v[1][1])); together[i] = scatter * (v[0][1] - s.mid * v[1][1]);
    }
    for (let i = 1; i <= k; i++) changes[i] = Math.hypot(errors[i], errors[i - 1]);
  } else {
    const v = covariance([s.ones, s.line, ...fit.joins.map(s.hinge), ...s.fixed.slice(2)]), square = s.given ? 1 : fit.sse / (s.z.length - s.parameters - 2 * k);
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
function* placing(s, fit, { ends = 2, between = 2, level = .95, quick = false } = {}) {
  if (!fit.k) return [];
  const light = places(s, fit.k, ends, between);
  if (quick && canBuild(s, ends, between) && (quick === 'always' || affordable(light) < fit.k)) {
    // A long series: the same intervals without going through every set
    const { m, next, spots } = light, rest = strip(s.z, s.basis), total = dot(rest, rest), df = s.n - s.parameters - 2 * fit.k, first = [0], last = [m - 1], mine = fit.joins.map(j => spots.indexOf(j));
    for (let l = 1; l < fit.k; l++) { first.push(next[first[l - 1]]); let i = last[0]; while (next[i] > last[0]) i--; last.unshift(i); }
    const { low, high } = yield* buildRanges(s, light, fit.k, total, rest, fit.sse * (1 + fit.k / df * fLimit(fit.k, df, level)) + 1e-12 * total);
    return fit.joins.map((j, i) => ({ at: s.at(j), low: s.at(spots[Math.max(first[i], Math.min(low[i], mine[i]) - 1)]), high: s.at(spots[Math.min(last[i], Math.max(high[i], mine[i]) + 1)]) }));
  }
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
export const placeIntervals = (s, fit, options) => finish(placing(s, fit, options));
export const placeIntervalsSlowly = (s, fit, options, pause) => slowly(placing(s, fit, options), pause);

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

// Several groups as one model: the same line for all, or lines that run side by side, each at a height of its own. by gives each
// group a factor for its rows, which is how a group whose rates scatter more counts for less.
function stacked(list, parallel, by) {
  const n = list[0].n, join = parts => { const w = new Float64Array(n * list.length); parts.forEach((v, g) => { w.set(v, g * n); const c = by?.[g] ?? 1; if (c !== 1) for (let i = g * n; i < (g + 1) * n; i++) w[i] *= c; }); return w; }, none = new Float64Array(n);
  const fixed = list[0].fixed.map((_, i) => join(list.map(s => s.fixed[i]))); if (parallel) for (let g = 1; g < list.length; g++) fixed.push(join(list.map((s, i) => i === g ? s.ones : none)));
  const basis = []; for (const c of fixed) basis.push(unit(strip(c, basis)));
  const window = (from, to) => { const each = list.map(s => s.window(from, to)); return v => { const parts = each.map((take, g) => take(v.subarray(g * n, (g + 1) * n))), w = new Float64Array(parts.reduce((sum, q) => sum + q.length, 0)); let at = 0; for (const q of parts) { w.set(q, at); at += q.length; } return w; }; };
  return { n, half: n, x: list[0].x, z: join(list.map(s => s.z)), floor: list.reduce((sum, s, g) => sum + s.floor * (by?.[g] ?? 1) ** 2, 0), at: list[0].at, finer: list[0].finer, linear: list[0].linear, dense: list.some(s => s.dense), window, basis, fixed, ones: fixed[0], line: fixed[1], hinge: j => join(list.map(s => s.hinge(j))), parameters: fixed.length };
}
const together = (a, b, parallel) => stacked([a, b], parallel);
// Do two groups have the same trend? test is "same" for one line for both and "parallel" for lines with the same slopes.
// k is the number of joinpoints in all models. The chance comes from shuffling what the shared model leaves.
// A comparison fits thousands of shuffled series, and for each one it has to try every set of joinpoints. PAIR_LIMIT is how many
// sets times shuffles are still within reach, which is a few minutes. pairWork says how many a comparison would take.
export const PAIR_LIMIT = 5e9;
export function pairWork(n, k, ends = 2, between = 2, draws = 4499) {
  const g = places({ n, finer: 0 }, k, ends, between); let ways = new Array(g.m).fill(1);
  for (let d = 1; d < k; d++) { const sum = new Array(g.m + 1).fill(0); for (let i = g.m - 1; i >= 0; i--) sum[i] = sum[i + 1] + ways[i]; ways = g.next.map(j => sum[j]); }
  return (k ? ways.reduce((u, v) => u + v, 0) : 1) * draws;
}
export async function compare(a, b, { test = 'parallel', k, ends = 2, between = 2, draws = 4499, seed = 7160, pause } = {}) {
  if (a.n !== b.n || a.x.some((v, i) => v !== b.x[i])) throw new Error('Both groups need the same years');
  if (!a.finer && pairWork(a.n, k, ends, between, draws) > PAIR_LIMIT) throw Object.assign(new Error(`Series of ${a.n} points are too long to compare with ${k} joinpoints`), { tooLong: k });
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

// ---- groups that share a trend ----

// How far apart two trends are, as the distance between two clusters of Kim and others (2014): at every point in time that is
// not a joinpoint of either model, the difference between their changes per year without its sign, and then the average of those.
// NCI's help says that its weights allow for unequal spacing without giving them. Here each point counts for the time around it,
// which is the paper's plain average when the points are equally spaced.
export function apartness(s, a, b) {
  const slopes = f => { let v = 0; return Array.from(f.b.slice(1, f.k + 2), d => v += d); }, per = s.linear ? v => v : v => 100 * Math.expm1(v), n = s.n, x = s.x;
  // The change in the segment that holds point i, and whether a joinpoint of either model lies on that point
  const of = (f, i) => per(slopes(f)[f.joins.filter(j => j < i).length]), turn = i => [...a.joins, ...b.joins].some(j => Math.abs(j - i) < 1e-9);
  let sum = 0, all = 0;
  for (let i = 0; i < n; i++) {
    if (turn(i)) continue;
    const w = n < 2 ? 1 : !i ? x[1] - x[0] : i === n - 1 ? x[i] - x[i - 1] : (x[i + 1] - x[i - 1]) / 2;
    sum += w * Math.abs(of(a, i) - of(b, i)); all += w;
  }
  return all ? sum / all : 0;
}
// Groups in a fixed order, such as age groups, are put into clusters of neighbors whose trends run side by side. This is the
// Multi-Group Clustering of NCI's program, after Kim, Luo, Kim, Chen and Feuer (2014). list holds the prepared groups in their order.
// 1. Every stretch of neighboring groups gets one model with lines side by side, for each number of joinpoints, and choose says
//    how many it has. The number that counts is the largest of that one and of what each of its groups gets alone.
// 2. For each number of clusters, the best way to cut the groups into that many stretches leaves the least unexplained in all.
// 3. BIC chooses the number of clusters. It counts a parameter for every cut, two for every joinpoint, one slope for every cluster
//    and one height for every group.
// 4. With worth, clusters whose trends are less than that far apart are not worth telling apart, so the number goes down
//    until all neighbors are at least that far apart. worth is in percentage points per year, or in the unit of the rates on the linear scale.
// own gives every group an error variance of its own, as the paper does: what the group's own model leaves, for each degree of
// freedom. Its rows are divided by that, so that a group whose rates scatter more than their standard errors allow counts for less.
// The answer has a row for each number of clusters with its stretches, their joinpoints and fits, what is left (q), the parameters
// and BIC. best is the number that BIC chooses, final the one after worth, and steps what worth found on the way.
export async function cluster(list, { choose = 'wbic', most, fewest = 0, ends = 2, between = 2, clusters, worth = 0, own = false, pause, ...options } = {}) {
  const size = list.length, first = list[0], n = first.n;
  if (list.some(s => s.n !== n || s.x.some((v, i) => v !== first.x[i]))) throw new Error('Every group needs the same years');
  if (list.some(s => s.parameters !== 2)) throw new Error('Groups are clustered with the standard model, without a jump');
  const room = Math.max(0, Math.min(roomFor(n, ends, between), Math.floor((n - 3) / 3))), limit = Math.min(room, typeof choose === 'number' ? choose : most ?? usualMost(n)), found = list.map(() => []), all = size * (size + 1) / 2; let done = 0;
  const fitted = async (c, by = 1) => {
    const fits = score(c, search(c, limit, ends, between)), { k } = await pick(c, fits, choose, { ends, between, fewest: Math.min(fewest, fits.at(-1).k), ...options, ...pause ? { pause: () => pause(done / all) } : {} });
    if (pause) await pause(++done / all);
    return { k, fits: fits.map(f => ({ k: f.k, joins: f.joins, b: f.b, sse: f.sse * by })) };
  };
  // Each group alone comes first, because its own scatter is what the weights of the paper are made of
  for (let g = 0; g < size; g++) found[g][g] = await fitted(list[g]);
  // scatter is what the model of each group leaves for each degree of freedom. With standard errors as weights it is 1 where the
  // rates scatter as much as those errors say, and more where they scatter more.
  const scatter = list.map((s, g) => { const f = found[g][g].fits[found[g][g].k], df = n - s.parameters - 2 * f.k; return df > 0 ? f.sse / df : NaN; }), weight = scatter.map(v => own && v > 0 ? 1 / v : 1);
  if (own) for (let g = 0; g < size; g++) for (const f of found[g][g].fits) f.sse *= weight[g];
  for (let i = 0; i < size; i++) for (let j = i + 1; j < size; j++) found[i][j] = await fitted(stacked(list.slice(i, j + 1), true, own ? weight.slice(i, j + 1).map(Math.sqrt) : undefined));
  const best = (i, j) => { const { fits, k } = found[i][j]; let top = k; for (let g = i; g <= j; g++) top = Math.max(top, found[g][g].k); return fits[Math.min(top, fits.length - 1)]; };
  // least[m][j] is the least that the first j + 1 groups leave in m + 1 clusters, and from[m][j] is where the last of those starts
  const top = Math.max(1, Math.min(clusters ?? size, size)), least = [], from = [];
  for (let m = 0; m < top; m++) {
    least[m] = new Array(size).fill(Infinity); from[m] = new Array(size).fill(-1);
    for (let j = m; j < size; j++) for (let i = m ? m : 0; i <= (m ? j : 0); i++) { const q = (m ? least[m - 1][i - 1] : 0) + best(i, j).sse; if (q < least[m][j] - 1e-12 * q) { least[m][j] = q; from[m][j] = i; } }
  }
  const total = size * n, rows = [];
  for (let m = 0; m < top; m++) {
    const parts = []; for (let j = size - 1, l = m; l >= 0; l--) { const i = from[l][j]; parts.unshift([i, j]); j = i - 1; }
    const fits = parts.map(([i, j]) => best(i, j)), q = fits.reduce((sum, f) => sum + f.sse, 0), joinpoints = fits.map(f => f.k), parameters = m + 2 * joinpoints.reduce((a, b) => a + b, 0) + (m + 1) + size;
    rows.push({ clusters: m + 1, parts, joinpoints, fits, q, parameters, bic: Math.log(q / total) + parameters * Math.log(total) / total });
  }
  const chosen = rows.reduce((a, b) => b.bic < a.bic - 1e-12 ? b : a).clusters, steps = []; let final = chosen;
  if (worth > 0) for (;;) {
    const row = rows[final - 1], gaps = row.fits.slice(1).map((f, i) => apartness(first, row.fits[i], f)), passed = gaps.every(d => d >= worth);
    steps.push({ clusters: final, gaps, passed }); if (passed || final === 1) break; final--;
  }
  return { groups: size, points: n, alone: list.map((_, g) => found[g][g].k), scatter, rows, best: chosen, final, steps };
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
// With a matrix there is also matrix: how the scatter around the trend compares with what the matrix says, with a chi-square test.
export async function trend({ years, rates, errors }, { choose = 'wbic', most, ends = 2, between = 2, scale, phi = 0, jump, ratio, spread, finer, spacing, jumpAs, cov, errorsAs, designDf, ranges = [], intervals = 'parametric', worth = 0, draws, seed, fewest = 0, level = .95, levels = {}, resamples, reseed, ...options } = {}) {
  if (cov) phi = 0;
  const ready = phi => prepare(years, rates, errors, { scale, phi, jump, ratio, spread, finer, spacing, jumpAs, cov, errorsAs, designDf }); let s = ready(phi === 'estimate' ? 0 : phi); const room = roomFor(s.n, ends, between), fixed = typeof choose === 'number';
  const limit = fixed ? Math.min(choose, room) : Math.min(most ?? usualMost(s.n), room);
  // A series too long for trying every set is built knot by knot, unless the permutation test or resampling has to fit it thousands of times
  const quick = choose !== 'shuffle' && intervals !== 'resampled', look = model => searchSlowly(model, limit, ends, between, quick, options.pause);
  if (phi === 'estimate') { const largest = (await searchSlowly(s, Math.min(most ?? usualMost(s.n), room), ends, between, quick, options.pause)).at(-1); s = ready(carryOver(s, largest)); }
  const fits = score(s, await look(s)), low = Math.min(fewest, fits.at(-1).k);
  let { k, tests } = await pick(s, fits, choose, { ends, between, fewest: low, ...(draws ? { draws } : {}), ...(seed ? { seed } : {}), ...options });
  const first = k;
  if (worth && !fixed) while (k > low && describe(s, fits[k]).segments.some((g, i, list) => i && Math.abs(g.apc - list[i - 1].apc) < worth)) k--;
  // The joinpoints, the averages and the jump can each have a level of their own, as in NCI's program
  const own = { places: levels.places ?? level, means: levels.means ?? level, jump: levels.jump ?? level };
  const fit = fits.find(f => f.k === k), said = describe(s, fit, level, own.jump), { segments, df, links } = said, whole = [s.x[0], s.x[s.n - 1]], all = [whole, ...ranges], means = all.map(([from, to]) => average(segments, df, from, to, links, own.means));
  const places = await placeIntervalsSlowly(s, fit, { ends, between, level: own.places, quick }, options.pause);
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
  out.check = { lag1, limit: edge, flagged: lag1 > edge && !s.phi && !s.dense };
  // With a matrix: is the scatter around the trend what the matrix says it should be? 1 means exactly that
  if (s.dense) { const left = s.n - s.parameters - 2 * k; out.matrix = { scatter: left > 0 ? fit.sse / left : NaN, df: left, p: left > 0 ? chiTail(fit.sse, left) : NaN, given: s.given }; }
  if (out.check.flagged && !fixed && choose !== 'shuffle') { const again = ready(carryOver(s, fits.at(-1))); out.check.other = (await pick(again, score(again, await look(again)), choose, { fewest: low })).k; }
  return out;
}
