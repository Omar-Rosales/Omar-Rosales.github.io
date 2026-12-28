// Run with: node --test exposures/tests/*.test.mjs
// The county table has to agree with the files of each tool, number for number.
import assert from 'node:assert/strict';
import test from 'node:test';
import { get, storeOf } from '../../places/tests/disk.mjs';
import { counties } from '../../places/store.js';
import { Store as HeatStore } from '../../heat-waves/data.js';
import { everyCounty } from '../../heat-waves/table.js';
import { Store as ReadiStore } from '../../deprivation-index/data.js';
import { place as placeIn } from '../../deprivation-index/match.js';
import { rank } from '../../light-at-night/match.js';
import { readMe } from '../../assets/download.js';
import { countyTable, DICTIONARY, ODBL } from '../county.js';

const place = async folder => { const store = storeOf(`${folder}/data/`); return { store, book: await store.json('index.json'), counts: await store.pack('counties.gz') }; };
const heat = new HeatStore(new URL('../../heat-waves/data/', import.meta.url), get), smoke = await place('smoke-days'), air = await place('air-pollution'), light = await place('light-at-night'), drive = await place('drive-times');
const readiStore = new ReadiStore(new URL('../../deprivation-index/data/', import.meta.url), get), readi = { book: await readiStore.index(), store: readiStore }, list = await counties();
const table = await countyTable({ heat, smoke, air, light, drive, readi, counties: list }), head = table.rows[0], col = name => head.indexOf(name), body = table.rows.slice(1), years = table.last - table.first + 1;
const row = (fips, year) => body[list.ids.indexOf(fips) * years + year - table.first], value = (r, name) => r[col(name)];

test('one row for every county and year, in the order of the dictionary', () => {
  assert.deepEqual(head, DICTIONARY.map(d => d.column)); assert.equal(body.length, list.ids.length * years); assert.equal(table.first, 1979); assert.ok(table.last >= 2026);
  assert.equal(new Set(body.map(r => r[0] + r[3])).size, body.length); for (const r of body) assert.equal(r.length, head.length);
  assert.deepEqual(row('08031', 2020).slice(0, 5), ['08031', 'Denver County', 'CO', '2020', '715522']); for (const d of table.dictionary) assert.ok(d.meaning && d.unit, d.column);
});

test('heat equals the table of the heat wave finder for every county and summer', async () => {
  const own = await everyCounty(heat); let n = 0;
  for (const r of own.rows.slice(1)) { const mine = row(r[0], +r[3]); assert.deepEqual(mine.slice(col('hot_days'), col('highest_heat_index') + 1), r.slice(4, 12), `${r[0]} ${r[3]}`); n++; }
  assert.ok(n > 140000, String(n)); assert.equal(value(row('02020', 2015), 'hot_days'), '');   // no heat in Alaska
});

test('smoke counted from the daily files equals the yearly numbers of the smoke day finder', () => {
  const { medium, heavy, any } = smoke.counts.layers; let n = 0;
  list.ids.forEach(fips => { const k = smoke.counts.find(fips); if (k < 0) return; for (let y = smoke.book.first; y <= smoke.book.last; y++) { const r = row(fips, y); assert.deepEqual([value(r, 'smoke_days'), value(r, 'heavy_smoke_days'), value(r, 'any_smoke_days')], [medium.at(k, y), heavy.at(k, y), any.at(k, y)].map(String), `${fips} ${y}`); n++; } });
  assert.ok(n > 48000, String(n)); assert.equal(value(row('08031', 2010), 'smoke_days'), ''); assert.equal(value(row('08031', 2020), 'smoke_days_known'), '366');
});

test('fine particles equal the file of the air pollution finder for every county and year', () => {
  const pm = air.counts.layers.pm; let n = 0;
  list.ids.forEach(fips => { const k = air.counts.find(fips); if (k < 0) return; for (let y = air.book.first; y <= air.book.last; y++) { const v = pm.at(k, y), r = row(fips, y); assert.deepEqual([value(r, 'pm25'), value(r, 'pm25_rank')], v === null ? ['', ''] : [v.toFixed(2), rank(v, air.book.steps[y - air.book.first]).toFixed(1)], `${fips} ${y}`); n++; } });
  assert.ok(n > 78000, String(n)); assert.equal(value(row('08031', 2020), 'pm25'), '8.90'); assert.equal(value(row('08031', 2020), 'pm25_rank'), '81.8'); assert.equal(value(row('08031', 1999), 'pm25'), ''); assert.equal(value(row('08031', 2025), 'pm25'), ''); assert.equal(value(row('02185', 2020), 'pm25'), '');
});

test('light, the deprivation index and the drive equal the files of their tools', async () => {
  const k = light.counts.find('48201'), v = light.counts.layers.light.at(k, 2019), r = row('48201', 2019);
  assert.equal(value(r, 'light'), String(v)); assert.equal(value(r, 'light_rank'), rank(v, light.book.steps[2019 - light.book.measured[0]]).toFixed(1)); assert.equal(value(r, 'light_long_rank'), String(light.counts.layers.long.at(k, 2019)));
  assert.equal(value(row('48201', 2009), 'light_long_rank'), ''); assert.equal(value(row('48201', 2005), 'light'), ''); assert.notEqual(value(row('48201', 2005), 'light_long_rank'), '');
  for (const [fips, y] of [['48201', 2012], ['08031', 2024], ['36061', 2009], ['06037', 2019]]) {
    const t = await readiStore.release('county', y), at = placeIn(await readiStore.areas('county', readi.book.census[y]), fips), mine = row(fips, y);
    assert.equal(value(mine, 'readi_us_rank'), String(t.rank[at]), `${fips} ${y}`); assert.equal(value(mine, 'readi_state_rank'), String(t.stateRank[at])); assert.equal(value(mine, 'readi_years'), `${y - 4}-${y}`);
  }
  assert.equal(value(row('48201', 2008), 'readi_us_rank'), '');
  const d = drive.counts.find('08031'), { minutes, miles, at } = drive.counts.layers;
  for (const y of [1985, 1990, 2005, 2026]) { const mine = row('08031', y), m = minutes.at(d, y); assert.equal(+value(mine, 'drive_minutes'), m); assert.equal(+value(mine, 'drive_miles'), +miles.at(d, y).toFixed(1)); assert.equal(value(mine, 'closest_center'), drive.book.places[at.at(d, y)].name); }
  assert.equal(value(row('08031', 1984), 'drive_minutes'), '');
});

test('the read-me names the license of the roads and cites the page', () => {
  const text = readMe({ title: 'T', about: ['a'], know: ['k'], sources: ['s'], name: table.name, path: 'exposures/', codes: ['county_fips'], license: ODBL }, new Date(Date.UTC(2026, 11, 25)));
  assert.match(text, /Open Database License \(ODbL\) 1\.0/); assert.match(text, /OpenStreetMap contributors/); assert.match(text, /omar-rosales\.github\.io\/exposures\//); assert.match(table.name, /^exposures-by-county-1979-20\d\d$/);
});
