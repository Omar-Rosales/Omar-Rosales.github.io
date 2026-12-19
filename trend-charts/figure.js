// Draws the figure as one SVG, at any size. The same drawing is shown on the page and saved to a file.
// Under the rates, a timeline shows when each group's trend changed and the percent change per year in between.
import { rateAt as height } from './trends.js';
import { t } from './words.js';

export const COLORS = ['#2b50c8', '#d95f02', '#00998a', '#4a148c', '#8e1526', '#9b6ef3', '#55555f', '#0f2a5c'];
const GREYS = ['#111111', '#767676', '#444444', '#999999', '#111111', '#767676', '#444444', '#999999'], DASHES = ['', '', '7 3', '7 3', '2 2.6', '2 2.6', '9 3 2 3', '9 3 2 3'];
const INK = '#1b1b1f', SOFT = '#5d5d66', GRID = '#e3e3e8', REST = '#c9c9d1';
export const FONT = "Arial, Helvetica, 'Liberation Sans', Arimo, sans-serif";

const safe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = v => +v.toFixed(2);
export const signed = (v, digits = 1) => { const size = Math.abs(v).toFixed(digits); return (v < 0 && +size ? '\u2212' : '') + size; };
const year = v => Number.isInteger(v) ? String(v) : v.toFixed(1);
export const sure = q => q.sure ?? q.p < .05;
// Percent changes have one decimal. A change in the rate itself can be small, so it gets as many as the largest one needs.
export const digitsOf = segments => { const big = Math.max(0, ...segments.filter(q => q.linear).map(q => Math.abs(q.apc))); return big ? Math.min(5, Math.max(1, 1 - Math.floor(Math.log10(big)))) : 1; };

// ---- scales ----

