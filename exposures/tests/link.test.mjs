// Run with: node --test exposures/tests/*.test.mjs
// The linker has to give, column for column, what each tool gives by itself for the same rows.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { get, storeOf } from '../../places/tests/disk.mjs';
import { american, loadRegions, old, RENAMED, toTracts } from '../../places/list.js';
import { W } from '../../places/words.js';
import { readDate } from '../../heat-waves/list.js';
import { TractHeat } from '../../heat-waves/tracts/data.js';
import { addHeat } from '../../heat-waves/tracts/match.js';
import { addSmoke } from '../../smoke-days/match.js';
import { addParticles } from '../../air-pollution/match.js';
import { addLight } from '../../light-at-night/match.js';
import { addDrive } from '../../drive-times/match.js';
import { Store as ReadiStore } from '../../deprivation-index/data.js';
import { cells as readiCells, match as addReadi } from '../../deprivation-index/match.js';
import { acsCode, columns, columnsOf, link, NAMES, PARTS, yearUsed } from '../link.js';
import dictionary from '../dictionary.js';
import * as say from '../words.js';

await loadRegions(); acsCode.set(RENAMED);
const heat = new TractHeat(new URL('../../heat-waves/tracts/tests/data/', import.meta.url), get); await heat.start();
const place = async folder => { const store = storeOf(`${folder}/data/`); return { store, book: await store.json('index.json'), counts: await store.pack('counties.gz') }; };
const smoke = await place('smoke-days'), air = await place('air-pollution'), light = await place('light-at-night'), drive = await place('drive-times');
const readiStore = new ReadiStore(new URL('../../deprivation-index/data/', import.meta.url), get), readiBook = await readiStore.index();
const load = async y => ({ list: await readiStore.areas('tract', readiBook.census[y]), ...await readiStore.release('tract', y) });
const sources = { heat: async () => heat, smoke: async () => smoke, air: async () => air, light: async () => light, drive: async () => drive, readi: async () => ({ book: readiBook, load }) };

// Places of the two counties of Vermont that the heat tool's own tests have files for
const LIST = { 2020: ['50013020100', '50013020200', '50009950100', '50009950200', '50009950500', '50013020100', '50013999999', 'abc'], 2010: ['50013020100', '50013020200', '50009950100', '50009950200', '50009950300'], zip: ['05458', '05486', '05905', '05846', '05463', '00001'] };
const DATES = ['2015-03-10', '2016-09-01', '2017-07-04', '2018-12-31', '2019-06-15', '2014-01-20', '2016-05-05', '2016-05-05'];
const rowsOf = way => LIST[way].map((text, i) => { const c = american.code(text, way === 'zip' ? { level: 'five' } : { level: 'tract', long: 11, from: 'tract' }, way); if (c.note) return c; const day = readDate(DATES[i]); return { ...c, day, year: new Date(day * 864e5).getUTCFullYear() }; });
const run = (way, more = {}) => link({ rows: rowsOf(way), way, sources, toTracts, old, notes: W.notes, ...more });
const part = (r, parts, name, record = 'long') => { const at = parts.slice(0, parts.indexOf(name)).reduce((n, p) => n + columnsOf(p, record).length, 0); return r.cells.slice(at, at + columnsOf(name, record).length); };
const own = (rows, name) => rows.map(r => r.cells ?? columnsOf(name).map((_, k, all) => k === all.length - 1 ? W.notes[r.note] ?? '' : ''));

for (const way of ['2020', '2010', 'zip']) for (const [days, annual] of [[365, 'before'], [30, 'same'], [90, 'before']]) {
  test(`every part equals its own tool: ${W.kinds[way]}, ${days} days, year ${annual}`, async () => {
    const got = await run(way, { days, annual }), good = got.filter(r => r.cells); assert.ok(good.length >= 4, String(good.length));
    const check = (name, rows) => got.forEach((r, i) => { if (r.cells) assert.deepEqual(part(r, PARTS, name), own(rows, name)[i], `${name}, row ${i + 1}`); });
    let rows = rowsOf(way); for (const r of rows) if (!r.note) { r.to = r.day - 1; r.day -= days; }
    await addHeat({ rows, way, rule: 'fixed', level: 5, shortest: 2, heat, toTracts }); check('heat', rows);
    rows = rowsOf(way); await addSmoke({ rows, way, span: [1, days], ...smoke, toTracts }); check('smoke', rows);
    rows = rowsOf(way); await addParticles({ rows, way, choice: annual === 'same' ? 'same' : '1', ...air, old }); check('air', rows);
    rows = rowsOf(way); await addLight({ rows, way, choice: annual === 'same' ? 'same' : '1', record: 'long', ...light, old }); check('light', rows);
    rows = rowsOf(way); await addDrive({ rows, way, rule: annual === 'same' ? 'same' : 'before', ...drive, old }); check('drive', rows);
    rows = rowsOf(way); const census = way === 'zip' ? 2020 : +way, tracts = way === 'zip' ? await toTracts(rows, way) : null;
    rows.forEach((r, i) => { if (r.note) return; if (tracts) r.code = tracts[i] ?? 'none'; r.release = yearUsed(r.year, annual); });
    await addReadi(rows, { releases: readiBook.levels.tract.filter(y => readiBook.census[y] === census), rule: 'ending', load });
    got.forEach((r, i) => { if (r.cells && (rows[i].rank !== undefined || rows[i].used)) assert.deepEqual(part(r, PARTS, 'readi'), readiCells(rows[i]), `readi, row ${i + 1}`); });
  });
}

