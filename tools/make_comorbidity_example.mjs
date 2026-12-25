// Writes what the comorbidity calculator shows for its example into comorbidity/index.qmd, between the marks that are there.
// The page then looks the same before and after its script starts. Run it after changing the example, the sentences or the scores:
//   node tools/make_comorbidity_example.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { score } from '../comorbidity/score.js';
import { readClaims } from '../comorbidity/table.js';
import { barHead, barsHtml, esc, peopleHtml, sayHtml } from '../comorbidity/view.js';
import { EXAMPLE, methods, setLine, summary } from '../comorbidity/words.js';

export function parts() {
  const table = readClaims(EXAMPLE), set = { version: 'date', confirm: true, has: table.has, months: 12 }, { rows } = score(table.claims, set);
  return { say: sayHtml(table, false), setline: esc(setLine(set)), sum: esc(summary(rows, 'nci')), barhead: esc(barHead('nci')), bars: barsHtml(rows, 'nci'), people: peopleHtml(rows, 'nci', false), methods: esc(methods(set)) };
}

export function fill(text, made = parts()) {
  for (const [name, html] of Object.entries(made)) {
    const a = text.indexOf(`<!--${name}-->`), b = text.indexOf(`<!--/${name}-->`);
    if (a < 0 || b < a) throw new Error(`index.qmd has no place for ${name}`);
    text = text.slice(0, a + name.length + 7) + html + text.slice(b);
  }
  return text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../comorbidity/index.qmd', import.meta.url), text = readFileSync(file, 'utf8'), next = fill(text);
  if (next !== text) writeFileSync(file, next);
  console.log(next === text ? 'The example on the page is up to date.' : 'Wrote the example into comorbidity/index.qmd.');
}
