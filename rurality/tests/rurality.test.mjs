// The rurality finder: the files against USDA's published counts, the edition rule, and the page's code against the Python module.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { storeOf } from '../../places/tests/disk.mjs';
import { COLUMNS, EDITIONS, addRurality, columnsOf, countyCodes, editionOf, groupOf } from '../match.js';
import dictionary from '../dictionary.js';
import * as say from '../words.js';

const store = storeOf('rurality/data/'), counties = await store.json('counties.gz'), summary = JSON.parse(await readFile(new URL('../data/summary.json', import.meta.url)));
const states = (kind, edition) => { const out = {}; counties.ids.forEach((id, i) => { const v = counties[`${kind}${edition}`][i]; if (v != null && id.slice(0, 2) <= '56') out[v] = (out[v] ?? 0) + 1; }); return out; };

test('the counties in each Continuum Code equal the table in USDA’s documentation, for 2023 and 2013', () => {
  // https://www.ers.usda.gov/data-products/rural-urban-continuum-codes/documentation, the 50 states and D.C.
  assert.deepEqual(states('rucc', 2023), { 1: 443, 2: 385, 3: 358, 4: 201, 5: 76, 6: 379, 7: 247, 8: 466, 9: 589 });
  assert.deepEqual(states('rucc', 2013), { 1: 432, 2: 379, 3: 356, 4: 214, 5: 92, 6: 593, 7: 433, 8: 220, 9: 424 });
  assert.equal(Object.values(states('rucc', 2023)).reduce((a, b) => a + b), 3144);
  assert.equal(Object.values(states('rucc', 2013)).reduce((a, b) => a + b), 3143);
});

test('every edition is in the files with the codes that its scale has', () => {
  const range = (kind, edition) => { const v = counties[`${kind}${edition}`].filter(x => x != null); return [Math.min(...v), Math.max(...v)]; };
  for (const e of [1974, 1983, 1993]) assert.deepEqual(range('rucc', e), [0, 9]);
  for (const e of [2003, 2013, 2023]) assert.deepEqual(range('rucc', e), [1, 9]);
  assert.deepEqual([1993, 2003, 2013, 2024].map(e => range('uic', e)[1]), [9, 12, 12, 9]);
  for (const e of EDITIONS.nchs) assert.deepEqual(range('nchs', e), [1, 6]);
  assert.equal(Object.keys(summary.sources).length, 20);
  assert.deepEqual([summary.tracts[2000].n, summary.tracts[2010].n, summary.tracts[2020].n], [65321, 74002, 85528]);
});

test('a row receives the edition of its decade, the first edition before that and the last one after', () => {
  assert.deepEqual([1968, 1974, 1979, 1980, 1989, 1990, 1999, 2000, 2009, 2010, 2019, 2020, 2026, 2035].map(y => editionOf('rucc', y)), [1974, 1974, 1974, 1983, 1983, 1993, 1993, 2003, 2003, 2013, 2013, 2023, 2023, 2023]);
  assert.deepEqual([1985, 1995, 2004, 2012, 2020, 2024].map(y => editionOf('uic', y)), [1993, 1993, 2003, 2013, 2024, 2024]);
  assert.deepEqual([1985, 1995, 2004, 2012, 2020].map(y => editionOf('nchs', y)), [1990, 1990, 2006, 2013, 2023]);
  assert.deepEqual([2005, 2015, 2019, 2020].map(y => editionOf('zipRuca', y)), [2010, 2010, 2010, 2020]);
  assert.deepEqual([1995, 2005, 2015, 2022].map(y => editionOf('zipFar', y)), [2000, 2000, 2010, 2020]);
  assert.equal(editionOf('rucc', 1995, 'newest'), 2023); assert.equal(editionOf('rucc', null), 2023);
  assert.deepEqual([1, 3, 4, 6, 7, 9, 10, 99].map(groupOf), ['metropolitan', 'metropolitan', 'micropolitan', 'micropolitan', 'small town', 'small town', 'rural', '']);
});

test('known places have the codes that the sources give them', () => {
  const denver = y => countyCodes(counties, '08031', y).cells;
  assert.deepEqual(denver(2021), [1, 2023, 'metro', 1, 2024, 1, 2023]);
  assert.deepEqual(denver(1995), [0, 1993, 'metro', 1, 1993, 1, 1990]);
  // A county that was renamed is found under either code, in the editions before and after the change
  assert.deepEqual(countyCodes(counties, '46113', 2021).cells.slice(0, 2), [9, 2023]);
  assert.deepEqual(countyCodes(counties, '46102', 2005).cells.slice(0, 2), [7, 2003]);
  // Connecticut's counties have no code in the edition of 2023, which uses planning regions, and the page says so
  const fairfield = countyCodes(counties, '09001', 2022);
  assert.equal(fairfield.cells[0], ''); assert.deepEqual(fairfield.missing.slice(0, 1), ['Continuum Code of 2023']);
  assert.equal(countyCodes(counties, '99999', 2020).found, false);
});

test('gives the same as the Python version for 4,600 counties, tracts and ZIP codes', async () => {
  const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))); let rows = 0, notFound = 0;
  for (const c of cases) {
    const list = c.codes.map((code, i) => ({ code: c.way === 'county' || c.way === 'zip' ? code.padStart(5, '0') : code, year: c.years[i] }));
    await addRurality({ rows: list, way: c.way, choice: c.choice, store });
    assert.deepEqual(c.names, columnsOf(c.way).map(([name]) => name));
    list.forEach((r, i) => {
      const mine = r.cells ? r.cells.map(v => String(v)) : [...Array(c.names.length - 1).fill(''), 'code not found'];
      assert.deepEqual(mine, c.rows[i], `${c.way} ${c.codes[i]} ${c.years[i]} ${c.choice}`); rows++; if (!r.cells) notFound++;
    });
  }
  assert.equal(rows, 4600); assert.ok(notFound >= 1);
});

test('every column has a meaning, and the methods name the editions', () => {
  const names = new Set(Object.values(COLUMNS).flat().map(([n]) => n));
  assert.deepEqual(new Set(dictionary.map(d => d.column)), names);
  for (const d of dictionary) assert.ok(d.meaning.length > 20 && d.meaning.endsWith('.'), d.column);
  assert.match(say.methods({ way: 'county', choice: 'year' }), /1974, 1983, 1993, 2003, 2013 and 2023/);
  assert.match(say.methods({ way: '2010', choice: 'year' }), /2010 census tracts, and with its Frontier and Remote Area codes of 2010/);
  assert.match(say.methods({ way: 'zip', choice: 'newest' }), /the most recent edition/);
  for (const way of ['county', 'zip', '2000', '2010', '2020']) assert.doesNotMatch(say.methods({ way, choice: 'year' }), /undefined|NaN/);
});
