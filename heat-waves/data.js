// Gets the files in data/ and unpacks them. model/finish.py writes them and explains how they are packed.
import { ask } from '../assets/ask.js';
import { SUMMER } from './exposure.js';

export const SHORT = new Set(['days', 'waves']);   // measures that depend on how many hot days in a row make a heat wave
export const fileOf = (measure, level, shortest) => measure.startsWith('over') || measure === 'highest' ? measure : SHORT.has(measure) ? `${measure}-${level}-${shortest}` : `${measure}-${level}`;

export async function unzip(buffer) {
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
  constructor(base, get = ask) { this.base = base; this.get = get; this.kept = new Map(); }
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
  // The closed years are in large files that hardly ever change, and the open one is in two small files that change every week
  index() {
    return this.once('index.json', async () => {
      const [b, now] = await Promise.all(['index.json', 'now.json'].map(f => this.load(f, f === 'now.json' ? { cache: 'no-cache' } : undefined).then(a => a.json())));
      b.counties = b.counties.map(([fips, name, state, people, heat5, heat10, low5, low10], i) => ({ i, fips, name, state, people, heat: { 5: heat5 / 10, 10: heat10 / 10 }, low: { 5: low5 / 10, 10: low10 / 10 } }));
      b.closed = b.last; b.open = now.year > b.last; b.through = b.open ? now.through : `${b.last}-12-31`; b.last = b.open ? now.year : b.last; b.years = b.last - b.first + 1;
      return this.book = b;
    });
  }
  gz(name, options) { return this.load(name, options).then(a => a.arrayBuffer()).then(unzip); }
  now() { return this.once('now.gz', () => this.book.open ? this.gz('now.gz', { cache: 'no-cache' }) : new Uint8Array(0)); }
  // One measure for every county and summer, counties x years
  summers(measure) {
    return this.once(`summers/${measure}.gz`, async () => {
      const { measures, years, open, counties } = this.book, [old, now] = await Promise.all([this.gz(`summers/${measure}.gz`), this.now()]), m = measures.indexOf(measure), have = years - open, out = new Uint8Array(counties.length * years);
      if (old.length !== counties.length * have) throw new Error('These files are from two different updates');
      for (let i = 0; i < counties.length; i++) { out.set(old.subarray(i * have, i * have + have), i * years); if (open) out[i * years + have] = now[i * measures.length + m]; }
      return out;
    });
  }
  // Every measure for one county. Gives measure => the numbers of each year.
  async county(c) {
    const { measures, years, open, states } = this.book, [old, now] = await Promise.all([this.once(`counties/${c.state}.gz`, () => this.gz(`counties/${c.state}.gz`)), this.now()]), k = c.i - states[c.state].first, have = years - open, n = measures.length;
    return measure => { const m = measures.indexOf(measure); return Array.from({ length: years }, (_, y) => y < have ? old[(k * have + y) * n + m] : now[c.i * n + m]); };
  }
  daysFile(state, year) { return this.gz(`days/${year}/${state}.gz`, year === this.book.last ? { cache: 'no-cache' } : undefined).then(b => unpack(b, this.book.states[state])); }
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
