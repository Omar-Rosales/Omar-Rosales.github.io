// The checks that the COVID-19 and RSV forecasts share. Each of them has a small test file that runs these on its own folder.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DISEASES, ILL, use } from '../disease.js';
import { about, day, draw, seasonOf, week } from '../figure.js';
import { dictionaryNow, everyForecast } from '../table.js';
import { describe, errors, held, HEADLINE, now, over } from '../words.js';

export function checks(key, { weeks, months }) {
  const here = file => new URL(`../../${key}-forecast/${file}`, import.meta.url), read = file => JSON.parse(fs.readFileSync(here(`data/${file}.json`), 'utf8'));
  const index = read('index'), saved = fs.readdirSync(here('forecasts')).filter(f => f.endsWith('.csv')).sort(), tested = JSON.parse(fs.readFileSync(here('model/tested-scores.json'), 'utf8'));
  const get = async url => { const raw = fs.readFileSync(url); return { ok: true, json: async () => JSON.parse(raw), text: async () => raw.toString('utf8'), arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) }; };

  function places() {
    assert.equal(index.places.length, 53); assert.equal(new Set(index.places.map(p => p.ab)).size, 53); assert.equal(saved.at(-1), `${index.ref}.csv`); assert.equal(saved[0], `${index.live}.csv`); assert.ok(day(index.through) >= week(day(index.ref), -1));
  }
  function order() {
    for (const p of index.places) {
      const { weeks: w, made, scores } = read(p.id), dates = made.map(m => m.ref);
      assert.equal(week(day(w.first), w.counts.length - 1), day(index.through), p.name); assert.deepEqual(dates, [...new Set(dates)].sort(), p.name); assert.equal(dates.at(-1), index.ref); assert.deepEqual(made.at(-1).q, p.q);
      for (const m of made) { assert.equal(m.q.length, 4); for (const q of m.q) assert.ok(q.length === 5 && q.every((v, i) => Number.isFinite(v) && v >= (q[i - 1] ?? 0)), `${p.name} ${m.ref}`); assert.ok(months.includes(new Date(day(m.ref)).getUTCMonth() + 1), `${p.name} ${m.ref}`); }
      assert.equal(scores.inside.length, 4);
    }
  }
  function asSaved() {
    const kept = new Map(index.places.map(p => [p.id, read(p.id).made]));
    for (const file of saved) {
      const [head, ...rows] = fs.readFileSync(here(`forecasts/${file}`), 'utf8').trim().split('\n').map(r => r.split(',')), at = ['0.1', '0.25', '0.5', '0.75', '0.9'].map(q => head.indexOf(q)); assert.equal(rows.length, 212, file);
      for (const row of rows) assert.deepEqual(kept.get(row[1]).find(m => `${m.ref}.csv` === file).q[+row[0]], at.map(i => +row[i]), `${file} ${row[1]}`);
    }
    assert.equal(tested.weeks, weeks); assert.deepEqual(index.scores.seasons, tested.states.seasons); assert.deepEqual(index.scores.inside, tested.states.inside);
  }
  async function words() {
    use(key);
    try {
      const entry = index.places.find(p => p.ab === 'CO'), place = read(entry.id), text = now(entry, index), q = entry.q[HEADLINE];
      assert.ok(text.includes(`hospitalized with ${DISEASES[key].with} in the week ending`)); assert.ok(text.includes(`${about(q[0])} to ${about(q[4])}`)); assert.doesNotMatch(text, /flu|NaN|undefined/);
      assert.match(describe(place, entry, place.made.length - 1), new RegExp(`weekly ${DISEASES[key].word} hospital admissions in Colorado`)); assert.match(held(index.scores), /figure/); assert.match(errors(index.scores, day(index.live)), /Live since Dec 2026/);
      for (const p of index.places) { const one = read(p.id); for (let n = 0; n < one.made.length; n += 9) { const drawn = draw(one, n, { width: 340, text: 13 }, (t, s) => String(t).length * s * .56); assert.doesNotMatch(drawn.svg, /NaN|undefined|Infinity/, `${p.name} ${one.made[n].ref}`); assert.equal(drawn.season, seasonOf(day(one.made[n].ref))); } }
      // In summer the page of an illness with a season says that the season is over, and the one for COVID-19 never does
      const july = Date.UTC(2027, 6, 15); assert.equal(over(index, july), key !== 'covid');
      const table = await everyForecast(here(''), get); assert.equal(table.name, `${key}-forecasts-by-state`); assert.equal(table.rows.length - 1, (weeks + saved.length) * 53 * 4);
      assert.ok(dictionaryNow().find(d => d.column === 'admissions').meaning.includes(DISEASES[key].confirmed)); assert.ok(table.rows.some(r => r[0] === 'live' && r[4] === '08'));
    } finally { use('flu'); }
    assert.equal(ILL.key, 'flu'); assert.equal(ILL.days, 264); assert.ok(dictionaryNow().find(d => d.column === 'admissions').meaning.includes('confirmed flu'));
  }
  return { places, order, saved: asSaved, words };
}