const nice = x => { const p = 10 ** Math.floor(Math.log10(x)), m = x / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
function rateScale(lo, hi, kind, most) {
  if (!(hi - lo > 1e-6 * Math.abs(hi))) { const room = Math.abs(hi) * .1 || 1; lo -= room; hi += room; }      // the same rate in every year
  if (kind === 'log') {
    lo /= 1.04; hi *= 1.04;
    const sets = [[1], [1, 3], [1, 2, 5], [1, 2, 3, 5, 7], [1, 1.5, 2, 3, 4, 5, 6, 8], [1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9]], a = Math.floor(Math.log10(lo)), b = Math.ceil(Math.log10(hi));
    let ticks = [];
    for (const set of sets) { const list = []; for (let e = a; e <= b; e++) for (const m of set) { const v = +(m * 10 ** e).toPrecision(3); if (v >= lo && v <= hi) list.push(v); } if (list.length > most && ticks.length > 1) break; ticks = list; if (list.length >= Math.min(4, most)) break; }
    return { ticks, at: v => (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) };
  }
  // From zero, unless the rates stay so far above it that the trend would be squeezed flat
  const zero = kind === 'zero' || (kind !== 'fit' && lo < .4 * hi), from = zero ? 0 : lo;
  let step = nice((hi - from || hi || 1) / most); while ((hi - from) / step > most) step = nice(step * 1.01);
  const bottom = zero ? 0 : Math.floor(from / step + 1e-9) * step, top = Math.max(bottom + step, (hi - bottom) % step > step * .55 || (hi - bottom) % step === 0 ? Math.ceil((hi - bottom) / step - 1e-9) * step + bottom : hi * 1.02);
  const ticks = []; for (let i = 0; bottom + i * step <= top * (1 + 1e-9); i++) ticks.push(+(bottom + i * step).toPrecision(12));
  return { ticks, at: v => (v - bottom) / (top - bottom) };
}
const tickText = (v, all) => v.toLocaleString('en-US', { maximumFractionDigits: 6, minimumFractionDigits: 0 });
// The first and the last year always show, with round years between them where they fit
function yearTicks(from, to, width, size) {
  for (const step of to - from > 12 ? [5, 10, 20, 25, 50, 100] : [1, 2, 5, 10]) {
    const each = width / (to - from || 1) * step; if (each < size * 1.35) continue;
    const list = []; for (let y = Math.ceil(from / step) * step; y <= to; y += step) list.push(y);
    const room = size * 1.35 / (width / (to - from || 1)), inner = list.filter(y => y - from >= room && to - y >= room);
    return [from, ...inner, to].filter((y, i, l) => l.indexOf(y) === i);
  }
  return [from, to];
}

// ---- words ----

function wrap(text, width, size, bold, measure, most = 9) {
  const lines = ['']; text = String(text).trim();
  for (const word of text.split(/\s+/)) {
    const next = lines.at(-1) ? lines.at(-1) + ' ' + word : word;
    if (!lines.at(-1) || measure(next, size, bold) <= width) lines[lines.length - 1] = next; else lines.push(word);
  }
  // A word that is too long on its own breaks at a slash or a hyphen, if it has one
  const out = lines.flatMap(l => { if (measure(l, size, bold) <= width) return [l]; const parts = l.split(/(?<=[/-])/), got = ['']; for (const p of parts) { if (got.at(-1) && measure(got.at(-1) + p, size, bold) > width) got.push(p); else got[got.length - 1] += p; } return got; });
  if (out.length > most) { out.length = most; while (out[most - 1] && measure(out[most - 1] + '…', size, bold) > width) out[most - 1] = out[most - 1].slice(0, -1); out[most - 1] += '…'; }
  return out;
}
// Moves labels along a line just enough that none of them touch
function spread(items, from, to, gap) {
  const list = [...items].sort((a, b) => a.at - b.at);
  const need = list.reduce((s, l) => s + l.size, 0) + gap * (list.length - 1);
  if (need > to - from) gap = Math.max(0, gap - (need - (to - from)) / Math.max(1, list.length - 1));
  // Groups of touching labels move together, around the middle of where they want to be
  let blocks = list.map(l => ({ items: [l], size: l.size, want: l.at }));
  const place = b => Math.max(from, Math.min(to - b.size, b.want - b.size / 2));
  for (let again = true; again;) {
    again = false;
    for (let i = 1; i < blocks.length; i++) {
      const a = blocks[i - 1], b = blocks[i];
      if (place(a) + a.size + gap <= place(b) + 1e-6) continue;
      const items = [...a.items, ...b.items], size = a.size + gap + b.size; let off = 0, sum = 0;
      for (const l of items) { sum += l.at - off - l.size / 2; off += l.size + gap; }
      blocks.splice(i - 1, 2, { items, size, want: sum / items.length + size / 2 }); again = true; break;
    }
  }
  for (const b of blocks) { let x = place(b); for (const l of b.items) { l.now = x + l.size / 2; x += l.size + gap; } }
  return items;
}

// ---- the drawing ----

// groups: [{ name, points: [{ year, rate, out }], segments: [{ from, to, start, slope, apc, p, linear }], jump: { at, first, ratio } }]
// look: { title, unit, source, layout: 'one' | 'many', axis: 'auto' | 'zero' | 'fit' | 'log', colors: 'color' | 'grey', focus, timeline, key }
// size: { width, height, text, least, share }, where a missing height means as tall as the drawing needs.
// share is how much of a fixed height the chart itself should get
export function draw(groups, look, size, measure) {
  let made = compose(groups, look, size, measure);
  // When the height is fixed, the words shrink a little before the chart gets squeezed or runs over
  const tight = () => made.plot < size.height * (size.share ?? .4) || made.height > size.height + 2 * (size.pad ?? 0) + 1;
  for (let text = size.text * .95; size.height && tight() && text > size.text * .6; text *= .95) made = compose(groups, look, { ...size, text, least: size.least * text / size.text }, measure);
  return made;
}
function compose(groups, look, size, measure) {
  const W = size.width, b = size.text, s = b / 12, small = Math.max(b * .88, size.least || 0), big = b * 1.22, line = 1.24, out = [], hits = [], bars = [];
  const many = look.layout === 'many' && groups.length > 1, grey = look.colors === 'grey', focus = groups.some(g => g.name === look.focus) ? look.focus : null;
  const paint = groups.map((g, i) => {
    const off = focus && g.name !== focus, n = grey ? i % GREYS.length : i % COLORS.length;
    if (off) return { color: REST, dash: '', shape: 0, off };
    if (groups.length > COLORS.length && many) return { color: grey ? GREYS[0] : COLORS[0], dash: '', shape: 0 };
    return { color: focus ? grey ? GREYS[0] : COLORS[0] : grey ? GREYS[n] : COLORS[n], dash: grey && !focus && !many ? DASHES[n] : '', shape: grey && !focus && !many ? i % 4 : 0 };
  });
  const put = (text, x, y, { size: z = b, anchor = 'start', fill = INK, bold, halo } = {}) => out.push(`<text x="${r1(x)}" y="${r1(y)}" font-size="${r1(z)}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}${bold ? ' font-weight="700"' : ''} fill="${fill}"${halo ? ` stroke="#fff" stroke-width="${r1(3 * s)}" stroke-linejoin="round" paint-order="stroke"` : ''}>${safe(text)}</text>`);
  const block = (lines, x, y, o = {}) => lines.forEach((l, i) => put(l, x, y + i * (o.size || b) * line, o));

  // ---- what the scales have to cover ----
  const shown = groups.flatMap(g => g.points), years = shown.map(p => p.year), from = Math.min(...years), to = Math.max(...years);
  const endOf = g => rateAt(g, Math.min(to, g.segments.at(-1).to)), rateAt = (g, y) => height(g.segments, y, g.jump), linear = groups.some(g => g.segments.some(q => q.linear)), places = digitsOf(groups.flatMap(g => g.segments));
  const heights = [...shown.map(p => p.rate), ...groups.flatMap(g => g.segments.flatMap(q => [rateAt(g, q.from), rateAt(g, q.to)]))].filter(v => v > 0), lo = Math.min(...heights), hi = Math.max(...heights);

  // ---- top: the title and the unit ----
  const title = look.title ? wrap(look.title, W, big, true, measure, 4) : [], unit = look.unit ? wrap(look.unit, W, b, false, measure, 3) : [];
  let y = 0, plot = 0;
  if (title.length) { block(title, 0, y + big * .8, { size: big, bold: true }); y += title.length * big * line + 3 * s; }
  if (unit.length) { block(unit, 0, y + b * .8, { fill: SOFT }); y += unit.length * b * line; }
  y += 8 * s;

  // ---- bottom: what the marks mean ----
  const told = focus ? groups.filter(g => g.name === focus) : groups, star = told.some(g => g.segments.some(sure)), hollow = told.some(g => g.segments.some(q => !sure(q)));
  const left = [...new Set(told.flatMap(g => g.points.filter(p => p.out).map(p => p.year)))].sort((a, b) => a - b);
  const leftText = t.leftOut(left.length > 3 ? null : left.map(year).join(left.length === 2 ? t.and('') : ', '));
  const cuts = [...new Set(told.filter(g => g.jump).map(g => g.jump.first))];
  const key = look.key === false ? [] : [['dot', t.observed], left.length && ['ring', leftText], ['line', t.fitted], cuts.length && ['cut', t.newWay(cuts.length > 1 ? null : year(cuts[0]))], look.timeline !== false && hollow && ['open', t.notSure], look.timeline !== false && star && ['', '* p < 0.05']].filter(Boolean);
  const keyRows = [[]]; let x = 0;
  for (const [mark, text] of key) { const w = (mark ? 20 * s : 0) + measure(text, small) + 16 * s; if (x && x + w - 16 * s > W) { keyRows.push([]); x = 0; } keyRows.at(-1).push({ mark, text, x }); x += w; }
  const source = look.source ? wrap(look.source, W, small, false, measure, 4) : [];
  const foot = (key.length ? keyRows.length * small * 1.5 : 0) + source.length * small * line + (key.length || source.length ? 10 * s : 0);

  // ---- the timeline of one group ----
  const timeline = look.timeline !== false, bar = 4.2 * s, rowTall = b * 1.02 + 4 * s + bar + small * 1.25 + 8 * s;
  function row(g, p, x0, x1, at, top) {
    const right = x1 + 6 * s, leftEdge = x0 - 6 * s, text = q => signed(q.apc, places) + (sure(q) ? '*' : ''), z = g.segments.reduce((sum, q) => sum + measure(text(q), b, true) + 5 * s, 0) > right - leftEdge ? small : b;
    const base = top + b * .84, barY = base + 5 * s;
    const labels = spread(g.segments.map(q => ({ q, at: (at(q.from) + at(q.to)) / 2, size: measure(text(q), z, true) })), leftEdge, right, 5 * s);
    g.segments.forEach((q, i) => {
      const a = at(q.from) + (i ? 1.6 * s : 0), e = at(q.to) - (i < g.segments.length - 1 ? 1.6 * s : 0);
      bars.push({ x0: a, x1: e, y0: top, y1: barY + bar + small * 1.25, group: g.name, i });
      out.push(sure(q) ? `<rect x="${r1(a)}" y="${r1(barY)}" width="${r1(Math.max(1, e - a))}" height="${r1(bar)}" rx="${r1(s)}" fill="${p.color}"/>`
        : `<rect x="${r1(a + .6 * s)}" y="${r1(barY + .6 * s)}" width="${r1(Math.max(1, e - a - 1.2 * s))}" height="${r1(bar - 1.2 * s)}" rx="${r1(.6 * s)}" fill="#fff" stroke="${p.color}" stroke-width="${r1(1.2 * s)}"/>`);
    });
    for (const l of labels) put(text(l.q), l.now, base, { size: z, anchor: 'middle', bold: true });
    const turns = spread(g.segments.slice(1).map(q => ({ text: year(q.from), at: at(q.from), size: measure(year(q.from), small) })), leftEdge, right, 4 * s);
    for (const turn of turns) put(turn.text, turn.now, barY + bar + small * 1.02, { size: small, anchor: 'middle', fill: SOFT });
    return barY + bar / 2;
  }

  // ---- one set of axes with everything in it ----
  const inside = 5 * s;
  function panel(list, behind, x0, x1, top, bottom, scale, { labelsLeft, yearsShown, tight }) {
    const at = v => x0 + inside + (v - from) / (to - from || 1) * (x1 - x0 - 2 * inside), up = v => bottom - scale.at(v) * (bottom - top);
    for (const v of scale.ticks) {
      out.push(`<path d="M${r1(x0)} ${r1(up(v))}H${r1(x1)}" stroke="${v === 0 ? '#8f8f99' : GRID}" stroke-width="${r1(v === 0 ? s : .9 * s)}"/>`);
      if (labelsLeft) put(tickText(v), x0 - 6 * s, up(v) + b * .34, { anchor: 'end', fill: SOFT });
    }
    for (const y of yearsShown) { const xt = at(y); out.push(`<path d="M${r1(xt)} ${r1(bottom + 3 * s)}v${r1(4 * s)}" stroke="#8f8f99" stroke-width="${r1(s)}"/>`); const w = measure(year(y), b) / 2, over = tight ? 0 : 10 * s; put(year(y), Math.min(Math.max(xt, x0 + w - over), x1 - w + over), bottom + 9 * s + b * .8, { anchor: 'middle', fill: SOFT }); }
    // A jump breaks the line in two
    const curve = g => {
      const parts = [[]], cut = g.jump?.at, dot = (v, rate) => { if (rate > 0 || look.axis !== 'log') parts.at(-1).push(`${r1(at(v))} ${r1(up(rate))}`); };
      for (const q of g.segments) {
        const n = Math.max(1, Math.ceil((q.to - q.from) * 2)), list = Array.from({ length: n + 1 }, (_, i) => q.from + (q.to - q.from) * i / n);
        for (const [i, v] of list.entries()) { if (i && cut > list[i - 1] && cut <= v) { const was = rateAt(g, cut); dot(cut, was); parts.push([]); dot(cut, was * g.jump.ratio); if (cut === v) continue; } dot(v, rateAt(g, v)); }
      }
      return parts.filter(p => p.length).map(p => 'M' + p.join('L')).join('');
    };
    for (const cut of new Set(list.filter(([g, p]) => g.jump && !p.off).map(([g]) => g.jump.at))) out.push(`<path d="M${r1(at(cut))} ${r1(top)}V${r1(bottom)}" stroke="#8f8f99" stroke-width="${r1(s)}" stroke-dasharray="${r1(5 * s)} ${r1(3 * s)}"/>`);
    // With one group in color, a thin line leads from each joinpoint down to its year
    const bold = list.filter(([, p]) => !p.off);
    if (bold.length === 1 && timeline) for (const q of bold[0][0].segments.slice(1)) { const xt = r1(at(q.from)); out.push(`<path d="M${xt} ${r1(up(rateAt(bold[0][0], q.from)))}V${r1(bottom)}" stroke="#8f8f99" stroke-width="${r1(s)}" stroke-dasharray="${r1(2 * s)} ${r1(2.5 * s)}"/>`); }
    for (const g of behind) out.push(`<path d="${curve(g)}" fill="none" stroke="${REST}" stroke-width="${r1(1.2 * s)}"/>`);
    const order = [...list].sort((a, b) => !!b[1].off - !!a[1].off);
    for (const [g, p] of order) out.push(`<path d="${curve(g)}" fill="none" stroke="${p.color}" stroke-width="${r1((p.off ? 1.5 : 2.3) * s)}" stroke-linejoin="round" stroke-linecap="round"${p.dash ? ` stroke-dasharray="${p.dash.split(' ').map(d => r1(d * s)).join(' ')}"` : ''}/>`);
    // Dots shrink when there are many years, so that the line stays visible between them
    const dense = Math.min(1, (x1 - x0) / (to - from || 1) / (13 * s)), ringed = dense < .75 ? 0 : .9 * s;
    for (const [g, p] of order) for (const o of g.points) {
      if (!(o.rate > 0) || (p.off && o.out)) continue;
      const cx = at(o.year), cy = up(o.rate), r = (o.out ? 2.9 : 2.7) * s * (.55 + .45 * dense);
      if (!p.off) out.push(mark(p.shape, cx, cy, r, o.out ? '#fff' : p.color, o.out ? p.color : '#fff', o.out ? 1.3 * s : ringed));
      hits.push({ x: cx, y: cy, group: g.name, year: o.year, rate: o.rate, trend: rateAt(g, o.year), out: !!o.out, beyond: o.year < g.segments[0].from || o.year > g.segments.at(-1).to });
    }
    return { at, up };
  }

  // ---- everything in one chart, or one small chart for each group ----
  const tickRoom = scale => Math.max(...scale.ticks.map(v => measure(tickText(v), b))) + 9 * s, yearRoom = 9 * s + b * 1.15;
  if (!many) {
    const focusList = groups.map((g, i) => [g, paint[i]]), rows = focusList.filter(([, p]) => !p.off).sort((a, b) => endOf(b[0]) - endOf(a[0]));
    const single = groups.length === 1, widest = Math.max(W * .2, Math.min(W * .3, 150 * s));
    const names = single ? [] : focusList.map(([g, p]) => ({ g, p, lines: wrap(g.name, widest, b, false, measure, 4) })), nameRoom = single ? 4 * s : Math.max(...names.map(n => Math.max(...n.lines.map(l => measure(l, b, !!focus && !n.p.off))))) + 12 * s;
    const extra = g => single ? 0 : Math.max(0, names.find(n => n.g === g).lines.length * b * 1.12 + 6 * s - rowTall);
    const under = yearRoom + (timeline ? 13 * s + small * line + rows.reduce((sum, [g]) => sum + rowTall + extra(g), 0) : 0) + foot;
    // The chart is at least as tall as the names beside it. In a fixed height, only the highlighted group may keep its name
    const stack = single ? 0 : names.reduce((sum, n) => sum + n.lines.length * b * 1.12 + 3 * s, 0), tall = size.height ? Math.max(90 * s, size.height - y - under) : Math.max(170 * s, stack, Math.min(330 * s, (W - nameRoom) * .56));
    if (focus && stack > tall + b) for (const n of names) if (n.p.off) n.lines = [];
    const scale = rateScale(lo, hi, look.axis, Math.max(3, Math.min(6, Math.floor(tall / (2.9 * b))))), x0 = tickRoom(scale), x1 = W - nameRoom, top = y + b * .5, bottom = y + tall;
    plot = bottom - top;
    const { at, up } = panel(focusList, [], x0, x1, top, bottom, scale, { labelsLeft: true, yearsShown: yearTicks(from, to, x1 - x0 - 2 * inside, measure('2000', b)) });
    if (!single) {
      const tags = spread(names.filter(n => n.lines.length).map(n => ({ n, at: up(endOf(n.g)), size: n.lines.length * b * 1.12 })), top - b, bottom + b * .4, 3 * s);
      for (const tag of tags) {
        const want = tag.at, moved = Math.abs(tag.now - want) > b * .7;
        if (moved) out.push(`<path d="M${r1(x1 - inside + 4 * s)} ${r1(want)}L${r1(x1 + 8 * s)} ${r1(tag.now)}" stroke="${tag.n.p.off ? REST : tag.n.p.color}" stroke-width="${r1(s)}" fill="none"/>`);
        tag.n.lines.forEach((l, i) => put(l, x1 + 10 * s, tag.now - tag.size / 2 + (i + .84) * b * 1.12, { bold: !!focus && !tag.n.p.off, fill: tag.n.p.off ? SOFT : INK }));
      }
    }
    y = bottom + yearRoom;
    if (timeline) {
      y += 10 * s; put(linear ? t.slopePerYear : t.perYear, x0, y + small * .8, { size: small, fill: SOFT }); y += small * line + 3 * s;
      for (const [g, p] of rows) {
        const more = extra(g), mid = row(g, p, x0 + inside, x1 - inside, at, y + more / 2);
        if (!single) { const n = names.find(n => n.g === g); n.lines.forEach((l, i) => put(l, x1 + 10 * s, mid + (i - (n.lines.length - 1) / 2) * b * 1.12 + b * .34, { bold: !!focus })); }
        y += rowTall + more;
      }
    }
  } else {
    const gap = 16 * s, list = focus ? groups.filter(g => g.name === focus) : groups, probe = rateScale(lo, hi, look.axis, 4), x0 = tickRoom(probe);
    const fits = Math.max(1, Math.min(list.length, Math.floor((W - x0 + gap) / (112 * s + gap)))), waste = c => (c - list.length % c) % c;
    let columns = fits; for (let c = fits; c >= Math.max(1, Math.ceil(fits * .6)); c--) if (waste(c) < waste(columns)) columns = c;
    const lanes = Math.ceil(list.length / columns), wide = (W - x0 - gap * (columns - 1)) / columns, names = list.map(g => wrap(g.name, wide, b, true, measure, 3));
    const heads = Array.from({ length: lanes }, (_, l) => Math.max(...names.slice(l * columns, (l + 1) * columns).map(n => n.length)) * b * 1.18 + 5 * s), under = yearRoom + (timeline ? 4 * s + rowTall : 6 * s);
    const note = timeline ? wrap(linear ? t.slopePerYearBelow : t.perYearBelow, W - x0, small, false, measure) : [], heading = note.length ? note.length * small * line + 4 * s : 0, free = size.height ? size.height - y - foot - heading : 0, tall = size.height ? Math.max(50 * s, (free - heads.reduce((a, h) => a + h, 0)) / lanes - under) : Math.max(84 * s, Math.min(170 * s, wide * .72));
    const scale = rateScale(lo, hi, look.axis, Math.max(2, Math.min(4, Math.floor(tall / (2.6 * b)))));
    plot = tall * lanes;
    list.forEach((g, i) => {
      const l = Math.floor(i / columns), c = i % columns, left = x0 + c * (wide + gap), top0 = y + heads.slice(0, l).reduce((a, h) => a + h, 0) + l * (tall + under), top = top0 + heads[l], bottom = top + tall, p = { ...paint[groups.indexOf(g)], off: false };
      block(names[i], left, top0 + b * .84, { bold: true, size: b });
      const { at } = panel([[g, p]], groups.filter(o => o !== g), left, left + wide, top + b * .4, bottom, scale, { labelsLeft: c === 0, yearsShown: [from, to], tight: true });
      if (timeline) row(g, p, left + inside, left + wide - inside, at, bottom + yearRoom + 4 * s);
    });
    y += heads.reduce((a, h) => a + h, 0) + lanes * (tall + under);
    if (note.length) { block(note, x0, y + small * .8, { size: small, fill: SOFT }); y += heading; }
  }

  // ---- the key and the source ----
  if (size.height) y = Math.max(y, size.height - foot);
  if (key.length || source.length) y += 10 * s;
  const tint = paint.find(p => !p.off).color, keyColor = groups.length > 1 && !focus ? SOFT : tint;
  if (key.length) for (const r of keyRows) {
    for (const k of r) {
      const cy = y + small * .5;
      if (k.mark === 'dot') out.push(mark(0, k.x + 8 * s, cy, 2.8 * s, keyColor, '#fff', 0));
      if (k.mark === 'ring') out.push(mark(0, k.x + 8 * s, cy, 2.9 * s, '#fff', keyColor, 1.3 * s));
      if (k.mark === 'line') out.push(`<path d="M${r1(k.x)} ${r1(cy)}h${r1(15 * s)}" stroke="${keyColor}" stroke-width="${r1(2.3 * s)}" stroke-linecap="round"/>`);
      if (k.mark === 'cut') out.push(`<path d="M${r1(k.x + 8 * s)} ${r1(cy - small * .62)}v${r1(small * 1.24)}" stroke="#8f8f99" stroke-width="${r1(s)}" stroke-dasharray="${r1(5 * s)} ${r1(3 * s)}"/>`);
      if (k.mark === 'open') out.push(`<rect x="${r1(k.x + .6 * s)}" y="${r1(cy - bar / 2 + .6 * s)}" width="${r1(14 * s)}" height="${r1(bar - 1.2 * s)}" rx="${r1(.6 * s)}" fill="#fff" stroke="${keyColor}" stroke-width="${r1(1.2 * s)}"/>`);
      put(k.text, k.x + (k.mark ? 20 * s : 0), y + small * .84, { size: small, fill: SOFT });
    }
    y += small * 1.5;
  }
  if (source.length) { block(source, 0, y + small * .84, { size: small, fill: SOFT }); y += source.length * small * line; }

  const H = size.height ? Math.max(size.height, y) : y, pad = size.pad ?? 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${r1(W + 2 * pad)}" height="${r1(H + 2 * pad)}" viewBox="${-pad} ${-pad} ${r1(W + 2 * pad)} ${r1(H + 2 * pad)}" font-family="${FONT}">`
    + `<rect x="${-pad}" y="${-pad}" width="${r1(W + 2 * pad)}" height="${r1(H + 2 * pad)}" fill="#fff"/>${out.join('')}</svg>`;
  return { svg, width: W + 2 * pad, height: H + 2 * pad, pad, plot, text: b, hits, bars };
}

// Dots on screen and in color. In grey, every group also gets its own shape.
function mark(shape, x, y, r, fill, stroke, wide) {
  const end = `fill="${fill}" stroke="${stroke}" stroke-width="${r1(wide)}"/>`;
  if (shape === 1) return `<rect x="${r1(x - r * .9)}" y="${r1(y - r * .9)}" width="${r1(r * 1.8)}" height="${r1(r * 1.8)}" ${end}`;
  if (shape === 2) return `<path d="M${r1(x)} ${r1(y - r * 1.2)}L${r1(x + r * 1.15)} ${r1(y + r * .85)}H${r1(x - r * 1.15)}Z" ${end}`;
  if (shape === 3) return `<path d="M${r1(x)} ${r1(y - r * 1.3)}L${r1(x + r * 1.3)} ${r1(y)}L${r1(x)} ${r1(y + r * 1.3)}L${r1(x - r * 1.3)} ${r1(y)}Z" ${end}`;
  return `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" ${end}`;
}
