import test from 'node:test';
import assert from 'node:assert/strict';
import { days, onPage, summers, toSave } from '../figure.js';
import * as say from '../words.js';

const spans = [[1979, 1998], [2007, 2026]], plain = s => s.replace(/<\/?b>/g, '');
test('what the numbers of a county say', () => {
  assert.equal(plain(say.answer('Harris County', 'days', { then: 3.1, now: 14.6, spans })), 'Harris County now has 15 days in a heat wave in an average summer. From 1979 to 1998 it had 3.');
  assert.equal(plain(say.answer('Ada County', 'hot', { then: 1.2, now: .9, spans })), 'Ada County has 1 hot day in an average summer, about as many as from 1979 to 1998.');
  assert.equal(plain(say.answer('Ada County', 'over-100', { then: 0, now: 1, spans })), 'Ada County now has 1 day that feels like 100 °F or more in an average summer. From 1979 to 1998 it had none.');
  assert.equal(plain(say.answer('Ada County', 'over-100', { then: 0, now: 0, spans })), 'Ada County has no days that feel like 100 °F or more in an average summer, about as many as from 1979 to 1998.');
  assert.equal(plain(say.answer('Ada County', 'over-100', { then: .1, now: .4, spans })), 'Ada County has less than one day that feels like 100 °F or more in an average summer, about as many as from 1979 to 1998.');
  assert.equal(plain(say.answer('Ada County', 'night', { then: .2, now: 12.4, spans })), 'Ada County now has 12 hot nights in an average summer. From 1979 to 1998 it had less than one.');
  const years = [0, 4, 9, 2], r = (v, last = 1982, complete = 1982, m = 'days') => say.records(m, v, 1979, last, complete);
  assert.equal(r(years), 'The summer of 1982 had 2. The most was 9, in 1981.'); assert.equal(r([0, 0, 0, 0]), 'It has had none since 1979.'); assert.equal(r([1, 2, 3, 9]), 'The summer of 1982 had 9, the most since 1979.');
  assert.equal(r([1, 9, 3, 9]), 'The summer of 1982 had 9. No summer since 1979 had more.'); assert.equal(r([9, 9, 3, 0]), 'The summer of 1982 had none. The most was 9, in 1979 and 1980.'); assert.equal(r([9, 9, 9, 3], 1982, 1981), 'The summer of 1982 has had 3 so far. The most was 9, in 3 summers.');
  assert.equal(r([100, 108, 101, 99], 1982, 1982, 'highest'), 'The summer of 1982 peaked at 99 °F. The highest was 108 °F, in 1980.'); assert.equal(r([2, 5, 0, 0], 1982, 1982, 'longest'), 'The summer of 1982 had none. The record is 5 days, in 1980.');
});
test('what a summer and the map say', () => {
  assert.equal(say.summerText(2011, [[0, 3], [60, 89]], 40, 12, 153), 'There were 2 heat waves with 34 days in all. The longest lasted 30 days, from June 30 to July 29. 12 nights were hot.');
  assert.equal(say.summerText(2011, [], 1, 1, 153), 'There was no heat wave, but 1 hot day on its own. 1 night was hot.'); assert.equal(say.summerText(2011, [], 0, 0, 153), 'There was no heat wave and no hot day. No night was hot.'); assert.equal(say.summerText(2027, [], 0, 0, 0), 'The summer of 2027 has not started yet.');
  for (const m of Object.keys(say.MEASURES)) for (const rank of [1, 2, 5, 6, 40]) for (const y of [2025, 2026]) { const t = say.mapText(m, y, 12.3, rank, 47, 2025); assert.doesNotMatch(t, /undefined|NaN|\[|\.\./); assert.match(t, /\.$/); }
  assert.equal(say.mapText('days', 2025, 12.3, 3, 47, 2025), 'The average person in the lower 48 states had 12 days in a heat wave in the summer of 2025. Only two summers since 1979 had more.');
});
const measure = (t, s) => t.length * s * .52, numbers = svg => assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
test('the charts hold up with odd numbers', () => {
  const periods = spans.map(([from, to], i) => ({ from, to, average: i * 3, text: `${i * 3} days` }));
  for (const width of [280, 390, 820]) for (const values of [Array(48).fill(0), Array.from({ length: 48 }, (_, i) => i), Array(48).fill(90)]) { const c = onPage(summers, { values, first: 1979, year: 2026, periods }, { width, height: 280, size: 13 }, measure); numbers(c.svg); assert.equal(c.find(c.middle(1990)), 1990); assert.equal(c.find(-5), null); }
  for (const n of [1, 40, 153]) for (const on of [0, 3]) {
    const heat = Float32Array.from({ length: n }, (_, i) => 80 + 20 * Math.sin(i / 9)), low = heat.map(v => v - 20), flags = new Uint8Array(n).fill(0).map((_, i) => on && i % 9 < 4 ? 15 : 0), data = { heat, low, flags, limit: 95.5, level: 5, shortest: 2, limitText: 'Hot over 95.5 °F', lengthText: k => `${k} days` };
    const c = onPage(days, data, { width: 340, height: 300, size: 13 }, measure); numbers(c.svg); assert.equal(c.find(c.middle(0)), 0); assert.equal(c.find(c.right + 5), null);
    const s = toSave(days, data, { title: 'A & B <c>', about: 'Words '.repeat(60), marks: [['#000', 'Hot']], source: 'Source' }, measure); numbers(s.svg); assert.match(s.svg, /A &amp; B &lt;c&gt;/);
  }
});
