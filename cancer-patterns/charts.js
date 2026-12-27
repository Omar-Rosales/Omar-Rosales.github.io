// The two charts of the cancer pattern explorer, drawn the way the other charts of this site are, so that they can be shown and saved
import { niceStep } from '../places/chart.js';

const INK = '#12151b', SOFT = '#565e6c', GRID = '#e5e8ee', AXIS = '#9299a6', BLUE = '#2f6fed', GREY = '#8a93a3';
export const DOT = { 1: '#e0482a', '-1': '#2b78c2', 0: '#ffffff' };
const text = v => Math.abs(v) >= 100 ? String(Math.round(v)) : Number.isInteger(v) ? String(v) : v.toFixed(1);
// Rounds a range of rates to round numbers. It starts at zero unless everything lies far above zero.
function range(values, most = 4) {
  const known = values.filter(v => !Number.isNaN(v)), high = Math.max(...known), low = Math.min(...known), from = low < high * .45 ? 0 : low, gap = niceStep(high - from || 1, most);
  const floor = Math.max(0, Math.floor(from / gap + 1e-9) * gap), top = Math.ceil(high / gap - 1e-9) * gap || gap; return { floor, top, ticks: Array.from({ length: Math.round((top - floor) / gap) + 1 }, (_, i) => floor + i * gap) };
}
// Names at the right end of the lines, moved apart where they would sit on each other
function ends(p, list, x, size, floor, head) {
  const marks = list.filter(q => q && !Number.isNaN(q.y)).sort((a, b) => a.y - b.y); for (let i = 1; i < marks.length; i++) if (marks[i].y - marks[i - 1].y < size * 1.15) marks[i].y = marks[i - 1].y + size * 1.15;
  const over = marks.length ? marks.at(-1).y - floor : 0; if (over > 0) for (let i = marks.length - 1; i >= 0; i--) { marks[i].y = Math.min(marks[i].y, floor - (marks.length - 1 - i) * size * 1.15); }
  for (const q of marks) p.put(q.name, x, Math.max(head + size * .35, q.y) + size * .35, { size, fill: q.color, bold: q.bold });
}
const path = points => points.reduce((d, q, i) => q === null ? d : `${d}${!d || points[i - 1] === null ? 'M' : 'L'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`, '');

