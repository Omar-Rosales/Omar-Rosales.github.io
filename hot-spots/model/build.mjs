// Makes the outlines and the neighbors of the counties: node build.mjs <counties-albers-10m.json of the npm package us-atlas> <folder for the results>
// Two counties are neighbors when their outlines touch, even in one point. An island gets the two counties whose middle is nearest.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const [, , from, to] = process.argv, atlas = JSON.parse(readFileSync(from)), { scale, translate } = atlas.transform;
const ends = atlas.arcs.map(a => { let x = 0, y = 0; const p = a.map(([dx, dy]) => [x += dx, y += dy]); return [p[0].join(), p.at(-1).join()]; });
const shapes = atlas.objects.counties.geometries.filter(g => g.arcs && +g.id.slice(0, 2) < 57).map(g => ({ id: g.id, arcs: g.type === 'Polygon' ? g.arcs : g.arcs.flat() })).sort((a, b) => a.id < b.id ? -1 : 1);
// Valdez-Cordova in Alaska became two census areas in 2019. The outline stands for the one with more people.
const old = shapes.find(s => s.id === '02261'); if (old) old.id = '02063'; shapes.sort((a, b) => a.id < b.id ? -1 : 1);
const near = new Map(shapes.map(s => [s.id, new Set()])), at = new Map();
for (const s of shapes) for (const ring of s.arcs) for (const a of ring) for (const key of ends[a < 0 ? ~a : a]) { if (!at.has(key)) at.set(key, new Set()); at.get(key).add(s.id); }
for (const ids of at.values()) for (const a of ids) for (const b of ids) if (a !== b) near.get(a).add(b);
const middle = new Map(shapes.map(s => { const box = [Infinity, Infinity, -Infinity, -Infinity]; for (const ring of s.arcs) for (const a of ring) { let x = 0, y = 0; for (const [dx, dy] of atlas.arcs[a < 0 ? ~a : a]) { x += dx; y += dy; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); } } return [s.id, [(box[0] + box[2]) / 2 * scale[0], (box[1] + box[3]) / 2 * scale[1]]]; }));
const alone = shapes.filter(s => !near.get(s.id).size).map(s => s.id);
for (const id of alone) { const [x, y] = middle.get(id); for (const [b] of [...middle].filter(([b]) => b !== id && (b.slice(0, 2) === id.slice(0, 2) || !['02', '15'].includes(id.slice(0, 2)))).sort((p, q) => Math.hypot(p[1][0] - x, p[1][1] - y) - Math.hypot(q[1][0] - x, q[1][1] - y)).slice(0, 2)) { near.get(id).add(b); near.get(b).add(id); } }
near.set('02066', new Set([...near.get('02063'), '02063'])); for (const b of [...near.get('02066')]) near.get(b).add('02066');
const ids = [...near.keys()].sort(), place = new Map(ids.map((c, i) => [c, i]));
writeFileSync(`${to}/neighbors.gz`, gzipSync(JSON.stringify({ ids, near: ids.map(c => [...near.get(c)].map(b => place.get(b)).sort((a, b) => a - b)) }), { level: 9 }));
const states = atlas.objects.states.geometries.filter(g => +g.id < 57).map(g => g.type === 'Polygon' ? g.arcs : g.arcs.flat());
writeFileSync(`${to}/counties.gz`, gzipSync(JSON.stringify({ k: { scale, translate }, arcs: atlas.arcs.map(a => a.flat()), shapes: shapes.map(s => ({ i: s.id, a: s.arcs })), states }), { level: 9 }));
const n = ids.map(c => near.get(c).size); console.log(ids.length, 'counties,', (n.reduce((a, b) => a + b) / n.length).toFixed(2), 'neighbors on average, from', Math.min(...n), 'to', Math.max(...n), '; islands:', alone.join(' '));
