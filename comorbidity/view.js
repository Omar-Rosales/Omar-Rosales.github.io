// What the comorbidity calculator shows, as HTML text. The page uses it, and tools/make_comorbidity_example.mjs writes the same text
// for the example into index.qmd, so that the page does not move when the script starts.
import { CODES } from './codes.js';
import { PREFIX, SCORES } from './score.js';
import { INDEX, NAMES, SHORT, labelOf, shown } from './words.js';

export const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const count = n => n.toLocaleString('en-US');
export const SHOWN = 12, MOST = 200;
const ROLE = { id: 'person', code: 'diagnosis codes', from: 'start of the claim', thru: 'end of the claim', type: 'type of claim', index: 'index date', windowStart: 'start of the window', windowEnd: 'end of the window' };

/** What the page understood of the table, as paragraphs. */
export function sayHtml(table, own) {
  const roles = table.columns.filter(c => c.role), unused = table.columns.filter(c => !c.role).map(c => c.name);
  const read = [...new Set(roles.map(c => c.role))].map(role => `${roles.filter(c => c.role === role).map(c => c.name).join(', ')} as the ${ROLE[role]}`);
  const lines = [`${own ? 'Your table' : 'This example of six fictional people'} has ${count(table.claims.length)} claims. I read ${read.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`];
  if (unused.length) lines.push(`Not used: ${unused.join(', ')}.`);
  if (table.has.type) {
    const hospital = [...table.types].filter(([, h]) => h).map(([t]) => t || 'empty');
    lines.push(hospital.length ? `Hospital claims are those of type ${hospital.join(', ')}.` : 'No type of claim says hospital stay, so no claim counts as one. A hospital type begins with M, IP, inpatient or hospital.');
  }
  if (!own) lines.push('Paste your own table to replace it.');
  return lines.map(line => `<p>${esc(line)}</p>`).join('');
}

export const barHead = index => `${index === 'nci' ? 'The 16 conditions of the NCI index' : `The ${Object.keys(CODES[index].labels).length} ${INDEX[index].name} conditions`}, by how many people have them`;

/** One bar for each condition that somebody has, the most common first. */
export function barsHtml(rows, index) {
  const flags = Object.keys(CODES[index].labels).map(name => `${PREFIX[index]}_${name}`);
  const counts = flags.map(f => [f, rows.filter(r => r[f]).length]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!counts.length) return '<p class="empty">None of these conditions was found.</p>';
  const top = counts[0][1];
  return `<ul>${counts.map(([flag, n]) => `<li><span>${esc(labelOf(flag))}</span><b><i style="width:${Math.max(2, Math.round(1000 * n / top) / 10)}%"></i></b><em>${count(n)}</em><small>${Math.round(100 * n / rows.length)}%</small></li>`).join('')}</ul>`;
}

/** The scores of the first people, with the two scores of the chosen index marked. */
export function peopleHtml(rows, index, more) {
  const on = s => (INDEX[index].scores.includes(s) ? ' class="on"' : '');
  const head = `<tr><th scope="col">Person</th>${SCORES.map(s => `<th scope="col" title="${esc(NAMES[s])}"${on(s)}>${esc(SHORT[s])}</th>`).join('')}</tr>`;
  const body = rows.slice(0, more ? MOST : SHOWN).map(r => `<tr><th scope="row">${esc(r.id)}</th>${SCORES.map(s => `<td${on(s)}>${shown(s, r[s])}</td>`).join('')}</tr>`).join('');
  const rest = rows.length > SHOWN ? `<button type="button" class="plainbtn">${more ? 'Show fewer' : `Show ${Math.min(MOST, rows.length) - SHOWN} more`}</button>` : '';
  const all = more && rows.length > MOST ? `<p class="help">The download has all ${count(rows.length)} people.</p>` : '';
  return `<table><thead>${head}</thead><tbody>${body}</tbody></table>${rest}${all}`;
}
