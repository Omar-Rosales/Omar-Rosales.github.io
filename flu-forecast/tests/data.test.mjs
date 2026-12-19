// The files that the weekly update writes. It runs this before anything goes online.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { about, day, draw, week } from '../figure.js';
import { HEADLINE } from '../words.js';

const here = name => new URL(`../${name}`, import.meta.url), read = name => JSON.parse(fs.readFileSync(here(`data/${name}.json`), 'utf8'));
const index = read('index'), saved = fs.readdirSync(here('forecasts')).filter(f => f.endsWith('.csv')).sort();

test('all 53 places are there, with the newest forecast', () => {
  assert.equal(index.places.length, 53); assert.equal(new Set(index.places.map(p => p.ab)).size, 53); assert.equal(saved.at(-1), `${index.ref}.csv`); assert.equal(saved[0], `${index.live}.csv`);
  assert.ok(day(index.through) >= week(day(index.ref), -1));
});

test('every place has its counts, and its forecasts are in order', () => {
  for (const p of index.places) {
    const { weeks, made, scores } = read(p.id), dates = made.map(m => m.ref);
    assert.equal(week(day(weeks.first), weeks.counts.length - 1), day(index.through), p.name); assert.ok(weeks.counts.slice(-8).every(v => Number.isFinite(v) && v >= 0), p.name);
    assert.deepEqual(dates, [...new Set(dates)].sort(), p.name); assert.equal(dates.at(-1), index.ref); assert.deepEqual(made.at(-1).q, p.q); assert.deepEqual(made.at(-1).seen, p.last);
    for (const m of made) { assert.equal(m.q.length, 4); for (const q of m.q) assert.ok(q.length === 5 && q.every((v, i) => Number.isFinite(v) && v >= (q[i - 1] ?? 0)), `${p.name} ${m.ref}`); }
    assert.equal(scores.inside.length, 4); assert.ok(Object.values(scores.seasons).every(s => s.ours > 0 && s.combined > 0), p.name);
  }
});

test('the page shows the forecasts exactly as they were saved', () => {
  const kept = new Map(index.places.map(p => [p.id, read(p.id).made]));
  for (const file of saved) {
    const [head, ...rows] = fs.readFileSync(here(`forecasts/${file}`), 'utf8').trim().split('\n').map(r => r.split(',')), at = ['0.1', '0.25', '0.5', '0.75', '0.9'].map(q => head.indexOf(q)); assert.equal(rows.length, 212, file);
    for (const row of rows) assert.deepEqual(kept.get(row[1]).find(m => `${m.ref}.csv` === file).q[+row[0]], at.map(i => +row[i]), `${file} ${row[1]}`);
  }
});

test('the parts that were made for the home page are from the same forecast', () => {
  const text = name => fs.readFileSync(new URL(`../../templates/${name}.html`, import.meta.url), 'utf8'), q = index.places.find(p => p.ab === 'CO').q[HEADLINE];
  assert.ok(text('flu-now').includes(`${about(q[0])} to ${about(q[4])}`)); assert.match(text('flu-chart'), /class="wide"/); assert.doesNotMatch(text('flu-chart'), /NaN|undefined/); assert.match(text('flu-home'), /<h3>/); assert.match(text('flu-score'), /figure/);
});

test('every place draws, from the first forecast to the last', () => {
  for (const p of index.places) { const place = read(p.id); for (let n = 0; n < place.made.length; n += 7) assert.doesNotMatch(draw(place, n, { width: 340, text: 13 }, (t, s) => String(t).length * s * .56).svg, /NaN|undefined|Infinity/, `${p.name} ${place.made[n].ref}`); }
});
