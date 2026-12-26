// County populations by age, sex, race and Hispanic origin since 1990, from the estimates of NCI's SEER Program.
// A file holds one state and one group: counts[county][sex][age][year] as differences from the year before, written as variable-length
// whole numbers. Nothing is estimated here. Every number is a sum of the lines of NCI's file. county_populations.py does the same in Python.
export const GROUPS = { all: 'All races and ethnicities', nhw: 'White, not Hispanic', nhb: 'Black, not Hispanic', nhaian: 'American Indian or Alaska Native, not Hispanic', nhapi: 'Asian or Pacific Islander, not Hispanic', hisp: 'Hispanic, of any race' };
export const AGES = ['0', '1-4', ...Array.from({ length: 16 }, (_, i) => `${5 + 5 * i}-${9 + 5 * i}`), '85+'];
export const AGES18 = ['0-4', ...AGES.slice(2)];
export const STATES = { '01': 'Alabama', '02': 'Alaska', '04': 'Arizona', '05': 'Arkansas', '06': 'California', '08': 'Colorado', '09': 'Connecticut', 10: 'Delaware', 11: 'District of Columbia', 12: 'Florida', 13: 'Georgia', 15: 'Hawaii', 16: 'Idaho', 17: 'Illinois', 18: 'Indiana', 19: 'Iowa', 20: 'Kansas', 21: 'Kentucky', 22: 'Louisiana', 23: 'Maine', 24: 'Maryland', 25: 'Massachusetts', 26: 'Michigan', 27: 'Minnesota', 28: 'Mississippi', 29: 'Missouri', 30: 'Montana', 31: 'Nebraska', 32: 'Nevada', 33: 'New Hampshire', 34: 'New Jersey', 35: 'New Mexico', 36: 'New York', 37: 'North Carolina', 38: 'North Dakota', 39: 'Ohio', 40: 'Oklahoma', 41: 'Oregon', 42: 'Pennsylvania', 44: 'Rhode Island', 45: 'South Carolina', 46: 'South Dakota', 47: 'Tennessee', 48: 'Texas', 49: 'Utah', 50: 'Vermont', 51: 'Virginia', 53: 'Washington', 54: 'West Virginia', 55: 'Wisconsin', 56: 'Wyoming' };
// Codes of NCI's file that are not counties of today, with what they hold
export const SPECIAL = {
  '02010': 'Aleutians East and Aleutians West, 1990 to 1993', '02201': 'Prince of Wales-Outer Ketchikan, to 2013', '02231': 'Skagway, Hoonah, Angoon and Yakutat, 1990 to 1993', '02232': 'Skagway, Hoonah and Angoon, 1994 to 2013',
  '02261': 'Chugach and Copper River (Valdez-Cordova)', '02270': 'Kusilvak (Wade Hampton)', '02280': 'Wrangell and Petersburg, to 2013', '02910': 'Dillingham and Lake and Peninsula, 1990 to 1993', '04910': 'La Paz and Yuma Counties, 1990 to 1993',
  '09001': 'Fairfield County', '09003': 'Hartford County', '09005': 'Litchfield County', '09007': 'Middlesex County', '09009': 'New Haven County', '09011': 'New London County', '09013': 'Tolland County', '09015': 'Windham County',
  15900: 'All of Hawaii, 1990 to 1999', 46113: 'Oglala Lakota County', 51917: 'Bedford County with Bedford city',
};
// Four counties of Colorado have a code of their own in NCI's file for the years before Broomfield County was formed from parts of them
export const BEFORE = { '08001': '08911', '08013': '08912', '08059': '08913', '08123': '08914' };
const HIDDEN = new Set(Object.values(BEFORE));

/** Variable-length whole numbers of either sign, as build.py writes them */
export function decode(bytes) {
  const out = []; let n = 0, shift = 1;
  for (const b of bytes) { n += (b & 0x7f) * shift; if (b & 0x80) shift *= 128; else { out.push(n % 2 ? -(n + 1) / 2 : n / 2); n = 0; shift = 1; } }
  return out;
}

export class Populations {
  constructor(store) { this.store = store; this.kept = new Map(); }
  async index() { this.book ??= await this.store.json('index.json'); this.names ??= await this.store.json('names.json'); return this.book; }
  get years() { const [a, b] = this.book.years; return Array.from({ length: b - a + 1 }, (_, i) => a + i); }
  /** The counties of a state that somebody can choose: [{ code, name }], without the codes that only complete another county */
  counties(state) { return this.book.states[state].counties.filter(c => !HIDDEN.has(c)).map(code => ({ code, name: SPECIAL[code] ?? this.names[code] ?? `County ${code}` })).sort((a, b) => a.name.localeCompare(b.name)); }
  /** counts(county, sex, age, year index) of one state and group, after the files have been read */
  async state(group, state) {
    const key = `${group}/${state}`;
    if (!this.kept.has(key)) this.kept.set(key, (async () => {
      const list = this.book.states[state].counties, years = this.years.length, steps = decode(new Uint8Array(await this.store.bytes(`${group}/${state}.gz`)));
      if (steps.length !== list.length * 2 * 19 * years) throw new Error(`${key} does not have the size it should have`);
      for (let i = 0; i < steps.length; i++) if (i % years) steps[i] += steps[i - 1];
      const at = new Map(list.map((c, i) => [c, i]));
      return { at, get: (county, sex, age, y) => steps[((at.get(county) * 2 + sex) * 19 + age) * years + y] };
    })().catch(error => { this.kept.delete(key); throw error; }));
    return this.kept.get(key);
  }
  /**
   * People by age for some counties and years. counties: codes of one or more states. sex: 'both', 'male' or 'female'.
   * Returns { ages: 19 sums over the years, byYear: { year: 19 numbers }, rows: [{ county, year, sex, age, people }], missing: [{ county, years }] }.
   */
  async table({ counties, from, to, sex = 'both', group = 'all' }) {
    await this.index();
    const [first] = this.book.years, sexes = sex === 'male' ? [0] : sex === 'female' ? [1] : [0, 1], ages = Array(19).fill(0), byYear = {}, rows = [], missing = [];
    const states = new Map(await Promise.all([...new Set(counties.map(c => c.slice(0, 2)))].map(async s => [s, await this.state(group, s)]))), everyone = group === 'all' ? states : new Map(await Promise.all([...states.keys()].map(async s => [s, await this.state('all', s)])));
    for (const county of counties) {
      const file = states.get(county.slice(0, 2)), all = everyone.get(county.slice(0, 2)), none = [];
      for (let year = from; year <= to; year++) {
        const y = year - first, total = code => (all.at.has(code) ? [0, 1].reduce((s, x) => s + AGES.reduce((t, _, a) => t + all.get(code, x, a, y), 0), 0) : 0);
        // A year without anybody under a code means that NCI has the county under another code in that year
        const code = total(county) > 0 ? county : BEFORE[county] && total(BEFORE[county]) > 0 ? BEFORE[county] : null;
        if (!code) { none.push(year); continue; }
        byYear[year] ??= Array(19).fill(0);
        for (const x of sexes) for (let a = 0; a < 19; a++) { const people = file.get(code, x, a, y); ages[a] += people; byYear[year][a] += people; rows.push({ county, year, sex: x ? 'female' : 'male', age: AGES[a], people }); }
      }
      if (none.length) missing.push({ county, years: none });
    }
    return { ages, byYear, rows, missing };
  }
}
/** 19 age groups as 18, with the first two together */
export const to18 = ages => [ages[0] + ages[1], ...ages.slice(2)];
