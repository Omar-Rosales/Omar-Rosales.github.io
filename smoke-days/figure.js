// One year day by day: a row for each month, with the color of the densest smoke of every day
export const SMOKE = ['#ebe7f5', '#ead9b4', '#e39a45', '#97380f'], NAMES = ['No smoke', 'Light', 'Medium', 'Heavy'];
const INK = '#1a1536', SOFT = '#5a5478', MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = m => MONTHS[m];
const r1 = v => Math.round(v * 10) / 10;

// codes: one number for each day from January 1, 0 to 3, and more than 3 where nothing is known. hot: the days that were hot as well, or nothing.
export function calendar(p, { year, codes, hot }, { x, y, width, height, size }, measure) {
  const short = width < 620, left = x + measure(short ? 'Sep' : 'September', size) + size * .8, each = (x + width - left) / 31, head = y + size * 1.7, tall = (y + height - head) / 12, gap = Math.max(1, each * .1), cells = [];
  for (const d of [1, 5, 10, 15, 20, 25, 31]) p.put(d, Math.min(left + (d - .5) * each, x + width - measure(String(d), size * .93) / 2), y + size * .95, { size: size * .93, anchor: 'middle', fill: SOFT });
  const paths = new Map(), add = (color, d) => paths.set(color, (paths.get(color) ?? '') + d);
  for (let i = 0, t = Date.UTC(year, 0, 1); new Date(t).getUTCFullYear() === year; i++, t += 864e5) {
    const day = new Date(t), m = day.getUTCMonth(), d = day.getUTCDate() - 1, a = left + d * each + gap / 2, b = head + m * tall + gap / 2, w = each - gap, h = tall - gap * 1.6, c = codes[i]; cells.push([m, d, i]);
    if (c === undefined || c > 3) { p.out.push(`<rect x="${r1(a)}" y="${r1(b)}" width="${r1(w)}" height="${r1(h)}" rx="2" fill="none" stroke="#d6d0e6" stroke-width="1"/>`); continue; }
    const r = Math.min(3, w / 4); add(SMOKE[c], `M${r1(a + r)} ${r1(b)}h${r1(w - 2 * r)}q${r1(r)} 0 ${r1(r)} ${r1(r)}v${r1(h - 2 * r)}q0 ${r1(r)} ${r1(-r)} ${r1(r)}h${r1(2 * r - w)}q${r1(-r)} 0 ${r1(-r)} ${r1(-r)}v${r1(2 * r - h)}q0 ${r1(-r)} ${r1(r)} ${r1(-r)}z`);
    if (hot?.[i]) add('hot' + (c === 3 ? 'light' : ''), `M${r1(a + w / 2 - Math.min(w, h) * .19)} ${r1(b + h / 2)}a${r1(Math.min(w, h) * .19)} ${r1(Math.min(w, h) * .19)} 0 1 0 ${r1(Math.min(w, h) * .38)} 0a${r1(Math.min(w, h) * .19)} ${r1(Math.min(w, h) * .19)} 0 1 0 ${r1(-Math.min(w, h) * .38)} 0z`);
  }
  for (const [color, d] of [...paths].sort(([a], [b]) => a.startsWith('hot') - b.startsWith('hot'))) p.out.push(`<path d="${d}" fill="${color === 'hot' ? INK : color === 'hotlight' ? '#fff' : color}"/>`);
  MONTHS.forEach((m, i) => p.put(short ? m.slice(0, 3) : m, x, head + (i + .5) * tall + size * .3, { size, fill: SOFT }));
  return { find: (px, py) => { const m = Math.floor((py - head) / tall), d = Math.floor((px - left) / each), hit = cells.find(c => c[0] === m && c[1] === d); return hit ? { month: m, day: d + 1, i: hit[2], x: left + (d + .5) * each, y: head + m * tall } : null; } };
}

// The same picture with its legend, for a file
export function calendarWithLegend(p, data, box, measure) {
  const { size } = box, each = data.hot ? [...NAMES, 'Hot day'] : NAMES; let x = box.x; const y = box.y + box.height - size * .2;
  const made = calendar(p, data, { ...box, height: box.height - size * 2.4 }, measure);
  each.forEach((n, i) => { if (i < 4) p.box(x, y - size * .85, size, size, SMOKE[i], ' rx="3"'); else p.out.push(`<circle cx="${r1(x + size / 2)}" cy="${r1(y - size * .35)}" r="${r1(size * .22)}" fill="${INK}"/>`); p.put(n, x + size * 1.45, y, { size, fill: SOFT }); x += size * 2.9 + measure(n, size); });
  return made;
}
