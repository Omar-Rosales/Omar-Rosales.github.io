// The drawing: it shows every week it should, stays inside its frame and never prints a broken number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { about, count, day, draw, outcome, seasonName, seasonOf, week } from '../figure.js';
import { sample } from './sample.mjs';

const measure = (text, size) => String(text).length * size * .56;
test('numbers are rounded the way people would say them', () => {
  assert.deepEqual([0, .4, 1.2, 8.4, 17.6, 43, 99.6, 381, 438, 23828, 123456].map(about), ['0', '0', '1', '8', '18', '43', '100', '380', '440', '24,000', '120,000']);
  assert.equal(count(19727), '19,727'); assert.equal(seasonName(2025), '2025\u201326'); assert.equal(seasonName(1999), '1999\u201300');
  assert.equal(seasonOf(day('2026-07-31')), 2025); assert.equal(seasonOf(day('2026-08-01')), 2026);
});

for (const scale of [3, 100, 25000]) for (const width of [300, 596, 860]) test(`every forecast draws, ${scale} people at the peak, ${width} wide`, () => {
  const place = sample(scale);
  for (let n = 0; n < place.made.length; n++) {
    const p = draw(place, n, { width, text: 13 }, measure);
    assert.doesNotMatch(p.svg, /NaN|undefined|Infinity|null/); assert.ok(p.height >= 270 && p.height <= 430);
    for (const h of p.hits) { assert.ok(h.x >= 0 && h.x <= width, `week outside of the chart in ${place.made[n].ref}`); assert.ok(h.y >= -1 && h.y <= p.height); }
    for (const [, x, anchor, text] of p.svg.matchAll(/<text x="([\d.-]+)"[^>]*?(?: text-anchor="(\w+)")?[^>]*>([^<]+)</g)) { const w = measure(text, 13), left = anchor === 'end' ? +x - w : anchor === 'middle' ? +x - w / 2 : +x; assert.ok(left >= -1 && left + w <= width + 6, `${text} leaves the chart`); }
    assert.equal(p.hits.filter(h => h.q).length, 4); assert.equal(p.came, outcome(place, n).filter(o => o.came !== null).length);
  }
});

test('the newest forecast has nothing to compare with yet, and older ones do', () => {
  const place = sample(), last = place.made.length - 1;
  assert.equal(draw(place, last, { width: 596 }, measure).came, 0); assert.equal(draw(place, last - 2, { width: 596 }, measure).came, 2); assert.equal(draw(place, 0, { width: 596 }, measure).came, 4);
});

test('each count is above, inside or below the likely range', () => {
  const place = sample(), n = 5, c = k => place.weeks.counts[Math.round((week(day(place.made[n].ref), k) - day(place.weeks.first)) / 6048e5)];
  place.made[n].q = [[c(0) + 1, 0, c(0) + 2, 0, c(0) + 3], [c(1), 0, c(1), 0, c(1)], [1, 1, 1, 1, c(2) - 1], [1, 1, 1, 1, c(3)]];
  assert.deepEqual(outcome(place, n).map(o => o.where), ['below', 'inside', 'above', 'inside']);
});

test('a missing count leaves a gap and not a zero', () => {
  const place = sample(), p = place.weeks.counts; p[p.length - 4] = null; place.made.at(-1).seen = [null, 90, null];
  const svg = draw(place, place.made.length - 1, { width: 596 }, measure).svg; assert.doesNotMatch(svg, /NaN|null/);
});
