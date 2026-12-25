// Draws how the people of some old tracts ended up in the new ones: bars on both sides, and a band for every piece
import { tractName } from './words.js';
const INK = '#12151b', SOFT = '#565e6c', BAR = '#bbc2ce', BAND = '#dce1e9', STRONG = '#1f7f78', STRONGBAND = '#8fcdc4', r1 = v => Math.round(v * 10) / 10;

export const flowHeight = (f, size) => Math.max(230, size * 3 + Math.max(f.old.length, f.now.length) * size * 3.1);
// f comes from family() in convert.js
export function flows(p, { family: f, chosen, years, title }, { x, y, width, height, size }, measure) {
  const head = y + size * (title ? 2.1 : 0), names = [f.old, f.now].map(side => Math.max(...side.map(([c]) => measure(tractName(c), size * 1.05)), measure('12,345 people', size * .86))), bar = 12, left = x + names[0] + 10, right = x + width - names[1] - 10, top = head + size * 2.2, foot = y + height - 4;
  if (title) p.put(title, x, y + size * .9, { size, fill: SOFT });
  p.put(String(years[0]), left + bar, head + size, { size: size * 1.08, bold: true, anchor: 'end', fill: INK }); p.put(String(years[1]), right - bar, head + size, { size: size * 1.08, bold: true, fill: INK });
  // Every bar is as tall as its part of all the people on its side, but never too thin for its name
  const place = list => { const gap = size * .7, room = foot - top - gap * (list.length - 1), all = list.reduce((s, t) => s + t[1], 0) || 1, least = Math.min(size * 2.1, room / list.length), small = list.filter(t => t[1] / all * room < least), rest = room - small.length * least, big = all - small.reduce((s, t) => s + t[1], 0); let at = top; return list.map(t => { const h = small.includes(t) ? least : t[1] / big * rest, out = { at, h, used: 0 }; at += h + gap; return out; }); };
  const a = place(f.old), b = place(f.now), sumA = f.old.map((_, i) => f.bands.filter(q => q[0] === i).reduce((s, q) => s + q[2], 0)), sumB = f.now.map((_, j) => f.bands.filter(q => q[1] === j).reduce((s, q) => s + q[3], 0)), on = f.now.findIndex(([c]) => c === chosen);
  const drawn = [...f.bands].sort((p1, p2) => p1[0] - p2[0] || p1[1] - p2[1]).map(([i, j, then]) => { const h = sumA[i] ? then / sumA[i] * a[i].h : 0, from = a[i].at + a[i].used; a[i].used += h; return { i, j, h, from }; }), back = new Map([...f.bands].sort((p1, p2) => p1[1] - p2[1] || p1[0] - p2[0]).map(([i, j, , now]) => { const h = sumB[j] ? now / sumB[j] * b[j].h : 0, to = b[j].at + b[j].used; b[j].used += h; return [`${i} ${j}`, { h, to }]; }));
  const x1 = left + bar, x2 = right - bar, mid = (x1 + x2) / 2;
  for (const strong of [false, true]) for (const q of drawn) { if ((q.j === on) !== strong) continue; const t = back.get(`${q.i} ${q.j}`), h1 = Math.max(1.2, q.h), h2 = Math.max(1.2, t.h); p.out.push(`<path d="M${r1(x1)} ${r1(q.from)}C${r1(mid)} ${r1(q.from)} ${r1(mid)} ${r1(t.to)} ${r1(x2)} ${r1(t.to)}L${r1(x2)} ${r1(t.to + h2)}C${r1(mid)} ${r1(t.to + h2)} ${r1(mid)} ${r1(q.from + h1)} ${r1(x1)} ${r1(q.from + h1)}Z" fill="${strong ? STRONGBAND : BAND}"${strong ? '' : ' fill-opacity=".85"'}/>`); }
  const people = n => `${Math.round(n).toLocaleString('en-US')} ${Math.round(n) === 1 ? 'person' : 'people'}`;
  f.old.forEach(([c, n], i) => { const q = a[i], m = q.at + q.h / 2, two = q.h >= size * 2; p.box(left, q.at, bar, Math.max(2, q.h), BAR, ' rx="2"'); p.put(tractName(c), left - 8, m + (two ? -size * .12 : size * .35), { size: size * 1.05, bold: true, anchor: 'end', fill: INK }); if (two) p.put(people(n), left - 8, m + size * 1.02, { size: size * .86, anchor: 'end', fill: SOFT }); });
  f.now.forEach(([c, n], j) => { const q = b[j], m = q.at + q.h / 2, two = q.h >= size * 2; p.box(right - bar, q.at, bar, Math.max(2, q.h), j === on ? STRONG : BAR, ' rx="2"'); p.put(tractName(c), right + 8, m + (two ? -size * .12 : size * .35), { size: size * 1.05, bold: true, fill: j === on ? STRONG : INK }); if (two) p.put(people(n), right + 8, m + size * 1.02, { size: size * .86, fill: SOFT }); });
  return { find: (px, py) => { const j = b.findIndex(q => py >= q.at - 3 && py <= q.at + q.h + 3); return px > mid && j >= 0 ? f.now[j][0] : null; } };
}
