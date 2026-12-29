// Gets the files in data/ and unpacks them. model/finish.py writes them and explains how they are packed.
import { Store as Files } from '../places/store.js';
import { winterLength } from './exposure.js';

export const SHORT = new Set(['days', 'waves']);   // measures that depend on how many cold days in a row make a cold wave
const FIXED = new Set(['frost', 'ice', 'zero', 'lowest', 'mean']), TENTHS = new Set(['lowest', 'mean']);
export const fileOf = (measure, level, shortest) => FIXED.has(measure) ? measure : SHORT.has(measure) ? `${measure}-${level}-${shortest}` : `${measure}-${level}`;
// How a number of a file is read: days as they are, and temperatures in tenths of a degree
export const valueOf = (measure, v) => TENTHS.has(measure) ? v / 10 : v;

const numbers = bytes => { if (bytes.length % 2) throw new Error('The file does not have the size it should have'); return new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)); };

// One state and winter: the low and the high of every day in whole degrees, and the marks of each day, for every county
export function unpack(bytes, { order, parent }, floor) {
  const n = order.length, d = bytes.length / n / 3, low = new Uint8Array(n * d), high = new Uint8Array(n * d);
  if (!Number.isInteger(d)) throw new Error('The file does not have the size it should have');
  [low, high].forEach((out, part) => {
    let at = part * n * d;
    for (const c of order) for (let i = 0, p = parent[c]; i < d; i++, at++) out[c * d + i] = bytes[at] + (p >= 0 ? out[p * d + i] : i ? out[c * d + i - 1] : 0);
  });
  const flags = bytes.subarray(2 * n * d);
  return k => ({ low: Int16Array.from(low.subarray(k * d, k * d + d), v => v + floor), high: Int16Array.from(high.subarray(k * d, k * d + d), v => v + floor), flags: flags.subarray(k * d, k * d + d) });
}

export class Store extends Files {
  // The winter that is still running changes every week, so its files are asked for again each time
  load(name) { const fresh = name.startsWith('now.') || (this.book?.open && name.startsWith(`days/${this.book.last}/`)); return this.get(new URL(name, this.base), fresh ? { cache: 'no-cache' } : undefined).then(answer => { if (!answer.ok) throw Object.assign(new Error(`${name}: ${answer.status}`), { status: answer.status }); return answer; }); }
  // The closed winters are in large files that hardly ever change, and the open one is in two small files
  index() {
    return this.once('the book', async () => {
      const [b, now] = await Promise.all([this.json('index.json'), this.json('now.json')]);
      b.counties = b.counties.map(([fips, name, state, people, cold5, cold10, night5, night10], i) => ({ i, fips, name, state, people, cold: { 5: cold5 / 10, 10: cold10 / 10 }, night: { 5: night5 / 10, 10: night10 / 10 } }));
      b.closed = b.last; b.open = now.winter > b.last; b.through = b.open ? now.through : `${b.last}-03-31`; b.last = b.open ? now.winter : b.last; b.winters = b.last - b.first + 1; b.openDays = b.open ? now.days : 0;
      // The last day that a period may end on: the last day with numbers while a winter runs, and otherwise the day before the next one starts
      b.until = b.open ? now.through : `${b.closed}-10-31`;
      return this.book = b;
    });
  }
  now() { return this.once('now', async () => this.book.open ? numbers(await this.bytes('now.gz')) : new Int16Array(0)); }
  // One measure for every county and winter, counties x winters
  winters(measure) {
    return this.once(`winters/${measure}`, async () => {
      const { measures, winters, open, counties } = this.book, [old, now] = await Promise.all([this.bytes(`winters/${measure}.gz`).then(numbers), this.now()]), m = measures.indexOf(measure), have = winters - open, out = new Int16Array(counties.length * winters);
      if (m < 0 || old.length !== counties.length * have || (open && now.length !== counties.length * measures.length)) throw new Error('These files are from two different updates');
      for (let i = 0; i < counties.length; i++) { out.set(old.subarray(i * have, i * have + have), i * winters); if (open) out[i * winters + have] = now[i * measures.length + m]; }
      return out;
    });
  }
  // Every measure for one county. Gives measure => the numbers of each winter.
  async county(c) {
    const { measures, winters, open, states } = this.book, [old, now] = await Promise.all([this.once(`counties/${c.state}`, () => this.bytes(`counties/${c.state}.gz`).then(numbers)), this.now()]), k = c.i - states[c.state].first, have = winters - open, n = measures.length;
    if (old.length !== states[c.state].order.length * have * n) throw new Error('These files are from two different updates');
    return measure => { const m = measures.indexOf(measure); return Array.from({ length: winters }, (_, y) => valueOf(measure, y < have ? old[(k * have + y) * n + m] : now[c.i * n + m])); };
  }
  daysFile(state, winter) { return this.once(`days/${winter}/${state}`, () => this.bytes(`days/${winter}/${state}.gz`).then(b => unpack(b, this.book.states[state], this.book.floor))); }
  // One county and winter, day by day
  async days(c, winter) { const get = await this.daysFile(c.state, winter), d = get(c.i - this.book.states[c.state].first); if (d.low.length > winterLength(winter)) throw new Error('The file does not have the size it should have'); return d; }
  // ZIP codes, each with the county where most of its people live
  zips() {
    return this.once('zips', async () => {
      const { zip, county } = await this.json('zips.json'), out = new Map(); let z = 0, c = 0;
      zip.forEach((step, i) => { z += step; c += county[i]; out.set(String(z).padStart(5, '0'), c); });
      return out;
    });
  }
}
