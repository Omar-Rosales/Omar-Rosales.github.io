// The sentences around the chart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { day } from '../figure.js';
import { STEPS, describe, errors, heading, held, home, now, old, over, results, timing, verdict } from '../words.js';
import { sample } from './sample.mjs';

const colorado = { id: '08', ab: 'CO', name: 'Colorado', last: [273, 370, 317], full: 355, q: [[244, 305, 382, 472, 572], [233, 318, 429, 566, 726], [202, 286, 401, 545, 717], [160, 229, 325, 445, 590]] };
const index = { through: '2026-12-12', ref: '2026-12-19', live: '2026-12-19', places: [colorado] };
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the answer in words', () => {
  const say = plain(now(colorado, index, day('2026-12-18')));
  assert.match(say, /^About 400 people in Colorado will probably be hospitalized with the flu in the week ending January 2\. The likely range is 200 to 720\. In past winters, the real number landed inside such a range about 7 times out of 10\. When it missed, it was mostly higher\. The last count/);
  assert.match(plain(now({ ...colorado, id: 'US', name: 'US' }, index)), /should land inside it 8 times out of 10\./); assert.match(plain(now(colorado, { ...index, ref: '2027-03-06' })), /should land inside it 8 times out of 10\./);
  assert.match(say, /The last count was 317, for the week ending December 12\. Late reports will probably raise it to about 360\./); assert.doesNotMatch(plain(now({ ...colorado, full: 320 }, index)), /Late reports/); assert.match(say, /Dec 19 380 240 to 570 Dec 26 430 230 to 730 Jan 2 400 200 to 720 Jan 9 330 160 to 590/); assert.match(say, /The next forecast is due on December 23\.$/);
  assert.match(plain(now({ ...colorado, id: 'US', ab: 'US', name: 'US' }, index)), /in the United States will/); assert.match(plain(now({ ...colorado, id: '11', name: 'District of Columbia' }, index)), /in the District of Columbia will/);
  assert.match(plain(now({ ...colorado, q: colorado.q.map(q => q.map(v => v / 400)) }, index)), /^About 1 person in Colorado/);
  assert.doesNotMatch(plain(now({ ...colorado, last: [1, 2, null] }, index)), /last count/);
});

test('it says when a forecast is old, and when the season is over', () => {
  assert.match(timing(index, day('2026-12-23')), /due on December 23/); assert.match(timing(index, day('2026-12-26')), /as soon as CDC/); assert.match(timing(index, day('2027-01-05')), /have not arrived/);
  const may = { ...index, through: '2027-06-26', ref: '2027-05-29' };
  assert.equal(over(may, day('2027-06-10')), false); assert.equal(over(may, day('2027-06-21')), true); assert.equal(over(may, day('2027-10-02')), false); assert.equal(old(may, day('2027-10-02')), true); assert.equal(old(index, day('2027-01-09')), false);
  assert.match(plain(now(colorado, may, day('2027-07-10'))), /^The flu season is over\. New forecasts start in October\. The last forecast for Colorado used the counts through May 22\./); assert.match(plain(now(colorado, index, day('2027-02-10'))), /^This forecast is out of date\./);
  assert.match(home(colorado, may, day('2027-07-10')), /season is over/); assert.match(home(colorado, index, day('2026-12-18')), /About 400 people in Colorado/);
  assert.match(plain(now(colorado, may, day('2027-06-01'))), /The last count was 317, for the week ending May 22\./);
});

test('where a state is heading', () => {
  const to = (full, next) => heading({ full, q: [, , [0, 0, next]] }).id;
  assert.deepEqual([[100, 60], [100, 80], [100, 95], [100, 105], [100, 120], [100, 140], [4, 8], [0, 3], [0, 9]].map(([a, b]) => to(a, b)), ['fall2', 'fall1', 'flat', 'flat', 'rise1', 'rise2', 'flat', 'flat', 'rise2']);
  assert.equal(heading({ full: null, q: [, , [0, 0, 100]] }), STEPS[2]);
});

test('what became of a forecast', () => {
  const place = sample(), last = place.made.length - 1;
  assert.match(verdict(place, last), /^This forecast used the counts through January 10, 2026\. None of its four weeks has a count yet\.$/);
  const end = n => verdict(place, n).replace(/^This forecast used the counts through \w+ \d+, \d{4}\. /, ''), miss = (n, ...weeks) => weeks.forEach(k => { place.made[n].q[k] = [1e6, 1e6, 1e6, 1e6, 1e6]; });
  assert.equal(end(last - 1), 'One of its four weeks has a count, and it landed in the likely range.'); assert.equal(end(last - 2), 'Two of its four weeks have a count, and both landed in the likely range.'); assert.equal(end(last - 3), 'Three of its four weeks have a count, and all three landed in the likely range.'); assert.equal(end(4), 'All four counts landed in the likely range.');
  miss(last - 1, 0); miss(last - 2, 0); miss(last - 3, 0, 1, 2); miss(4, 1, 3);
  assert.equal(end(last - 1), 'One of its four weeks has a count, and it missed the likely range.'); assert.equal(end(last - 2), 'Two of its four weeks have a count, and one landed in the likely range.'); assert.equal(end(last - 3), 'Three of its four weeks have a count, and none landed in the likely range.'); assert.equal(end(4), 'Two of the four counts landed in the likely range.'); miss(4, 0, 2); assert.equal(end(4), 'None of the four counts landed in the likely range.');
  assert.equal(results(place, 4).match(/<tr>/g).length, 5); assert.match(results(place, last), /Not yet/); assert.match(describe(place, colorado, 4), /^Line chart of weekly flu hospital admissions in Colorado in the 2024\u201325 season/);
});

test('the scores', () => {
  const score = { inside: [.86, .83, .81, .8], off: [.16, .29, .37, .43], seasons: { 2025: { ours: .59, combined: .7, n: 100 }, 2026: { ours: .6, combined: .57, n: 50 } }, live: null };
  assert.match(plain(held(score)), /One week ahead 86% 16% Two weeks 83% 29% Three weeks 81% 37% Four weeks 80% 43%/);
  assert.match(plain(errors(score, day('2026-12-19'))), /2025–26 59% 70% 2026–27 before launch 60% 57% Live since Dec 2026 No counts yet/);
  assert.match(plain(errors({ ...score, live: { ours: 1.4, combined: .8, n: 4 } }, day('2026-12-19'))), /Live since Dec 2026 140% 80%/);
});

test('no sentence has a dash, a colon or a semicolon in it', () => {
  const place = sample(), all = [now(colorado, index, day('2026-12-18')), home(colorado, index, day('2026-12-18')), home(colorado, { ...index, ref: '2027-05-29' }, day('2027-07-10')), now(colorado, { ...index, ref: '2027-05-29' }, day('2027-07-10')), now(colorado, index, day('2027-02-10')), ...place.made.map((_, n) => verdict(place, n))].map(plain).join(' ');
  assert.doesNotMatch(all, /[:;\u2014]/);
});
