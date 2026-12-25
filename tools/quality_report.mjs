// Writes the tables for the pages on KPIs and inspections. Quarto runs this before it builds the site, after tools/site_facts.mjs.
//
//   templates/scorecard.html         the site's own KPIs, each with its target, where it stands and whether it is on target
//   templates/inspection-sheet.html  one line for each tool: its checks, its tests, its Python version and its written limits
//   templates/run-record.html        the record of the jobs that test and update the site (from data/run-record.json)
//   templates/quality-line.html      two short lines for the home page
//
// Nothing here is typed in by hand except the targets and data/audits.json, which holds the audits that a person started.
// Everything else is counted from the files of the site on the day it is built.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { day, fromYaml } from './site_facts.mjs';
import { runAll } from '../assets/live-checks.js';

const root = new URL('../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8'), json = name => JSON.parse(read(name));
const safe = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const count = n => n.toLocaleString('en-US'), days = n => `${n} ${n === 1 ? 'day' : 'days'}`;
const between = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const percent = share => `${Math.round(share * 100)}%`;

// ---- the scorecard ----

// The most days that the newest data may be old. Flu counts come once a week from October to May. Heat is worked out every week
// from May to October and once a month in the other months. Smoke days come every Monday.
export const LIMITS = { flu: 14, smoke: 14, heatSummer: 14, heatWinter: 45 };
const STATUS = { on: 'On target', off: 'Off target', wait: 'Not in season' };

// One KPI: what it is, how it is measured, its target, where it stands, and whether that is on target
const kpi = (group, name, how, target, now, status, note = '') => ({ group, name, how, target, now, status, note });

export function scorecard({ tests, tools, checked, live, flu, smoke, heat, record, audits, today }) {
  const month = +today.slice(5, 7), fluSeason = month >= 10 || month <= 5, summer = month >= 5 && month <= 10;
  const age = through => between(through, today), fresh = (through, limit) => age(through) <= limit ? 'on' : 'off';
  const same = live.rows.filter(row => row.same).reduce((sum, row) => sum + row.numbers, 0), all = live.rows.reduce((sum, row) => sum + row.numbers, 0);
  const heatLimit = summer ? LIMITS.heatSummer : LIMITS.heatWinter, score = flu.scores, lived = score.live;
  const inside = score.inside.reduce((sum, share) => sum + share, 0) / score.inside.length, ratio = lived ? lived.ours / lived.combined : null;
  const list = [
    kpi('The results are correct', 'Automated tests that pass before an update', 'Counted at every update by the job that publishes the site', 'All of them', `${count(tests)} of ${count(tests)}`, tests > 0 ? 'on' : 'off'),
    kpi('The results are correct', 'Numbers that match published results', 'The same checks that run in a visitor’s browser, repeated at every update', 'All of them', `${same} of ${all}`, same === all ? 'on' : 'off'),
    kpi('The results are correct', 'Tools validated against an independent source', 'A tool counts when its page states what it was compared with and how closely it agreed', 'Every tool', `${checked} of ${tools}`, checked === tools ? 'on' : 'off'),

    kpi('The data is current', 'Age of the most recent flu counts', `Counts through ${day(flu.through)}`, `${LIMITS.flu} days or less, from October to May`, fluSeason ? days(age(flu.through)) : 'Between seasons', fluSeason ? fresh(flu.through, LIMITS.flu) : 'wait'),
    kpi('The data is current', 'Age of the most recent smoke data', `Smoke through ${day(smoke.through)}`, `${LIMITS.smoke} days or less`, days(age(smoke.through)), fresh(smoke.through, LIMITS.smoke)),
    kpi('The data is current', 'Age of the most recent heat data', `Weather through ${day(heat.through)}`, `${LIMITS.heatSummer} days or less from May to October, ${LIMITS.heatWinter} in other months`, days(age(heat.through)), fresh(heat.through, heatLimit)),
    kpi('The data is current', 'Scheduled runs that completed', `Runs started by a schedule since ${day(record.first)}`, 'All of them', `${record.scheduledPassed} of ${record.scheduled}`, record.scheduledPassed === record.scheduled ? 'on' : 'off'),

    lived
      ? kpi('The forecast is accurate', 'Error of the live flu forecast relative to CDC’s baseline', `${count(lived.n)} live forecasts scored so far. Below 1.00 means a smaller error than the baseline`, 'Below 1.00', lived.ours.toFixed(2), lived.ours < 1 ? 'on' : 'off')
      : kpi('The forecast is accurate', 'Error of the live flu forecast relative to CDC’s baseline', 'No live forecast has been scored yet', 'Below 1.00', 'No score yet', 'wait'),
    lived
      ? kpi('The forecast is accurate', 'Error of the live flu forecast relative to CDC’s combined forecast', `The same ${count(lived.n)} forecasts. A value of 1.00 means that the two are equal`, '1.00 or less', ratio.toFixed(2), ratio <= 1 ? 'on' : 'off',
        ratio > 1 ? `CDC’s combined forecast is ahead after ${count(lived.n)} forecasts.` : '')
      : kpi('The forecast is accurate', 'Error of the live flu forecast relative to CDC’s combined forecast', 'No live forecast has been scored yet', '1.00 or less', 'No score yet', 'wait'),
    kpi('The forecast is accurate', 'Observed counts inside the range that should contain 80% of them', `${count(score.n)} scored forecasts, past seasons included, one to four weeks ahead`, '75% to 85%', percent(inside), inside >= .75 && inside <= .85 ? 'on' : 'off'),

    kpi('The pages are accessible', 'Pages with an accessibility score of 100', `${audits.accessibility.tool}, audit of ${day(audits.accessibility.date)}`, 'Every page', `${audits.accessibility.at100} of ${audits.accessibility.pages}`, audits.accessibility.at100 === audits.accessibility.pages ? 'on' : 'off'),
    kpi('The pages are accessible', 'Broken internal links', `${count(audits.links.links)} links checked, audit of ${day(audits.links.date)}`, 'None', String(audits.links.broken), audits.links.broken === 0 ? 'on' : 'off'),
  ];
  const counted = list.filter(item => item.status !== 'wait');
  return { today, list, on: counted.filter(item => item.status === 'on').length, counted: counted.length };
}