test('the numbers of one row, written out', async () => {
  const [r] = await run('2020'), names = columns(PARTS).map(c => c[0]), value = name => r.cells[names.indexOf(name)];
  // Grand Isle County, Vermont, for March 10, 2015: the 365 days before it, and the year 2014
  assert.equal(value('tract_2020'), '50013020100'); assert.equal(value('heat_days'), '365'); assert.equal(value('heat_summer_days'), '153');
  assert.equal(value('smoke_from'), '2014-03-10'); assert.equal(value('smoke_to'), '2015-03-09'); assert.equal(value('light_years'), '2014'); assert.equal(value('pm25_years'), '2014'); assert.equal(value('pm25'), '6.99'); assert.equal(String(value('pm25_quintile')), '1'); assert.equal(String(value('centers_of')), '2014');
  // Codes of the 2020 census exist in the survey from 2016-2020 on, so an earlier date gets that period, and the note says so
  assert.equal(value('readi_years'), '2016-2020'); assert.equal(value('readi_note'), 'nearest years with this code');
  const [older] = await run('2010'), at = name => older.cells[names.indexOf(name)]; assert.equal(at('readi_years'), '2010-2014'); assert.equal(at('readi_note'), '');
  assert.ok(+value('heat_index_max') > 80 && +value('heat_index_max') < 110); assert.equal(String(value('drive_minutes')), '145'); assert.equal(value('closest_center'), 'Dartmouth Cancer Center'); assert.equal(String(value('hot_days')), '3'); assert.equal(String(value('smoke_days')), '8');
  assert.ok(+value('readi_us_rank') >= 0 && +value('readi_us_rank') <= 100); assert.ok(+value('light_rank') >= 0 && +value('light_rank') < 50);
});

test('a row that only some tools can answer keeps the answers it has, and says why the others are empty', async () => {
  const day = readDate('2011-02-01'), rows = [{ code: '50013020100', day, year: 2011 }, { code: '50013999999', day: readDate('2016-05-05'), year: 2016 }, { note: 'code', text: 'abc' }];
  await link({ rows, way: '2020', sources, toTracts, old, notes: W.notes });
  const names = columns(PARTS).map(c => c[0]), value = (r, name) => r.cells[names.indexOf(name)];
  // Smoke starts in 2011, so the 365 days before February 2011 have no smoke, but heat, fine particles, light, the index and the drive are there
  assert.equal(value(rows[0], 'smoke_note'), W.notes.range); assert.equal(value(rows[0], 'smoke_days'), ''); assert.equal(value(rows[0], 'heat_days'), '365'); assert.notEqual(value(rows[0], 'light_rank'), ''); assert.notEqual(value(rows[0], 'pm25'), ''); assert.equal(value(rows[0], 'pm25_years'), '2010'); assert.notEqual(value(rows[0], 'drive_minutes'), '');
  assert.equal(rows[0].filled, 5); assert.equal(rows[1].cells, undefined); assert.equal(rows[1].note, 'code'); assert.equal(rows[2].cells, undefined); assert.equal(rows[2].note, 'code');
});

test('only the parts that are asked for are worked out, in the order of the list', async () => {
  const asked = []; const watch = Object.fromEntries(Object.entries(sources).map(([k, f]) => [k, () => { asked.push(k); return f(); }]));
  const rows = rowsOf('2020').slice(0, 2); await link({ rows, way: '2020', parts: ['drive', 'smoke'], sources: watch, toTracts, old, notes: W.notes });
  assert.deepEqual(asked, ['drive', 'smoke']); assert.equal(rows[0].cells.length, columnsOf('drive').length + columnsOf('smoke').length); assert.deepEqual(Object.keys(rows[0].parts), ['drive', 'smoke']);
});

