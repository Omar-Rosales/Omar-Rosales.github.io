// Draws the two charts of a county: every summer since 1979, and one summer day by day
import { HOT, NIGHT, SUMMER, waves } from './exposure.js';

const INK = '#1a1536', SOFT = '#5a5478', GRID = '#e6e2f1', WAVE = '#c8421b', HOTTER = '#f2a65e', OTHER = '#cdc6e6', NIGHTS = '#5b3f9e', BAR = '#e0793a';
export const COLORS = { WAVE, HOTTER, OTHER, NIGHTS, BAR };
const r1 = v => Math.round(v * 10) / 10, safe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FONT = '"Funnel Sans", "Segoe UI", system-ui, sans-serif';

function paper() {
  const out = [];
  return {
    out,
    put: (text, x, y, { size = 14, anchor = 'start', fill = INK, bold, halo } = {}) => out.push(`<text x="${r1(x)}" y="${r1(y)}" font-size="${r1(size)}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}${bold ? ' font-weight="700"' : ''} fill="${fill}"${halo ? ' stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke"' : ''}>${safe(text)}</text>`),
    box: (x, y, w, h, fill, more = '') => out.push(`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${fill}"${more}/>`),
    line: (x1, y1, x2, y2, stroke, width = 1, more = '') => out.push(`<path d="M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}" fill="none" stroke="${stroke}" stroke-width="${width}"${more}/>`),
  };
}
const close = (p, width, height, font = FONT) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family='${font}'>${p.out.join('')}</svg>`;
// Round steps for an axis, at most `most` of them
const step = (range, most) => [1, 2, 5, 10, 20, 25, 50, 100].find(s => range / s <= most) || 200;

// values: one number for each summer. periods: [{ from, to, average, text }] get a bracket over their bars. kind.floor is where the bars start.
export function summers(p, { values, first, year, periods, floor = 0 }, { x, y, width, height, size }, measure) {
  const n = values.length, top = Math.max(floor + 5, ...values), gap = step(top - floor, 5), ceiling = Math.ceil(top / gap) * gap;
  const left = x + Math.max(measure(String(ceiling), size), measure(String(floor), size)) + 10, right = x + width, head = y + size * 3.3, foot = y + height - size * 1.7, each = (right - left) / n;
  const at = v => foot - (v - floor) / (ceiling - floor) * (foot - head), bar = Math.max(1.5, each - Math.max(1, each * .22));
  for (let v = floor; v <= ceiling; v += gap) { p.line(left, at(v), right, at(v), v === floor ? '#8f88b0' : GRID); p.put(v, left - 8, at(v) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  values.forEach((v, i) => { if (v > floor) p.box(left + i * each + (each - bar) / 2, at(v), bar, foot - at(v), first + i === year ? '#8c2a0c' : BAR); });
  for (let t = Math.ceil(first / 10) * 10; t < first + n; t += 10) p.put(t, left + (t - first + .5) * each, foot + size * 1.4, { size, anchor: 'middle', fill: SOFT });
  for (const q of periods) {
    const a = left + (q.from - first) * each + 1, b = left + (q.to - first + 1) * each - 1, line = y + size * 2.5;
    p.put(`${q.from} to ${q.to}`, (a + b) / 2, y + size * .85, { size, anchor: 'middle', fill: SOFT }); p.put(q.text, (a + b) / 2, y + size * 2.1, { size, anchor: 'middle', bold: true });
    p.out.push(`<path d="M${r1(a)} ${r1(line + 4)}V${r1(line)}H${r1(b)}V${r1(line + 4)}" fill="none" stroke="${INK}" stroke-width="1.2"/>`);
    p.line(a, at(q.average), b, at(q.average), '#fff', 5, ' opacity=".85"'); p.line(a, at(q.average), b, at(q.average), INK, 2);
  }
  return { left, right, each, head, foot, at, find: px => { const i = Math.floor((px - left) / each); return i >= 0 && i < n ? first + i : null; }, middle: t => left + (t - first + .5) * each };
}

const MONTHS = [['May', 'May', 0, 31], ['June', 'Jun', 31, 30], ['July', 'Jul', 61, 31], ['August', 'Aug', 92, 31], ['September', 'Sep', 123, 30]];
// heat and low hold the days of one summer from May 1, flags their marks, and limit the heat index that a hot day goes over
export function days(p, { heat, low, flags, limit, level, shortest, limitText, lengthText }, { x, y, width, height, size }, measure) {
  const n = heat.length, bottom = Math.floor(Math.min(...low, limit) / 10) * 10, ceiling = Math.ceil((Math.max(...heat, limit) + 4) / 10) * 10, gap = step(ceiling - bottom, 5);
  const left = x + measure(`${ceiling}°`, size) + 10, right = x + width, head = y + size * .6, track = y + height - size * 2.6, foot = track - 8, each = (right - left) / SUMMER;
  const at = v => foot - (v - bottom) / (ceiling - bottom) * (foot - head), bar = Math.max(1.1, each - Math.max(.5, each * .22)), place = d => left + d * each;
  for (let v = Math.ceil(bottom / gap) * gap; v <= ceiling; v += gap) { p.line(left, at(v), right, at(v), GRID); p.put(`${v}°`, left - 8, at(v) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  const runs = waves(flags, HOT[level], shortest), inWave = new Uint8Array(SUMMER); for (const [a, b] of runs) inWave.fill(1, a, b + 1);
  const paths = { [OTHER]: '', [HOTTER]: '', [WAVE]: '', [NIGHTS]: '' }, piece = (c, d, a, b) => { paths[c] += `M${r1(place(d) + each / 2)} ${r1(a)}V${r1(b)}`; };
  for (let d = 0; d < n; d++) { piece(inWave[d] ? WAVE : flags[d] & HOT[level] ? HOTTER : OTHER, d, at(low[d]), Math.min(at(heat[d]), at(low[d]) - 1.5)); if (flags[d] & NIGHT[level]) piece(NIGHTS, d, track, track + size * .6); }
  for (const [c, d] of Object.entries(paths)) if (d) p.out.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${r1(bar)}"/>`);
  p.line(left, at(limit), right, at(limit), INK, 1.4, ' stroke-dasharray="5 4"');
  p.line(left, track + size * .6 + 1, right, track + size * .6 + 1, '#b9b2d4');
  // The limit is named at the end of the summer where fewer days reach it
  const room = measure(limitText, size), reach = (a, b) => { let m = -Infinity; for (let d = Math.max(0, a); d < Math.min(n, b); d++) m = Math.max(m, heat[d]); return m; }, span = Math.ceil(room / each) + 1;
  const early = reach(0, span) < reach(SUMMER - span, SUMMER) && n > 0;
  p.put(limitText, early ? left + 3 : right, at(limit) - 6, { size, anchor: early ? 'start' : 'end', halo: true });
  const longest = runs.reduce((a, b) => !a || b[1] - b[0] > a[1] - a[0] ? b : a, null);
  if (longest && lengthText) {
    const [a, b] = longest, peak = reach(a, b + 1), text = lengthText(b - a + 1), wide = measure(text, size) / 2, up = Math.max(at(peak) - 7, head + size), mid = Math.min(right - wide, Math.max(left + wide, (place(a) + place(b + 1)) / 2));
    p.line(place(a), up, place(b + 1), up, WAVE, 2); p.put(text, mid, up - 5, { size, anchor: 'middle', bold: true, halo: true });
  }
  for (const [long, brief, from, length] of MONTHS) { const name = measure(long, size) < length * each - 6 ? long : brief; p.put(name, place(from + length / 2), y + height - size * .35, { size, anchor: 'middle', fill: SOFT }); if (from) p.line(place(from), track + size * .6 + 1, place(from), track + size * .6 + 6, '#b9b2d4'); }
  return { left, right, each, head, foot, at, runs, find: px => { const d = Math.floor((px - left) / each); return d >= 0 && d < n ? d : null; }, middle: d => place(d + .5) };
}

