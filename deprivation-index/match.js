// Adds the index to a list of places and years. Nothing here needs the network, and deprivation.py does the same in Python.
import { EMPTY, groups, NONE, STATES } from './data.js';

export const LEVELS = { county: ['county', 'counties', 5], tract: ['census tract', 'census tracts', 11], block_group: ['block group', 'block groups', 12] };
export const COLUMNS = [
  ['readi_us_rank', 'Rank in the country, from 0 (least deprived) to 100 (most deprived)'], ['readi_us_quartile', 'Quarter of the country, from 1 (least deprived) to 4'], ['readi_us_quintile', 'Fifth of the country, from 1 to 5'], ['readi_us_decile', 'Tenth of the country, from 1 to 10'],
  ['readi_state_rank', 'Rank in the state, from 0 to 100'], ['readi_state_quartile', 'Quarter of the state, from 1 to 4'], ['readi_state_quintile', 'Fifth of the state, from 1 to 5'], ['readi_state_decile', 'Tenth of the state, from 1 to 10'],
  ['readi_score', 'The score that the rank comes from. Compare it only within the same five years'], ['readi_years', 'The five years that the index describes'], ['readi_note', 'Why a row has no index, or why it has other years than the ones you asked for'],
];
export const NOTES = { code: 'code not found', broken: 'code damaged by a spreadsheet', year: 'year not found', empty: 'nobody lives there', pr: 'Puerto Rico is not ranked', near: 'nearest years with this code' };
export const span = year => `${year - 4}-${year}`;

// The digits of a Census code. It also reads 1400000US08031004107 and the G0800310004107 of NHGIS.
export function digits(text) {
  const s = String(text ?? '').trim().replace(/\.0+$/, ''); let m;
  if (/^\d(\.\d+)?E\+?\d+$/i.test(s)) return { broken: true };
  if ((m = /US(\d+)$/i.exec(s))) return { code: m[1] };
  if ((m = /^G(\d{2})0(\d{3})0?(\d{4}|\d{6})?(\d)?$/i.exec(s))) return { code: m[1] + m[2] + (m[3] ?? '').padEnd(m[3] ? 6 : 0, '0') + (m[4] ?? '') };
  return /^\d+$/.test(s.replace(/[\s.-]/g, '')) ? { code: s.replace(/[\s.-]/g, '') } : {};
}
// What kind of codes a column holds. Codes that begin with a zero may have lost it, so the longest ones decide.
export function kindOf(list) {
  const some = list.slice(0, 5000).map(digits).filter(d => d.code), long = Math.max(0, ...some.map(d => d.code.length)), state = c => c.slice(0, 2) in STATES || c.startsWith('72');
  const level = { 4: 'county', 5: 'county', 10: 'tract', 11: 'tract', 12: 'block_group', 14: 'block_group', 15: 'block_group' }[long]; if (!level) return null;
  // Eleven digits are a tract, unless they only make sense as block groups without their zero
  if (long === 11 && some.filter(d => state(d.code)).length < some.length / 2) return { level: 'block_group', long: 12 };
  return { level, long: long === 4 ? 5 : long === 10 ? 11 : long === 14 ? 15 : long };
}
export function codeOf(text, { level, long }) {
  const d = digits(text); if (d.broken) return { note: 'broken' }; if (!d.code) return { note: 'code' };
  const c = d.code.length === long - 1 ? '0' + d.code : d.code; if (c.length !== long) return { note: 'code' };
  return c.startsWith('72') ? { note: 'pr' } : { code: c.slice(0, LEVELS[level][2]) };
}
export function yearOf(text) {
  const s = String(text ?? '').trim().replace(/\.0+$/, ''); let m;
  if ((m = /^(\d{4})$/.exec(s)) || (m = /^(\d{4})[-/.]\d/.exec(s)) || (m = /[-/. ,a-z](\d{4})$/i.exec(s)) || (m = /^(\d{4})\d{4}$/.exec(s)) || (m = /\b((?:19|20)\d{2})\b/.exec(s))) { const y = +m[1]; return y >= 1900 && y <= 2100 ? y : NaN; }
  return (m = /^\d{1,2}[-/]\d{1,2}[-/](\d{2})$/.exec(s)) ? +m[1] + (+m[1] > 50 ? 1900 : 2000) : NaN;
}

// The place of a code in a sorted list, or -1
export function place(list, code) {
  let a = 0, b = list.length - 1;
  while (a <= b) { const m = a + b >> 1; if (list[m] === code) return m; if (list[m] < code) a = m + 1; else b = m - 1; }
  return -1;
}
// The releases from the nearest to the furthest. Of two that are as near, the older one comes first.
export const nearest = (releases, want) => [...releases].sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b);
// A release is named by its last year. The five years around 2012 are 2010 to 2014.
export const wanted = (year, rule) => rule === 'ending' ? year : year + 2;

// Which census the codes come from: the one that has the most of them. Of equals, the newest.
export function censusOf(codes, areas) {
  const seen = [...new Set(codes)].slice(0, 20000), share = Object.fromEntries(Object.entries(areas).map(([c, list]) => [c, seen.length ? seen.filter(x => place(list, x) >= 0).length / seen.length : 0]));
  return { share, best: +Object.keys(share).sort((a, b) => share[b] - share[a] || b - a)[0] };
}

// rows: [{ code, year, note }]. releases: the ones that may be used. load(release) gives { list } and what Store.release gives.
export async function match(rows, { releases, rule, load, progress = () => {} }) {
  const open = new Map(), get = async y => { if (!open.has(y)) { open.set(y, await load(y)); progress(open.size); } return open.get(y); };
  for (const r of rows) {
    if (r.note) continue;
    const want = r.release ?? wanted(r.year, rule); let first = true, found = false;
    for (const y of nearest(releases, want)) {
      const t = open.get(y) ?? await get(y), k = place(t.list, r.code), rank = k < 0 ? NONE : t.rank[k];
      if (rank === NONE) { first = false; continue; }
      if (rank === EMPTY) { r.note = 'empty'; r.used = y; } else Object.assign(r, { rank, groups: groups(t.code[k]), stateRank: t.stateRank[k] >= EMPTY ? null : t.stateRank[k], stateGroups: groups(t.stateCode[k]), score: t.score[k] / 1000, used: y, near: !first || y !== want });
      found = true; break;
    }
    if (!found) r.note = 'code';
  }
  return rows;
}

export const cells = r => r.rank === undefined ? [...Array(9).fill(''), r.used ? span(r.used) : '', NOTES[r.note] ?? ''] : [...[r.rank, ...r.groups, r.stateRank, ...r.stateGroups].map(v => v === null ? '' : String(v)), r.score.toFixed(3), span(r.used), r.near ? NOTES.near : ''];
// The list as it came, with the new columns at the end. A title that is already taken gets a number.
export function result(titles, body, rows) {
  const taken = new Set(titles.map(t => t.toLowerCase())), names = COLUMNS.map(([n]) => { let name = n, k = 2; while (taken.has(name)) name = `${n}_${k++}`; return name; });
  return [[...titles, ...names], ...body.map((b, i) => [...titles.map((_, k) => b[k] ?? ''), ...cells(rows[i])])];
}