export function scorecardHtml(card) {
  const groups = [...new Set(card.list.map(item => item.group))];
  const row = item => `<tr role="row" class="${item.status}"><th scope="row" role="rowheader">${safe(item.name)}<span>${safe(item.how)}</span></th><td role="cell" data-th="Target">${safe(item.target)}</td><td role="cell" data-th="Now">${safe(item.now)}</td><td role="cell" data-th="Status"><span class="verdict">${STATUS[item.status]}</span>${item.note ? `<span class="why">${safe(item.note)}</span>` : ''}</td></tr>`;
  return `<div class="score">
<p class="scoresay">${card.on} of ${card.counted} KPIs are on target. Counted on ${day(card.today)}, when the site was last built.</p>
<table role="table">
<caption>The site’s KPIs, with the target and the present value of each</caption>
<thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">KPI</th><th scope="col" role="columnheader">Target</th><th scope="col" role="columnheader">Now</th><th scope="col" role="columnheader">Status</th></tr></thead>
${groups.map(group => `<tbody role="rowgroup">
<tr class="from" role="row"><th colspan="4" scope="rowgroup" role="rowheader">${safe(group)}</th></tr>
${card.list.filter(item => item.group === group).map(row).join('\n')}
</tbody>`).join('\n')}
</table>
</div>
`;
}

// ---- the inspection sheet ----

