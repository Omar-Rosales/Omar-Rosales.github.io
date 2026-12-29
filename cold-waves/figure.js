// Draws the two charts of a county: every winter since 1951-52, and one winter day by day
import { COLD, NIGHT, waves } from './exposure.js';

const INK = '#12151b', SOFT = '#565e6c', GRID = '#e5e8ee', WAVE = '#1d4fd7', COLDER = '#86b6f6', OTHER = '#ced4de', NIGHTS = '#0e7c86', BAR = '#4b86e8', CHOSEN = '#0c2c8a';
export const COLORS = { WAVE, COLDER, OTHER, NIGHTS, BAR };
const r1 = v => Math.round(v * 10) / 10;
// Round steps for an axis, at most `most` of them
const step = (range, most) => [1, 2, 5, 10, 20, 25, 50, 100].find(s => range / s <= most) || 200;
// A minus sign that is as wide as a plus sign
export const degrees = v => `${v < 0 ? '\u2212' : ''}${Math.abs(v)}`;

// values: one number for each winter. periods: [{ from, to, average, text, label }] get a bracket over their bars. floor is where the bars start.
// A winter has the number of the year in which it ends, and that year stands under its bar.
export function winters(p, { values, first, year, periods, floor = 0 }, { x, y, width, height, size }, measure) {
  const n = values.length, top = Math.max(floor + 5, ...values), gap = step(top - floor, 5), ceiling = Math.ceil(top / gap) * gap, base = Math.floor(floor / gap) * gap;
  const left = x + Math.max(measure(degrees(ceiling), size), measure(degrees(base), size)) + 10, right = x + width, head = y + size * 3.3, foot = y + height - size * 1.7, each = (right - left) / n;
  const at = v => foot - (v - base) / (ceiling - base) * (foot - head), bar = Math.max(1.5, each - Math.max(1, each * .22));
  for (let v = base; v <= ceiling; v += gap) { p.line(left, at(v), right, at(v), v === base ? '#9299a6' : GRID); p.put(degrees(v), left - 8, at(v) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  values.forEach((v, i) => { if (v > base) p.box(left + i * each + (each - bar) / 2, at(v), bar, foot - at(v), first + i === year ? CHOSEN : BAR); });
  for (let t = Math.ceil(first / 10) * 10; t < first + n; t += 10) p.put(t, left + (t - first + .5) * each, foot + size * 1.4, { size, anchor: 'middle', fill: SOFT });
  for (const q of periods) {
    const a = left + (q.from - first) * each + 1, b = left + (q.to - first + 1) * each - 1, line = y + size * 2.5, half = Math.max(measure(q.label, size), measure(q.text, size)) / 2, mid = Math.min(right - half, Math.max(left + half, (a + b) / 2));
    p.put(q.label, mid, y + size * .85, { size, anchor: 'middle', fill: SOFT }); p.put(q.text, mid, y + size * 2.1, { size, anchor: 'middle', bold: true });
    p.out.push(`<path d="M${r1(a)} ${r1(line + 4)}V${r1(line)}H${r1(b)}V${r1(line + 4)}" fill="none" stroke="${INK}" stroke-width="1.2"/>`);
    p.line(a, at(q.average), b, at(q.average), '#fff', 5, ' opacity=".85"'); p.line(a, at(q.average), b, at(q.average), INK, 2);
  }
  return { left, right, each, head, foot, at, find: px => { const i = Math.floor((px - left) / each); return i >= 0 && i < n ? first + i : null; }, middle: t => left + (t - first + .5) * each };
}

// low and high hold the days of one winter from November 1 as far as it has come, flags their marks, and limit the mean temperature that a cold day stays under.
// length is 151 days, or 152 with a February 29.
export function days(p, { low, high, flags, length, limit, level, shortest, limitText, lengthText }, { x, y, width, height, size }, measure) {
  const n = low.length, bottom = Math.floor((Math.min(...low, limit) - 3) / 10) * 10, ceiling = Math.ceil((Math.max(...high, limit) + 4) / 10) * 10, gap = step(ceiling - bottom, 5);
  const left = x + Math.max(measure(`${degrees(ceiling)}°`, size), measure(`${degrees(bottom)}°`, size)) + 10, right = x + width, head = y + size * .6, track = y + height - size * 2.6, foot = track - 8, each = (right - left) / length;
  const at = v => foot - (v - bottom) / (ceiling - bottom) * (foot - head), bar = Math.max(1.1, each - Math.max(.5, each * .22)), place = d => left + d * each;
  for (let v = Math.ceil(bottom / gap) * gap; v <= ceiling; v += gap) { p.line(left, at(v), right, at(v), GRID); p.put(`${degrees(v)}°`, left - 8, at(v) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  const runs = waves(flags, COLD[level], shortest), inWave = new Uint8Array(length); for (const [a, b] of runs) inWave.fill(1, a, b + 1);
  const paths = { [OTHER]: '', [COLDER]: '', [WAVE]: '', [NIGHTS]: '' }, piece = (c, d, a, b) => { paths[c] += `M${r1(place(d) + each / 2)} ${r1(a)}V${r1(b)}`; };
  for (let d = 0; d < n; d++) { piece(inWave[d] ? WAVE : flags[d] & COLD[level] ? COLDER : OTHER, d, at(low[d]), Math.min(at(high[d]), at(low[d]) - 1.5)); if (flags[d] & NIGHT[level]) piece(NIGHTS, d, track, track + size * .6); }
  for (const [c, d] of Object.entries(paths)) if (d) p.out.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${r1(bar)}"/>`);
  p.line(left, at(limit), right, at(limit), INK, 1.4, ' stroke-dasharray="5 4"');
  p.line(left, track + size * .6 + 1, right, track + size * .6 + 1, '#bac1cc');
  // The limit is named under its line, at the end of the winter where fewer days come down to it
  const room = measure(limitText, size), reach = (a, b) => { let m = Infinity; for (let d = Math.max(0, a); d < Math.min(n, b); d++) m = Math.min(m, low[d]); return m; }, span = Math.ceil(room / each) + 1;
  const early = reach(0, span) > reach(length - span, length) && n > 0;
  p.put(limitText, early ? left + 3 : right, Math.min(at(limit) + size * 1.15, foot - 2), { size, anchor: early ? 'start' : 'end', halo: true });
  const longest = runs.reduce((a, b) => !a || b[1] - b[0] > a[1] - a[0] ? b : a, null);
  if (longest && lengthText) {
    let peak = -Infinity; const [a, b] = longest; for (let d = a; d <= b; d++) peak = Math.max(peak, high[d]);
    const text = lengthText(b - a + 1), wide = measure(text, size) / 2, up = Math.max(at(peak) - 7, head + size), mid = Math.min(right - wide, Math.max(left + wide, (place(a) + place(b + 1)) / 2));
    p.line(place(a), up, place(b + 1), up, WAVE, 2); p.put(text, mid, up - 5, { size, anchor: 'middle', bold: true, halo: true });
  }
  const months = [['November', 'Nov', 30], ['December', 'Dec', 31], ['January', 'Jan', 31], ['February', 'Feb', length - 123], ['March', 'Mar', 31]]; let from = 0;
  for (const [long, brief, long_] of months) { const name = measure(long, size) < long_ * each - 6 ? long : brief; p.put(name, place(from + long_ / 2), y + height - size * .35, { size, anchor: 'middle', fill: SOFT }); if (from) p.line(place(from), track + size * .6 + 1, place(from), track + size * .6 + 6, '#bac1cc'); from += long_; }
  return { left, right, each, head, foot, at, runs, find: px => { const d = Math.floor((px - left) / each); return d >= 0 && d < n ? d : null; }, middle: d => place(d + .5) };
}
