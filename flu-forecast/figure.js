// Draws one season of weekly admissions with one forecast as SVG. The page uses this drawing, and so does
// tools/make_flu_chart.mjs, which draws the chart for the home page each time there is a new forecast.

import { ILL } from './disease.js';

export const COLORS = { ink: '#12151b', soft: '#565e6c', grid: '#e6e8ec', axis: '#a7acb4', past: '#bbc0c8', band: '#2f6fed', middle: '#1c4fc4', came: '#d1570a' };
const FONT = "'Funnel Sans', 'Segoe UI', system-ui, sans-serif";
const DAY = 864e5, WEEK = 7 * DAY;   // a flu season runs from October 1 to June 21, when the last forecast of May ends. disease.js has the others
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const day = text => Date.parse(`${text}T00:00:00Z`);
export const week = (t, n = 1) => t + n * WEEK;
export const longDate = t => `${MONTHS[new Date(t).getUTCMonth()]} ${new Date(t).getUTCDate()}`;
export const shortDate = t => `${MONTHS[new Date(t).getUTCMonth()].slice(0, 3)} ${new Date(t).getUTCDate()}`;
export const seasonOf = t => new Date(t).getUTCFullYear() - (new Date(t).getUTCMonth() < 7 ? 1 : 0);
export const seasonName = s => `${s}\u2013${String((s + 1) % 100).padStart(2, '0')}`;
export const count = n => Math.round(n).toLocaleString('en-US');
// A forecast is never sure of every person, so 23,828 is written as 24,000 and 381 as 380
export const about = n => { const size = n < 20 ? 1 : 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return count(Math.round(n / size) * size); };

// CDC's newest counts for one place, by week
export const series = ({ first, counts }) => { const t0 = day(first); return { first: t0, last: week(t0, counts.length - 1), at: t => counts[Math.round((t - t0) / WEEK)] ?? null }; };

// The largest round step that still gives three grid lines above zero
const stepFor = top => { for (let p = 10 ** Math.floor(Math.log10(top)); ; p /= 10) for (const m of [5, 2.5, 2, 1]) if (top / (m * p) >= 3 && Number.isInteger(m * p)) return m * p; else if (p < 1) return 1; };
const f1 = v => +v.toFixed(1);

