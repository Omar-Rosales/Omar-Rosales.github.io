// Gets the files in data/ and unpacks them. model/finish.py writes them and explains how they are packed.
import { SUMMER } from './exposure.js';

export const SHORT = new Set(['days', 'waves']);   // measures that depend on how many hot days in a row make a heat wave
export const fileOf = (measure, level, shortest) => measure.startsWith('over') || measure === 'highest' ? measure : SHORT.has(measure) ? `${measure}-${level}-${shortest}` : `${measure}-${level}`;

async function unzip(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] !== 31 || b[1] !== 139) return b;   // the server or the browser has already done it
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// One state and year: the heat index and the nightly low in steps of half a degree, and the marks of each summer day, for every county
export function unpack(bytes, { order, parent }) {
  const n = order.length, d = (bytes.length / n - SUMMER) / 2, heat = new Uint8Array(n * d), low = new Uint8Array(n * d);
  if (!Number.isInteger(d)) throw new Error('The file does not have the size it should have');
  [heat, low].forEach((out, part) => {
    let at = part * n * d;
    for (const c of order) for (let i = 0, p = parent[c]; i < d; i++, at++) out[c * d + i] = bytes[at] + (p >= 0 ? out[p * d + i] : i ? out[c * d + i - 1] : 0);
  });
  const flags = bytes.subarray(2 * n * d);
  return k => ({ heat: Float32Array.from(heat.subarray(k * d, k * d + d), v => v / 2 + 10), low: Float32Array.from(low.subarray(k * d, k * d + d), v => v / 2 - 28), flags: flags.subarray(k * SUMMER, k * SUMMER + Math.min(SUMMER, Math.max(0, d - 120))) });
}

export class Store {
  constructor(base, get = url => fetch(url)) { this.base = base; this.get = get; this.kept = new Map(); }
  async load(name, options) {
    const answer = await this.get(new URL(name, this.base), options);
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    return answer;
  }
  // Every file is asked for once. A failed try is forgotten, so that the next one starts over.
  once(name, make) {
    if (!this.kept.has(name)) this.kept.set(name, make().catch(error => { this.kept.delete(name); throw error; }));
    return this.kept.get(name);
  }
  index() {
    return this.once('index.json', async () => {
      const b = await (await this.load('index.json')).json();
      b.counties = b.counties.map(([fips, name, state, people, heat5, heat10, low5, low10], i) => ({ i, fips, name, state, people, heat: { 5: heat5 / 10, 10: heat10 / 10 }, low: { 5: low5 / 10, 10: low10 / 10 } }));
      b.years = b.last - b.first + 1;
      return this.book = b;
    });
  }
  gz(name) { return this.load(name).then(a => a.arrayBuffer()).then(unzip); }
  // One measure for every county and summer, counties x years
  summers(measure) { return this.once(`summers/${measure}.gz`, () => this.gz(`summers/${measure}.gz`)); }
  // Every measure for the counties of one state. Gives county => measure => numbers for each year.
  async county(c) {
    const { measures, years, states } = this.book, all = await this.once(`counties/${c.state}.gz`, () => this.gz(`counties/${c.state}.gz`)), k = c.i - states[c.state].first;
    return measure => { const m = measures.indexOf(measure); return Array.from({ length: years }, (_, y) => all[(k * years + y) * measures.length + m]); };
  }
  daysFile(state, year) { return this.gz(`days/${year}/${state}.gz`).then(b => unpack(b, this.book.states[state])); }
  // One county and year, day by day
  async days(c, year) { const get = await this.once(`days/${year}/${c.state}.gz`, () => this.daysFile(c.state, year)); return get(c.i - this.book.states[c.state].first); }
  // ZIP codes, each with the county where most of its people live
  zips() {
    return this.once('zips.json', async () => {
      const { zip, county } = await (await this.load('zips.json')).json(), out = new Map(); let z = 0, c = 0;
      zip.forEach((step, i) => { z += step; c += county[i]; out.set(String(z).padStart(5, '0'), c); });
      return out;
    });
  }
}
