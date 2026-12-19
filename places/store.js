// Gets the files of the tools about places and unpacks them. pack.py writes them.
import { ask } from '../assets/ask.js';
import { unzip } from '../heat-waves/data.js';

// A pack holds numbers for a list of places and years: one line of JSON, and then every layer, place after place.
export function readPack(bytes) {
  const cut = bytes.indexOf(10), head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, cut))), ids = head.ids.split(' ').map(i => (head.start ?? '') + i), layers = {}; let at = cut + 1;
  for (const l of head.layers) {
    const size = ids.length * l.count * l.bytes, part = bytes.slice(at, at + size); at += size;
    if (part.length !== size) throw new Error('The file does not have the size it should have');
    const list = l.bytes === 2 ? new Uint16Array(part.buffer) : part, none = l.bytes === 2 ? 65535 : 255, get = v => v === none ? null : v / l.scale;
    layers[l.key] = { ...l, last: l.first + l.count - 1, at: (i, year) => year < l.first || year >= l.first + l.count || i < 0 ? null : get(list[i * l.count + year - l.first]), row: i => Array.from({ length: l.count }, (_, y) => ({ year: l.first + y, value: get(list[i * l.count + y]) })).filter(q => q.value !== null) };
  }
  let map; return { ...head, ids, layers, find: id => (map ??= new Map(ids.map((c, i) => [c, i]))).get(id) ?? -1 };
}

export class Store {
  constructor(base, get = ask) { this.base = base; this.get = get; this.kept = new Map(); }
  async load(name) { const answer = await this.get(new URL(name, this.base)); if (!answer.ok) throw Object.assign(new Error(`${name}: ${answer.status}`), { status: answer.status }); return answer; }
  // Every file is asked for once. A failed try is forgotten, so that the next one starts over.
  once(name, make) { if (!this.kept.has(name)) this.kept.set(name, make().catch(error => { this.kept.delete(name); throw error; })); return this.kept.get(name); }
  bytes(name) { return this.once(name, () => this.load(name).then(a => a.arrayBuffer()).then(unzip)); }
  json(name) { return this.once(name + ' as json', async () => name.endsWith('.gz') ? JSON.parse(new TextDecoder().decode(await this.bytes(name))) : (await this.load(name)).json()); }
  pack(name) { return this.once(name + ' as pack', async () => readPack(await this.bytes(name))); }
}

// What all tools about the United States share: the counties of 2020, the ZIP codes and the outlines of the tracts
const site = new URL('../', import.meta.url), shared = new Store(new URL('places/data/', site)), other = new Store(new URL('deprivation-index/data/', site));
export const readWith = get => { shared.get = other.get = get; };   // for the tests, which read the files from the disk
export const counties = () => shared.json('counties.gz');                       // { ids, names, people }
export const zips = () => shared.once('zips', async () => { const z = await shared.json('zips.gz'); let n = 0, map = new Map(); z.zip.forEach((step, i) => { n += step; map.set(String(n).padStart(5, '0'), z.tract[i]); }); return map; });   // ZIP code => the tract where most of its people live
export const outlines = (state, census = 2020) => other.json(`shapes/${census}/${state}.gz`);
export const areas = census => other.once(`areas ${census}`, async () => new TextDecoder().decode(await other.bytes(`areas/tract-${census}.gz`)).split('\n'));
// The tract of 2020 where most people of an older tract live now
export const newer = census => shared.json(`to-2020-from-${census}.gz`);
export const countryMap = () => shared.once('country', async () => (await ask(new URL('heat-waves/map.json', site))).json());
