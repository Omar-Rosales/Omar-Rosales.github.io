// Writes templates/rate-chart.html, the chart shown on the home page and on the calculator's project page.
// Run it again after changing the example in rate-calculator/page.js: node tools/make_rate_chart.mjs
import fs from 'node:fs';
import { OPEN, ageAdjust, standardPopulation } from '../rate-calculator/rates.js';

const code = fs.readFileSync(new URL('../rate-calculator/page.js', import.meta.url), 'utf8');
const groups = [...code.matchAll(/\{ name: '(.+?)', cases: (\[.+?\]), population: (\[.+?\]) \}/g)].map(m => ({ name: m[1], cases: JSON.parse(m[2]), population: JSON.parse(m[3]) }));
const ages = [[0, 0], [1, 4], [5, 14], [15, 24], [25, 34], [35, 44], [45, 54], [55, 64], [65, 74], [75, 84], [85, OPEN]];
const people = standardPopulation(ages, 'us2000'), rates = groups.map(g => ({ ...g, ...ageAdjust(g.cases, g.population, people) }));
const top = 800, ticks = [0, 200, 400, 600, 800], at = v => +(v / top * 100).toFixed(2), one = n => n.toFixed(1);
const row = r => `<div class="line${r.cases < 16 ? ' flag' : ''}" style="--a:${at(r.low)};--b:${at(r.high)};--p:${at(r.adjusted)};--c:${at(r.crude)}"><div class="what"><span class="who">${r.name}</span><span class="sub">${r.cases} cases, crude ${one(r.crude)}</span>${r.cases < 16 ? '<span class="why">Too few cases to publish</span>' : ''}</div><div class="plot"><div class="ticks">${ticks.map(t => `<i style="--t:${at(t)}"></i>`).join('')}</div><i class="shift"></i><i class="iv"></i><i class="ring"></i><i class="dot"></i></div><div class="num"><b class="rate">${one(r.adjusted)}</b><span class="range">${one(r.low)} to ${one(r.high)}</span></div></div>`;
const say = `Chart from the calculator with four fictional counties. ${rates.map(r => `${r.name} goes from a crude rate of ${one(r.crude)} to an age-adjusted rate of ${one(r.adjusted)}${r.cases < 16 ? ' and is flagged for having too few cases' : ''}`).join('. ')}.`;
export const html = `<div role="img" aria-label="${say}">
<p class="key"><span><i class="dot"></i>Age-adjusted rate and 95% interval</span><span><i class="ring"></i>Crude rate</span></p>
<div class="rates" data-once><div class="lines">
${rates.map(row).join('\n')}
</div><div class="axis"><div>${ticks.map((t, i) => `<span${i ? i === ticks.length - 1 ? ' class="end"' : '' : ' class="start"'} style="--t:${at(t)}">${t}</span>`).join('')}</div></div></div>
</div>
`;
if (process.argv[1] === new URL(import.meta.url).pathname) fs.writeFileSync(new URL('../templates/rate-chart.html', import.meta.url), html);
