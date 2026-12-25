// Checks the pages on KPIs and inspections: node --test tools/tests/*.test.mjs
// The scorecard, the inspection sheet and the record of runs are counted by scripts, and these tests check the counting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { summarize, kindOf } from '../run_record.mjs';
import { LIMITS, scorecard, scorecardHtml, sheet, sheetHtml, recordHtml, lineHtml, gather } from '../quality_report.mjs';

const root = new URL('../../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8'), json = name => JSON.parse(read(name));
const plain = text => text.replaceAll('\\ ', ' ').replace(/&nbsp;|[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');
const numbers = text => [...new Set(plain(text).match(/\d[\d,.]*\d|\d/g) ?? [])].map(number => number.replace(/[.,]$/, ''));
const run = (name, conclusion, created_at, more = {}) => ({ name, conclusion, created_at, head_branch: 'main', status: 'completed', event: 'push', ...more });

test('the record counts the runs on the main branch, by job', () => {
  const record = summarize([
    run('Publish site', 'success', '2026-12-20T10:00:00Z'), run('Publish site', 'failure', '2026-12-19T10:00:00Z'), run('Publish site', 'cancelled', '2026-12-18T10:00:00Z'),
    run('Update the flu forecast', 'success', '2026-12-23T20:37:00Z', { event: 'schedule' }), run('Update the flu forecast', 'failure', '2026-12-24T20:37:00Z', { event: 'schedule' }),
    run('Check the calculator', 'success', '2026-12-21T10:00:00Z'),
    run('Publish site', 'success', '2026-12-22T10:00:00Z', { head_branch: 'more-tools' }),       // another branch
    run('pages build and deployment', 'success', '2026-12-22T10:00:00Z'),                          // GitHub's own job
    run('Publish site', null, '2026-12-25T10:00:00Z', { status: 'in_progress' }),                  // not finished yet
    run('Publish site', 'success', '2026-08-01T10:00:00Z'),                                         // more than 90 days ago
  ], new Date('2026-12-25T12:00:00Z'));
  assert.deepEqual([record.runs, record.passed, record.stopped, record.replaced, record.scheduled, record.scheduledPassed], [6, 3, 2, 1, 2, 1]);
  assert.deepEqual([record.asOf, record.first, record.days], ['2026-12-25', '2026-12-18', 90]);
  assert.deepEqual(record.jobs.map(job => [job.name, job.kind, job.runs, job.passed, job.stopped, job.replaced, job.last, job.lastStopped]), [
    ['Publish site', 'publish', 3, 1, 1, 1, '2026-12-20', '2026-12-19'], ['Check the calculator', 'code', 1, 1, 0, 0, '2026-12-21', null], ['Update the flu forecast', 'data', 2, 1, 1, 0, '2026-12-24', '2026-12-24']]);
  assert.deepEqual(['Publish site', 'Check the trend charts', 'Update the smoke days'].map(kindOf), ['publish', 'code', 'data']);
});

const inputs = (more = {}) => ({
  tests: 212, tools: 11, checked: 11, today: '2026-12-25',
  live: { rows: [{ same: true, numbers: 2 }, { same: true, numbers: 3 }] },
  flu: { through: '2026-12-19', scores: { inside: [.85, .83, .82, .82], n: 19234, live: { ours: .9475, combined: .7201, n: 52 } } },
  smoke: { through: '2026-12-21' }, heat: { through: '2026-12-10' },
  record: { first: '2026-12-18', scheduled: 7, scheduledPassed: 7, runs: 99, passed: 94 },
  audits: { accessibility: { date: '2026-12-24', tool: 'Lighthouse 12 on a phone', pages: 52, at100: 52 }, links: { date: '2026-12-24', links: 4205, broken: 0 } },
  ...more,
});
const status = (card, words) => card.list.find(item => item.name.includes(words));

test('the scorecard says on target only when the target is met', () => {
  const card = scorecard(inputs());
  assert.equal(card.list.length, 12);
  assert.deepEqual([card.on, card.counted], [11, 12]);
  assert.deepEqual([status(card, 'flu counts').now, status(card, 'flu counts').status], ['6 days', 'on']);
  assert.deepEqual([status(card, 'heat data').now, status(card, 'heat data').status], ['15 days', 'on']);          // 45 days are allowed in winter
  assert.deepEqual([status(card, 'baseline').now, status(card, 'baseline').status], ['0.95', 'on']);
  const combined = status(card, 'combined forecast');
  assert.deepEqual([combined.now, combined.status, combined.note], ['1.32', 'off', 'CDC’s combined forecast is ahead after 52 forecasts.']);
  assert.deepEqual([status(card, 'inside the range').now, status(card, 'inside the range').status], ['83%', 'on']);

  // late data, a wrong answer, a missed run, a broken link and a page below 100 each turn one line off
  const late = scorecard(inputs({ flu: { ...inputs().flu, through: '2026-12-05' }, smoke: { through: '2026-12-10' }, live: { rows: [{ same: false, numbers: 2 }, { same: true, numbers: 3 }] },
    record: { ...inputs().record, scheduledPassed: 6 }, audits: { accessibility: { ...inputs().audits.accessibility, at100: 51 }, links: { ...inputs().audits.links, broken: 2 } }, checked: 10 }));
  assert.deepEqual(late.list.filter(item => item.status === 'off').map(item => item.name.split(' ').slice(0, 3).join(' ')),
    ['Numbers that match', 'Tools validated against', 'Age of the', 'Age of the', 'Scheduled runs that', 'Error of the', 'Pages with an', 'Broken internal links']);
  assert.equal(status(late, 'Numbers that match').now, '3 of 5');
  assert.equal(LIMITS.flu, 14);
});

test('the scorecard knows the seasons', () => {
  // In July the flu forecast rests, and the heat data has to be two weeks old at most
  const july = scorecard(inputs({ today: '2026-07-20', heat: { through: '2026-07-01' }, smoke: { through: '2026-07-13' } }));
  assert.deepEqual([status(july, 'flu counts').now, status(july, 'flu counts').status], ['Between seasons', 'wait']);
  assert.deepEqual([status(july, 'heat data').now, status(july, 'heat data').status], ['19 days', 'off']);
  assert.equal(july.counted, 11);
  // Before the first live forecast has been scored there is nothing to say about it
  const early = scorecard(inputs({ flu: { through: '2026-12-19', scores: { ...inputs().flu.scores, live: null } } }));
  assert.deepEqual([status(early, 'baseline').status, status(early, 'combined forecast').status, early.counted, early.on], ['wait', 'wait', 10, 10]);
  // A range that holds far too many counts is off target as well
  const wide = scorecard(inputs({ flu: { ...inputs().flu, scores: { ...inputs().flu.scores, inside: [.95, .94, .93, .92] } } }));
  assert.equal(status(wide, 'inside the range').status, 'off');
});

test('the tables say what the counts say', () => {
  const card = scorecard(inputs()), html = scorecardHtml(card);
  assert.match(html, /<p class="scoresay">11 of 12 KPIs are on target\. Counted on December 25, 2026, when the site was last built\.<\/p>/);
  assert.equal((html.match(/<tr role="row" class="(on|off|wait)">/g) ?? []).length, 12);
  assert.equal((html.match(/class="off"/g) ?? []).length, 1);
  assert.match(html, /<span class="verdict">Off target<\/span><span class="why">CDC’s combined forecast is ahead after 52 forecasts\.<\/span>/);
  const record = json('data/run-record.json'), table = recordHtml(record);
  assert.equal((table.match(/<tr role="row"><th scope="row"/g) ?? []).length, record.jobs.length);
  assert.ok(table.includes(`${record.passed} of ${record.runs} runs passed`));
  assert.equal(record.runs, record.passed + record.stopped + record.replaced);
  assert.match(lineHtml(card, record), /<h3>11 of 12 KPIs on target<\/h3><p><a href="kpis\.qmd">/);
});

test('the inspection sheet is counted from the files of each tool', () => {
  const lines = sheet(), tools = readdirSync(new URL('projects/', root)).filter(name => name.endsWith('.qmd') && /^tool: true$/m.test(read(`projects/${name}`).split('\n---\n')[0]));
  assert.equal(lines.length, tools.length);
  for (const line of lines) {
    assert.ok(existsSync(new URL(`${line.folder}/index.qmd`, root)), line.folder);
    assert.ok(line.checks >= 3, `${line.title} has ${line.checks} checks written up`);
    assert.ok(line.tests >= 4, `${line.title} has ${line.tests} tests`);
    assert.ok(line.python && line.limits, line.title);
  }
  const calculator = lines.find(line => line.folder === 'rate-calculator');
  assert.equal(calculator.tests, readdirSync(new URL('rate-calculator/tests/', root)).filter(name => name.endsWith('.test.mjs')).reduce((sum, name) => sum + (read(`rate-calculator/tests/${name}`).match(/^test\(/gm)).length, 0));
  // The saved tables are the ones that the files give now. Only the scorecard changes from day to day.
  assert.equal(read('templates/inspection-sheet.html'), sheetHtml(lines), 'Run node tools/quality_report.mjs');
  assert.equal(read('templates/run-record.html'), recordHtml(json('data/run-record.json')), 'Run node tools/quality_report.mjs');
  for (const name of ['scorecard.html', 'quality-line.html']) assert.ok(existsSync(new URL(`templates/${name}`, root)), name);
});

test('the scorecard can be counted from the files as they are', async () => {
  const all = await gather('2026-12-25'), card = scorecard(all);
  assert.equal(all.live.rows.filter(row => !row.same).length, 0);
  assert.equal(all.tools, all.checked);
  assert.equal(card.list.length, 12);
  for (const item of card.list) for (const part of ['group', 'name', 'how', 'target', 'now', 'status']) assert.ok(item[part], `${item.name}: ${part}`);
  const audits = json('data/audits.json');
  assert.ok(audits.accessibility.at100 <= audits.accessibility.pages && audits.links.broken >= 0);
  for (const date of [audits.accessibility.date, audits.links.date]) assert.match(date, /^20\d\d-\d\d-\d\d$/);
});

test('a KPI of a project says who used it, with numbers from its own page', () => {
  const pages = readdirSync(new URL('projects/', root)).filter(name => name.endsWith('.qmd')).map(name => ({ name, text: read(`projects/${name}`) }));
  const field = (text, name) => text.split('\n---\n')[0].match(new RegExp(`^${name}: "(.*)"$`, 'm'))?.[1];
  const withKpi = pages.filter(page => field(page.text, 'kpi'));
  assert.ok(withKpi.length >= 6);
  for (const page of withKpi) {
    const use = field(page.text, 'kpi-use'), rest = plain(page.text.split('\n---\n').slice(1).join(' ') + ' ' + (field(page.text, 'number') ?? '') + ' ' + (field(page.text, 'number-label') ?? ''));
    assert.ok(use && use.length > 60, `${page.name} says who used the KPI`);
    for (const number of numbers(use)) assert.ok(rest.includes(number), `${page.name}: ${number} is not on the page`);
  }
  const page = read('kpis.qmd');
  assert.match(page, /^\{\{< include templates\/scorecard\.html >\}\}$/m);
  assert.match(page, /^::: \{#project-kpis\}$/m);
  assert.match(page, new RegExp(`more than ${LIMITS.flu} days old`));
});

test('the page on inspections says what the tests and the jobs do', () => {
  const page = read('inspections.qmd');
  // Two versions that have to agree: the numbers of saved cases and how close they have to be
  assert.match(page, /120 tables to nine digits, and for the trend tool 70 series to six/);
  assert.match(read('rate-calculator/tests/rates.test.mjs'), /assert\.equal\(saved\.length, 120\)[\s\S]*?/); assert.match(read('rate-calculator/tests/rates.test.mjs'), /<= 1e-9 \* /);
  assert.match(read('trend-charts/tests/trends.test.mjs'), /assert\.equal\(saved\.length, 70\)/); assert.match(read('trend-charts/tests/trends.test.mjs'), /<= 1e-6 \* /);
  // The tests that the page names exist under those names
  const names = readdirSync(root, { recursive: true }).filter(name => /tests[\\/][^\\/]+\.test\.mjs$/.test(name) && !name.includes('node_modules')).map(name => read(name)).join('\n');
  for (const name of ['a missing count leaves a gap and not a zero', 'all 53 places are there, with the newest forecast', 'the dictionary has every column of the download', 'a zip file opens, also in Python']) assert.ok(names.includes(`test('${name}'`), name);
  // Every scheduled job checks its result before it saves it
  for (const job of readdirSync(new URL('.github/workflows/', root)).filter(name => /^\s+- cron:/m.test(read(`.github/workflows/${name}`)))) {
    const steps = read(`.github/workflows/${job}`);
    assert.match(steps, /- name: Check (it|them)\n/, job);
    assert.ok(steps.search(/- name: Check (it|them)\n/) < steps.search(/- name: (Save|Share) (it|them|the downloads)/), `${job} checks before it saves`);
  }
  // Each finding is on the page of its tool or on the page about checks, number for number
  const findings = page.split('## Findings and corrective actions')[1].split('\n## ')[0], checks = plain(read('checks.qmd'));
  const rows = [...findings.matchAll(/::: \{\.job\}\n::: \{\.when\}\n\[([^\]]+)\]\(([^)#]+)\)\n:::\n::: \{\.what\}\n### (.+?)\n\n(.+?)\n:::\n:::/gs)];
  assert.equal(rows.length, 6);
  for (const [, name, to, head, body] of rows) {
    assert.ok(existsSync(new URL(to, root)), to);
    for (const number of numbers(head + ' ' + body)) assert.ok(checks.includes(number), `${name}: ${number} is not on the page about checks`);
  }
  for (const include of ['inspection-sheet', 'run-record']) assert.match(page, new RegExp(`^\\{\\{< include templates/${include}\\.html >\\}\\}$`, 'm'));
  assert.match(page, /\{\{< var tests >\}\} automated tests run on each change/);
});

test('the publish job reads the record of runs, and the menu leads to the pages on quality', () => {
  const job = read('.github/workflows/publish.yml');
  assert.match(job, /^ {2}actions: read$/m);
  assert.match(job, /- name: Get the record of runs\n {8}continue-on-error: true\n {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n {8}run: node tools\/run_record\.mjs/);
  assert.ok(job.indexOf('Get the record of runs') < job.indexOf('- name: Build the site'));
  assert.match(read('_quarto.yml'), /- text: "Quality"\n {8}href: checks\.qmd/);
  assert.match(read('templates/menu-es.html'), /Quality: 'Calidad'/);
  for (const [from, to] of [['checks.qmd', 'kpis.qmd'], ['checks.qmd', 'inspections.qmd'], ['kpis.qmd', 'inspections.qmd'], ['inspections.qmd', 'kpis.qmd'], ['about.qmd', 'kpis.qmd'], ['about.qmd', 'inspections.qmd']]) assert.ok(read(from).includes(`(${to}`) || read(from).includes(`href="${to}`), `${from} leads to ${to}`);
});

test('the tables reach the page exactly as the scripts wrote them', () => {
  // Without this line Quarto reads a table in a page again and changes its markup
  for (const name of ['checks.qmd', 'kpis.qmd', 'inspections.qmd']) assert.match(read(name).split('\n---\n')[0], /^html-table-processing: none$/m, name);
  assert.doesNotMatch(read('templates/scorecard.html') + read('assets/live-checks.js'), /class(Name)? ?= ?['"]mark['"]/);
});