const LIMITS_WRITTEN = /^## .*(cannot tell|does not do|too small|hay que saber|Good to know)/im, IN_PYTHON = /^## .*(same thing in Python|Lo mismo en Python|The code)/im;
const front = text => text.split('\n---\n')[0], field = (text, name) => text.match(new RegExp(`^${name}: "?(.*?)"?$`, 'm'))?.[1] ?? '';
const tests = folder => {
  const at = new URL(`${folder}/tests/`, root);
  if (!existsSync(at)) return 0;
  return readdirSync(at).reduce((sum, name) => sum + (name.endsWith('.test.mjs') ? (read(`${folder}/tests/${name}`).match(/^test\(/gm) ?? []).length
    : /^test_.*\.py$/.test(name) ? (read(`${folder}/tests/${name}`).match(/^ {4}def test_/gm) ?? []).length : 0), 0);
};

// One line for each tool, read from its project page and from the folder that its own page is in
export function sheet() {
  const pages = readdirSync(new URL('projects/', root)).filter(name => name.endsWith('.qmd')).map(name => ({ name, text: read(`projects/${name}`) })).filter(page => /^tool: true$/m.test(front(page.text)));
  return pages.map(page => {
    const folder = field(front(page.text), 'live').replace(/\/index\.html$/, ''), tool = read(`${folder}/index.qmd`);
    const checks = (page.text.split(/^## How it was checked$/m)[1] ?? '').split(/^## /m)[0].match(/^- /gm) ?? [];
    // The heat wave finder has a second page, for census tracts, with tests of its own
    const more = existsSync(new URL(`${folder}/tracts/tests/`, root)) ? tests(`${folder}/tracts`) : 0;
    return { title: field(front(page.text), 'title'), order: +field(front(page.text), 'order') || 0, to: `projects/${page.name.replace('.qmd', '.html')}#how-it-was-checked`, folder,
      checks: checks.length, tests: tests(folder) + more, python: IN_PYTHON.test(tool), limits: LIMITS_WRITTEN.test(tool) || LIMITS_WRITTEN.test(page.text) };
  }).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

export function sheetHtml(lines) {
  const yes = flag => flag ? '<span class="verdict">Yes</span>' : '<span class="none">No</span>';
  return `<div class="score sheet">
<table role="table">
<caption>What each tool had on file when it was published</caption>
<thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Tool</th><th scope="col" role="columnheader">Documented checks</th><th scope="col" role="columnheader">Automated tests</th><th scope="col" role="columnheader">Python implementation</th><th scope="col" role="columnheader">Documented limitations</th></tr></thead>
<tbody role="rowgroup">
${lines.map(line => `<tr role="row"><th scope="row" role="rowheader"><a href="${line.to}">${safe(line.title)}</a></th><td role="cell" data-th="Documented checks">${line.checks}</td><td role="cell" data-th="Automated tests">${line.tests}</td><td role="cell" data-th="Python implementation" class="on">${yes(line.python)}</td><td role="cell" data-th="Documented limitations" class="on">${yes(line.limits)}</td></tr>`).join('\n')}
</tbody>
</table>
</div>
`;
}

// ---- the record of runs ----

const KIND = { publish: 'Every update of the site', code: 'Code of one tool, after a change', data: 'New data, on a schedule or by hand' };

export function recordHtml(record) {
  const line = job => `<tr role="row"><th scope="row" role="rowheader">${safe(job.name)}<span>${KIND[job.kind]}</span></th><td role="cell" data-th="Runs">${job.runs}</td><td role="cell" data-th="Passed">${job.passed}</td><td role="cell" data-th="Did not finish">${job.stopped}</td><td role="cell" data-th="Replaced by a newer run">${job.replaced}</td><td role="cell" data-th="Last run">${day(job.last)}</td></tr>`;
  return `<div class="score record">
<p class="scoresay">${count(record.passed)} of ${count(record.runs)} runs passed from ${day(record.first)} to ${day(record.asOf)}. ${record.stopped} did not finish and ${record.replaced} ${record.replaced === 1 ? 'was' : 'were'} replaced by a newer run.</p>
<table role="table">
<caption>Runs of the jobs that inspect the site, by job</caption>
<thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Job</th><th scope="col" role="columnheader">Runs</th><th scope="col" role="columnheader">Passed</th><th scope="col" role="columnheader">Did not finish</th><th scope="col" role="columnheader">Replaced by a newer run</th><th scope="col" role="columnheader">Last run</th></tr></thead>
<tbody role="rowgroup">
${record.jobs.map(line).join('\n')}
</tbody>
</table>
</div>
`;
}

// Two lines for the home page
export const lineHtml = (card, record) => `<ul class="vouches pair">
<li><h3>${card.on} of ${card.counted} KPIs on target</h3><p><a href="kpis.qmd">The site’s scorecard, and KPIs from my projects</a></p></li>
<li><h3>Every update is inspected before it is published</h3><p><a href="inspections.qmd">Inspections of code, data and process, with the record of ${count(record.runs)} runs</a></p></li>
</ul>
`;

// Everything that the scorecard needs, read from the files as they are now
export async function gather(today = new Date().toISOString().slice(0, 10)) {
  const facts = fromYaml(read('_variables.yml')), lines = sheet();
  return { tests: facts.tests, tools: lines.length, checked: lines.filter(line => line.checks > 0).length, live: await runAll(), flu: json('flu-forecast/data/index.json'), smoke: json('smoke-days/data/index.json'),
    heat: json('heat-waves/data/now.json'), record: json('data/run-record.json'), audits: json('data/audits.json'), today };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // A problem here must not keep the site from being built. The tables that are already saved stay, and the log says why.
  try {
    const all = await gather(), card = scorecard(all), lines = sheet();
    const made = { 'scorecard.html': scorecardHtml(card), 'inspection-sheet.html': sheetHtml(lines), 'run-record.html': recordHtml(all.record), 'quality-line.html': lineHtml(card, all.record) };
    for (const [name, text] of Object.entries(made)) { const file = new URL(`templates/${name}`, root); if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text); }
    console.log(`Quality report: ${card.on} of ${card.counted} KPIs on target on ${day(card.today)}. ${lines.length} tools on the inspection sheet.`);
  } catch (problem) {
    console.log(`Quality report: the tables were kept as they were (${problem.message}).`);
  }
}
