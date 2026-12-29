// Checks the references that the tools give: node --test tools/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reference } from '../../assets/cite.js';

const root = new URL('../../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8');
const day = new Date(2027, 0, 5), tool = { title: 'Heat wave finder', path: 'heat-waves/', year: '2026', key: 'rosales-heat-wave-finder' };

// The folders with a tool. The folder es holds the home page in Spanish, which is not a tool.
const toolFolders = () => [...read('_quarto.yml').matchAll(/"([a-z-]+)\/index\.qmd"/g)].map(m => m[1]).filter(folder => folder !== 'es');

test('a reference reads well in every style', () => {
  const en = reference(tool, day, false), es = reference({ ...tool, title: 'Calculadora de tasas', path: 'calculadora-de-tasas/' }, day, true);
  assert.equal(en.first, 'Rosales O. Heat wave finder. 2026. Accessed January 5, 2027. https://omar-rosales.github.io/heat-waves/');
  assert.equal(en.apa, 'Rosales, O. (2026). Heat wave finder [Web application]. https://omar-rosales.github.io/heat-waves/');
  assert.equal(es.first, 'Rosales O. Calculadora de tasas [Internet]. 2026 [citado el 5 de enero de 2027]. Disponible en: https://omar-rosales.github.io/calculadora-de-tasas/');
  assert.match(en.bibtex, /^@misc\{rosales-heat-wave-finder,\n  author = \{Rosales, Omar\},/);
  assert.match(en.ris, /^TY  - COMP\r\nAU  - Rosales, Omar\r\n.*Y2  - 2027\/01\/05\r\n.*ER  - \r\n$/s);
  assert.match(reference({ ...tool, kind: 'data' }, day, false).apa, /\[Data set\]/);
});

test('every tool says how to cite it, with its own address', () => {
  const folders = toolFolders();
  assert.ok(folders.length >= 6);
  for (const folder of folders) {
    const page = read(`${folder}/index.qmd`), box = page.match(/<div class="citing" data-title="([^"]+)" data-path="([^"]+)"[^>]*data-year="(\d{4})" data-key="([^"]+)">/);
    assert.ok(box, folder);
    assert.equal(box[2], `${folder}/`);
    assert.ok(page.includes(`Rosales O. ${box[1]}`) && page.includes(`https://omar-rosales.github.io/${folder}/</p>`), folder);
    const under = page.slice(page.indexOf('{#cite}')).match(/\]\(#([a-z-]+)\)/)[1];
    assert.ok([...page.matchAll(/^## (.+)$/gm)].some(m => (m[1].match(/\{#([a-z-]+)\}/)?.[1] ?? m[1].toLowerCase().replaceAll(' ', '-')) === under), `${folder} points to #${under}`);
  }
});

test('every tool says what people may do with it', () => {
  const folders = toolFolders(), repo = 'https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/';
  for (const folder of folders) {
    const page = read(`${folder}/index.qmd`), cite = page.slice(page.indexOf('{#cite}'));
    assert.ok(cite.includes(`](${repo}LICENSE)`), `${folder} names the license of the code`);
    if (page.includes('/releases/download/')) assert.match(cite, ['drive-times', 'dialysis-drive-times'].includes(folder) ? /opendatacommons\.org\/licenses\/odbl/ : /creativecommons\.org\/licenses\/by\/4\.0/, `${folder} names the license of the data`);
  }
  assert.match(read('LICENSE'), /^MIT License\n\nCopyright \(c\) 2026 Omar Rosales\n/);
  assert.match(read('LICENSE-DATA'), /^Attribution 4\.0 International\n/);
  for (const folder of ['drive-times', 'dialysis-drive-times']) assert.match(read(`${folder}/LICENSE-DATA`), /^## ODC Open Database License \(ODbL\)\n/);
});

test('every Python file that people save has its copyright line', () => {
  const files = [...read('tools.qmd').matchAll(/blob\/main\/([a-z_/-]+\.py)"/g)].map(m => m[1]);
  assert.ok(files.length >= 11, String(files.length));
  for (const file of files) assert.match(read(file).slice(0, 2600), /\nCopyright \(c\) 2026 Omar Rosales\. (MIT License|Licencia MIT), https:\/\/github\.com\/Omar-Rosales\/omar-rosales\.github\.io\/blob\/main\/LICENSE\n"""/, file);
});

test('every tool says that it can be fitted to other data, and asks to leave patients out of the message', () => {
  const folders = toolFolders();
  for (const folder of folders) {
    const page = read(`${folder}/index.qmd`), part = page.match(/^## .+ \{#adapta?r?\}$([\s\S]+?)(?=^## )/m)?.[1];
    assert.ok(part, folder);
    assert.match(part, /\]\(mailto:omar\.rosales@cuanschutz\.edu\?subject=[\w%-]+\)/, folder);
    assert.match(part, /leave patient data out|no pongas datos de pacientes/, folder);
  }
});
