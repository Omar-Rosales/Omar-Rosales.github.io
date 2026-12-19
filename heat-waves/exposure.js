// Works out the heat that a place had between two dates.

const DAY = 864e5;
export const yearOf = n => new Date(n * DAY).getUTCFullYear(), firstDay = year => Date.UTC(year, 0, 1) / DAY, summerStart = year => Date.UTC(year, 4, 1) / DAY;
export const SUMMER = 153; // May 1 to September 30

// The bits that each summer day carries: the day was in the hottest 5% or 10% of summer days for that county, or the night was
export const HOT = { 5: 1, 10: 2 }, NIGHT = { 5: 4, 10: 8 };

// Runs of hot days in one summer. Gives a list of [first, last], counted from May 1.
export function waves(flags, bit, shortest = 2) {
  const out = []; let from = -1;
  for (let d = 0; d <= flags.length; d++) {
    if (d < flags.length && flags[d] & bit) { if (from < 0) from = d; continue; }
    if (from >= 0 && d - from >= shortest) out.push([from, d - 1]);
    from = -1;
  }
  return out;
}

// year(y) gives { heat, low, flags } for one county: heat index and nightly low in °F for every day of the year, and the bits for the summer
export function exposure(year, from, to, { level = 5, shortest = 2 } = {}) {
  const r = { days: 0, meanHeat: NaN, maxHeat: NaN, meanLow: NaN, hotDays: 0, hotNights: 0, waves: 0, waveDays: 0, longest: 0, over90: 0, over100: 0 };
  let heat = 0, low = 0, max = -Infinity;
  for (let y = yearOf(from); y <= yearOf(to); y++) {
    const at = year(y); if (!at) continue;
    const zero = firstDay(y), a = Math.max(0, from - zero), b = Math.min(at.heat.length - 1, to - zero);
    for (let d = a; d <= b; d++) { const h = at.heat[d]; r.days++; heat += h; low += at.low[d]; if (h > max) max = h; if (h >= 90) r.over90++; if (h >= 100) r.over100++; }
    const s = summerStart(y) - zero, c = Math.max(0, a - s), e = Math.min(at.flags.length - 1, b - s);
    for (let d = c; d <= e; d++) { if (at.flags[d] & HOT[level]) r.hotDays++; if (at.flags[d] & NIGHT[level]) r.hotNights++; }
    // A heat wave counts when any of its days falls in the period, and only those days are added up
    for (const [p, q] of waves(at.flags, HOT[level], shortest)) { const n = Math.min(q, e) - Math.max(p, c) + 1; if (n > 0) { r.waves++; r.waveDays += n; r.longest = Math.max(r.longest, n); } }
  }
  if (r.days) { r.meanHeat = heat / r.days; r.meanLow = low / r.days; r.maxHeat = max; }
  return r;
}
