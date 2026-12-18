// Writes templates/trend-chart.html, the chart shown on the home page and on the trend chart maker's project page.
// Run it again after changing trend-charts/figure.js or the example: node tools/make_trend_chart.mjs
import fs from 'node:fs';
import { draw, signed } from '../trend-charts/figure.js';
import { EXAMPLE } from '../trend-charts/example.js';
import { trend } from '../trend-charts/trends.js';

// How wide the letters of Arial are, from the space to the tilde, in thousandths of the text size
const WIDTHS = { plain: [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584], bold: [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584] }, MINUS = 584;
const measure = (text, size, bold) => [...String(text)].reduce((w, c) => w + (c === '\u2212' ? MINUS : WIDTHS[bold ? 'bold' : 'plain'][c.charCodeAt(0) - 32] ?? 556), 0) / 1000 * size;

const OUT = 2020, groups = [];
for (const { name, points } of EXAMPLE) {
  const use = points.filter(p => p.year !== OUT), { segments } = await trend({ years: use.map(p => p.year), rates: use.map(p => p.rate), errors: use.map(p => p.se) });
  groups.push({ name, segments, points: points.map(p => ({ year: p.year, rate: p.rate, out: p.year === OUT })) });
}
const look = { title: 'Colorectal cancer has been falling more slowly since 2012', unit: 'New cases per 100,000 people, age-adjusted', layout: 'one', axis: 'auto', colors: 'color' };
const picture = (kind, size) => draw(groups, look, size, measure).svg.replace('<svg ', `<svg class="${kind}" aria-hidden="true" `).replace(/<rect [^>]*fill="#fff"\/>/, '');
const say = `Trend chart of new colorectal cancer cases from 2000 to 2021. ${groups.map(g => `For ${g.name === 'Male' ? 'men' : 'women'}, the change per year was ${g.segments.map(s => `${signed(s.apc)}% from ${s.from} to ${s.to}`).join(', ')}`).join('. ')}.`;
export const html = `<div class="sheetchart" role="img" aria-label="${say}">\n${picture('wide', { width: 596, text: 13, pad: 6 })}\n${picture('narrow', { width: 318, text: 13, pad: 4 })}\n</div>\n`;
if (process.argv[1] === new URL(import.meta.url).pathname) fs.writeFileSync(new URL('../templates/trend-chart.html', import.meta.url), html);
