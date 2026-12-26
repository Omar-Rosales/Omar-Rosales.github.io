// Writes what the lung screening checker shows for its example into lung-screening/index.qmd, between the marks that are there.
// The page then looks the same before and after its script starts. Run it after changing the example, the sentences or the rules:
//   node tools/make_lung_example.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RULES, check } from '../lung-screening/rules.js';
import { readPeople } from '../lung-screening/table.js';
import { esc, peopleHtml, reasonsHtml, rulesHtml, sayHtml } from '../lung-screening/view.js';
import { EXAMPLE, changes, methods, setLine, summary } from '../lung-screening/words.js';
import { fill } from './make_comorbidity_example.mjs';

export function parts() {
  const table = readPeople(EXAMPLE), { rows, totals } = check(table.people), set = { within: true, weighted: false, has: table.has };
  return { say: sayHtml(table, false), setline: esc(setLine(set)), sum: esc(summary(totals)), rules: rulesHtml(totals), changes: esc(changes(totals)), reasons: reasonsHtml(totals, RULES[0], true), people: peopleHtml(rows, false), methods: esc(methods(set)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../lung-screening/index.qmd', import.meta.url), text = readFileSync(file, 'utf8'), next = fill(text, parts());
  if (next !== text) writeFileSync(file, next);
  console.log(next === text ? 'The example on the page is up to date.' : 'Wrote the example into lung-screening/index.qmd.');
}