test('the measured record of light gives nanowatts, and the long record gives ranks only', async () => {
  const a = await run('2020', { parts: ['light'], record: 'light' }), b = await run('2020', { parts: ['light'] });
  assert.deepEqual(columnsOf('light', 'light').map(c => c[0]), ['light', 'light_rank', 'light_quintile', 'light_years', 'light_years_used', 'light_note']); assert.deepEqual(columnsOf('light').map(c => c[0]), ['light_rank', 'light_quintile', 'light_years', 'light_years_used', 'light_note']);
  assert.equal(a[0].cells.length, 6); assert.equal(b[0].cells.length, 5); assert.ok(+a[0].cells[0] >= 0);
});

test('a tract that the survey renamed after 2010 is found under its new code', () => {
  assert.equal(acsCode.get('02270000100'), '02158000100'); assert.equal(acsCode.get('50013020100'), '50013020100');
});

test('no two columns share a name, and every column is in the data dictionary', () => {
  for (const record of ['long', 'light']) { const names = columns(PARTS, record).map(c => c[0]); assert.equal(new Set(names).size, names.length); }
  const listed = new Set(dictionary.map(r => r.column)); for (const r of dictionary) assert.ok(r.meaning && r.unit, r.column); for (const record of ['long', 'light']) for (const [name] of columns(PARTS, record)) assert.ok(listed.has(name), name);
  assert.deepEqual(Object.keys(NAMES), PARTS);
});

test('the sentence for the methods section names the settings', () => {
  const text = say.methods({ way: '2020', parts: PARTS, days: 365, annual: 'before', record: 'long' });
  for (const piece of ['365 days before', 'year before', 'heat index', 'Hazard Mapping System', 'SatPM2.5 V6.GL.03', 'ReADI', 'cancer center', 'omar-rosales.github.io/exposures']) assert.ok(text.includes(piece), piece);
  assert.ok(!say.methods({ way: 'zip', parts: ['smoke'], days: 30, annual: 'same', record: 'long' }).includes('heat index'));
});

test('gives the same as the Python version, cell for cell', async () => {
  const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))); let cells = 0, filled = 0;
  const same = (a, b) => { const mine = a === null || a === undefined ? '' : String(a), theirs = b === null ? '' : String(b); if (mine === theirs) return true; const x = Number(mine), y = Number(theirs); return mine !== '' && theirs !== '' && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) < 1e-6 * Math.max(1, Math.abs(y)) + 0.051 * (/\.\d$/.test(mine) || /\.\d$/.test(theirs) ? 1 : 0); };
  for (const c of cases) {
    const way = c.way === 'block' ? '2020' : c.way, kind = c.way === 'zip' ? { level: 'five' } : c.way === 'block' ? { level: 'tract', long: 12, from: 'block_group' } : { level: 'tract', long: 11, from: 'tract' };
    const rows = c.codes.map((text, i) => { const code = american.code(text, kind, way), day = readDate(c.dates[i]); return code.note ? code : Number.isNaN(day) ? { note: 'date', code: code.code } : { ...code, day, year: new Date(day * 864e5).getUTCFullYear() }; });
    await link({ rows, way, days: c.days, annual: c.annual, record: c.record, sources, toTracts, old, notes: W.notes });
    const names = columns(PARTS, c.record).map(n => n[0]); assert.deepEqual(c.columns, names, `${c.way}: the same columns in the same order`);
    rows.forEach((r, i) => {
      if (!r.cells) { assert.ok(c.rows[i].every((v, k) => v === null || v === '' || /_note$|^tract_2020$/.test(names[k])), `${c.way} row ${i + 1} has numbers in Python only: ${c.rows[i]}`); return; }
      filled++; r.cells.forEach((v, k) => { cells++; if (/_note$/.test(names[k])) { assert.equal(v ?? '', c.rows[i][k] ?? '', `${c.way} ${c.codes[i]} ${c.dates[i]} ${names[k]}`); return; } // The heat tool rounds its averages to a tenth, and the two languages can round a number ending in 5 differently, as in its own tests
        if (/^(heat_index_mean|heat_index_max|night_low_mean)$/.test(names[k]) && v !== '' && c.rows[i][k] !== null) { assert.ok(Math.abs(+v - c.rows[i][k]) < .1001, `${c.way} ${c.codes[i]} ${c.dates[i]} ${names[k]}: ${v} and ${c.rows[i][k]}`); return; }
        assert.ok(same(v, c.rows[i][k]), `${c.way} ${c.codes[i]} ${c.dates[i]} ${names[k]}: ${v} and ${c.rows[i][k]}`); });
    });
  }
  assert.ok(filled > 400 && cells > 17000, `${filled} rows, ${cells} cells`);
});
