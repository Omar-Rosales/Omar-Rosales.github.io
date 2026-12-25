// A map of areas: counties of the whole country, or census tracts of some states
export const COLORS = {
  hot: { intensifying: '#ff3d2e', persistent: '#ff8552', consecutive: '#ffb27a', new: '#ffe98a', sporadic: '#d98f86', oscillating: '#e58ad0', diminishing: '#b3574e', historical: '#8a4d5c' },
  cold: { intensifying: '#1f8fff', persistent: '#58b4f5', consecutive: '#93d3ff', new: '#c8fbff', sporadic: '#86a9cf', oscillating: '#9a93f0', diminishing: '#3d78ad', historical: '#49658c' }, none: '#39445a', missing: '#1a212e', year: { 1: '#ff7a45', '-1': '#4fb3ff', 0: '#39445a' },
};

// Outlines in a plane with x to the right and y down: { lines, shapes: [{ id, rings }], ends }. ends are the two points where a line meets others.
export function counties({ k: { scale, translate }, arcs, shapes, states }) {
  const lines = arcs.map(a => { const out = new Float32Array(a.length); let x = 0, y = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; out[i] = x * scale[0] + translate[0]; out[i + 1] = y * scale[1] + translate[1]; } return out; });
  return { lines, shapes: shapes.map(({ i, a }) => ({ id: i, rings: a })), borders: states.flat().flat() };
}
// states: [[code, outlines from unpackOutlines], ...] in longitude and latitude. ids: the places to keep. before(code): the code that a tract had
// in its census. The outlines have the newer codes, and a table can have the older ones.
export function tracts(states, ids, before = c => c) {
  let low = 90, high = -90; const kept = states.map(([st, o]) => {
    const own = new Set(o.shapes.map(s => st + s.id)), code = s => { const c = st + s.id, was = before(c); return ids.has(c) ? c : ids.has(was) && !own.has(was) ? was : null; };
    return [o, o.shapes.flatMap(s => { const id = code(s); if (!id) return []; low = Math.min(low, s.box[1]); high = Math.max(high, s.box[3]); return [{ id, rings: s.rings }]; })];
  });
  const flat = Math.cos((low + high) / 2 * Math.PI / 180), lines = [], shapes = [];
  for (const [o, list] of kept) { const from = lines.length; for (const l of o.lines) { const out = new Float32Array(l.length); for (let i = 0; i < l.length; i += 2) { out[i] = l[i] * flat; out[i + 1] = -l[i + 1]; } lines.push(out); } for (const s of list) shapes.push({ id: s.id, rings: s.rings.map(r => r.map(a => a < 0 ? ~(~a + from) : a + from)) }); }
  return { lines, shapes, borders: [], apart: true };
}
// Places whose outlines touch, even in one point: for each shape the list of the shapes around it.
// The outlines of two states come from two files, so their common border is not drawn with the same points. Two tracts on either side
// of it count as neighbors when their outer lines run within about 200 meters of each other for a while.
export function touching({ lines, shapes, apart = false }) {
  const file = s => apart ? s.id.slice(0, 2) : '', at = new Map(), near = shapes.map(() => new Set()), uses = new Map(), states = new Set(shapes.map(file)), put = (k, i) => { if (!at.has(k)) at.set(k, new Set()); at.get(k).add(i); };
  shapes.forEach((s, i) => { for (const ring of s.rings) for (const r of ring) { const a = r < 0 ? ~r : r, l = lines[a]; uses.set(a, uses.has(a) ? -1 : i); for (const q of [0, l.length - 2]) put(`${file(s)} ${Math.round(l[q] * 1e6)} ${Math.round(l[q + 1] * 1e6)}`, i); } });
  for (const ids of at.values()) for (const a of ids) for (const b of ids) if (a !== b) near[a].add(b);
  if (states.size > 1) {
    const cells = new Map(), wide = .002, count = new Map();
    for (const [a, i] of uses) if (i >= 0) { const l = lines[a]; for (let q = 2; q < l.length; q += 2) { const dx = l[q] - l[q - 2], dy = l[q + 1] - l[q - 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (wide / 2))); for (let k = 0; k < n; k++) { const key = `${Math.floor((l[q - 2] + dx * k / n) / wide)},${Math.floor((l[q - 1] + dy * k / n) / wide)}`; if (!cells.has(key)) cells.set(key, new Set()); cells.get(key).add(i); } } }
    for (const [key, mine] of cells) { const [x, y] = key.split(',').map(Number); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const j of cells.get(`${x + u},${y + v}`) ?? []) for (const i of mine) if (i < j && shapes[i].id.slice(0, 2) !== shapes[j].id.slice(0, 2)) { const pair = i * shapes.length + j; count.set(pair, (count.get(pair) ?? 0) + 1); } }
    for (const [pair, n] of count) if (n >= 4) { const i = Math.floor(pair / shapes.length), j = pair % shapes.length; near[i].add(j); near[j].add(i); }
  }
  return near.map(s => [...s].sort((a, b) => a - b));
}

