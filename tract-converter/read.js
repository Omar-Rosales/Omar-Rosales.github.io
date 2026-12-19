// Finds out what the columns of a table with census tracts hold. Nothing here needs the network.
import { kindOf } from './convert.js';

const spaced = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^A-Za-z0-9%]+/g, ' ').trim();
const APART = /\b(year|yr|period|month|quarter|sex|gender|race\w*|ethnic\w*|age ?(group|grp|cat\w*)|agegrp|site|cancer|cause|group|stage|type|category|measure|variable)\b/i;
const NEVER = /\b(geo ?id\w*|gisjoin|fips|object ?id|fid|oid|\w*id|name\w*|state\w*|county\w*|statefp|countyfp|tractce|lat\w*|lon\w*|lng|x|y|shape\w*|aland|awater|area\w*|land\w*|water\w*|note\w*)\b/i;
const PERSON = /\b(mrn|\w*id|patient\w*|record\w*|case ?(no|number|id)|name|dob|birth\w*|date\w*|dx\w*)\b/i;

// The number in a cell, or null. It takes 1,234 and 12.5% and $1,200, and leaves out marks for hidden counts such as <11 or *.
export function toNumber(text) { const s = String(text ?? '').trim().replace(/^\$/, '').replace(/%$/, '').replace(/,(?=\d{3}(\D|$))/g, '').trim(); return s !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? +s : null; }

// roles: 'count', 'rate', 'apart' (rows with different values stay apart) or 'leave', one for each column, and null for the codes
export function roles(titles, body, place) {
  const codes = body.map(r => r[place] ?? ''), twice = new Set(codes).size < codes.length;
  return titles.map((title, i) => {
    if (i === place) return null; const t = spaced(title), cells = body.map(r => r[i] ?? ''), filled = cells.filter(c => c !== ''); if (!filled.length) return 'leave';
    const numbers = filled.map(toNumber).filter(v => v !== null), kinds = new Set(filled), numeric = numbers.length / filled.length >= .6;
    if (APART.test(t) && (kinds.size <= 200 || !numeric)) return 'apart'; if (NEVER.test(t)) return 'leave'; if (numeric) return kindOf(title, numbers);
    return twice && kinds.size <= 60 && kinds.size < body.length / 3 ? 'apart' : 'leave';
  });
}
// A table of tracts has numbers to move. A list of people has one row for each person, and the same tract can come again and again.
export function isList(titles, body, place, role) {
  if (!role.some(r => r === 'count' || r === 'rate')) return true; const apart = role.flatMap((r, i) => r === 'apart' ? [i] : []), keys = new Set(body.map(r => [r[place], ...apart.map(i => r[i])].join('\u0001')));
  return keys.size < body.length * .97 && titles.some((t, i) => i !== place && PERSON.test(spaced(t)));
}
