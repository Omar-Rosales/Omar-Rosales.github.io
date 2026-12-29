// Counts a few facts about the site and writes them to _variables.yml, so that pages can state them without anyone typing them in:
// how many tests, tools, data sets and papers there are, and how far each data set goes. Quarto runs this before it builds the site.
//
//   node tools/site_facts.mjs                   counts everything that can be counted from the files
//   node tools/site_facts.mjs --tests out.txt   also takes the number of tests from the output of a real test run
//
// A page uses a fact as {{< var tests >}}. The number of tests is only known after they ran, so without --tests it stays as it was.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8'), json = name => JSON.parse(read(name));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const day = iso => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };

// The number that node prints at the end of a test run, as in "# tests 202" with "# fail 0"
export function testsIn(output) {
  const ran = output.match(/^# tests (\d+)$/m), failed = output.match(/^# fail (\d+)$/m);
  if (!ran || !failed) throw new Error('This is not the output of a test run');
  if (+failed[1]) throw new Error(`${failed[1]} tests failed, so the number of tests is not written`);
  return +ran[1];
}

export function facts(before = {}) {
  const front = name => read(name).split('\n---\n')[0];
  const projects = readdirSync(new URL('projects/', root)).filter(name => name.endsWith('.qmd')).map(name => front(`projects/${name}`));
  const papers = read('data/publications.yml'), flu = json('flu-forecast/data/index.json'), smoke = json('smoke-days/data/index.json');
  const releases = json('deprivation-index/data/index.json').releases, last = Math.max(...releases);
  const jobs = readdirSync(new URL('.github/workflows/', root)).filter(name => /^\s+- cron:/m.test(read(`.github/workflows/${name}`)));
  return {
    tests: before.tests ?? 0,
    'model-tests': (read('flu-forecast/tests/test_model.py').match(/^ {4}def test_/gm) ?? []).length,
    tools: projects.filter(text => /^tool: true$/m.test(text)).length,
    projects: projects.filter(text => !/^tool: true$/m.test(text)).length,
    datasets: Object.keys(json('tools/site-data.json').datasets).length,
    papers: (papers.match(/^- /gm) ?? []).length,
    journals: new Set([...papers.matchAll(/^\s+journal: (.+)$/gm)].map(found => found[1].trim().replace(/^["']|["']$/g, ''))).size,
    jobs: jobs.length,
    'flu-through': day(flu.through),
    'heat-through': day(json('heat-waves/data/now.json').through),
    'cold-through': day(json('cold-waves/data/now.json').through),
    'smoke-through': day(smoke.through),
    'deprivation-last': `${last - 4} to ${last}`,
    'light-last': json('light-at-night/data/index.json').last,
    'drive-last': json('drive-times/data/index.json').last,
  };
}

const quoted = value => typeof value === 'number' ? String(value) : JSON.stringify(value);
export const asYaml = all => '# Written by tools/site_facts.mjs each time the site is built. Do not edit by hand.\n'
  + Object.entries(all).map(([name, value]) => `${name}: ${quoted(value)}`).join('\n') + '\n';
export const fromYaml = text => Object.fromEntries([...text.matchAll(/^([a-z-]+): (.+)$/gm)].map(([, name, value]) => [name, JSON.parse(value)]));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('_variables.yml', root), before = existsSync(file) ? fromYaml(readFileSync(file, 'utf8')) : {};
  const at = process.argv.indexOf('--tests');
  if (at > 0) before.tests = testsIn(readFileSync(process.argv[at + 1], 'utf8'));
  const now = facts(before), text = asYaml(now);
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
  console.log(`Site facts: ${now.tests} tests, ${now.tools} tools, ${now.datasets} data sets, ${now.papers} papers. Flu through ${now['flu-through']}.`);
}
