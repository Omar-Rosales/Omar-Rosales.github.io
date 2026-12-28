// Reads the files of the pesticide use finder and works out densities and ranks. model/build.py writes the files.
// pesticide_use.py does the same in Python. Nothing here needs the network.
const SAME = 0xFFFFFFFF;        // the low estimate equals the high one
const headOf = bytes => { const cut = bytes.indexOf(10); return [JSON.parse(new TextDecoder().decode(bytes.subarray(0, cut))), cut + 1]; };

// One pesticide: the two estimates for every county that ever had use, in tenths of a kilogram, year after year
export function readCompound(bytes) {
  const [head, at] = headOf(bytes), ids = head.ids ? head.ids.split(' ') : [], n = ids.length * head.count, part = k => new Uint32Array(bytes.slice(at + 4 * n * k, at + 4 * n * (k + 1)).buffer);
  if (bytes.length !== at + 8 * n) throw new Error('The file does not have the size it should have');
  const high = part(0), low = part(1), where = new Map(ids.map((f, i) => [f, i])), estimated = year => head.years[year - head.first] === '1';
  // { low, high } in kilograms. null: the pesticide has no estimates in that year. A county without a row had no estimated use.
  const use = (fips, year) => { if (!estimated(year)) return null; const i = where.get(fips); if (i === undefined) return { low: 0, high: 0 }; const k = i * head.count + year - head.first, h = high[k], l = low[k]; return { low: (l === SAME ? h : l) / 10, high: h / 10 }; };
  return { ...head, ids, use, estimated, last: head.first + head.count - 1, years: Array.from({ length: head.count }, (_, y) => head.first + y).filter(estimated) };
}

// The pesticides with the most use in every county of a state and every year
export function readTop(bytes) {
  const [head, at] = headOf(bytes), ids = head.ids.split(' ').map(c => head.start + c), n = ids.length * head.count * head.k, who = new Uint16Array(bytes.slice(at, at + 2 * n).buffer), much = new Uint32Array(bytes.slice(at + 2 * n, at + 6 * n).buffer), where = new Map(ids.map((f, i) => [f, i]));
  // [{ p: the place of the pesticide in the list of the index, kg: its high estimate }], the largest first
  return { ...head, ids, of: (fips, year) => { const i = where.get(fips), y = year - head.first; if (i === undefined || y < 0 || y >= head.count) return []; const out = []; for (let k = 0; k < head.k; k++) { const j = (i * head.count + y) * head.k + k; if (who[j] !== 65535) out.push({ p: who[j], kg: much[j] / 10 }); } return out; } };
}

// The land of every county: { ids, km2 } becomes a lookup
export const landOf = land => new Map(land.ids.map((f, i) => [f, land.km2[i]]));

// The high estimate per square kilometer of land in every county in one year, sorted, to rank a county among all of them
const kept = new WeakMap();
export function densities(compound, year, land) {
  let mine = kept.get(compound); if (!mine) kept.set(compound, mine = new Map()); if (mine.has(year)) return mine.get(year);
  const list = new Float64Array(land.size); let k = 0; for (const [fips, km2] of land) list[k++] = compound.use(fips, year).high / km2; list.sort(); mine.set(year, list); return list;
}
// The share of the other counties with a lower density, from 0 to 100. A county without use has 0.
export function rankAmong(sorted, v) {
  let a = 0, b = sorted.length; while (a < b) { const m = (a + b) >> 1; if (sorted[m] < v) a = m + 1; else b = m; }
  return a / (sorted.length - 1) * 100;
}
// What the page and the list say about one county, one pesticide and a span of years: averages over the years that have estimates
export function summary(compound, fips, [from, to], land) {
  const km2 = land.get(fips); if (km2 === undefined) return null; let low = 0, high = 0, rank = 0, used = 0;
  for (let y = Math.max(from, compound.first); y <= Math.min(to, compound.last); y++) { const u = compound.use(fips, y); if (!u) continue; low += u.low; high += u.high; rank += rankAmong(densities(compound, y, land), u.high / km2); used++; }
  return used ? { low: low / used, high: high / used, density: high / used / km2, rank: rank / used, used } : { used: 0 };
}
export const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
// A name at the start of a line: glyphosate becomes Glyphosate, and 2,4-D stays as it is
export const cap = name => name.replace(/[A-Za-z]/, c => c.toUpperCase());
