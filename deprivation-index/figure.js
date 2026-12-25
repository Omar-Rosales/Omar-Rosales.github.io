// The two charts of a county: its rank in every release, and where it stands on each of the 17 measures
import { color } from './map.js';

const INK = '#12151b', SOFT = '#565e6c', GRID = '#e5e8ee', LINE = '#21776f', MARK = '#2a9d8f';
const r1 = v => Math.round(v * 10) / 10;

// ranks: [{ year, rank }], where the year is the last of five. year is the chosen one.
export function ranks(p, { ranks, year }, { x, y, width, height, size }, measure) {
  const left = x + measure('100', size) + 10, right = x + width - size * .8, head = y + size * 2.2, foot = y + height - size * 2.2, first = ranks[0].year, last = ranks.at(-1).year, at = v => foot - v / 100 * (foot - head), place = t => last === first ? (left + right) / 2 : left + size * .8 + (t - first) / (last - first) * (right - left - size * .8);
  for (const v of [0, 25, 50, 75, 100]) { p.line(left, at(v), x + width, at(v), v ? GRID : '#9299a6'); p.put(v, left - 8, at(v) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  p.put('More deprived', left, y + size * .9, { size, fill: SOFT });
  const runs = []; for (const q of ranks) if (runs.length && q.year - runs.at(-1).at(-1).year === 1) runs.at(-1).push(q); else runs.push([q]);
  p.out.push(`<path d="${runs.map(run => run.map((q, i) => `${i ? 'L' : 'M'}${r1(place(q.year))} ${r1(at(q.rank))}`).join('')).join('')}" fill="none" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`);
  for (const q of ranks) { const on = q.year === year; p.out.push(`<circle cx="${r1(place(q.year))}" cy="${r1(at(q.rank))}" r="${on ? size * .5 : size * .28}" fill="${on ? INK : MARK}" stroke="#fff" stroke-width="2"/>`); }
  const on = ranks.find(q => q.year === year); if (on) p.put(on.rank, Math.min(right, Math.max(left + size, place(year))), at(on.rank) + (on.rank > 88 ? size * 1.7 : -size * .85), { size: size * 1.12, anchor: 'middle', bold: true, halo: true });
  // Every release that fits gets its years under the axis, and the first and the last always do
  const label = t => `${t - 4}–${String(t).slice(2)}`, wide = measure('2005–09', size) + size * 1.1, shown = []; for (let t = last; t >= first; t--) if (!shown.length || place(shown.at(-1)) - place(t) >= wide) shown.push(t); if (shown.at(-1) !== first) { if (shown.length > 1 && place(shown.at(-1)) - place(first) < wide) shown.pop(); shown.push(first); }
  for (const t of shown) p.put(label(t), Math.max(left + measure(label(t), size) / 2 - size * .4, Math.min(x + width - measure(label(t), size) / 2, place(t))), foot + size * 1.6, { size, anchor: 'middle', fill: SOFT });
  return { find: px => ranks.reduce((a, b) => Math.abs(place(b.year) - px) < Math.abs(place(a.year) - px) ? b : a).year, middle: place, at };
}

// rows: [{ name, text, stands }], where stands goes from 0 (least deprived) to 100 (most deprived) among all counties
export function profile(p, { rows, ends = ['Less deprived', 'More deprived'] }, { x, y, width, height, size }, measure) {
  const small = width < 520, each = (height - size * 2.4) / rows.length, head = y + size * 2, texts = Math.max(...rows.map(r => measure(r.text, size))), names = Math.max(...rows.map(r => measure(r.name, size)));
  const left = small ? x : x + names + size * 1.4, right = x + width - (small ? 0 : texts + size * 1.2), at = v => left + size * .5 + v / 100 * (right - left - size);
  p.put(ends[0], at(0) - size * .5, y + size * .9, { size, fill: SOFT }); p.put(ends[1], at(100) + size * .5, y + size * .9, { size, anchor: 'end', fill: SOFT });
  rows.forEach((r, i) => {
    const top = head + i * each, mid = small ? top + each * .74 : top + each / 2, words = small ? top + each * .44 : mid + size * .35;
    p.put(r.name, x, words, { size }); p.put(r.text, x + width, words, { size, anchor: 'end', bold: true });
    p.line(at(0), mid, at(100), mid, '#dce0e7', size * .5, ' stroke-linecap="round"'); p.line(at(50), mid - size * .45, at(50), mid + size * .45, '#9299a6', 1.4);
    p.out.push(`<circle cx="${r1(at(r.stands))}" cy="${r1(mid)}" r="${r1(size * .46)}" fill="${color(r.stands / 100)}" stroke="${INK}" stroke-width="1.6"/>`);
  });
  return { each, head };
}