// One county over the periods. windows: '2011-2015' and so on. rate, low, high: the county's numbers, NaN where there are none.
// spots: 1 hot, -1 cold, 0 neither, 9 not tested. state and us: the rates of its state and of the country. names: [county, state, country]
export function countyChart(p, { windows, rate, low, high, spots, state, us, names, chosen = -1 }, { x, y, width, height, size }, measure) {
  const T = windows.length, end = windows.map(w => +w.slice(5)), { floor, top, ticks } = range([...rate, ...low, ...high, ...state, ...us, 0 / 0]);
  const room = Math.max(...names.map(n => measure(n, size))) + 12, left = x + Math.max(...ticks.map(t => measure(text(t), size))) + 10, right = x + width - room, head = y + size * .8, foot = y + height - size * 2.1;
  const at = v => foot - (v - floor) / (top - floor || 1) * (foot - head), middle = t => left + 8 + (end[t] - end[0]) / (end[T - 1] - end[0] || 1) * (right - left - 16);
  for (const t of ticks) { p.line(left, at(t), right, at(t), t === floor ? AXIS : GRID); p.put(text(t), left - 8, at(t) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  const line = list => list.map((v, t) => Number.isNaN(v) ? null : [middle(t), at(v)]);
  // The limits of the county as a band, piece by piece where periods are missing
  let from = -1; const band = to => { if (from < 0) return; const up = [], down = []; for (let t = from; t < to; t++) { up.push(`${middle(t).toFixed(1)} ${at(high[t]).toFixed(1)}`); down.unshift(`${middle(t).toFixed(1)} ${at(low[t]).toFixed(1)}`); } if (to - from > 1) p.out.push(`<path d="M${[...up, ...down].join('L')}Z" fill="${BLUE}" opacity=".13"/>`); from = -1; };
  for (let t = 0; t <= T; t++) { if (t < T && !Number.isNaN(rate[t])) { if (from < 0) from = t; } else band(t); }
  for (let t = 0; t < T; t++) if (!Number.isNaN(rate[t])) p.line(middle(t), at(high[t]), middle(t), at(low[t]), BLUE, 1.2, ' opacity=".45"');
  p.out.push(`<path d="${path(line(us))}" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="1 5" stroke-linecap="round"/>`, `<path d="${path(line(state))}" fill="none" stroke="${GREY}" stroke-width="2" stroke-linejoin="round"/>`, `<path d="${path(line(rate))}" fill="none" stroke="${BLUE}" stroke-width="2.6" stroke-linejoin="round"/>`);
  rate.forEach((v, t) => { if (Number.isNaN(v)) return; const s = spots[t] === 1 || spots[t] === -1 ? spots[t] : 0; p.out.push(`<circle cx="${middle(t).toFixed(1)}" cy="${at(v).toFixed(1)}" r="${t === chosen ? 6.5 : 5}" fill="${DOT[s]}" stroke="${s ? '#fff' : BLUE}" stroke-width="${s ? 1.6 : 2.2}"/>`); if (t === chosen) p.out.push(`<circle cx="${middle(t).toFixed(1)}" cy="${at(v).toFixed(1)}" r="9.5" fill="none" stroke="${INK}" stroke-width="1.5"/>`); });
  const last = list => { for (let t = T - 1; t >= 0; t--) if (!Number.isNaN(list[t])) return at(list[t]); return NaN; };
  ends(p, [{ name: names[0], y: last(rate), color: '#1c4fc4', bold: true }, { name: names[1], y: last(state), color: SOFT }, { name: names[2], y: last(us), color: INK }], right + 8, size, foot, head);
  // The periods, by the two last digits of their years. On a narrow chart every second one is named.
  const wide = measure('11\u201315', size) + 6, step = (right - left - 16) / (T - 1 || 1) >= wide ? 1 : 2; windows.forEach((w, t) => { if ((T - 1 - t) % step === 0) p.put(`${w.slice(2, 4)}\u2013${w.slice(7, 9)}`, middle(t), foot + size * 1.5, { size, anchor: 'middle', fill: SOFT }); });
  return { find: px => { let best = 0; for (let t = 1; t < T; t++) if (Math.abs(middle(t) - px) < Math.abs(middle(best) - px)) best = t; return best; }, middle, at };
}

// One state and the country, year by year, with their joinpoint trends. series: [{ name, color, years, rates, lines: [[year, rate], ...] per segment, joins: [years] }]
// hollow: years that the trend leaves out
export function stateChart(p, { first, last, series, hollow = [] }, { x, y, width, height, size }, measure) {
  const all = series.flatMap(s => s.rates), { floor, top, ticks } = range(all.length ? all : [0, 1]), room = Math.max(...series.map(s => measure(s.name, size))) + 12;
  const left = x + Math.max(...ticks.map(t => measure(text(t), size))) + 10, right = x + width - room, head = y + size * .8, foot = y + height - size * 2.1, at = v => foot - (v - floor) / (top - floor || 1) * (foot - head), place = year => left + 6 + (year - first) / (last - first || 1) * (right - left - 12);
  for (const t of ticks) { p.line(left, at(t), right, at(t), t === floor ? AXIS : GRID); p.put(text(t), left - 8, at(t) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  for (const s of series) {
    for (const l of s.lines) p.out.push(`<path d="${path(l.map(([year, v]) => [place(year), at(v)]))}" fill="none" stroke="${s.color}" stroke-width="${s.main ? 2.6 : 2}" stroke-linejoin="round"${s.main ? '' : ' stroke-dasharray="1 5" stroke-linecap="round"'}/>`);
    s.years.forEach((year, i) => { const open = hollow.includes(year); p.out.push(`<circle cx="${place(year).toFixed(1)}" cy="${at(s.rates[i]).toFixed(1)}" r="${s.main ? 3.6 : 2.6}" fill="${open ? '#fff' : s.color}" stroke="${open ? s.color : '#fff'}" stroke-width="${open ? 1.6 : 1}"${s.main ? '' : ' opacity=".8"'}/>`); });
    if (s.main) for (const year of s.joins) { const l = s.lines.flat().find(q => q[0] === year); if (l) p.out.push(`<circle cx="${place(year).toFixed(1)}" cy="${at(l[1]).toFixed(1)}" r="7" fill="none" stroke="${INK}" stroke-width="1.5"/>`); }
  }
  ends(p, series.map(s => ({ name: s.name, y: s.rates.length ? at(s.lines.length ? s.lines.at(-1).at(-1)[1] : s.rates.at(-1)) : NaN, color: s.main ? '#1c4fc4' : INK, bold: s.main })), right + 8, size, foot, head);
  const wide = measure('2024', size) + 10, each = (right - left - 12) / (last - first || 1), jump = [1, 2, 5, 10].find(j => j * each >= wide) ?? 10; for (let year = first; year <= last; year++) if (jump >= 5 ? year % jump === 0 : (last - year) % jump === 0) p.put(year, place(year), foot + size * 1.5, { size, anchor: 'middle', fill: SOFT });
  return { find: px => Math.min(last, Math.max(first, Math.round(first + (px - left - 6) / (each || 1)))), place, at };
}

// The line of one state in the grid of states, as the points of an SVG polyline in a box of 40 by 18
export function spark(years, rates, first, last, top) { return years.map((year, i) => `${(1 + (year - first) / (last - first || 1) * 38).toFixed(1)},${(17 - rates[i] / (top || 1) * 16).toFixed(1)}`).join(' '); }
