// The map of one county: every census tract with the color of its rank, and the tracts around the county in weaker colors
const STOPS = [[0, 76, 66, 158], [.2, 58, 98, 168], [.4, 36, 137, 155], [.6, 46, 173, 124], [.8, 148, 207, 66], [1, 253, 231, 55]];
export function color(v) {
  v = Math.min(1, Math.max(0, v)); let i = 1; while (STOPS[i][0] < v) i++;
  const [a, b] = [STOPS[i - 1], STOPS[i]], t = (v - a[0]) / (b[0] - a[0]);
  return `rgb(${[1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * t)).join(',')})`;
}
export const ramp = `linear-gradient(90deg, ${STOPS.map(([v]) => `${color(v)} ${v * 100}%`).join(', ')})`;
const PAINT = Array.from({ length: 101 }, (_, i) => color(i / 100));

// Turns the packed outlines of a state into rings of longitudes and latitudes: [{ id, rings, box }], plus the lines between tracts
export function unpackOutlines({ k: { scale, translate }, arcs, shapes }) {
  const lines = arcs.map(a => { const out = new Float64Array(a.length); let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; const lon = x * scale[0] + translate[0]; out[i] = lon > 0 ? lon - 360 : lon; out[i + 1] = y * scale[1] + translate[1]; } return out; });
  return { lines, shapes: shapes.map(({ i, t, a }) => {
    const rings = t ? a.flat() : a, box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of rings) for (const r of ring) { const l = lines[r < 0 ? ~r : r]; for (let q = 0; q < l.length; q += 2) { if (l[q] < box[0]) box[0] = l[q]; if (l[q] > box[2]) box[2] = l[q]; if (l[q + 1] < box[1]) box[1] = l[q + 1]; if (l[q + 1] > box[3]) box[3] = l[q + 1]; } }
    return { id: i, rings, box };
  }) };
}
const join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

