// Writes heat-waves/map.json, the dots of the heat map, each with the county it stands for, and the state lines.
// You only need this to change the map itself. With Node installed:
//   cd tools, npm install, node make_heat_map.mjs
// State and county lines come from the U.S. Census Bureau through the us-atlas package.
import fs from 'fs';
import * as topojson from 'topojson-client';

const R = 4.9, W = Math.sqrt(3) * R, H = 1.5 * R;   // space around each dot, then from dot to dot
const topo = JSON.parse(fs.readFileSync('node_modules/us-atlas/counties-albers-10m.json')), skip = new Set(['02', '15', '60', '66', '69', '72', '78']);
const counties = topojson.feature(topo, topo.objects.counties).features.filter(f => !skip.has(f.id.slice(0, 2)));
const polys = f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [d, e] = r[j]; if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
const inside = (f, x, y) => polys(f).some(p => inRing(p[0], x, y) && !p.slice(1).some(h => inRing(h, x, y)));
for (const f of counties) { const pts = polys(f).flatMap(p => p[0]), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); f.bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }

const dots = [];
for (let row = 0; row * H < 620; row++) for (let col = 0; col * W < 985; col++) {
  const x = col * W + (row % 2 ? W / 2 : 0), y = row * H, f = counties.find(f => x >= f.bb[0] && x <= f.bb[2] && y >= f.bb[1] && y <= f.bb[3] && inside(f, x, y));
  if (f) dots.push([row, col, f.id]);
}
// The middle of each county, for the ring around the chosen one. It is the dot nearest to the center, or the center itself.
const centers = {};
for (const f of counties) {
  let a = 0, cx = 0, cy = 0;
  for (const [ring] of polys(f)) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const k = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; a += k; cx += (ring[j][0] + ring[i][0]) * k; cy += (ring[j][1] + ring[i][1]) * k; }
  centers[f.id] = [cx / a / 3, cy / a / 3].map(v => +v.toFixed(1));
}
const near = new Set(['02', '15', '60', '66', '69', '72', '78']);
const lines = topojson.mesh(topo, topo.objects.states, (a, b) => a !== b && !near.has(a.id) && !near.has(b.id)).coordinates;
// Fewer points are enough for thin lines (Douglas-Peucker)
const thin = (p, e) => { if (p.length < 3) return p; const [a, b] = [p[0], p.at(-1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let far = 0, at = 0; p.forEach((q, i) => { const d = Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / n; if (d > far) { far = d; at = i; } }); return far > e ? [...thin(p.slice(0, at + 1), e).slice(0, -1), ...thin(p.slice(at), e)] : [a, b]; };
const path = lines.map(l => 'M' + thin(l, .6).map(q => q.map(v => +v.toFixed(1)).join(' ')).join('L')).join('');
const rows = {};
for (const [row, col, id] of dots) (rows[row] ??= []).push([col, id]);
fs.writeFileSync('../heat-waves/map.json', JSON.stringify({ r: R, rows, centers, states: path }));
console.log(dots.length, 'dots,', new Set(dots.map(d => d[2])).size, 'of', counties.length, 'counties have one,', fs.statSync('../heat-waves/map.json').size, 'bytes');
