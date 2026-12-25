// The arithmetic of the comorbidity calculator: which conditions a diagnosis code counts for, which claims confirm a condition,
// and the scores. It follows NCI.comorbidity.macro.sas (2021) step by step. comorbidity.py does the same in Python.
import { CODES } from './codes.js';

export const PREFIX = { nci: 'nci', charlson: 'cci', elixhauser: 'elix' };
export const SCORES = ['nci_index', 'nci_charlson', 'cci_charlson', 'cci_quan', 'elix_van_walraven', 'elix_count'];
export const FLAGS = Object.entries(PREFIX).flatMap(([index, prefix]) => Object.keys(CODES[index].labels).map(name => `${prefix}_${name}`));
export const APART = 30;                       // two claims confirm a condition when they are more than this many days apart
const DAY = 864e5;

// Dates are whole days since 1970, so that two of them can be subtracted
export const day = (y, m, d) => Date.UTC(y, m - 1, d) / DAY;
export const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
export const CUTOVER = day(2015, 10, 1);       // claims that end before this day are ICD-9-CM

export const clean = code => String(code ?? '').toUpperCase().replace(/[.\s]/g, '');

// NCI's macro compares on the first characters of a code. Its ranges fill a short code with blanks, as SAS does.
const has = (code, entry) => entry.p.some(p => code.startsWith(p))
  || (entry.r ?? []).some(([low, high]) => { const part = code.slice(0, low.length).padEnd(low.length, ' '); return low <= part && part <= high; });

const found = new Map();
/** The conditions that a cleaned code counts for, as column names such as nci_chf, cci_chf and elix_chf. */
export function conditionsOf(code, version) {
  const key = version + code;
  if (!found.has(key)) {
    found.set(key, Object.entries(PREFIX).flatMap(([index, prefix]) =>
      Object.entries(CODES[index][version]).filter(([, entry]) => has(code, entry)).map(([name]) => `${prefix}_${name}`)));
  }
  return found.get(key);
}

/** The calendar months before the month of a date: for June 17, 2019 and 12 months, June 1, 2018 to May 31, 2019. */
export function windowBefore(n, months = 12) {
  const date = new Date(n * DAY), y = date.getUTCFullYear(), m = date.getUTCMonth();
  return [Date.UTC(y, m - months, 1) / DAY, Date.UTC(y, m, 1) / DAY - 1];
}

/** Whether the type of a claim says hospital stay. NCI's macro looks for an M, for MedPAR. */
export function isHospital(value) {
  if (typeof value === 'boolean') return value;
  const text = String(value ?? '').trim().toLowerCase();
  return /^(m|ip|inp|hosp)/.test(text) || ['h', 'true', '1'].includes(text);
}

/** The six scores of one person from an object that has 1 for each condition found. */
export function scoresOf(flags) {
  const nci = names => names.split(' ').some(name => flags[`nci_${name}`]);
  const out = {
    nci_index: +CODES.nci.index.reduce((sum, [names, weight]) => sum + (nci(names) ? weight : 0), 0).toFixed(5),
    nci_charlson: CODES.nci.charlson.reduce((sum, [names, weight, not]) => sum + (nci(names) && !(not && nci(not)) ? weight : 0), 0),
  };
  for (const [index, prefix] of [['charlson', 'cci'], ['elixhauser', 'elix']]) {
    const mine = Object.fromEntries(Object.keys(CODES[index].labels).map(name => [name, flags[`${prefix}_${name}`] ? 1 : 0]));
    for (const [severe, mild] of CODES[index].over) if (mine[severe]) mine[mild] = 0;       // the milder form does not count beside the severe one
    for (const [name, weights] of Object.entries(CODES[index].weights)) out[`${prefix}_${name}`] = Object.entries(weights).reduce((sum, [c, w]) => sum + mine[c] * w, 0);
    if (index === 'elixhauser') out.elix_count = Object.values(mine).reduce((a, b) => a + b, 0);
  }
  return out;
}

/**
 * One row of scores and conditions for each person who has a claim in the window.
 * claims: { id, codes: [text], from, thru, hospital, start, end }. The dates are days as day() gives them, or null. start and end are the window.
 * version: 'date' reads a claim that ends before October 1, 2015 as ICD-9-CM, '9' or '10' fixes it.
 * confirm: a condition counts when it is on a hospital claim or on two claims more than 30 days apart. Claims up to 30 days outside the window can confirm.
 * Returns { rows: [{ id, ...scores, ...flags }], leftOut }, where leftOut counts claims that lacked a date that was needed.
 */
export function score(claims, { version = 'date', confirm = false } = {}) {
  const people = new Map();
  let leftOut = 0;
  for (const claim of claims) {
    const windowed = claim.start != null && claim.end != null;
    if (claim.from == null && (confirm || windowed || version === 'date')) { leftOut++; continue; }
    let inside = true;
    if (windowed) {
      const slack = confirm ? APART : 0;
      if (claim.from < claim.start - slack || claim.from > claim.end + slack) continue;
      inside = claim.from >= claim.start && claim.from <= claim.end;
    }
    const v = version === 'date' ? ((claim.thru ?? claim.from) < CUTOVER ? '9' : '10') : String(version);
    let person = people.get(claim.id);
    if (!person) people.set(claim.id, person = { any: false, seen: new Map() });
    if (inside) person.any = true;
    const names = new Set();
    for (const code of claim.codes) for (const name of conditionsOf(clean(code), v)) names.add(name);
    for (const name of names) {
      let s = person.seen.get(name);
      if (!s) person.seen.set(name, s = { first: Infinity, last: -Infinity, hospital: false, inside: false });
      if (claim.from != null) { s.first = Math.min(s.first, claim.from); s.last = Math.max(s.last, claim.from); }
      if (claim.hospital) s.hospital = true;
      if (inside) s.inside = true;
    }
  }
  const rows = [];
  for (const [id, person] of people) {
    if (!person.any) continue;
    const flags = Object.fromEntries(FLAGS.map(name => [name, 0]));
    for (const [name, s] of person.seen) if (s.inside && (!confirm || s.hospital || s.last - s.first > APART)) flags[name] = 1;
    rows.push({ id, ...scoresOf(flags), ...flags });
  }
  return { rows, leftOut };
}
