// Writes templates/live-checks.html, the table of checks that run in the visitor's browser on the page about how the work is checked.
// Run it again after changing assets/live-checks.js: node tools/make_live_checks.mjs
import fs from 'node:fs';
import { CHECKS } from '../assets/live-checks.js';

const safe = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const numbers = CHECKS.reduce((sum, check) => sum + check.rows.reduce((part, row) => part + row.numbers, 0), 0);
// The cell for the browser's answer holds the published one out of sight, so that the table keeps its shape when the answer comes in
const row = (check, line, at) => `<tr role="row"><th scope="row" role="rowheader">${safe(line.label)}</th><td role="cell" data-th="Published">${safe(line.published)}</td><td role="cell" data-th="This browser" data-row="${check.id}-${at}"><span class="hold" aria-hidden="true">${safe(line.published)} Same</span></td></tr>`;
const group = check => `<tbody role="rowgroup">
<tr class="from" role="row"><th colspan="3" scope="rowgroup" role="rowheader"><a href="${check.source}">${safe(check.title)}</a><span>Run with the code of the <a href="${check.page}">${safe(check.tool.toLowerCase().replace('joinpoint', 'Joinpoint'))}</a></span></th></tr>
${check.rows.map((line, at) => row(check, line, at)).join('\n')}
</tbody>`;
export const html = `<div class="live" id="live">
<p class="livesay" id="livesay" role="status">The results on the right appear when the checks run in your browser. There are ${numbers} numbers to match.</p>
<p><button type="button" id="liverun" hidden>Run the checks</button></p>
<table role="table">
<caption>Published results beside the results that this browser calculates</caption>
<thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Check</th><th scope="col" role="columnheader">Published</th><th scope="col" role="columnheader">This browser</th></tr></thead>
${CHECKS.map(group).join('\n')}
</table>
</div>
<script type="module" src="assets/live-checks.js"></script>
`;
if (process.argv[1] === new URL(import.meta.url).pathname) fs.writeFileSync(new URL('../templates/live-checks.html', import.meta.url), html);
