// The charts that the tools about places share
const INK = '#12151b', SOFT = '#565e6c', GRID = '#e5e8ee', AXIS = '#9299a6', OTHER = '#9299a6';
const r1 = v => Math.round(v * 10) / 10;
export const niceStep = (range, most) => { const p = 10 ** Math.floor(Math.log10(range / most || 1)); return [1, 2, 5, 10].map(s => s * p).find(s => range / s <= most) ?? 10 * p; };

// One place over the years, as a line or as bars, with the whole country as a thin line behind it
// values and other: [{ year, value }], name: [the place, the country], text: how a value is written, year: the chosen one, steps: for numbers that stay
// the same until something happens, marks: levels to hold the numbers against, each a dashed line with its name: [{ value, label }]
export function overTime(p, { values, other = [], names, year, text, bars, color, strong, title, least = 0, first, last, steps, marks = [] }, { x, y, width, height, size }, measure) {
  first ??= Math.min(...values.map(q => q.year)); last ??= Math.max(...values.map(q => q.year));
  const n = last - first + 1, high = Math.max(least, ...values.map(q => q.value), ...other.map(q => q.value)), gap = niceStep(high || 1, 5), ceiling = Math.max(gap, Math.ceil(high / gap - 1e-9) * gap), ticks = Array.from({ length: Math.round(ceiling / gap) + 1 }, (_, i) => i * gap);
  // The names of the marks stand in a margin of their own at the right, so that they never lie on the lines
  const room = marks.length ? Math.max(...marks.map(m => measure(m.label, size * .92))) + 8 : 0;
  const left = x + Math.max(...ticks.map(t => measure(text(t, true), size))) + 10, right = x + width - room, head = y + size * (title ? 2.5 : 1.2), foot = y + height - size * 1.9, each = (right - left) / n, at = v => foot - v / ceiling * (foot - head), middle = t => left + (t - first + .5) * each;
  if (title) p.put(title, x, y + size * .9, { size, fill: SOFT });
  for (const t of ticks) { p.line(left, at(t), right, at(t), t ? GRID : AXIS); p.put(text(t, true), left - 8, at(t) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  for (const m of marks) if (m.value <= ceiling) { p.line(left, at(m.value), right, at(m.value), SOFT, 1.1, ' stroke-dasharray="5 4"'); p.put(m.label, right + 6, at(m.value) + size * .33, { size: size * .92, fill: SOFT }); }
  const path = list => { const runs = []; for (const q of list) if (runs.length && q.year - runs.at(-1).at(-1).year === 1) runs.at(-1).push(q); else runs.push([q]); return runs.map(run => run.map((q, i) => steps && i ? `H${r1(middle(q.year) - each / 2)}V${r1(at(q.value))}H${r1(middle(q.year))}` : `${i ? 'L' : 'M'}${r1(middle(q.year))} ${r1(at(q.value))}`).join('')).join(''); };
  if (bars) { const w = Math.max(2, each - Math.max(1, each * .22)); for (const q of values) if (q.value > 0) p.box(middle(q.year) - w / 2, at(q.value), w, Math.max(1, foot - at(q.value)), q.year === year ? strong : color); }
  if (other.length) p.out.push(`<path d="${path(other)}" fill="none" stroke="${bars ? INK : OTHER}" stroke-width="${bars ? 2 : 1.8}" stroke-linejoin="round"${bars ? ' stroke-dasharray="1 5" stroke-linecap="round"' : ''}/>`);
  if (!bars) { p.out.push(`<path d="${path(values)}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`); for (const q of values) { const on = q.year === year; if (on || each > 13 && !steps) p.out.push(`<circle cx="${r1(middle(q.year))}" cy="${r1(at(q.value))}" r="${r1(on ? size * .48 : size * .24)}" fill="${on ? INK : color}" stroke="#fff" stroke-width="${on ? 2 : 1.4}"/>`); } }
  // Years under the axis, as many as fit, always with the last one
  const wide = measure('2026', size) + size * .9, jump = [1, 2, 5, 10, 20].find(s => s * each >= wide) ?? 20, shown = []; for (let t = first; t <= last; t++) if (jump < 5 ? (last - t) % jump === 0 : t % jump === 0) shown.push(t);
  for (const t of shown) p.put(t, Math.min(middle(t), x + width - measure(String(t), size) / 2), foot + size * 1.45, { size, anchor: 'middle', fill: SOFT });
  const on = values.find(q => q.year === year); if (on) { const t = text(on.value), w = measure(t, size * 1.12) / 2 + 3; p.put(t, Math.min(right - w, Math.max(left + w, middle(year))), Math.max(head - size * .1, at(on.value) - size * .75), { size: size * 1.12, anchor: 'middle', bold: true, halo: true }); }
  if (names && other.length) {   // The country is named where its line is furthest from the numbers of the place
    const label = names[1], w = measure(label, size), spot = other.filter(q => middle(q.year) - w / 2 > left && middle(q.year) + w / 2 < right).map(q => { const near = values.filter(v => Math.abs(middle(v.year) - middle(q.year)) < w / 2 + each), low = Math.min(...near.map(v => bars ? at(v.value) : Math.abs(at(v.value) - at(q.value)))); return { q, room: bars ? low - at(q.value) : low }; }).sort((a, b) => b.room - a.room)[0];
    if (spot) { const up = bars || !(values.find(v => v.year === spot.q.year)?.value > spot.q.value); p.put(label, middle(spot.q.year), at(spot.q.value) + (up ? -size * .7 : size * 1.35), { size, anchor: 'middle', fill: SOFT, halo: true }); }
  }
  return { find: px => Math.min(last, Math.max(first, first + Math.floor((px - left) / each))), middle, at };
}

// How the people of a place spread over ten groups: rows of [label, share]
export function tenths(p, { shares, colors, ends, text = v => `${Math.round(v)}%`, every = 10 }, { x, y, width, height, size }, measure) {
  const n = shares.length, each = width / n, head = y + size * 1.8, foot = y + height - size * 2, top = Math.max(every * 1.6, ...shares), at = v => foot - v / top * (foot - head), w = each - Math.max(3, each * .14);
  shares.forEach((v, i) => { const a = x + i * each + (each - w) / 2; p.box(a, v ? at(v) : foot - 1.5, w, v ? Math.max(1.5, foot - at(v)) : 1.5, colors[i], ` rx="${Math.min(5, w / 6)}"`); if (v >= .5) p.put(text(v), a + w / 2, at(v) - size * .45, { size, anchor: 'middle', bold: true }); });
  p.line(x, foot, x + width, foot, AXIS); p.line(x, at(every), x + width, at(every), INK, 1.2, ' stroke-dasharray="2 4"');
  p.put(ends[0], x, foot + size * 1.5, { size, fill: SOFT }); p.put(ends[1], x + width, foot + size * 1.5, { size, anchor: 'end', fill: SOFT });
  return { at };
}

// How the people of a place spread over groups with a name: one bar for each, and a dark line for the whole country
// rows: [{ label, value, country, color }], names: [the place, the country] when the chart stands alone
export function spread(p, { rows, names, mark }, { x, y, width, height, size }, measure) {
  const note = names ? size * 1.9 : 0, tall = (height - note) / rows.length, left = x + Math.max(...rows.map(r => measure(r.label, size))) + 12, room = measure('100%', size) + 10, top = Math.max(...rows.map(r => Math.max(r.value, r.country)), 10), at = v => left + v / top * (x + width - room - left), thick = Math.min(tall * .62, size * 1.7);
  rows.forEach((r, i) => {
    const middle = y + tall * (i + .5); p.put(r.label, left - 12, middle + size * .35, { size, anchor: 'end', fill: SOFT }); p.box(left, middle - thick / 2, Math.max(1.5, at(r.value) - left), thick, r.value >= .05 ? r.color : AXIS, ' rx="3"');
    p.line(at(r.country), middle - thick * .82, at(r.country), middle + thick * .82, INK, 2.2); const text = r.value > 0 && r.value < .5 ? '<1%' : `${Math.round(r.value)}%`, after = at(r.value) + 7, wide = measure(text, size) * 1.08, hit = at(r.country) > after - 5 && at(r.country) < after + wide + 5; p.put(text, hit ? at(r.country) + 7 : after, middle + size * .35, { size, bold: true });
  });
  if (names) p.put(mark ?? `The dark line is ${names[1]}.`, left, y + height - size * .2, { size, fill: SOFT }); p.line(left, y, left, y + height - note, AXIS); return { at };
}