// A chart for the page, without its title, which the page shows itself
export function onPage(draw, data, { width, height, size }, measure) {
  const p = paper(), geometry = draw(p, data, { x: 0, y: 2, width, height: height - 2, size }, measure);
  return { ...geometry, svg: close(p, width, height), width, height };
}
// A chart to save, with its title, what it shows and where the numbers come from
export function toSave(draw, data, { title, about, marks = [], source }, measure, { width = 1280, height = 720 } = {}) {
  const p = paper(), side = 48, wrap = (text, size, most) => { const lines = ['']; for (const w of text.split(' ')) { const next = lines.at(-1) ? lines.at(-1) + ' ' + w : w; if (measure(next, size) > most && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = next; } return lines; };
  p.box(0, 0, width, height, '#fff'); let y = 62;
  for (const l of wrap(title, 34, width - 2 * side)) { p.put(l, side, y, { size: 34, bold: true }); y += 42; }
  y -= 6; for (const l of wrap(about, 21, width - 2 * side)) { p.put(l, side, y, { size: 21, fill: SOFT }); y += 29; }
  if (marks.length) { let x = side; y += 6; for (const [c, text] of marks) { p.box(x, y - 14, 16, 16, c, ' rx="3"'); p.put(text, x + 24, y, { size: 18, fill: SOFT }); x += measure(text, 18) + 56; } y += 22; }
  const foot = wrap(source, 16, width - 2 * side), end = height - 26 - (foot.length - 1) * 22; foot.forEach((l, i) => p.put(l, side, end + i * 22, { size: 16, fill: SOFT }));
  draw(p, data, { x: side, y: y + 6, width: width - 2 * side, height: end - 34 - y - 6, size: 20 }, measure);
  return { svg: close(p, width, height, 'Arial, Helvetica, sans-serif'), width, height };
}
