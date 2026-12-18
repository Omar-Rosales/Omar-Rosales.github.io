// Writes the parts of the flu forecast that people see before any script has loaded: the chart and the answer for
// Colorado, the scores, and the text on the home page. The weekly update runs it after each new forecast.
// Run it again after changing flu-forecast/figure.js or words.js: node tools/make_flu_chart.mjs
import fs from 'node:fs';
import { day, draw } from '../flu-forecast/figure.js';
import { describe, errors, held, home, now } from '../flu-forecast/words.js';

// How wide the letters are, from the space to the tilde, in thousandths of the text size
const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const measure = (text, size) => [...String(text)].reduce((w, c) => w + (WIDTHS[c.charCodeAt(0) - 32] ?? 556), 0) / 1000 * size;
const read = name => JSON.parse(fs.readFileSync(new URL(`../flu-forecast/data/${name}.json`, import.meta.url), 'utf8'));

export function parts(index, colorado, today) {
  const entry = index.places.find(p => p.id === '08'), n = colorado.made.length - 1;
  const picture = (kind, width) => draw(colorado, n, { width, text: 13, id: kind }, measure).svg.replace('<svg ', `<svg class="${kind}" aria-hidden="true" `);
  return {
    'flu-chart': `<div class="sheetchart" role="img" aria-label="${describe(colorado, entry, n)}">\n<p>Flu hospital admissions per week in Colorado <span>The shaded area is the likely range for the next four weeks.</span></p>\n${picture('wide', 596)}\n${picture('narrow', 318)}\n</div>\n`,
    'flu-now': `${now(entry, index)}\n`,
    'flu-score': `${held(index.scores)}\n${errors(index.scores, day(index.live ?? index.ref))}\n`,
    'flu-home': `${home(entry, index, today)}\n`,
  };
}
if (process.argv[1] === new URL(import.meta.url).pathname) for (const [name, html] of Object.entries(parts(read('index'), read('08'), Date.now()))) fs.writeFileSync(new URL(`../templates/${name}.html`, import.meta.url), html);
