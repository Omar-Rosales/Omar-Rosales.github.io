// Looks at all files of the tract version before they go online: node heat-waves/tracts/tests/whole.mjs <folder with index.json>
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { get } from '../../../places/tests/disk.mjs';
import { fileOf, marksOf, SUMMER, TractHeat } from '../data.js';

const folder = resolve(process.argv[2]), heat = new TractHeat(pathToFileURL(folder + '/'), get), book = await heat.start(), sizes = JSON.parse(await readFile(folder + '/downloads.json')), days = new Set(await readdir(folder + '/days')); let tracts = 0, checked = 0;
assert.equal(book.states.length, 49); assert.ok(book.last >= 2019 && book.years === book.last - book.first + 1); assert.ok(sizes['heat-tracts-by-summer'] > 1e7); for (let y = book.first; y <= book.last; y++) assert.ok(sizes[`heat-tracts-daily-${y}`] > 1e7, `no daily file for ${y}`);
for (const list of Object.values(book.national)) assert.equal(list.length, book.years);
for (const st of book.states) {
  const s = await heat.state(st); tracts += s.ids.length; assert.equal(s.people.length, s.ids.length); assert.equal(s.limits.length, s.ids.length); for (const id of s.ids) { const f = s.file(id).slice(5); assert.ok(days.has(f), f); }
  const layers = {}; for (const name of book.layers) layers[name] = await heat.layer(st, name);
  // One tract of every state in full: its days have to give the numbers of its summers
  const id = s.ids[Math.floor(s.ids.length / 2)], i = s.find(id), get1 = await heat.days(id);
  for (let y = book.first; y <= book.last; y++) { const d = get1(y), f = marksOf(d.marks, 'fixed'); assert.equal(f.length, SUMMER); assert.equal(f.reduce((a, x) => a + (x & 1), 0), layers[fileOf('hot', { rule: 'fixed', level: 5 })].at(i, y), `${id} ${y}`); const mean = d.heat.slice(31, 123).reduce((a, b) => a + b, 0) / 92; assert.ok(Math.abs(mean - layers.mean.at(i, y)) < .15 && mean > 45 && mean < 125, `${id} ${y}: ${mean}`); checked++; }
  heat.files.kept.clear();
}
assert.equal(tracts, book.tracts); const mean = book.national.mean; assert.ok(mean.every(v => v > 82 && v < 95), `average heat index ${Math.min(...mean)} to ${Math.max(...mean)}`);
console.log(`${tracts.toLocaleString('en-US')} tracts, ${book.first} to ${book.last}, ${days.size.toLocaleString('en-US')} files of days, ${checked.toLocaleString('en-US')} summers counted again`);
