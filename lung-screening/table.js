// Reads a pasted table of people for the lung screening checker: which column is what, and the numbers of each person.
import { statusOf } from './rules.js';

const number = value => { const t = String(value ?? '').trim().replace(/(\d),(?=\d{3}(\D|$))/g, '$1'); return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? +t : null; };

/** What a column is, by its name. The order matters: "age_quit" is an age at quitting and not the age of the person. */
export function roleOf(name) {
  const words = String(name).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), j = words.join(''), has = w => words.includes(w);
  const years = /y(ea)?rs?/.test(j), age = has('age') || /^age|age$/.test(j) && !/average|percentage|package|usage|stage|dosage/.test(j);
  if (/pack.?y|pkyr/.test(j) || j === 'py') return 'packYears';
  if (/pack|ppd/.test(j)) return 'packsPerDay';
  if (/cig|cpd|lcsnumcg/.test(j)) return 'perDay';
  if (/since|ysq/.test(j) || (/quit|stop|cessation/.test(j) && years && !age)) return 'quitYears';
  if ((age && /quit|stop|last/.test(j)) || j === 'lcslast') return 'quitAge';
  if ((age && /start|beg|first|init/.test(j)) || j === 'lcsfirst') return 'started';
  if ((years && /smok/.test(j)) || /duration/.test(j)) return 'years';
  if (/weight|wt$|^wt/.test(j) && !/body|kg|lbs?$|pound|weight2/.test(j)) return 'weight';
  if (/id$|patient|person|member|subject|mrn|respondent|^case/.test(j)) return 'id';
  if (/status|smok|smk/.test(j)) return 'status';
  if (age) return 'age';
  return null;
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
 * The people of a pasted table. The first line names the columns.
 * Returns { people, columns: [{ name, role }], has: { role: true }, statuses: { current, former, never, unknown }, unread } or { error }.
 */
export function readPeople(text) {
  const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim());
  if (lines.length < 2) return { error: 'empty' };
  const mark = lines[0].includes('\t') ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const names = cells(lines[0], mark), seen = new Set();
  const columns = names.map(name => { const role = roleOf(name); if (!role || seen.has(role)) return { name, role: null }; seen.add(role); return { name, role }; });
  const at = role => columns.findIndex(c => c.role === role), has = Object.fromEntries([...seen].map(r => [r, true]));
  if (at('age') < 0) return { error: 'age', columns };
  if (!has.packYears && !((has.perDay || has.packsPerDay) && (has.years || has.started))) return { error: 'smoking', columns };
  const statuses = { current: 0, former: 0, never: 0, unknown: 0 }; let unread = 0;
  const people = lines.slice(1).map((line, i) => {
    const row = cells(line, mark), p = { id: at('id') >= 0 && row[at('id')] ? row[at('id')] : String(i + 1) };
    for (const role of ['age', 'packYears', 'perDay', 'packsPerDay', 'years', 'started', 'quitAge', 'quitYears', 'weight']) {
      if (at(role) < 0) continue;
      const raw = row[at(role)] ?? ''; p[role] = number(raw);
      if (p[role] == null && raw.trim() && !/^(na|n\/a|nan|null|\.|-|missing)$/i.test(raw.trim())) unread++;
    }
    if (has.status) { p.status = statusOf(row[at('status')]); statuses[p.status ?? 'unknown']++; }
    return p;
  });
  return { people, columns, has, statuses, unread };
}