export class TractMap {
  // paint gives the color of what values holds
  constructor(canvas, paint = v => v ? PAINT[v.rank] : '#5c6880') { Object.assign(this, { canvas, paint }); }
  // state comes from unpackOutlines, county is the code without the state, and values gives { rank } for the code of a tract.
  // over can hold the outlines of another census, whose borders go on top as white lines. this.marks can hold points [longitude, latitude], and this.markSize their radius when it is not 6.
  show(state, county, values, over = null) { const same = this.state === state && this.county === county && this.over === over; Object.assign(this, { state, county, values, over }); if (!same) this.fitted = null; this.draw(); }
  fit(width, height) {
    if (this.fitted?.width === width && this.fitted.height === height) return this.fitted;
    const { lines, shapes } = this.state, mine = shapes.filter(s => s.id.startsWith(this.county)), box = mine.reduce((b, s) => join(b, s.box), [Infinity, Infinity, -Infinity, -Infinity]);
    const flat = Math.cos((box[1] + box[3]) / 2 * Math.PI / 180), k = Math.min(width * .94 / ((box[2] - box[0]) * flat || 1e-6), height * .94 / (box[3] - box[1] || 1e-6)), cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
    const X = lon => (lon - cx) * flat * k + width / 2, Y = lat => (cy - lat) * k + height / 2, view = [cx - width / 2 / k / flat, cy - height / 2 / k, cx + width / 2 / k / flat, cy + height / 2 / k];
    const trace = (path, ring) => { let first = true; for (const r of ring) { const l = lines[r < 0 ? ~r : r], n = l.length; if (r < 0) for (let q = n - 2; q >= 0; q -= 2) { if (first) { path.moveTo(X(l[q]), Y(l[q + 1])); first = false; } else path.lineTo(X(l[q]), Y(l[q + 1])); } else for (let q = 0; q < n; q += 2) { if (first) { path.moveTo(X(l[q]), Y(l[q + 1])); first = false; } else path.lineTo(X(l[q]), Y(l[q + 1])); } } path.closePath(); };
    const seen = shapes.filter(s => meets(s.box, view)).map(s => { const path = new Path2D(); for (const r of s.rings) trace(path, r); return { id: s.id, mine: s.id.startsWith(this.county), path, middle: [X((s.box[0] + s.box[2]) / 2), Y((s.box[1] + s.box[3]) / 2)] }; });
    // The border of the county is made of the lines that only one of its tracts uses
    const uses = new Map(), border = new Path2D(); for (const s of mine) for (const ring of s.rings) for (const r of ring) { const a = r < 0 ? ~r : r; uses.set(a, (uses.get(a) || 0) + 1); }
    for (const [a, n] of uses) if (n === 1) { const l = lines[a]; border.moveTo(X(l[0]), Y(l[1])); for (let q = 2; q < l.length; q += 2) border.lineTo(X(l[q]), Y(l[q + 1])); }
    let older = null;
    if (this.over) { older = new Path2D(); const used = new Set(this.over.shapes.filter(s => s.id.startsWith(this.county)).flatMap(s => s.rings.flat().map(r => r < 0 ? ~r : r))); for (const a of used) { const l = this.over.lines[a]; older.moveTo(X(l[0]), Y(l[1])); for (let q = 2; q < l.length; q += 2) older.lineTo(X(l[q]), Y(l[q + 1])); } }
    return this.fitted = { width, height, seen, border, older, X, Y, count: mine.length };
  }
  draw() {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight; if (!width || !this.state) return;
    const sharp = Math.min(3, window.devicePixelRatio || 1), pen = this.canvas.getContext('2d'), { seen, border, older, count } = this.fit(width, height);
    if (this.canvas.width !== Math.round(width * sharp) || this.canvas.height !== Math.round(height * sharp)) Object.assign(this.canvas, { width: Math.round(width * sharp), height: Math.round(height * sharp) });
    pen.setTransform(sharp, 0, 0, sharp, 0, 0); pen.clearRect(0, 0, width, height); pen.lineJoin = 'round';
    pen.lineWidth = count > 600 ? .35 : count > 150 ? .6 : 1; pen.strokeStyle = '#0d1016';
    for (const mine of [false, true]) { pen.globalAlpha = mine ? 1 : .26; for (const s of seen) if (s.mine === mine) { pen.fillStyle = this.paint(this.values.get(s.id)); pen.fill(s.path, 'evenodd'); pen.stroke(s.path); } }
    pen.globalAlpha = 1; if (older) { pen.strokeStyle = '#fff'; pen.lineWidth = count > 600 ? .6 : count > 150 ? .9 : 1.3; pen.stroke(older); }
    pen.strokeStyle = '#0d1016'; pen.lineWidth = 4; pen.stroke(border); pen.strokeStyle = '#fff'; pen.lineWidth = 1.8; pen.stroke(border);
    for (const [lon, lat] of this.marks ?? []) { pen.beginPath(); pen.arc(this.fitted.X(lon), this.fitted.Y(lat), this.markSize ?? 6, 0, 7); pen.fillStyle = '#ffb238'; pen.fill(); pen.strokeStyle = '#0d1016'; pen.lineWidth = this.markSize ? 1.4 : 2; pen.stroke(); }
    const on = this.chosen && seen.find(s => s.id === this.chosen); if (on) { pen.strokeStyle = '#0d1016'; pen.lineWidth = 6; pen.stroke(on.path); pen.strokeStyle = '#fff'; pen.lineWidth = 3; pen.stroke(on.path); }
  }
  // The tract under a point of the page: { id, mine, middle }
  find(event) {
    if (!this.fitted) return null; const box = this.canvas.getBoundingClientRect(), pen = this.canvas.getContext('2d'), x = event.clientX - box.left, y = event.clientY - box.top;
    pen.save(); pen.setTransform(1, 0, 0, 1, 0, 0); const hit = this.fitted.seen.filter(s => pen.isPointInPath(s.path, x, y, 'evenodd')).sort((a, b) => b.mine - a.mine)[0]; pen.restore();
    return hit ?? null;
  }
}
