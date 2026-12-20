// Gets the heat of the census tracts and unpacks it. model/files.py writes these files and explains how they are packed.
import { Store } from '../../places/store.js';
import { unzip } from '../data.js';

export const SUMMER = 153, DAY = 864e5;              // a summer has the days from May 1 to September 30
export const mayFirst = year => Date.UTC(year, 4, 1) / DAY;
// The file of a measure. Some depend on the rule, on the level (5% or 10%) and on how many hot days in a row make a heat wave.
export const fileOf = (measure, { rule, level, shortest }) => measure === 'mean' || measure === 'highest' || measure.startsWith('over') ? measure : measure === 'days' || measure === 'waves' ? `${rule}-${measure}-${level}-${shortest}` : `${rule}-${measure}-${level}`;
const TWO = /^mean$|limit/;                          // two bytes, in tenths of a degree
// Every summer day carries eight marks: hot day (5%, 10%) and hot night (5%, 10%) by the fixed limit, and the same four by the limit of that summer.
// This gives the four of one rule, in the same places as in the county version.
export const marksOf = (marks, rule) => Uint8Array.from(marks, rule === 'summer' ? m => m >> 4 : m => m & 15);

// One file of days: up to a hundred tracts with every day of every summer
export function unpackDays(bytes) {
  const cut = bytes.indexOf(10), { ids, order, parent } = JSON.parse(new TextDecoder().decode(bytes.subarray(0, cut))), list = ids.split(' '), n = list.length, d = (bytes.length - cut - 1) / n / 3, parts = [0, 1, 2].map(() => new Uint8Array(n * d)); let at = cut + 1;
  if (!Number.isInteger(d)) throw new Error('The file does not have the size it should have');
  parts.forEach((out, part) => { for (const c of order) for (let i = 0, p = parent[c]; i < d; i++, at++) out[c * d + i] = part === 2 ? bytes[at] ^ (p >= 0 ? out[p * d + i] : 0) : bytes[at] + (p >= 0 ? out[p * d + i] : i ? out[c * d + i - 1] : 0); });
  const place = new Map(list.map((id, i) => [id, i])), [heat, low, marks] = parts;
  // The summer number y (counted from the first one) of a tract, whose code is given without state and county
  return { has: id => place.has(id), summer: (id, y) => { const from = place.get(id) * d + y * SUMMER, to = from + SUMMER; return { heat: Float32Array.from(heat.subarray(from, to), v => v / 2 + 10), low: Float32Array.from(low.subarray(from, to), v => v / 2 - 28), marks: marks.subarray(from, to) }; } };
}

export class TractHeat {
  constructor(base, get) { this.files = new Store(base, get); }
  async start() { const b = await this.files.json('index.json'); b.years = b.last - b.first + 1; return this.book = b; }
  // The tracts of a state, with their people and their fixed limits
  state(st) {
    return this.files.once(`tracts of ${st}`, async () => {
      const { ids, people, limits } = await this.files.json(`tracts/${st}.gz`), list = ids.split(' ').map(i => st + i), at = new Map(list.map((id, i) => [id, i])), firsts = new Map(); list.forEach((id, i) => { const c = id.slice(0, 5); if (!firsts.has(c)) firsts.set(c, i); });
      return { st, ids: list, people, limits, find: id => at.get(id) ?? -1, of: fips => { const a = firsts.get(fips); if (a === undefined) return []; let b = a; while (b < list.length && list[b].startsWith(fips)) b++; return Array.from({ length: b - a }, (_, k) => a + k); }, file: id => { const i = at.get(id); return i === undefined ? null : `days/${id.slice(0, 5)}-${Math.floor((i - firsts.get(id.slice(0, 5))) / this.book.size)}.gz`; } };
    });
  }
  // One measure for every tract and summer of a state: { at(i, year), row(i) }
  layer(st, name) {
    return this.files.once(`${name} of ${st}`, async () => {
      const { years, first } = this.book, s = await this.state(st), fixed = /^fixed-limit-(\d+)$/.exec(name); if (fixed) { const k = fixed[1] === '5' ? 0 : 1; return { at: i => s.limits[i][k] / 10, row: i => Array(years).fill(s.limits[i][k] / 10) }; }
      const raw = await this.files.bytes(`summers/${st}/${name}.gz`), list = TWO.test(name) ? new Uint16Array(raw.slice().buffer) : raw, scale = TWO.test(name) ? 10 : 1; if (list.length !== s.ids.length * years) throw new Error('These files are from two different updates');
      return { at: (i, year) => list[i * years + year - first] / scale, row: i => Array.from(list.subarray(i * years, i * years + years), v => v / scale) };
    });
  }
  async open(name) { return unpackDays(await unzip(await (await this.files.load(name)).arrayBuffer())); }
  dayFile(name) { return this.files.once(`${name} unpacked`, () => this.open(name)); }
  // year => the days of that summer for one tract
  async days(id) { const name = (await this.state(id.slice(0, 2))).file(id); if (!name) throw new Error(`No tract ${id}`); const f = await this.dayFile(name); return year => f.summer(id.slice(5), year - this.book.first); }
}
