// Finds the places, the years and the numbers in a table that somebody pastes or opens
import { table } from '../heat-waves/list.js';
import { american, old } from '../places/list.js';
import { yearOf } from '../deprivation-index/match.js';

const HEAD = { people: /\b(pop\w*|people|persons?|person ?years|denom\w*|at ?risk|n)\b/i, count: /\b(counts?|cases?|deaths?|events?|births?|num\w*|obs\w*)\b/i, value: /\b(rates?|value|percent|pct|prop\w*|mean|avg|average|index|score|aair|asr|days|prev\w*|incid\w*|mort\w*)\b/i, year: /\b(year|yr|period|time)\b/i };
const spaced = s => String(s).replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/[^A-Za-z0-9]+/g, ' ');
// 1,234.5 and 12% are numbers. ~, * and < 10 are not, and neither is an empty cell.
export const number = t => { const s = String(t ?? '').trim().replace(/%$/, '').replace(/^\$/, ''); if (!/^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?(e[-+]?\d+)?$/i.test(s) || s === '') return NaN; return +s.replace(/,/g, ''); };
const yearTitle = t => { const m = /^[a-z_ .-]*((?:19|20)\d{2})$/i.exec(String(t).trim()); return m ? +m[1] : null; };

// Says what the table holds: { titles, body, places: [columns that can be places], kinds, years: [columns], wide: [[column, year]], numbers: [columns], guess: { place, year, value, count, people } }
export function understand(text, known) {
  const rows = table(text); if (rows.length < 3 || rows[0].length < 2) return null; const width = Math.max(...rows.map(r => r.length)), titles = Array.from({ length: width }, (_, i) => rows[0][i] || `Column ${i + 1}`), body = rows.slice(1), some = body.slice(0, 500), cols = titles.map((_, i) => i), of = i => some.map(r => r[i] ?? '');
  const share = (i, test) => { const v = of(i).filter(Boolean); return v.length ? v.filter(test).length / v.length : 0; }, wide = cols.map(i => [i, yearTitle(titles[i])]).filter(([i, y]) => y && share(i, v => !Number.isNaN(number(v))) > .3);
  const isWide = wide.length >= 4 && new Set(wide.map(w => w[1])).size === wide.length, years = isWide ? [] : cols.filter(i => share(i, v => /^(19|20)\d{2}(\.0+)?$/.test(v) || (y => y >= 1900 && y <= 2100)(yearOf(v)) && /\D/.test(v)) > .9);
  const kinds = cols.map(i => years.includes(i) || isWide && wide.some(w => w[0] === i) ? null : american.kind(titles[i], of(i), known)), codes = cols.filter(i => kinds[i] && (kinds[i].level === 'tract' || kinds[i].share > .8) && new Set(of(i)).size > 1), numbers = cols.filter(i => !codes.includes(i) && !years.includes(i) && !(isWide && wide.some(w => w[0] === i)) && share(i, v => !Number.isNaN(number(v))) > .3);
  const named = (list, head) => list.find(i => head.test(spaced(titles[i]))), place = named(codes, /\b(geo ?id|fips|tract|county|code|ct)\b/i) ?? codes.find(i => kinds[i].level === 'tract') ?? codes[0], year = named(years, HEAD.year) ?? years[0];
  const people = named(numbers, HEAD.people), count = named(numbers.filter(i => i !== people), HEAD.count), value = named(numbers.filter(i => i !== people && i !== count), HEAD.value) ?? numbers.find(i => i !== people && i !== count) ?? numbers[0];
  return { titles, body, kinds, places: codes, years, wide: isWide ? wide : null, numbers, guess: { place, year, value, count, people, counts: count !== undefined && people !== undefined && named(numbers, HEAD.value) === undefined } };
}

// Puts the numbers into a grid of places and years. use: { place, year, value } or { place, year, count, people }, way: what the codes are
export function grid(seen, use, way) {
  const { body, wide, kinds } = seen, kind = kinds[use.place], ids = new Map(), years = new Set(), cells = []; let broken = 0, empty = 0;
  for (const r of body) {
    const c = american.code(r[use.place] ?? '', kind, way); if (c.note) { broken++; continue; } const id = old(c.code);
    for (const [col, y] of wide ?? [[use.value, yearOf(r[use.year] ?? '')]]) { if (Number.isNaN(y)) { broken++; continue; } const a = number(r[wide ? col : use.counts ? use.count : use.value]), b = use.counts && !wide ? number(r[use.people]) : NaN; if (Number.isNaN(a)) empty++; if (!ids.has(id)) ids.set(id, ids.size); years.add(y); cells.push([id, y, a, b]); }
  }
  const list = [...ids.keys()].sort(), place = new Map(list.map((c, i) => [c, i])), steps = [...years].sort((a, b) => a - b), T = steps.length, step = new Map(steps.map((y, t) => [y, t])), make = () => new Float64Array(list.length * T).fill(NaN), first = make(), second = make(), times = new Uint16Array(list.length * T); let twice = 0;
  for (const [id, y, a, b] of cells) { const k = place.get(id) * T + step.get(y); if (Number.isNaN(a)) continue; if (times[k]++) { twice++; if (use.counts) { first[k] += a; second[k] += b; } else first[k] += (a - first[k]) / times[k]; } else { first[k] = a; second[k] = b; } }
  return { ids: list, years: steps, values: first, people: second, broken, empty, twice, gaps: first.reduce((n, v) => n + Number.isNaN(v), 0) };
}