// place: { weeks: { first, counts }, made: [{ ref, seen, q }] }, and the number of the forecast to draw.
// ref is the Saturday that ends the first of its four weeks. seen holds the last three counts as they were known then,
// oldest first, and full is what the newest one should grow to once late reports are in. q has five numbers for each
// week: 10, 25, 50, 75 and 90 percent of the chances lie below them.
export function draw(place, n, { width: W, height, text: b = 14, id = 'f' }, measure) {
  const forecast = place.made[n], data = series(place.weeks), ref = day(forecast.ref), known = week(ref, -1), s = seasonOf(ref), DAYS = ILL.days, start = y => Date.UTC(y, ILL.start[0], ILL.start[1]);
  const H = height ?? Math.round(Math.max(270, Math.min(430, W * .58))), small = f1(b * .92), out = [], hits = [];
  const put = (text, x, y, { anchor, fill = COLORS.soft, size = b, halo } = {}) => out.push(`<text x="${f1(x)}" y="${f1(y)}" font-size="${size}"${anchor ? ` text-anchor="${anchor}"` : ''} fill="${fill}"${halo ? ' stroke="#fff" stroke-width="4" paint-order="stroke" stroke-linejoin="round"' : ''}>${text}</text>`);

  // ---- the scale stays the same all season, so that only the forecast moves when somebody looks back ----
  const season = y => { const list = []; for (let t = data.first; t <= data.last; t = week(t)) { const d = (t - start(y)) / DAY, v = data.at(t); if (d >= 0 && d <= DAYS && v !== null) list.push({ t, d, v }); } return list; };
  const past = [1, 2, 3].map(k => ({ y: s - k, list: season(s - k) })).filter(p => p.list.length > 20), now = season(s);
  const made = place.made.filter(m => seasonOf(day(m.ref)) === s), middle = Math.max(...made.flatMap(m => m.q.map(q => q[2])));
  const most = Math.max(4, ...past.flatMap(p => p.list.map(q => q.v)), ...now.map(q => q.v), Math.min(Math.max(...made.flatMap(m => m.q.map(q => q[4]))), middle * 1.5));
  const top = most * 1.04, step = stepFor(top), ticks = []; for (let v = 0; v <= top; v += step) ticks.push(v);
  const x0 = Math.ceil(Math.max(...ticks.map(v => measure(count(v), b)))) + 9, x1 = W - 4, y0 = Math.round(b * .7), y1 = H - Math.round(b * 1.9);
  const X = t => x0 + 8 + (t - start(s)) / DAY / DAYS * (x1 - x0 - 14), Y = v => y1 - v / top * (y1 - y0), P = (t, v) => `${f1(X(t))} ${f1(Y(v))}`, path = list => `M${list.map(q => P(q.t, q.v)).join('L')}`;
  for (const v of ticks) { out.push(`<path d="M${x0} ${f1(Y(v))}H${x1}" stroke="${v ? COLORS.grid : COLORS.axis}"/>`); put(count(v), x0 - 8, Y(v) + b * .34, { anchor: 'end' }); }
  for (let m = ILL.start[0]; m < ILL.start[0] + ILL.months; m++) {
    const a = X(Date.UTC(s, m, 1)), e = Math.min(x1, X(Date.UTC(s, m + 1, 1)));
    if (m > ILL.start[0]) out.push(`<path d="M${f1(a)} ${y1}v5" stroke="${COLORS.axis}"/>`);
    put(MONTHS[m % 12].slice(0, 3), (a + e) / 2, y1 + b * 1.4, { anchor: 'middle' });
  }
  out.push(`<clipPath id="${id}clip"><path d="M${x0} 0H${W}V${y1 + 1}H${x0}Z"/></clipPath>`);

  // ---- earlier seasons, moved onto the dates of this one ----
  const names = past.map(({ y, list }) => {
    const moved = list.map(q => ({ t: start(s) + q.d * DAY, v: q.v }));
    out.push(`<path d="${path(moved)}" fill="none" stroke="${COLORS.past}" stroke-width="1.6" stroke-linejoin="round"/>`);
    return { text: seasonName(y), moved };
  });

  // ---- this season: what was known, the forecast, and what came ----
  const then = now.filter(q => q.t <= known).map(q => ({ ...q, v: forecast.seen.at(Math.round((q.t - known) / WEEK) - 1) ?? q.v }));
  if (known >= start(s) && then.at(-1)?.t !== known && forecast.seen.at(-1) !== null) then.push({ t: known, v: forecast.seen.at(-1) });
  const newest = then.at(-1), from = { t: known, v: forecast.full ?? newest?.v ?? 0 }, late = newest?.t === known && Math.abs(Y(from.v) - Y(newest.v)) > 5, later = now.filter(q => q.t > known), weeks = forecast.q.map((q, k) => ({ t: week(ref, k), q }));
  const band = (lo, hi, opacity) => `<path d="M${P(from.t, from.v)}${weeks.map(w => `L${P(w.t, w.q[hi])}`).join('')}${[...weeks].reverse().map(w => `L${P(w.t, w.q[lo])}`).join('')}Z" fill="${COLORS.band}" fill-opacity="${opacity}"/>`;
  out.push(`<g clip-path="url(#${id}clip)">`);
  if (later.length > 4) out.push(`<path d="${path([{ t: known, v: data.at(known) ?? from.v }, ...later])}" fill="none" stroke="${COLORS.came}" stroke-opacity=".6" stroke-width="1.8" stroke-linejoin="round"/>`);
  out.push(band(0, 4, .22), band(1, 3, .32), `<path d="M${P(from.t, from.v)}${weeks.map(w => `L${P(w.t, w.q[2])}`).join('')}" fill="none" stroke="${COLORS.middle}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`);
  if (then.length > 1) out.push(`<path d="${path(then)}" fill="none" stroke="${COLORS.ink}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`);
  out.push('</g>');
  if (late) out.push(`<path d="M${P(known, newest.v)}L${P(known, from.v)}" stroke="${COLORS.ink}" stroke-width="1.6" stroke-dasharray="2 2.5"/><circle cx="${f1(X(known))}" cy="${f1(Y(from.v))}" r="3.8" fill="#fff" stroke="${COLORS.ink}" stroke-width="1.8"/>`);
  if (newest) out.push(`<circle cx="${f1(X(newest.t))}" cy="${f1(Y(newest.v))}" r="4.6" fill="${COLORS.ink}" stroke="#fff" stroke-width="1.6"/>`);
  const came = later.filter(q => q.t <= week(ref, 3));
  for (const q of came) out.push(`<path d="M${f1(X(q.t))} ${f1(Y(q.v) - 6.5)}l6.5 6.5l-6.5 6.5l-6.5 -6.5Z" fill="${COLORS.came}" stroke="#fff" stroke-width="1.5"/>`);

  // ---- the names of the earlier seasons, as close to their peaks as they fit without touching anything ----
  const dots = list => list.flatMap((q, i) => { const p = list[Math.max(0, i - 1)], [ax, ay, bx, by] = [X(p.t), Y(Math.min(top, p.v)), X(q.t), Y(Math.min(top, q.v))], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 4)); return Array.from({ length: n }, (_, k) => [ax + (bx - ax) * (k + 1) / n, ay + (by - ay) * (k + 1) / n]); });
  const edge = k => [from, ...weeks.map(w => ({ t: w.t, v: w.q[k] }))], busy = [then, later.length ? [{ t: known, v: data.at(known) ?? from.v }, ...later] : [], edge(0), edge(2), edge(4)].flatMap(dots), tracks = names.map(g => dots(g.moved)), placed = [];
  const gap = (points, s) => points.reduce((m, [x, y]) => Math.min(m, Math.hypot(Math.max(s.x - x, 0, x - s.x - s.w), Math.max(s.y - y, 0, y - s.y - s.h))), Infinity);
  names.forEach((g, i) => {
    const w = measure(g.text, small), h = b * .86, high = g.moved.reduce((a, q) => q.v > a.v ? q : a), spots = [];
    for (const q of g.moved) if (q.v > high.v * .2) { const x = X(q.t), y = Y(q.v); for (const [a, c] of [[x - w / 2, y - h - 5], [x + 8, y - h - 2], [x + 10, y - h / 2], [x - w - 8, y - h - 2], [x - w - 10, y - h / 2]]) spots.push({ x: a, y: c, w, h, far: Math.hypot(a + w / 2 - X(high.t), c + h / 2 - Y(high.v)) }); }
    const spot = spots.sort((p, q) => p.far - q.far).find(s => s.x >= x0 + 2 && s.x + w <= W - 2 && s.y >= 0 && s.y + h < y1 - 4 && placed.every(k => s.x + w + 6 < k.x || k.x + k.w + 6 < s.x || s.y + h + 2 < k.y || k.y + k.h + 2 < s.y)
      && gap(busy, s) > 3 && tracks.every((t, j) => { const d = gap(t, s); return d > 2 && (j === i || d > gap(tracks[i], s)); }));
    if (spot) { put(g.text, spot.x, spot.y + h * .88, { size: small, halo: true }); placed.push(spot); }
  });

  then.forEach(q => hits.push({ t: q.t, x: X(q.t), y: Y(q.v), seen: q.v, now: data.at(q.t), full: late && q === newest ? from.v : null }));
  weeks.forEach(w => hits.push({ t: w.t, x: X(w.t), y: Y(Math.min(top, w.q[2])), q: w.q, now: data.at(w.t) }));
  later.filter(q => q.t > week(ref, 3)).forEach(q => hits.push({ t: q.t, x: X(q.t), y: Y(q.v), now: q.v }));
  return { width: W, height: H, hits, season: s, earlier: past.length > 0, came: came.length, late, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">${out.join('')}</svg>` };
}

// What became of one forecast: for every week that has come, the count and where it fell
export function outcome(place, n) {
  const forecast = place.made[n], data = series(place.weeks), ref = day(forecast.ref);
  return forecast.q.map((q, k) => { const t = week(ref, k), v = data.at(t); return { t, q, came: v, where: v === null ? null : v < q[0] ? 'below' : v > q[4] ? 'above' : 'inside' }; });
}
