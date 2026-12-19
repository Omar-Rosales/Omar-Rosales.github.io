// The heat map: one dot about every 28 miles, each with the value of the county under it
const STOPS = [[0, 58, 47, 112], [.06, 82, 48, 138], [.22, 128, 44, 150], [.42, 186, 55, 132], [.6, 226, 88, 98], [.76, 247, 136, 70], [.9, 252, 190, 66], [1, 253, 240, 140]];
export function color(v) {
  v = Math.min(1, Math.max(0, v)); let i = 1; while (STOPS[i][0] < v) i++;
  const [a, b] = [STOPS[i - 1], STOPS[i]], t = (v - a[0]) / (b[0] - a[0]);
  return `rgb(${[1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * t)).join(',')})`;
}
export const ramp = `linear-gradient(90deg, ${STOPS.map(([v]) => `${color(v)} ${v * 100}%`).join(', ')})`;

const LEVELS = 64, EDGE = { left: 14, top: 14, right: 962, bottom: 610 };
export const SHAPE = (EDGE.right - EDGE.left) / (EDGE.bottom - EDGE.top);

export class HeatMap {
  // map comes from map.json. where gives the place of a county in the list from its code. paint turns a number from 0 to 1 into a color.
  constructor(canvas, map, where, paint = color) {
    this.canvas = canvas; this.paint = paint; this.centers = map.centers; this.lines = new Path2D(map.states);
    this.w = Math.sqrt(3) * map.r; this.h = 1.5 * map.r; this.r = map.r; this.dots = []; this.at = new Map();
    for (const [row, list] of Object.entries(map.rows)) for (const [col, fips] of list) {
      const dot = { x: col * this.w + (row % 2 ? this.w / 2 : 0), y: row * this.h, i: where(fips), fips };
      this.dots.push(dot); this.at.set(`${row},${col}`, dot);
    }
  }
  // values holds one number for each county, and top is the one that gets the brightest color. this.marks can hold points [x, y] to go on top.
  draw(values, top, chosen) {
    Object.assign(this, { values, top, chosen });
    const width = this.canvas.clientWidth; if (!width) return;
    const sharp = Math.min(3, window.devicePixelRatio || 1), k = width / (EDGE.right - EDGE.left), pen = this.canvas.getContext('2d');
    const W = Math.round(width * sharp), H = Math.round(width / SHAPE * sharp); if (this.canvas.width !== W || this.canvas.height !== H) Object.assign(this.canvas, { width: W, height: H });
    this.k = k; pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, W, H); pen.setTransform(k * sharp, 0, 0, k * sharp, -EDGE.left * k * sharp, -EDGE.top * k * sharp);
    const groups = Array.from({ length: LEVELS + 1 }, () => []);
    for (const d of this.dots) groups[Math.round(Math.min(1, values[d.i] / top) * LEVELS)].push(d);
    groups.forEach((list, g) => {
      if (!list.length) return;
      const v = g / LEVELS, r = 2.1 + 2.1 * Math.sqrt(v); pen.fillStyle = this.paint(v); pen.beginPath();
      for (const d of list) { pen.moveTo(d.x + r, d.y); pen.arc(d.x, d.y, r, 0, 7); }
      pen.fill();
    });
    pen.strokeStyle = 'rgba(255,255,255,.3)'; pen.lineWidth = .8 / Math.max(k, .6); pen.stroke(this.lines);
    for (const [x, y] of this.marks ?? []) { pen.beginPath(); pen.arc(x, y, Math.max(4, 3.4 / k), 0, 7); pen.fillStyle = '#ffb238'; pen.fill(); pen.strokeStyle = '#1d1447'; pen.lineWidth = 1.6 / Math.max(k, .5); pen.stroke(); }
    const c = chosen && this.centers[chosen];
    if (c) { const r = Math.max(8, 7 / k); for (const [line, thick] of [['#1d1447', 5.4], ['#fff', 2.4]]) { pen.strokeStyle = line; pen.lineWidth = thick / Math.max(k, .5); pen.beginPath(); pen.arc(c[0], c[1], r, 0, 7); pen.stroke(); } }
  }
  redraw() { if (this.values) this.draw(this.values, this.top, this.chosen); }
  // The dot nearest to a point of the page, or nothing when the point is off the map
  find(event) {
    const box = this.canvas.getBoundingClientRect(), x = (event.clientX - box.left) / this.k + EDGE.left, y = (event.clientY - box.top) / this.k + EDGE.top;
    let best = null, far = Math.max(this.r * 1.6, 16 / this.k) ** 2;
    for (let row = Math.round(y / this.h) - 2; row <= Math.round(y / this.h) + 2; row++) {
      const c = Math.round((x - (row % 2 ? this.w / 2 : 0)) / this.w);
      for (let col = c - 2; col <= c + 2; col++) { const d = this.at.get(`${row},${col}`); if (!d) continue; const q = (d.x - x) ** 2 + (d.y - y) ** 2; if (q < far) { far = q; best = d; } }
    }
    return best;
  }
  // Where a dot is inside the canvas
  spot(dot) { return { x: (dot.x - EDGE.left) * this.k, y: (dot.y - EDGE.top) * this.k }; }
}
