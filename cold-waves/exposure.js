// What a winter is, and the cold that a place had between two dates. Nothing here needs the network.

const DAY = 864e5;
// The marks that each winter day carries: among the coldest 5% or 10% of winter days for that county by its mean temperature or by its low,
// and whether the low was at 32 °F or under, the high was at 32 °F or under, and the low was at 0 °F or under
export const COLD = { 5: 1, 10: 2 }, NIGHT = { 5: 4, 10: 8 }, FROST = 16, ICE = 32, ZERO = 64;

// A winter runs from November 1 to March 31 and has the number of the year in which it ends. Days are counted from January 1, 1970.
export const winterStart = w => Date.UTC(w - 1, 10, 1) / DAY, winterEnd = w => Date.UTC(w, 2, 31) / DAY, winterLength = w => winterEnd(w) - winterStart(w) + 1;
export const winterName = w => `${w - 1}-${String(w % 100).padStart(2, '0')}`;
// The winter that a day is in. From April to October it is the one that ended before the day.
export const winterOf = n => { const d = new Date(n * DAY); return d.getUTCFullYear() + (d.getUTCMonth() >= 10 ? 1 : 0); };
export const isWinter = n => { const m = new Date(n * DAY).getUTCMonth(); return m >= 10 || m <= 2; };

// Runs of cold days in one winter. Gives a list of [first, last], counted from November 1.
export function waves(flags, bit, shortest = 2) {
  const out = []; let from = -1;
  for (let d = 0; d <= flags.length; d++) {
    if (d < flags.length && flags[d] & bit) { if (from < 0) from = d; continue; }
    if (from >= 0 && d - from >= shortest) out.push([from, d - 1]);
    from = -1;
  }
  return out;
}

// winter(w) gives { low, high, flags } for one county: °F and the marks of every day from November 1, as far as the winter has come.
// The months from April to October have no numbers, so a period only counts its winter days. known tells how many of them have numbers.
export function exposure(winter, from, to, { level = 5, shortest = 2 } = {}) {
  const r = { days: to - from + 1, winterDays: 0, known: 0, mean: NaN, meanLow: NaN, lowest: NaN, coldDays: 0, coldNights: 0, waves: 0, waveDays: 0, longest: 0, frost: 0, ice: 0, zero: 0 };
  let mean = 0, low = 0, least = Infinity;
  for (let w = winterOf(from); w <= winterOf(to); w++) {
    const zero = winterStart(w), a = Math.max(0, from - zero), b = Math.min(winterLength(w) - 1, to - zero); if (b < a) continue;
    r.winterDays += b - a + 1; const at = winter(w); if (!at) continue; const e = Math.min(b, at.low.length - 1);
    for (let d = a; d <= e; d++) {
      const l = at.low[d], f = at.flags[d]; r.known++; low += l; mean += (l + at.high[d]) / 2; if (l < least) least = l;
      if (f & COLD[level]) r.coldDays++; if (f & NIGHT[level]) r.coldNights++; if (f & FROST) r.frost++; if (f & ICE) r.ice++; if (f & ZERO) r.zero++;
    }
    // A cold wave counts when any of its days falls in the period, and only those days are added up
    for (const [p, q] of waves(at.flags, COLD[level], shortest)) { const n = Math.min(q, e) - Math.max(p, a) + 1; if (n > 0) { r.waves++; r.waveDays += n; r.longest = Math.max(r.longest, n); } }
  }
  if (r.known) { r.mean = mean / r.known; r.meanLow = low / r.known; r.lowest = least; }
  return r;
}
