// What the lung screening checker shows, as HTML text. The page uses it, and tools/make_lung_example.mjs writes the same text
// for the example into index.qmd, so that the page does not move when the script starts.
import { REASONS, RULES } from './rules.js';
import { SHORT, STATUS, percent, reasonLabel } from './words.js';

export const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const count = n => n.toLocaleString('en-US'), round = v => (v == null ? '' : String(Math.round(v * 100) / 100));
export const SHOWN = 12, MOST = 200;
const ROLE = { id: 'person', age: 'age', status: 'smoking status', packYears: 'pack-years', perDay: 'cigarettes a day', packsPerDay: 'packs a day', years: 'years smoked', started: 'age at starting', quitAge: 'age at quitting', quitYears: 'years since quitting', weight: 'weight' };

/** What the page understood of the table, as paragraphs. */
export function sayHtml(table, own) {
  const read = table.columns.filter(c => c.role).map(c => `${c.name} as the ${ROLE[c.role]}`), unused = table.columns.filter(c => !c.role).map(c => c.name);
  const lines = [`${own ? 'Your table' : 'This example'} has ${count(table.people.length)} ${own ? (table.people.length === 1 ? 'person' : 'people') : 'fictional people'}. I read ${read.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`];
  if (table.has.status) { const st = table.statuses; lines.push(`${count(st.current)} smoke, ${count(st.former)} have quit and ${count(st.never)} never smoked${st.unknown ? `. For ${count(st.unknown)} the status could not be read` : ''}.`); }
  if (unused.length) lines.push(`Not used: ${unused.join(', ')}.`);
  if (table.unread) lines.push(`${count(table.unread)} ${table.unread === 1 ? 'cell is' : 'cells are'} not a number and count as not known.`);
  if (!own) lines.push('Paste your own table to replace it.');
  return lines.map(line => `<p>${esc(line)}</p>`).join('');
}

/** One bar for each rule: the people who are eligible. */
export function rulesHtml(totals) {
  const top = Math.max(1, ...RULES.map(r => totals.rules[r.key].w_eligible + totals.rules[r.key].w_not));
  const line = rule => { const t = totals.rules[rule.key]; return `<li><span>${esc(rule.name)}</span><b><i style="width:${Math.round(1000 * t.w_eligible / top) / 10}%"></i></b><em>${count(t.eligible)}</em><small>${percent(t.share)}</small></li>`; };
  return `<ul>${RULES.filter(r => r.current).map(line).join('')}</ul><p class="earlier">Earlier criteria</p><ul>${RULES.filter(r => !r.current).map(line).join('')}</ul>`;
}

/** Why people are not eligible under one rule. A person can have more than one reason. */
export function reasonsHtml(totals, rule, within) {
  const t = totals.rules[rule.key], rows = REASONS.filter(r => t.why[r] > 0).map(r => [r, t.why[r], t.w_why[r]]).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return `<p class="empty">${t.not ? '' : 'Nobody is ineligible under these criteria.'}</p>`;
  const top = rows[0][2] || 1, all = t.w_not || 1;
  return `<ul>${rows.map(([r, n, w]) => `<li><span>${esc(reasonLabel(r, rule, within))}</span><b><i style="width:${Math.max(2, Math.round(1000 * w / top) / 10)}%"></i></b><em>${count(n)}</em><small>${percent(w / all)}</small></li>`).join('')}</ul>`;
}

/** The first people, with the three current rules. */
export function peopleHtml(rows, more) {
  const rules = RULES.filter(r => r.current), mark = a => `<td class="${a === 'eligible' ? 'on' : a === 'unknown' ? 'what' : ''}">${SHORT[a]}</td>`;
  const head = `<tr><th scope="col">Person</th><th scope="col">Age</th><th scope="col">Smoking</th><th scope="col">Pack-years</th><th scope="col">Years since quitting</th>${rules.map(r => `<th scope="col" class="on">${esc(r.name)}</th>`).join('')}</tr>`;
  const body = rows.slice(0, more ? MOST : SHOWN).map(r => `<tr><th scope="row">${esc(r.id)}</th><td>${round(r.age)}</td><td>${STATUS[r.status] ?? ''}</td><td>${round(r.pack_years)}</td><td>${round(r.years_since_quit)}</td>${rules.map(rule => mark(r[rule.key])).join('')}</tr>`).join('');
  const rest = rows.length > SHOWN ? `<button type="button" class="plainbtn">${more ? 'Show fewer' : `Show ${Math.min(MOST, rows.length) - SHOWN} more`}</button>` : '';
  const all = more && rows.length > MOST ? `<p class="help">The download has all ${count(rows.length)} people.</p>` : '';
  return `<table><thead>${head}</thead><tbody>${body}</tbody></table>${rest}${all}`;
}
