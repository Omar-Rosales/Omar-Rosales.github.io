// Reads a pasted table of claims: which column is what, the dates, and the codes of each claim.
import { day, isHospital, windowBefore } from './score.js';

// What a column is, by its name. The order matters: "dx_date" is a date and not a diagnosis code.
const ROLES = [
  ['index', /index|(dx|diag|diagnosis).*(date|dt)|(date|dt).*(dx|diag)/],
  ['windowStart', /window.*(start|begin|from)|^start(date|dt)?$/],
  ['windowEnd', /window.*(end|thru|to)|^end(date|dt)?$/],
  ['thru', /thru|through|dischar|dschrg|claimend/],
  ['from', /from|admit|admsn|admission|service|claimstart|claimdate|^date$|^dt$/],
  ['type', /type|source|setting|^file/],
  ['id', /id$|patient|person|member|subject|mrn|^case|^bene/],
  ['code', /dx|diag|dgns|icd|code/],
];
export const roleOf = name => { const plain = name.toLowerCase().replace(/[^a-z0-9]/g, ''); return ROLES.find(([, words]) => words.test(plain))?.[0] ?? null; };

/** A date written as 2019-06-17, 20190617 or 6/17/2019, as a day number, or null. */
export function readDate(text) {
  const t = String(text ?? '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t) ?? /^(\d{4})(\d{2})(\d{2})$/.exec(t), y, mo, d;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) [y, mo, d] = [+m[3], +m[1], +m[2]];
  else return null;
  const n = day(y, mo, d), back = new Date(n * 864e5);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? n : null;
}

function cells(line, mark) {
  if (mark !== ',' || !line.includes('"')) return line.split(mark).map(c => c.trim());
  const out = []; let cell = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) { if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
    else if (ch === '"') quoted = true; else if (ch === ',') { out.push(cell.trim()); cell = ''; } else cell += ch;
  }
  return [...out, cell.trim()];
}

/**
 * The claims of a pasted table. The first line names the columns.
 * Returns { claims, columns: [{ name, role }], has: { dates, type, window }, types: Map(text → hospital or not), badDates, error }.
 */
export function readClaims(text, { months = 12 } = {}) {
  const lines = String(text ?? '').split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) return { claims: [], error: 'empty' };
  const mark = lines[0].includes('\t') ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const names = cells(lines[0], mark), taken = new Set();
  const columns = names.map(name => {
    let role = roleOf(name);
    if (role && role !== 'code') { if (taken.has(role)) role = null; else taken.add(role); }
    return { name, role };
  });
  const at = role => columns.findIndex(c => c.role === role), codeAt = columns.flatMap((c, i) => c.role === 'code' ? [i] : []);
  if (at('id') < 0) return { claims: [], columns, error: 'id' };
  if (!codeAt.length) return { claims: [], columns, error: 'code' };
  if (at('thru') >= 0 && at('from') < 0) columns[at('thru')].role = 'from';          // a single date is the date of the claim
  const [id, from, thru, type, index, ws, we] = ['id', 'from', 'thru', 'type', 'index', 'windowStart', 'windowEnd'].map(at);
  const has = { dates: from >= 0, type: type >= 0, window: from >= 0 && (index >= 0 || (ws >= 0 && we >= 0)), index: index >= 0 };
  const claims = [], types = new Map();
  let badDates = 0;
  for (const line of lines.slice(1)) {
    const c = cells(line, mark);
    if (!c[id]) continue;
    const claim = { id: c[id], codes: codeAt.flatMap(i => (c[i] ?? '').split(/[\s;|]+/).filter(Boolean)), from: null, thru: null, hospital: false, start: null, end: null };
    if (from >= 0) { claim.from = readDate(c[from]); claim.thru = thru >= 0 ? readDate(c[thru]) : null; if (claim.from == null) badDates++; }
    if (type >= 0) { claim.hospital = isHospital(c[type]); types.set(c[type] ?? '', claim.hospital); }
    if (has.window) {
      if (index >= 0) { const n = readDate(c[index]); if (n != null) [claim.start, claim.end] = windowBefore(n, months); else claim.from = null; }
      else { claim.start = readDate(c[ws]); claim.end = readDate(c[we]); if (claim.start == null || claim.end == null) claim.from = null; }
    }
    claims.push(claim);
  }
  return { claims, columns, has, types, badDates, error: claims.length ? null : 'empty' };
}
