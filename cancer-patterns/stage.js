// The stage of the cancer pattern explorer: a map of the counties that can be zoomed, and the same counties as a space-time cube,
// in which every period is a layer and the layers are stacked upwards. Both are drawn on one canvas.

export const MISSING = '#161c27', QUIET = '#39445a', LINE = 'rgba(15,18,24,.55)';
const TILT = [18, 78], darker = (hex, k = .62) => { const v = parseInt(hex.slice(1), 16); return `rgb(${Math.round((v >> 16) * k)},${Math.round((v >> 8 & 255) * k)},${Math.round((v & 255) * k)})`; };

export class Stage {
  // areas: { lines, shapes: [{ id, rings }], borders } in a plane with x to the right and y down. ids: the counties in the order of the numbers.
  constructor(canvas, areas, ids) {
    Object.assign(this, { canvas, areas, ids, mode: 'map', zoom: 1, at: null, turn: -24, tilt: 56, chosen: -1, fill: () => null, bin: () => null, heights: [0], labels: [], bins: [] });
    const place = new Map(ids.map((c, i) => [c, i])); this.placeOf = areas.shapes.map(s => place.get(s.id) ?? -1); this.shapeOf = new Int32Array(ids.length).fill(-1); this.placeOf.forEach((i, s) => { if (i >= 0) this.shapeOf[i] = s; });
    const { lines, shapes, borders } = areas, trace = (path, ring) => { let first = true; for (const r of ring) { const l = lines[r < 0 ? ~r : r], n = l.length, step = r < 0 ? -2 : 2; for (let q = r < 0 ? n - 2 : 0; r < 0 ? q >= 0 : q < n; q += step) { if (first) { path.moveTo(l[q], l[q + 1]); first = false; } else path.lineTo(l[q], l[q + 1]); } } path.closePath(); };
    this.paths = shapes.map(s => { const p = new Path2D(); for (const r of s.rings) trace(p, r); return p; });
    this.boxes = shapes.map(s => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const r of s.rings) for (const a of r) { const l = lines[a < 0 ? ~a : a]; for (let q = 0; q < l.length; q += 2) { if (l[q] < b[0]) b[0] = l[q]; if (l[q] > b[2]) b[2] = l[q]; if (l[q + 1] < b[1]) b[1] = l[q + 1]; if (l[q + 1] > b[3]) b[3] = l[q + 1]; } } return b; });
    this.bounds = this.boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
    this.mid = this.boxes.map(b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
    this.border = borders.map(a => lines[a < 0 ? ~a : a]); this.borderPath = new Path2D(); for (const l of this.border) { this.borderPath.moveTo(l[0], l[1]); for (let q = 2; q < l.length; q += 2) this.borderPath.lineTo(l[q], l[q + 1]); }
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
  }
  // fill(i): the color of county i on the map. bin(i, t): the color of county i in period t of the cube, or null for a bin that is not drawn.
  // heights: how high each period sits, in years after the first one. labels: the names of the first and the last period.
  show({ fill, bin, heights, labels, chosen = this.chosen }) { Object.assign(this, { fill, bin, heights, labels, chosen }); this.draw(); }
  setMode(mode) { this.mode = mode; this.stop(); this.draw(); }
  size() { const c = this.canvas, width = c.clientWidth, height = c.clientHeight, sharp = Math.min(this.mode === 'cube' ? 2 : 3, window.devicePixelRatio || 1), W = Math.round(width * sharp), H = Math.round(height * sharp); if (c.width !== W || c.height !== H) Object.assign(c, { width: W, height: H }); return { width, height, sharp }; }
  draw() { if (!this.canvas.clientWidth) return; if (this.mode === 'cube') this.drawCube(); else this.drawMap(); }

  // ---- the map ----
  fit(width, height) { const [a, b, c, d] = this.bounds; return Math.min(width * .985 / (c - a), height * .985 / (d - b)); }
  center() { const [a, b, c, d] = this.bounds; return this.at ?? [(a + c) / 2, (b + d) / 2]; }
  drawMap(canvas = this.canvas, size = this.size(), whole = false) {
    const { width, height, sharp } = size, pen = canvas.getContext('2d'), k = this.fit(width, height) * (whole ? 1 : this.zoom), [cx, cy] = whole ? [(this.bounds[0] + this.bounds[2]) / 2, (this.bounds[1] + this.bounds[3]) / 2] : this.center();
    const view = [k * sharp, 0, 0, k * sharp, (width / 2 - cx * k) * sharp, (height / 2 - cy * k) * sharp]; if (canvas === this.canvas) this.view = view;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, canvas.width, canvas.height); pen.setTransform(...view); pen.lineJoin = 'round';
    const groups = new Map(); this.paths.forEach((p, s) => { const i = this.placeOf[s], f = (i >= 0 ? this.fill(i) : null) ?? MISSING; if (!groups.has(f)) groups.set(f, []); groups.get(f).push(p); });
    for (const [f, list] of groups) { pen.fillStyle = f; for (const p of list) pen.fill(p, 'evenodd'); }
    pen.strokeStyle = LINE; pen.lineWidth = Math.min(.5, .35 * Math.sqrt(this.zoom)) / k * (whole ? 1 : 1); for (const p of this.paths) pen.stroke(p);
    pen.strokeStyle = 'rgba(255,255,255,.6)'; pen.lineWidth = .8 / k; pen.stroke(this.borderPath);
    const on = this.paths[this.shapeOf[this.chosen] ?? -1]; if (on) { pen.strokeStyle = '#0f1218'; pen.lineWidth = 5 / k; pen.stroke(on); pen.strokeStyle = '#fff'; pen.lineWidth = 2.4 / k; pen.stroke(on); }
  }
  // The county under the pointer, as a place in ids, or -1
  find(event) {
    const box = this.canvas.getBoundingClientRect(), sharp = this.canvas.width / box.width, x = (event.clientX - box.left) * sharp, y = (event.clientY - box.top) * sharp;
    if (this.mode === 'cube') { const hit = this.findBin(x / sharp, y / sharp); return hit ? hit.i : -1; }
    if (!this.view) return -1; const pen = this.canvas.getContext('2d'); pen.save(); pen.setTransform(...this.view);
    const mx = (x - this.view[4]) / this.view[0], my = (y - this.view[5]) / this.view[3]; let s = -1;
    for (let q = 0; q < this.paths.length; q++) { const b = this.boxes[q]; if (mx < b[0] || mx > b[2] || my < b[1] || my > b[3]) continue; if (pen.isPointInPath(this.paths[q], x, y, 'evenodd')) { s = q; break; } }
    pen.restore(); return s < 0 ? -1 : this.placeOf[s];
  }
  // Zooming keeps the point under (x, y) of the canvas where it is. Without a point, it keeps the middle.
  zoomBy(factor, x, y) {
    const { width, height } = this.size(), was = this.zoom, now = Math.min(16, Math.max(1, was * factor)); if (now === was) return; const k0 = this.fit(width, height) * was, k1 = this.fit(width, height) * now, [cx, cy] = this.center();
    const px = x ?? width / 2, py = y ?? height / 2, mx = cx + (px - width / 2) / k0, my = cy + (py - height / 2) / k0; this.zoom = now; this.at = now === 1 ? null : this.inside([mx - (px - width / 2) / k1, my - (py - height / 2) / k1]); this.draw();
  }
  inside([x, y]) { const [a, b, c, d] = this.bounds; return [Math.min(c, Math.max(a, x)), Math.min(d, Math.max(b, y))]; }
  moveBy(dx, dy) { if (this.zoom === 1) return; const { width, height } = this.size(), k = this.fit(width, height) * this.zoom, [cx, cy] = this.center(); this.at = this.inside([cx - dx / k, cy - dy / k]); this.draw(); }
  whole() { this.zoom = 1; this.at = null; this.draw(); }
  // Shows the counties whose places are given, with some room around them
  frame(places) {
    const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const i of places) { const q = this.boxes[this.shapeOf[i]]; if (!q) continue; b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); } if (b[0] === Infinity) return;
    const [A, B, C, D] = this.bounds; this.zoom = Math.min(16, Math.max(1, .8 * Math.min((C - A) / (b[2] - b[0] || 1), (D - B) / (b[3] - b[1] || 1)))); this.at = this.zoom === 1 ? null : [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; this.draw();
  }

  // ---- the cube ----
  drawCube(canvas = this.canvas, size = this.size()) {
    const { width, height, sharp } = size, pen = canvas.getContext('2d'), [a, b, c, d] = this.bounds, mx = (a + c) / 2, my = (b + d) / 2, wide = c - a, deep = d - b;
    const turn = this.turn * Math.PI / 180, tilt = this.tilt * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn), flat = Math.cos(tilt), up = Math.sin(tilt), top = Math.max(...this.heights) || 1, tall = deep * .3, layer = tall / (top + 1);
    // The picture is as large as the country and the stack above it allow at this turn
    const flatAt = (x, y, z) => { const dx = x - mx, dy = y - my; return [dx * cos - dy * sin, (dx * sin + dy * cos) * flat - z * up]; }, ends = [[a, b], [c, b], [c, d], [a, d]].flatMap(([x, y]) => [flatAt(x, y, 0), flatAt(x, y, tall)]);
    const x0 = Math.min(...ends.map(q => q[0])), x1 = Math.max(...ends.map(q => q[0])), y0 = Math.min(...ends.map(q => q[1])), y1 = Math.max(...ends.map(q => q[1])), k = Math.min(width * .95 / (x1 - x0), height * .92 / (y1 - y0)), ox = width / 2 - (x0 + x1) / 2 * k, oy = height / 2 - (y0 + y1) / 2 * k;
    const project = (x, y, z) => { const q = flatAt(x, y, z); return [ox + q[0] * k, oy + q[1] * k]; };
    pen.setTransform(sharp, 0, 0, sharp, 0, 0); pen.clearRect(0, 0, width, height); pen.lineJoin = 'round';
    // The ground: the borders of the states, and a dot for every county with a number
    pen.strokeStyle = 'rgba(255,255,255,.34)'; pen.lineWidth = .8; pen.beginPath(); for (const l of this.border) { let [x, y] = project(l[0], l[1], 0); pen.moveTo(x, y); for (let q = 2; q < l.length; q += 2) { [x, y] = project(l[q], l[q + 1], 0); pen.lineTo(x, y); } } pen.stroke();
    const T = this.heights.length, order = []; for (let s = 0; s < this.mid.length; s++) { const i = this.placeOf[s]; if (i < 0) continue; const [x, y] = this.mid[s]; order.push([(x - mx) * sin + (y - my) * cos, s, i]); } order.sort((p, q) => p[0] - q[0]);
    // A box for every bin that has a color, from the back to the front and from the bottom to the top
    const r = Math.max(2.4, Math.min(5.6, 4 * Math.sqrt(k))) / k, corners = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => [x * cos - y * sin, (x * sin + y * cos) * flat]).map(([x, y]) => [x * k, y * k]);
    const byDepth = corners.map((p, q) => [p[1], q]).sort((p, q) => p[0] - q[0]).map(p => p[1]), back = byDepth[0], front = byDepth[3], sides = [byDepth[1], byDepth[2]].sort((p, q) => corners[p][0] - corners[q][0]), [left, right] = sides, thick = layer * .8 * up * k;
    this.bins = []; this.box = { wide: Math.max(...corners.map(q => Math.abs(q[0]))), flat: Math.max(...corners.map(q => Math.abs(q[1]))), thick }; const shades = new Map(), shade = f => { if (!shades.has(f)) shades.set(f, darker(f)); return shades.get(f); };
    for (const [, s, i] of order) {
      const [x, y] = this.mid[s], [gx, gy] = project(x, y, 0); let any = false;
      for (let t = 0; t < T; t++) {
        const f = this.bin(i, t); if (!f) continue; any = true; const py = gy - (this.heights[t] * layer + layer * .8) * up * k;
        pen.fillStyle = shade(f); pen.beginPath(); pen.moveTo(gx + corners[left][0], py + corners[left][1]); pen.lineTo(gx + corners[back][0], py + corners[back][1]); pen.lineTo(gx + corners[right][0], py + corners[right][1]); pen.lineTo(gx + corners[right][0], py + corners[right][1] + thick); pen.lineTo(gx + corners[front][0], py + corners[front][1] + thick); pen.lineTo(gx + corners[left][0], py + corners[left][1] + thick); pen.closePath(); pen.fill();
        pen.fillStyle = f; pen.beginPath(); pen.moveTo(gx + corners[left][0], py + corners[left][1]); pen.lineTo(gx + corners[back][0], py + corners[back][1]); pen.lineTo(gx + corners[right][0], py + corners[right][1]); pen.lineTo(gx + corners[front][0], py + corners[front][1]); pen.closePath(); pen.fill();
        this.bins.push({ i, t, x: gx, y: py });
      }
      if (!any) { pen.fillStyle = 'rgba(255,255,255,.2)'; pen.fillRect(gx - .8, gy - .8, 1.6, 1.6); }
    }
    // The county that is chosen: its whole column as a frame
    const on = this.shapeOf[this.chosen] ?? -1; if (on >= 0) {
      const [x, y] = this.mid[on], [gx, gy] = project(x, y, 0), high = (top + 1) * layer * up * k, post = q => [gx + corners[q][0], gy + corners[q][1]];
      for (const [color, w] of [['#0f1218', 4.5], ['#fff', 2]]) { pen.strokeStyle = color; pen.lineWidth = w; pen.beginPath(); for (const q of [left, front, right]) { const [px, py] = post(q); pen.moveTo(px, py); pen.lineTo(px, py - high); } const ring = z => { [left, back, right, front].forEach((q, n) => { const [px, py] = post(q); if (n) pen.lineTo(px, py - z); else pen.moveTo(px, py - z); }); pen.closePath(); }; ring(0); ring(high); pen.stroke(); }
    }
    // The axis of time, at the corner of the country that is nearest
    const spots = [[a, b], [c, b], [c, d], [a, d]].map(([x, y]) => [...project(x, y, 0), x, y]).sort((p, q) => q[1] - p[1]), [ax, ay] = spots[0][0] < spots[1][0] ? spots[0] : spots[1], high = (top + 1) * layer * up * k;
    pen.strokeStyle = 'rgba(255,255,255,.75)'; pen.lineWidth = 1.2; pen.beginPath(); pen.moveTo(ax, ay); pen.lineTo(ax, ay - high); pen.stroke(); pen.fillStyle = '#fff'; pen.font = `600 ${width < 520 ? 12 : 13}px "Funnel Sans", "Segoe UI", system-ui, sans-serif`; pen.textBaseline = 'middle';
    for (let t = 0; t < T; t++) { const y = ay - (this.heights[t] + .5) * layer * up * k; pen.beginPath(); pen.moveTo(ax - 4, y); pen.lineTo(ax, y); pen.stroke(); }
    const side = ax < width / 2 ? 1 : -1; pen.textAlign = side > 0 ? 'left' : 'right'; if (this.labels.length) { pen.fillText(this.labels[0], ax + 8 * side, ay - .5 * layer * up * k); pen.fillText(this.labels.at(-1), ax + 8 * side, ay - (top + .5) * layer * up * k); }
  }
  // The bin of the cube under a point of the canvas: the one drawn last among those that cover the point, which is in front.
  // A finger is less exact than the box is small, so without such a box the nearest one within 10 pixels counts.
  findBin(x, y) {
    const { wide, flat, thick } = this.box ?? {}; if (!this.bins.length) return null;
    for (let q = this.bins.length - 1; q >= 0; q--) { const b = this.bins[q]; if (Math.abs(x - b.x) <= wide && y >= b.y - flat && y <= b.y + thick + flat) return b; }
    let best = null, least = 100; for (const b of this.bins) { const d = (x - b.x) ** 2 + (y - b.y - thick / 2) ** 2; if (d < least) { least = d; best = b; } } return best;
  }
  turnBy(degrees, tilt = 0) { this.turn = (this.turn + degrees + 540) % 360 - 180; this.tilt = Math.min(TILT[1], Math.max(TILT[0], this.tilt + tilt)); this.draw(); }
  // Turns the cube slowly until stop(). Gives false when the person asked for less motion, and then one call turns it by a step.
  spin(done) {
    if (this.still.matches) { this.turnBy(30); return false; } let last = null;
    const step = now => { if (!this.spinning) return; if (last !== null) this.turnBy((now - last) * .012); last = now; this.frameId = requestAnimationFrame(step); }; this.spinning = true; this.done = done; this.frameId = requestAnimationFrame(step); return true;
  }
  stop() { if (!this.spinning) return; this.spinning = false; cancelAnimationFrame(this.frameId); this.done?.(); }
}
