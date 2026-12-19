// Gets the files in data/ and unpacks them. model/finish.py writes them and says how they are packed.
import { ask } from '../assets/ask.js';
import { unzip } from '../heat-waves/data.js';

export const STATES = { '01': ['AL', 'Alabama'], '02': ['AK', 'Alaska'], '04': ['AZ', 'Arizona'], '05': ['AR', 'Arkansas'], '06': ['CA', 'California'], '08': ['CO', 'Colorado'], '09': ['CT', 'Connecticut'], 10: ['DE', 'Delaware'], 11: ['DC', 'District of Columbia'], 12: ['FL', 'Florida'], 13: ['GA', 'Georgia'], 15: ['HI', 'Hawaii'], 16: ['ID', 'Idaho'], 17: ['IL', 'Illinois'], 18: ['IN', 'Indiana'], 19: ['IA', 'Iowa'], 20: ['KS', 'Kansas'], 21: ['KY', 'Kentucky'], 22: ['LA', 'Louisiana'], 23: ['ME', 'Maine'], 24: ['MD', 'Maryland'], 25: ['MA', 'Massachusetts'], 26: ['MI', 'Michigan'], 27: ['MN', 'Minnesota'], 28: ['MS', 'Mississippi'], 29: ['MO', 'Missouri'], 30: ['MT', 'Montana'], 31: ['NE', 'Nebraska'], 32: ['NV', 'Nevada'], 33: ['NH', 'New Hampshire'], 34: ['NJ', 'New Jersey'], 35: ['NM', 'New Mexico'], 36: ['NY', 'New York'], 37: ['NC', 'North Carolina'], 38: ['ND', 'North Dakota'], 39: ['OH', 'Ohio'], 40: ['OK', 'Oklahoma'], 41: ['OR', 'Oregon'], 42: ['PA', 'Pennsylvania'], 44: ['RI', 'Rhode Island'], 45: ['SC', 'South Carolina'], 46: ['SD', 'South Dakota'], 47: ['TN', 'Tennessee'], 48: ['TX', 'Texas'], 49: ['UT', 'Utah'], 50: ['VT', 'Vermont'], 51: ['VA', 'Virginia'], 53: ['WA', 'Washington'], 54: ['WV', 'West Virginia'], 55: ['WI', 'Wisconsin'], 56: ['WY', 'Wyoming'] };
export const NONE = 255, EMPTY = 254;   // not in this release, and without an index because nobody lives there
// Quartile, quintile and decile from the twentieth of the country or the state, which is 20 higher for each of them that a small state does not have
export const groups = code => { const lost = Math.floor(code / 20), t = code % 20; return [lost > 2 ? null : Math.floor(t / 5) + 1, lost > 1 ? null : Math.floor(t / 4) + 1, lost ? null : Math.floor(t / 2) + 1]; };
// The tracts of the map hold the rank times three, plus 1, plus how far the twentieth is from the one that the rank suggests
const unpack = v => { const rank = Math.floor(v / 3); return [rank, Math.min(19, Math.floor(rank / 5)) + v % 3 - 1]; };
const tract = v => { const [rank, a] = unpack(Math.floor(v / 303)), [stateRank, b] = unpack(v % 303); return { rank, groups: groups(a), stateRank, stateGroups: groups(b) }; };

export class Store {
  constructor(base, get = ask) { this.base = base; this.get = get; this.kept = new Map(); }
  async load(name) { const answer = await this.get(new URL(name, this.base)); if (!answer.ok) throw new Error(`${name}: ${answer.status}`); return answer; }
  // Every file is asked for once. A failed try is forgotten, so that the next one starts over.
  once(name, make) { if (!this.kept.has(name)) this.kept.set(name, make().catch(error => { this.kept.delete(name); throw error; })); return this.kept.get(name); }
  bytes(name) { return this.load(name).then(a => a.arrayBuffer()).then(unzip); }
  text(name) { return this.bytes(name).then(b => new TextDecoder().decode(b)); }

  index() {
    return this.once('index.json', async () => {
      const [book, c] = await Promise.all([this.load('index.json').then(a => a.json()), this.text('counties.gz').then(JSON.parse)]);
      book.ranks = c.ranks; book.last = book.releases.at(-1); book.first = book.releases[0];
      book.counties = c.ids.map((fips, i) => ({ i, fips, name: c.names[i], state: STATES[fips.slice(0, 2)][0], people: c.people[i] }));
      return this.book = book;
    });
  }
  // What lies behind the rank of one county: { release: { people, rank, values, stands, stateRank } }
  async county(fips) {
    const all = await this.once(`counties/${fips.slice(0, 2)}.gz`, async () => JSON.parse(await this.text(`counties/${fips.slice(0, 2)}.gz`)));
    return Object.fromEntries(Object.entries(all[fips] ?? {}).map(([y, [people, rank, values, stands, stateRank]]) => [y, { people, rank, values, stands, stateRank }]));
  }
  // The tracts of a state. Gives (release) => Map from the code without the state to { rank, groups, stateRank, stateGroups }
  tracts(state) {
    return this.once(`states/${state}.gz`, async () => {
      const all = JSON.parse(await this.text(`states/${state}.gz`)), kept = new Map();
      for (const part of Object.values(all)) part.ids = part.ids.split(' ');
      return year => {
        if (!kept.has(year)) { const part = all[this.book.census[year]], v = part?.[year], map = new Map(); if (v) part.ids.forEach((id, i) => { if (v[i] >= 0) map.set(id, tract(v[i])); }); kept.set(year, map); }
        return kept.get(year);
      };
    });
  }
  // The outlines of a state's tracts. Connecticut has other codes since 2022.
  outlines(state, year) {
    const set = state === '09' && year >= 2022 ? 2022 : this.book.census[year], name = `shapes/${set}/${state}.gz`;
    return this.once(name, async () => JSON.parse(await this.text(name)));
  }
  // For lists: every code of one level and census in order, and the numbers of one release in the same order
  areas(level, census) { return this.once(`areas/${level}-${census}.gz`, async () => (await this.text(`areas/${level}-${census}.gz`)).split('\n')); }
  release(level, year) {
    return this.once(`ranks/${level}-${year}.gz`, async () => {
      const b = await this.bytes(`ranks/${level}-${year}.gz`), n = b.length / 6, part = i => b.subarray(i * n, (i + 1) * n); if (!Number.isInteger(n)) throw new Error('The file does not have the size it should have');
      return { rank: part(0), code: part(1), stateRank: part(2), stateCode: part(3), score: new Int16Array(b.slice(4 * n).buffer) };
    });
  }
}
