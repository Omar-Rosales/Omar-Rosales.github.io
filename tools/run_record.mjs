// Writes data/run-record.json, the record of the jobs that test and update the site, for the pages on inspections and KPIs.
// Every job on the main branch is an inspection: it has to pass before anything goes online. GitHub keeps the result of each run.
//
//   node tools/run_record.mjs                  asks GitHub for the runs of the last 90 days (uses GH_TOKEN if it is set)
//   node tools/run_record.mjs --from runs.json reads runs that were saved before, one JSON object per line or one list
//
// If GitHub cannot be reached, the record that is already saved stays as it is.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = 'Omar-Rosales/Omar-Rosales.github.io', DAYS = 90, file = new URL('../data/run-record.json', import.meta.url);
// GitHub's own job that hosts the pages is not one of the site's inspections
const NOT_OURS = new Set(['pages build and deployment']);
// What each kind of job inspects. A job that is not listed counts as an update of data.
const KINDS = [[/^Publish site$/, 'publish'], [/^Check /, 'code']];
export const kindOf = name => KINDS.find(([words]) => words.test(name))?.[1] ?? 'data';

// Counts the finished runs on the main branch, by job. A cancelled run was replaced by a newer one before it finished.
export function summarize(runs, now = new Date()) {
  const since = new Date(now - DAYS * 864e5), jobs = new Map();
  let first = null;
  for (const run of runs) {
    if (run.head_branch !== 'main' || NOT_OURS.has(run.name) || run.status !== 'completed') continue;
    const day = run.created_at.slice(0, 10);
    if (new Date(run.created_at) < since) continue;
    if (!first || day < first) first = day;
    const job = jobs.get(run.name) ?? { name: run.name, kind: kindOf(run.name), runs: 0, passed: 0, stopped: 0, replaced: 0, scheduled: 0, scheduledPassed: 0, last: day, lastStopped: null };
    job.runs += 1;
    if (run.conclusion === 'success') job.passed += 1;
    else if (run.conclusion === 'cancelled' || run.conclusion === 'skipped') job.replaced += 1;
    else { job.stopped += 1; if (!job.lastStopped || day > job.lastStopped) job.lastStopped = day; }
    if (run.event === 'schedule') { job.scheduled += 1; if (run.conclusion === 'success') job.scheduledPassed += 1; }
    if (day > job.last) job.last = day;
    jobs.set(run.name, job);
  }
  const list = [...jobs.values()].sort((a, b) => ['publish', 'code', 'data'].indexOf(a.kind) - ['publish', 'code', 'data'].indexOf(b.kind) || b.runs - a.runs || a.name.localeCompare(b.name));
  const total = key => list.reduce((sum, job) => sum + job[key], 0);
  return { asOf: now.toISOString().slice(0, 10), first, days: DAYS, runs: total('runs'), passed: total('passed'), stopped: total('stopped'), replaced: total('replaced'),
    scheduled: total('scheduled'), scheduledPassed: total('scheduledPassed'), jobs: list };
}

async function fromGitHub() {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN, since = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10), runs = [];
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'omar-rosales.github.io', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  for (let page = 1; page <= 20; page++) {
    const answer = await fetch(`https://api.github.com/repos/${REPO}/actions/runs?branch=main&created=%3E%3D${since}&per_page=100&page=${page}`, { headers });
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
    const part = (await answer.json()).workflow_runs ?? [];
    runs.push(...part);
    if (part.length < 100) break;
  }
  return runs;
}

const saved = text => text.trim().startsWith('[') ? JSON.parse(text) : text.trim().split('\n').map(line => JSON.parse(line));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--from');
  try {
    const runs = at > 0 ? saved(readFileSync(process.argv[at + 1], 'utf8')) : await fromGitHub();
    const record = summarize(runs);
    if (!record.runs) throw new Error('GitHub listed no runs');
    writeFileSync(file, JSON.stringify(record, null, 1) + '\n');
    console.log(`Run record: ${record.runs} runs since ${record.first}. ${record.passed} passed, ${record.stopped} stopped, ${record.replaced} replaced by a newer run.`);
  } catch (problem) {
    console.log(`Run record: kept as it was (${problem.message}).`);
  }
}
