// The county population finder: the files against the figures saved when they were built and against the Census Bureau, and the page's code against the Python module.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { storeOf } from '../../places/tests/disk.mjs';
import { AGES, AGES18, GROUPS, Populations, STATES, decode, to18 } from '../pop.js';
import { DICTIONARY, methods, summary } from '../words.js';

const pop = new Populations(storeOf('populations/data/')), saved = JSON.parse(await readFile(new URL('../data/summary.json', import.meta.url)));
await pop.index();
const sum = list => list.reduce((a, b) => a + b, 0);

test('numbers of either sign come back from their bytes', () => {
  assert.deepEqual(decode(new Uint8Array([0, 1, 2, 3, 0x80, 0x01, 0xff, 0x01, 0xfe, 0xff, 0x03])), [0, -1, 1, -2, 64, -128, 32767]);
});

test('the build compared 563,400 numbers of 2020 to 2024 with the Census Bureau’s own file, and all were equal', () => {
  const c = saved.census_check;
  assert.deepEqual(c.same, { all: 563400, hisp: 562723 }); assert.deepEqual(c.differ, { all: 0, hisp: 677 });
  assert.deepEqual(Object.keys(c.differences_by_state), ['15'], 'only Hawaii, where NCI adjusts the populations by race');
  assert.equal(saved.lines, 22178259); assert.equal(saved.left_out, 0);
});

test('a county by age equals what the build saved, and the United States adds up', async () => {
  for (const [key, want] of Object.entries(saved.examples)) {
    const [county, year] = key.split(' '); if (!want.all) continue;
    const t = await pop.table({ counties: [county], from: +year, to: +year });
    assert.deepEqual(t.ages, want.by_age_all, key); assert.equal(sum(t.ages), want.all);
    assert.equal(sum((await pop.table({ counties: [county], from: +year, to: +year, sex: 'male' })).ages), want.male);
    assert.equal(sum((await pop.table({ counties: [county], from: +year, to: +year, group: 'hisp' })).ages), want.hisp);
  }
  let us = 0;
  for (const state of Object.keys(STATES)) us += sum((await pop.table({ counties: pop.book.states[state].counties, from: 2020, to: 2020 })).ages);
  assert.equal(us, saved.us_by_year[2020]); assert.equal(us, 331577720);
});

test('the five groups add up to everyone, and men and women to both', async () => {
  for (const counties of [['08031'], ['48201', '48113'], ['15003'], ['36061']]) {
    const all = await pop.table({ counties, from: 2005, to: 2012 }), parts = await Promise.all(Object.keys(GROUPS).slice(1).map(group => pop.table({ counties, from: 2005, to: 2012, group })));
    assert.deepEqual(all.ages, AGES.map((_, a) => sum(parts.map(p => p.ages[a]))));
    const [m, f] = await Promise.all(['male', 'female'].map(sex => pop.table({ counties, from: 2005, to: 2012, sex })));
    assert.deepEqual(all.ages, AGES.map((_, a) => m.ages[a] + f.ages[a]));
    assert.equal(all.rows.length, counties.length * 8 * 2 * 19);
  }
  assert.deepEqual(to18([1, 2, 3, ...Array(16).fill(0)]), [3, 3, ...Array(16).fill(0)]); assert.equal(AGES.length, 19); assert.equal(AGES18.length, 18); assert.equal(AGES18[0], '0-4');
});

test('counties that changed: Colorado is joined across 2001, and a year that the file does not have is reported', async () => {
  const adams = await pop.table({ counties: ['08001'], from: 2000, to: 2003 });
  assert.deepEqual(Object.keys(adams.byYear), ['2000', '2001', '2002', '2003']); assert.deepEqual(adams.missing, []);
  assert.ok(sum(adams.byYear[2001]) > 340000 && sum(adams.byYear[2002]) > 340000);
  const broomfield = await pop.table({ counties: ['08014'], from: 2000, to: 2003 });
  assert.deepEqual(broomfield.missing, [{ county: '08014', years: [2000, 2001] }]);
  const honolulu = await pop.table({ counties: ['15003'], from: 1998, to: 2001 });
  assert.deepEqual(honolulu.missing, [{ county: '15003', years: [1998, 1999] }]);
  // The whole state is complete in every year, because the areas that were combined are part of its file
  const hawaii = async year => sum((await pop.table({ counties: pop.book.states[15].counties, from: year, to: year })).ages);
  assert.ok(await hawaii(1999) > 1.1e6 && await hawaii(2000) > 1.1e6 && Math.abs(await hawaii(2000) / await hawaii(1999) - 1) < 0.02);
  assert.ok(!pop.counties('08').some(c => c.code.startsWith('0891')), 'the codes that only complete another county are not offered');
  assert.ok(pop.counties('15').some(c => c.code === '15900'));
});

test('gives the same as the Python version for 600 random selections', async () => {
  const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))); let people = 0, withMissing = 0;
  for (const [counties, from, to, sex, group, ages, missing] of cases) {
    const t = await pop.table({ counties, from, to, sex, group });
    assert.deepEqual(t.ages, ages, JSON.stringify([counties, from, to, sex, group])); assert.equal(sum(t.missing.map(m => m.years.length)), missing);
    people += sum(ages); if (missing) withMissing++;
  }
  assert.equal(cases.length, 600); assert.equal(people, 214684090); assert.equal(withMissing, 7);
});

test('the sentences name the place, the years and the source', () => {
  assert.equal(summary({ place: 'Denver County, Colorado', from: 2020, to: 2020, sex: 'both', group: 'all', total: 717620, years: 1 }), 'Denver County, Colorado had 717,620 residents in 2020.');
  assert.match(summary({ place: 'Colorado', from: 2018, to: 2022, sex: 'female', group: 'hisp', total: 3000000, years: 5 }), /3,000,000 person-years of female Hispanic residents from 2018 to 2022, which is an average of 600,000 people a year/);
  assert.match(methods({ place: 'Denver County, Colorado', from: 2018, to: 2022, sex: 'both', group: 'all' }), /SEER.*Woods & Poole.*person-years/);
  assert.deepEqual(DICTIONARY.map(d => d.column), ['county', 'name', 'year', 'sex', 'group', 'age', 'people']);
  for (const d of DICTIONARY) assert.ok(d.meaning.endsWith('.') && d.unit);
});