export class AreaMap {
  constructor(canvas) { this.canvas = canvas; }
  // fill(i) gives the color of shape i, or null for a place without data
  show(areas, fill, chosen = -1) { if (this.areas !== areas) { this.areas = areas; this.paths = null; } Object.assign(this, { fill, chosen }); this.draw(); }
  box() { const { lines, shapes } = this.areas, b = [Infinity, Infinity, -Infinity, -Infinity]; for (const s of shapes) for (const r of s.rings) for (const a of r) { const l = lines[a < 0 ? ~a : a]; for (let q = 0; q < l.length; q += 2) { if (l[q] < b[0]) b[0] = l[q]; if (l[q] > b[2]) b[2] = l[q]; if (l[q + 1] < b[1]) b[1] = l[q + 1]; if (l[q + 1] > b[3]) b[3] = l[q + 1]; } } return b; }
  make() {
    const { lines, shapes, borders } = this.areas, trace = (path, ring) => { let first = true; for (const r of ring) { const l = lines[r < 0 ? ~r : r], n = l.length, step = r < 0 ? -2 : 2; for (let q = r < 0 ? n - 2 : 0; r < 0 ? q >= 0 : q < n; q += step) { if (first) { path.moveTo(l[q], l[q + 1]); first = false; } else path.lineTo(l[q], l[q + 1]); } } path.closePath(); };
    this.paths = shapes.map(s => { const p = new Path2D(); for (const r of s.rings) trace(p, r); return p; }); this.bounds = this.box(); this.lines = new Path2D(); for (const a of borders) { const l = lines[a < 0 ? ~a : a]; this.lines.moveTo(l[0], l[1]); for (let q = 2; q < l.length; q += 2) this.lines.lineTo(l[q], l[q + 1]); }
  }
  draw(canvas = this.canvas, width = canvas.clientWidth, height = canvas.clientHeight, sharp = Math.min(3, window.devicePixelRatio || 1)) {
    if (!this.areas || !width || !height) return; if (!this.paths) this.make(); const W = Math.round(width * sharp), H = Math.round(height * sharp); if (canvas.width !== W || canvas.height !== H) Object.assign(canvas, { width: W, height: H });
    const pen = canvas.getContext('2d'), [a, b, c, d] = this.bounds, k = Math.min(width * .985 / (c - a), height * .985 / (d - b)), view = [k * sharp, 0, 0, k * sharp, (width / 2 - (a + c) / 2 * k) * sharp, (height / 2 - (b + d) / 2 * k) * sharp]; if (canvas === this.canvas) this.view = view;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, W, H); pen.setTransform(...view); pen.lineJoin = 'round'; const many = this.paths.length > 900, thin = (many ? .35 : .7) / k;
    const groups = new Map(); this.paths.forEach((p, i) => { const f = this.fill(i) ?? COLORS.missing; if (!groups.has(f)) groups.set(f, []); groups.get(f).push(p); });
    for (const [f, list] of groups) { pen.fillStyle = f; for (const p of list) pen.fill(p, 'evenodd'); } pen.strokeStyle = 'rgba(29,20,71,.75)'; pen.lineWidth = thin; for (const p of this.paths) pen.stroke(p);
    if (this.areas.borders.length) { pen.strokeStyle = 'rgba(255,255,255,.55)'; pen.lineWidth = .8 / k; pen.stroke(this.lines); }
    const on = this.paths[this.chosen]; if (on && canvas === this.canvas) { pen.strokeStyle = '#0f1218'; pen.lineWidth = 5 / k; pen.stroke(on); pen.strokeStyle = '#fff'; pen.lineWidth = 2.4 / k; pen.stroke(on); }
  }
  find(event) {
    if (!this.view) return -1; const box = this.canvas.getBoundingClientRect(), pen = this.canvas.getContext('2d'), sharp = this.canvas.width / box.width, x = (event.clientX - box.left) * sharp, y = (event.clientY - box.top) * sharp;
    pen.save(); pen.setTransform(...this.view); const i = this.paths.findIndex(p => pen.isPointInPath(p, x, y, 'evenodd')); pen.restore(); return i;
  }
}
