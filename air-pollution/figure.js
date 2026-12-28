// The chart that only this tool has: the twelve months of one year, over the same months of the other years
import { niceStep } from '../places/chart.js';

const INK = '#12151b', SOFT = '#565e6c', GRID = '#e5e8ee', AXIS = '#9299a6', FAINT = '#c9cfd9';
const r1 = v => Math.round(v * 10) / 10, SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// now: the twelve months of the chosen year, others: the same for every other year, country: the country in the chosen year. A month without a number is null.
export function byMonth(p, { now, others = [], country, color, text, names }, { x, y, width, height, size }, measure) {
  const all = [...now, ...(country ?? []), ...others.flat()].filter(v => v !== null), high = Math.max(10, ...all), gap = niceStep(high, 5), ceiling = Math.ceil(high / gap - 1e-9) * gap, ticks = Array.from({ length: Math.round(ceiling / gap) + 1 }, (_, i) => i * gap);
  const left = x + Math.max(...ticks.map(t => measure(text(t, true), size))) + 10, right = x + width, head = y + size * 1.2, foot = y + height - size * 1.9, each = (right - left) / 12, at = v => foot - v / ceiling * (foot - head), middle = m => left + (m + .5) * each;
  for (const t of ticks) { p.line(left, at(t), right, at(t), t ? GRID : AXIS); p.put(text(t, true), left - 8, at(t) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  const path = list => { let d = '', pen = false; list.forEach((v, m) => { if (v === null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${r1(middle(m))} ${r1(at(v))}`; pen = true; }); return d; };
  for (const o of others) p.out.push(`<path d="${path(o)}" fill="none" stroke="${FAINT}" stroke-width="1.1" stroke-linejoin="round"/>`);
  if (country) p.out.push(`<path d="${path(country)}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round" stroke-dasharray="1 5" stroke-linecap="round"/>`);
  p.out.push(`<path d="${path(now)}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`);
  now.forEach((v, m) => { if (v !== null) p.out.push(`<circle cx="${r1(middle(m))}" cy="${r1(at(v))}" r="${r1(size * .24)}" fill="${color}" stroke="#fff" stroke-width="1.4"/>`); });
  const narrow = each < measure('May', size) + 6; SHORT.forEach((name, m) => { if (!narrow || m % 2 === 0) p.put(name, middle(m), foot + size * 1.45, { size, anchor: 'middle', fill: SOFT }); });
  // The highest month of the chosen year carries its number
  const known = now.map((v, m) => [v, m]).filter(([v]) => v !== null);
  if (known.length) { const [v, m] = known.reduce((a, b) => b[0] > a[0] ? b : a), t = text(v), w = measure(t, size * 1.12) / 2 + 3; p.put(t, Math.min(right - w, Math.max(left + w, middle(m))), Math.max(head - size * .1, at(v) - size * .75), { size: size * 1.12, anchor: 'middle', bold: true, halo: true }); }
  if (names) { p.out.push(`<path d="M${r1(right - 150)} ${r1(head + 4)}h26" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>`, `<path d="M${r1(right - 150)} ${r1(head + 4 + size * 1.5)}h26" stroke="${INK}" stroke-width="1.8" stroke-dasharray="1 5" stroke-linecap="round"/>`, `<path d="M${r1(right - 150)} ${r1(head + 4 + size * 3)}h26" stroke="${FAINT}" stroke-width="1.4"/>`); names.forEach((n, i) => p.put(n, right - 116, head + 4 + size * (.35 + 1.5 * i), { size, fill: SOFT })); }
  return { find: px => Math.min(11, Math.max(0, Math.floor((px - left) / each))), middle, at };
}
