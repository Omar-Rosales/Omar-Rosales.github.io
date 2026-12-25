// Checks the pages that show how the work is checked and which skills it used: node --test tools/tests/*.test.mjs
// These pages make claims, so each claim has to match the page it comes from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { day, testsIn, facts, asYaml, fromYaml } from '../site_facts.mjs';
import { CHECKS, runAll, verdict } from '../../assets/live-checks.js';
import { html as liveTable } from '../make_live_checks.mjs';

const root = new URL('../../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8');
const plain = text => text.replaceAll('\\ ', ' ').replace(/&nbsp;|[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');
const numbers = text => [...new Set(plain(text).match(/\d[\d,.]*\d|\d/g) ?? [])];
const slug = name => 'skill-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const projects = readdirSync(new URL('projects/', root)).filter(name => name.endsWith('.qmd')).map(name => read(`projects/${name}`).split('\n---\n')[0]);

test('the number of tests comes from a real test run', () => {
  assert.equal(testsIn('TAP version 13\n# tests 207\n# suites 0\n# pass 207\n# fail 0\n'), 207);
  assert.throws(() => testsIn('# tests 207\n# pass 206\n# fail 1\n'), /1 tests failed/);
  assert.throws(() => testsIn('all good'), /not the output of a test run/);
  assert.equal(day('2026-12-19'), 'December 19, 2026');
  assert.equal(day('2027-01-02'), 'January 2, 2027');
});

test('the facts are counted from the files, and the saved copy has every one of them', () => {
  const now = facts({ tests: 207 });
  assert.equal(now.tests, 207);
  assert.equal(now.tools, projects.filter(text => /^tool: true$/m.test(text)).length);
  assert.equal(now.tools + now.projects, projects.length);
  for (const name of ['model-tests', 'tools', 'projects', 'datasets', 'papers', 'journals', 'jobs']) assert.ok(Number.isInteger(now[name]) && now[name] > 0, name);
  assert.ok(now.journals <= now.papers);
  for (const name of ['flu-through', 'heat-through', 'smoke-through']) assert.match(now[name], /^[A-Z][a-z]+ \d{1,2}, 20\d\d$/, name);
  assert.match(now['deprivation-last'], /^20\d\d to 20\d\d$/);
  assert.deepEqual(fromYaml(asYaml(now)), now);

  const saved = fromYaml(read('_variables.yml'));
  assert.deepEqual(Object.keys(saved), Object.keys(now));
  assert.ok(saved.tests > 0, 'the saved number of tests');
});

test('a page only uses facts that exist', () => {
  const saved = fromYaml(read('_variables.yml')), pages = ['index.qmd', 'checks.qmd', 'experience.qmd', 'about.qmd', 'tools.qmd', 'kpis.qmd', 'inspections.qmd', 'cv.qmd'];
  let used = 0;
  for (const page of pages) for (const [, name] of read(page).matchAll(/\{\{< var ([a-z-]+) >\}\}/g)) { used += 1; assert.ok(name in saved, `${page} uses ${name}`); }
  assert.ok(used >= 5, 'the pages use the counted facts');
  assert.match(read('_quarto.yml'), /^ {2}pre-render:\n {4}- node tools\/site_facts\.mjs\n {4}- node tools\/quality_report\.mjs$/m);
  assert.match(read('.github/workflows/publish.yml'), /node tools\/site_facts\.mjs --tests "\$RUNNER_TEMP\/tests\.txt"/);
});

test('every check on the checks page is on the project page it points to', () => {
  const page = read('checks.qmd');
  const rows = [...page.matchAll(/::: \{\.job\}\n::: \{\.when\}\n\[([^\]]+)\]\(([^)#]+)(#[^)]*)?\)\n:::\n::: \{\.what\}\n### (.+?)\n\n(.+?)\n:::\n:::/gs)];
  const checks = rows.filter(([, , to]) => to.startsWith('projects/'));
  assert.equal(checks.length, facts().tools, 'one row for each tool');
  for (const [, name, to, mark, head, body] of checks) {
    assert.equal(mark, '#how-it-was-checked', name);
    const source = read(to);
    assert.match(source, /^## How it was checked$/m, to);
    assert.match(source, /^tool: true$/m, to);
    for (const number of numbers(head + ' ' + body)) assert.ok(plain(source).includes(number.replace(/[.,]$/, '')), `${name}: ${number} is not on ${to}`);
  }
  // The rows about schedules lead to the tools themselves, and the files to read first are files that exist
  const code = 'https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/', others = rows.filter(([, , to]) => !to.startsWith('projects/'));
  for (const [, name, to] of others.filter(([, , to]) => !to.startsWith('https:'))) assert.ok(existsSync(new URL(to, root)), `${name}: ${to}`);
  const files = others.filter(([, , to]) => to.startsWith('https:'));
  assert.equal(files.length, 4);
  for (const [, name, to] of files) {
    assert.ok(to.startsWith(code), to);
    assert.equal(name, to.slice(code.length), 'the link text is the path of the file');
    assert.ok(existsSync(new URL(name, root)), `${name} is not a file`);
  }
  // The test that the page shows is the real one
  const shown = page.match(/```python\n(def test_it_never_looks_ahead[\s\S]+?)```/)[1].trimEnd().split('\n').map(line => line.trim());
  const real = read('flu-forecast/tests/test_model.py');
  for (const line of shown) assert.ok(real.includes(line), `not in the flu tests: ${line}`);
});

test('the four checks on the home page are on the checks page and on their project pages', () => {
  const home = read('index.qmd'), page = plain(read('checks.qmd').replaceAll('\u2019', "'"));
  const shown = [...home.matchAll(/<li><h3>(.+?)<\/h3><p><a href="(projects\/[a-z-]+\.qmd)#how-it-was-checked">(.+?)<\/a><\/p><\/li>/g)];
  assert.equal(shown.length, 4);
  for (const [, head, to, name] of shown) {
    assert.ok(page.includes(`(${to}#how-it-was-checked)`), `${name} is on the checks page`);
    for (const number of numbers(head)) {
      assert.ok(plain(read(to)).includes(number), `${name}: ${number} is not on ${to}`);
      assert.ok(page.includes(number), `${name}: ${number} is not on the checks page`);
    }
  }
  assert.match(home, /<a href="omar-rosales-cv\.pdf">Download my CV<\/a><a href="checks\.qmd">How the work is checked<\/a>/);
});

test('each skill on the home page leads to a row of the skills list', () => {
  const template = read('templates/skills.ejs'), home = read('index.qmd');
  const families = [...template.matchAll(/\['([^']+)', '(methods|data|kpi)', (\/.+?\/i?)\]/g)].map(([, name, field, words]) => ({ name, field, words: new RegExp(words.replace(/^\/|\/i?$/g, ''), 'i') }));
  assert.equal(families.length, 13);
  const field = (text, name) => text.match(new RegExp(`^${name}: "?(.*?)"?$`, 'm'))?.[1] ?? '';
  const rows = new Set(['skill-also']);
  for (const { name, field: from, words } of families) {
    const used = projects.filter(text => words.test(field(text, from)));
    assert.ok(used.length >= 2, `${name} has ${used.length} projects`);
    rows.add(slug(name));
  }
  const tools = new Map();
  for (const text of projects) for (const tool of field(text, 'tools').split(',').map(part => part.trim()).filter(Boolean)) tools.set(tool, (tools.get(tool) ?? 0) + 1);
  for (const [tool, count] of tools) if (count > 1) rows.add(slug(tool));
  const links = [...home.matchAll(/\]\(experience\.qmd#(skill-[a-z0-9-]+)\)/g)].map(found => found[1]);
  assert.equal(links.length, 17);
  for (const to of links) assert.ok(rows.has(to), `no row for ${to}`);
  // A project counts under Census data only when it names a census or the American Community Survey
  const census = families.find(({ name }) => name.startsWith('Census')).words;
  assert.ok(!census.test('Census tract vaccination data from Harris County Public Health'));
  assert.ok(census.test('2010 and 2020 Census') && census.test('American Community Survey'));
  assert.match(read('experience.qmd'), /^## Skills, with the work behind them \{#skills\}$/m);
});

test('the checks that run in a visitor\'s browser all give the published answers', async () => {
  const result = await runAll();
  assert.equal(result.rows.length, CHECKS.reduce((sum, check) => sum + check.rows.length, 0));
  for (const row of result.rows) assert.equal(row.answer, row.published, row.key);
  assert.match(verdict(result), /^All 29 numbers match the published ones\. Your browser worked them out just now, in /);
  // A wrong answer is counted and said, and one that cannot be worked out does not stop the rest
  const broken = await runAll([{ id: 'x', rows: [{ published: '1.0', numbers: 1, answer: () => '1.1' }, { published: '2', numbers: 1, answer: () => { throw new Error('no'); } }, { published: '3', numbers: 1, answer: async () => '3' }] }]);
  assert.deepEqual(broken.rows.map(row => [row.key, row.answer, row.same]), [['x-0', '1.1', false], ['x-1', null, false], ['x-2', '3', true]]);
  assert.equal(verdict(broken), '1 of 3 answers match the published ones in this browser. The ones that differ are marked.');
  assert.match(verdict({ rows: result.rows, seconds: 2.34 }), /in 2\.3 seconds\.$/);
});

test('the checks use the same inputs as the tools\' own tests', () => {
  const live = read('assets/live-checks.js'), rates = read('rate-calculator/tests/rates.test.mjs');
  for (const name of ['seerCases', 'seerPeople', 'fayCases', 'fayBirths']) {
    const list = live.match(new RegExp(`const ${name} = (\\[.+\\]);`))[1];
    assert.ok(rates.includes(list), `${name} is not in the rate calculator's tests`);
  }
  // NCI's sample data, number for number
  const column = (file, keep, name) => read(`trend-charts/tests/${file}`).trim().split('\n').slice(1).map(line => line.split(',')).filter(keep).map(cells => cells.at(name === 'rates' ? -2 : -1)).join(', ');
  for (const name of ['rates', 'errors']) {
    assert.ok(live.includes(`${name}: [${column('nci_sex_2000_2021.csv', cells => cells[0] === 'Male and female', name)}]`), `both, ${name}`);
    assert.ok(live.includes(`${name}: [${column('nci_race_sex_2000_2021.csv', cells => cells[0] === 'Black' && cells[1] === 'Female', name)}]`), `Black women, ${name}`);
  }
  // and the same code that the tools' pages load
  assert.match(live, /from '\.\.\/rate-calculator\/rates\.js';/); assert.match(live, /from '\.\.\/trend-charts\/trends\.js';/);
  assert.match(read('rate-calculator/page.js'), /from '\.\/rates\.js'/); assert.match(read('trend-charts/page.js'), /from '\.\/trends\.js'/);
});

test('the table of live checks on the page is the one that the checks make', () => {
  assert.equal(read('templates/live-checks.html'), liveTable, 'Run node tools/make_live_checks.mjs');
  assert.match(read('checks.qmd'), /^\{\{< include templates\/live-checks\.html >\}\}$/m);
  for (const check of CHECKS) for (const [at, row] of check.rows.entries()) assert.ok(liveTable.includes(`data-row="${check.id}-${at}"><span class="hold" aria-hidden="true">${row.published} Same</span>`), `${check.id}-${at}`);
  assert.match(liveTable, /There are 29 numbers to match\./);
});

test('a page with a list made by a template does not load a math library from another site', () => {
  // Quarto adds MathJax from a CDN to such pages unless the page says that it has no formulas
  for (const name of readdirSync(root).filter(name => name.endsWith('.qmd'))) {
    const front = read(name).split('\n---\n')[0];
    if (/^listing:/m.test(front)) assert.match(front, /^html-math-method: plain$/m, name);
  }
});
