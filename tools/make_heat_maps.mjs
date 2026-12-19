// Draws the two small heat maps for the home page and the project page: an average summer then and now.
// The weekly job runs it too, because the later map moves on when a year ends.
//   node tools/make_heat_maps.mjs
import fs from 'node:fs';
import { Store } from '../heat-waves/data.js';
import { color } from '../heat-waves/map.js';

const root = new URL('../', import.meta.url), read = url => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(url)), arrayBuffer: async () => { const b = fs.readFileSync(url); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
const store = new Store(new URL('heat-waves/data/', root), async url => read(url)), book = await store.index(), all = await store.summers('days-5-2'), map = JSON.parse(fs.readFileSync(new URL('heat-waves/map.json', root)));
const complete = book.through >= `${book.last}-09-30` ? book.last : book.last - 1, spans = [[book.first, book.first + 19], [complete - 19, complete]], where = new Map(book.counties.map(c => [c.fips, c.i]));
const people = book.counties.reduce((a, c) => a + c.people, 0), STEPS = 24, TOP = 22, W = Math.sqrt(3) * map.r, H = 1.5 * map.r;

const averages = spans.map(([a, b]) => {
  const mean = book.counties.map(c => { let s = 0; for (let y = a; y <= b; y++) s += all[c.i * book.years + y - book.first]; return s / (b - a + 1); }), groups = {};
  for (const [row, list] of Object.entries(map.rows)) for (const [col, fips] of list) { const g = Math.round(Math.min(1, mean[where.get(fips)] / TOP) * STEPS); (groups[g] ??= []).push(`M${Math.round((col * W + (row % 2 ? W / 2 : 0)) * 10) / 10} ${Math.round(row * H * 10) / 10}h0`); }
  const dots = Object.entries(groups).map(([g, d]) => `<path stroke="${color(g / STEPS)}" stroke-width="${(4.2 + 4.2 * Math.sqrt(g / STEPS)).toFixed(1)}" d="${d.join('')}"/>`).join('');
  fs.writeFileSync(new URL(`assets/img/heat-${a === book.first ? 'then' : 'now'}.svg`, root), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="14 14 948 596" width="948" height="596"><g fill="none" stroke-linecap="round">${dots}<path stroke="#fff" stroke-opacity=".3" stroke-width="1" d="${map.states}"/></g></svg>`);
  return Math.round(book.counties.reduce((s, c) => s + mean[c.i] * c.people, 0) / people);
});
const one = (name, [a, b], n) => `<figure><img src="/assets/img/heat-${name}.svg" width="948" height="596" alt="Map of the lower 48 states with a glowing dot for every place, ${name === 'then' ? 'mostly dark' : 'much brighter than before'}."><figcaption><b>${a} to ${b}</b> ${n} days a summer</figcaption></figure>`;
fs.writeFileSync(new URL('templates/heat-maps.html', root), `<div class="thennow">\n<p>Days in a heat wave for the average person</p>\n${one('then', spans[0], averages[0])}\n${one('now', spans[1], averages[1])}\n</div>\n`);
console.log('then', averages[0], 'now', averages[1], 'days;', ['then', 'now'].map(n => fs.statSync(new URL(`assets/img/heat-${n}.svg`, root)).size), 'bytes');
