// Writes templates/sir-chart.html, the chart of the SIR calculator's example shown on the Tools page and on its project page.
// Run it again after changing the example in sir-calculator/words.js: node tools/make_sir_chart.mjs
import fs from 'node:fs';
import { ratio } from '../sir-calculator/sir.js';
import { readTable } from '../sir-calculator/table.js';
import { EXAMPLE, t } from '../sir-calculator/words.js';

const results = readTable(EXAMPLE).groups.map(g => ({ name: g.name, ...ratio(g.rows.reduce((s, r) => s + r.observed, 0), g.rows.reduce((s, r) => s + r.population * r.rate, 0)) }));
const top = 2, ticks = [0, .5, 1, 1.5, 2], at = v => +(Math.min(v, top) / top * 100).toFixed(2), two = n => n.toFixed(2);
const row = r => `<div class="line${r.observed < 16 ? ' flag' : ''}" style="--a:${at(r.low)};--b:${at(r.high)};--p:${at(r.sir)};--c:${at(r.sir)};--o:${at(1)}"><div class="what"><span class="who">${r.name}</span><span class="sub">${t.under(r.observed, r.expected)}</span>${r.observed < 16 ? `<span class="why">${t.tooFew}</span>` : r.low > 1 ? `<span class="why">${t.higher}</span>` : r.high < 1 ? `<span class="why">${t.lower}</span>` : ''}</div><div class="plot"><div class="ticks">${ticks.map(v => `<i style="--t:${at(v)}"></i>`).join('')}</div><i class="one"></i><i class="iv"></i><i class="dot"></i></div><div class="num"><b class="rate">${two(r.sir)}</b><span class="range">${two(r.low)} to ${two(r.high)}</span></div></div>`;
const say = `Chart from the SIR calculator with three fictional counties. ${results.map(r => `${r.name} has ${r.observed} observed cases and ${r.expected.toFixed(1)} expected, a ratio of ${two(r.sir)}${r.observed < 16 ? ', and is flagged for having too few cases' : ''}`).join('. ')}.`;
export const html = `<div role="img" aria-label="${say}">
<p class="key"><span><i class="dot"></i>SIR and 95% interval</span><span><i class="one"></i>As expected</span></p>
<div class="rates" data-once><div class="lines">
${results.map(row).join('\n')}
</div><div class="axis"><div>${ticks.map((v, i) => `<span${i ? i === ticks.length - 1 ? ' class="end"' : '' : ' class="start"'} style="--t:${at(v)}">${v}</span>`).join('')}</div></div></div>
</div>
`;
if (process.argv[1] === new URL(import.meta.url).pathname) fs.writeFileSync(new URL('../templates/sir-chart.html', import.meta.url), html);
