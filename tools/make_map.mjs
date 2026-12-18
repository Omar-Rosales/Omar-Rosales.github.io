// Draws templates/map.html, the hexagon map of the lower 48 states.
// You only need this to change the map itself. With Node installed:
//   cd tools, npm install, node make_map.mjs
// State and county lines come from the U.S. Census Bureau through the us-atlas package.
import fs from 'fs';
import * as topojson from 'topojson-client';
import { geoAlbersUsa } from 'd3-geo';

const R = 8;                                   // hexagon size
const W = Math.sqrt(3) * R, H = 1.5 * R;       // spacing
const topo = JSON.parse(fs.readFileSync('node_modules/us-atlas/counties-albers-10m.json'));
const skip = new Set(['02', '15', '60', '66', '69', '72', '78']);
const states = topojson.feature(topo, topo.objects.states).features.filter(f => !skip.has(f.id));
const counties = topojson.feature(topo, topo.objects.counties).features.filter(f => !skip.has(f.id.slice(0, 2)));
const proj = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const slug = name => name.toLowerCase().replace(/[^a-z]+/g, '-');

// Special areas used by some projects
const HOUSTON = [-95.37, 29.76];
const HOUSTON_METRO = new Set(['48201', '48157', '48339', '48039', '48167', '48291', '48473', '48071', '48015']);
const BORDER = new Set(['06073', '06025', '04027', '04019', '04023', '04003', '35023', '35029', '35013', '48141', '48229', '48243', '48377', '48043', '48443', '48465', '48271', '48323', '48479', '48505', '48427', '48215', '48061']);
const CITIES = [[-104.99, 39.74], [-118.24, 34.05], [-87.91, 43.04], [-74.0, 40.71], [-75.17, 39.95], [-79.996, 40.44], [-122.42, 37.77]];

// Point in polygon
const polys = f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [d, e] = r[j]; if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };
const inside = (f, x, y) => polys(f).some(p => inRing(p[0], x, y) && !p.slice(1).some(h => inRing(h, x, y)));
for (const f of [...states, ...counties]) { const pts = polys(f).flatMap(p => p[0]); const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); f.bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
const find = (fs, x, y) => fs.find(f => x >= f.bb[0] && x <= f.bb[2] && y >= f.bb[1] && y <= f.bb[3] && inside(f, x, y));
const outer = topojson.mesh(topo, topo.objects.counties, (a, b) => a === b && BORDER.has(a.id)).coordinates.flat();

// Lay the grid and tag each hexagon with the areas it belongs to
const [hx, hy] = proj(HOUSTON), cells = [];
for (let row = 0; row * H < 620; row++) for (let col = 0; col * W < 985; col++) {
  const x = col * W + (row % 2 ? W / 2 : 0), y = row * H, s = find(states, x, y);
  if (!s) continue;
  const a = new Set(['us', slug(s.properties.name)]), c = find(counties, x, y);
  if (Math.hypot(x - hx, y - hy) < 60) {
    let n = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const k = find(counties, x + i * W / 5, y + j * R / 3); if (k && HOUSTON_METRO.has(k.id)) n++; }
    if (n >= 8) a.add('houston');
  }
  if (c && BORDER.has(c.id) && Math.min(...outer.map(([p, q]) => Math.hypot(p - x, q - y))) < R * 1.45) a.add('border');
  cells.push({ x, y, a });
}
const nearest = at => { const [p, q] = proj(at); return cells.reduce((m, c) => Math.hypot(c.x - p, c.y - q) < Math.hypot(m.x - p, m.y - q) ? c : m); };
nearest(HOUSTON).a.add('harris').add('houston');
CITIES.forEach(c => nearest(c).a.add('cities'));
// Very small states still get one hexagon
for (const s of states) { const k = slug(s.properties.name); if (cells.some(c => c.a.has(k))) continue; const x = (s.bb[0] + s.bb[2]) / 2, y = (s.bb[1] + s.bb[3]) / 2; cells.reduce((m, c) => Math.hypot(c.x - x, c.y - y) < Math.hypot(m.x - x, m.y - y) ? c : m).a.add(k); }

// Write one path per combination of areas
const f = n => (+n.toFixed(1)).toString(), r = R * 0.9, w = r * Math.sqrt(3) / 2;
const hex = (x, y) => `M${f(x)} ${f(y - r)}l${f(w)} ${f(r / 2)}v${f(r)}l${f(-w)} ${f(r / 2)} ${f(-w)} ${f(-r / 2)}v${f(-r)}z`.replace(/ -/g, '-');
const groups = {};
for (const c of cells) (groups[[...c.a].join(' ')] ??= []).push(c);
const ring = (at, size) => { const [x, y] = proj(at); return `<circle cx="${f(x)}" cy="${f(y)}" r="${size}"/>`; };
const svg = `<svg class="hexmap" viewBox="20 14 945 596" aria-hidden="true">`
  + Object.entries(groups).map(([k, v]) => `<path data-areas="${k}" d="${v.map(c => hex(c.x, c.y)).join('')}"/>`).join('')
  + `<g class="ring" data-ring="houston">${ring(HOUSTON, 30)}</g><g class="ring" data-ring="harris">${ring(HOUSTON, 22)}</g>`
  + `<g class="ring" data-ring="cities">${CITIES.map(c => ring(c, 16)).join('')}</g></svg>\n`;
fs.writeFileSync('../templates/map.html', svg);
console.log(cells.length, 'hexagons,', Object.keys(groups).length, 'groups,', Math.round(svg.length / 1024), 'KB');
console.log([...new Set(cells.flatMap(c => [...c.a]))].sort().join(' '));
