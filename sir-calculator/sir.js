// Standardized incidence and mortality ratios by the indirect method, with confidence intervals and a p-value.
// Nothing here touches the page or the network. sir_calculator.py does the same in Python.

// ---- the gamma function and the share of a gamma distribution below a value ----
function lnGamma(x) {
  const c = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < .5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  x -= 1; let a = .99999999999980993; const t = x + 7.5;
  for (let i = 0; i < 8; i++) a += c[i] / (x + i + 1);
  return .5 * Math.log(2 * Math.PI) + (x + .5) * Math.log(t) - t + Math.log(a);
}
// P(a, x): a series below a + 1 and a continued fraction above it
export function gammaBelow(a, x) {
  if (!(x > 0)) return 0;
  const front = Math.exp(a * Math.log(x) - x - lnGamma(a));
  if (x < a + 1) { let term = 1 / a, sum = term; for (let n = 1; n < 100000; n++) { term *= x / (a + n); sum += term; if (term < sum * 1e-17) break; } return Math.min(1, front * sum); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let n = 1; n < 100000; n++) { const an = -n * (n - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const step = d * c; h *= step; if (Math.abs(step - 1) < 1e-16) break; }
  return Math.max(0, 1 - front * h);
}
// The value below which a share p of a gamma distribution with shape a lies. Bisection between two values on either side.
function gammaAt(p, a) {
  if (p <= 0) return 0;
  let lo = 0, hi = a + 10 * Math.sqrt(a) + 40; while (gammaBelow(a, hi) < p) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > 1e-15 * hi; i++) { const mid = (lo + hi) / 2; if (gammaBelow(a, mid) < p) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
// The normal value that cuts off both tails for a confidence level: its square is a chi-square value with one degree of freedom
export const zFor = level => Math.sqrt(2 * gammaAt(level, .5));

// ---- Poisson probabilities for a count k when mu are expected ----
const atMost = (k, mu) => k < 0 ? 0 : mu <= 0 ? 1 : 1 - gammaBelow(k + 1, mu);
const exactly = (k, mu) => mu <= 0 ? +(k === 0) : Math.exp(k * Math.log(mu) - mu - lnGamma(k + 1));
const middle = (k, mu) => atMost(k - 1, mu) + exactly(k, mu) / 2;

export const METHODS = ['exact', 'midp', 'byar', 'root'];

// The limits for the expected number of cases itself, given the observed count. Divide by the expected count for the ratio.
export function countLimits(observed, level = .95, method = 'exact') {
  const tail = (1 - level) / 2, o = observed;
  if (method === 'exact') return [o > 0 ? gammaAt(tail, o) : 0, gammaAt(1 - tail, o + 1)];
  if (method === 'midp') {
    const solve = target => { let lo = 0, hi = o + 10 * Math.sqrt(o + 1) + 40; if (middle(o, 0) <= target) return 0; while (middle(o, hi) > target) hi *= 2; for (let i = 0; i < 200 && hi - lo > 1e-15 * hi; i++) { const mid = (lo + hi) / 2; if (middle(o, mid) > target) lo = mid; else hi = mid; } return (lo + hi) / 2; };
    return [solve(1 - tail), solve(tail)];
  }
  const z = zFor(level);
  if (method === 'byar') return [o > 0 ? Math.max(0, o * (1 - 1 / (9 * o) - z / (3 * Math.sqrt(o))) ** 3) : 0, (o + 1) * (1 - 1 / (9 * (o + 1)) + z / (3 * Math.sqrt(o + 1))) ** 3];
  if (method === 'root') return [Math.sqrt(o) > z / 2 ? (Math.sqrt(o) - z / 2) ** 2 : 0, (Math.sqrt(o) + z / 2) ** 2];
  throw new Error(`Unknown method ${method}`);
}

// Two-sided p-value for the observed count against the expected one: twice the smaller tail, or its mid-P version
export function pValue(observed, expected, method = 'exact') {
  if (!(expected > 0)) return NaN;
  const low = method === 'midp' ? middle(observed, expected) : atMost(observed, expected);
  const high = method === 'midp' ? 1 - atMost(observed, expected) + exactly(observed, expected) / 2 : 1 - atMost(observed - 1, expected);
  return Math.min(1, 2 * Math.min(low, high));
}

// What one group would have if it had the reference rates: the sum over the rows of its people times the reference rate
export function expectedCases(population, rates) {
  let sum = 0; for (let i = 0; i < population.length; i++) sum += population[i] * rates[i];
  return sum;
}

export function ratio(observed, expected, { level = .95, method = 'exact' } = {}) {
  if (!(expected > 0)) return { observed, expected, sir: NaN, low: NaN, high: NaN, p: NaN };
  const [low, high] = countLimits(observed, level, method);
  return { observed, expected, sir: observed / expected, low: low / expected, high: high / expected, p: pValue(observed, expected, method) };
}
