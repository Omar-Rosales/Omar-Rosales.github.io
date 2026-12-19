import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { EMPTY, NONE, STATES, Store } from '../data.js';
import { censusOf, cells, codeOf, digits, kindOf, LEVELS, match, nearest, result, wanted, yearOf } from '../match.js';
import { unpackOutlines } from '../map.js';
import * as say from '../words.js';

const base = new URL('../data/', import.meta.url), bytes = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const store = new Store(base, async url => { const b = await fs.readFile(url); return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => bytes(b) }; }), book = await store.index(), levels = Object.keys(LEVELS);

test('every release has a number for every place', async () => {
  assert.deepEqual(book.releases, Array.from({ length: book.releases.length }, (_, i) => 2009 + i)); assert.ok(book.releases.length >= 16);
  for (const level of levels) for (const y of book.levels[level]) {
    const areas = await store.areas(level, book.census[y]), t = await store.release(level, y), n = areas.length, seen = new Array(101).fill(0); assert.equal(t.rank.length, n, `${level} ${y}`);
    let ranked = 0, empty = 0; for (let i = 0; i < n; i++) { if (t.rank[i] === NONE) continue; if (t.rank[i] === EMPTY) { empty++; continue; } ranked++; seen[t.rank[i]]++; assert.ok(t.tenth[i] >= 1 && t.tenth[i] <= 10 || t.tenth[i] >= EMPTY, `${areas[i]} ${y}`); }
    assert.equal(ranked, book.areas[y][level].ranked, `${level} ${y}`); assert.equal(empty, 0);
    for (let r = 1; r < 100; r++) assert.ok(Math.abs(seen[r] / ranked - .01) < .0025, `${level} ${y}: ${seen[r]} of ${ranked} have rank ${r}`);
    assert.ok(Math.abs(seen[0] / ranked - .005) < .003 && Math.abs(seen[100] / ranked - .005) < .003);
    assert.ok(areas.every((a, i) => a.length === LEVELS[level][2] && (!i || areas[i - 1] < a) && a.slice(0, 2) in STATES), `${level} ${y}: codes in order`);
  }
});

test('the three kinds of files agree', async () => {
  for (const c of [0, 250, 1400, 2700].map(i => book.counties[i])) {
    const behind = await store.county(c.fips), get = await store.tracts(c.fips.slice(0, 2));
    for (const y of book.releases) {
      const areas = await store.areas('county', book.census[y]), t = await store.release('county', y), r = book.ranks[y][c.i], k = areas.indexOf(c.fips);
      if (r < 0) { assert.ok(!behind[y]); continue; } assert.equal(t.rank[k], r); assert.equal(behind[y].rank, r); assert.equal(behind[y].values.length, 17); assert.ok(behind[y].stands.every(v => v >= 0 && v <= 100));
      const tracts = await store.areas('tract', book.census[y]), u = await store.release('tract', y), mine = [...get(y)].filter(([id]) => id.startsWith(c.fips.slice(2)));
      for (const [id, v] of mine) { const i = tracts.indexOf(c.fips.slice(0, 2) + id); assert.equal(u.rank[i], v.rank); if (u.tenth[i] < EMPTY) assert.equal(u.tenth[i], v.tenth); }
    }
  }
});

test('nearly every ranked tract has an outline', async () => {
  for (const [st, y] of [['08', 2009], ['08', 2014], ['08', book.last], ['09', book.last], ['11', 2015]]) {
    const { shapes } = unpackOutlines(await store.outlines(st, y)), ids = new Set(shapes.map(s => s.id)), tracts = (await store.tracts(st))(y), gone = [...tracts.keys()].filter(i => !ids.has(i));
    assert.ok(tracts.size > 100 && gone.length <= tracts.size * .012, `${st} ${y}: ${gone.length} of ${tracts.size} without an outline`);
    assert.ok(shapes.every(s => s.box[0] > -180 && s.box[2] < -60 && s.box[1] > 18 && s.box[3] < 72));
  }
});

test('a list gets the same answers as in Python', async () => {
  const { lists, years } = JSON.parse(await fs.readFile(new URL('example.json', import.meta.url)));
  for (const [text, y] of years) { const got = yearOf(text); assert.equal(Number.isNaN(got) ? null : got, y, text); }
  const load = level => async y => ({ list: await store.areas(level, book.census[y]), ...await store.release(level, y) });
  for (const l of lists) {
    const kind = kindOf(l.codes); assert.equal(kind.level, l.level);
    const rows = l.codes.map((c, i) => { const d = codeOf(c, kind); return d.note ? d : l.release ? { ...d, release: l.release } : { ...d, year: l.years[i] }; });
    let census = null; if (l.census) { const sets = [...new Set(book.levels[l.level].map(y => book.census[y]))]; census = censusOf(rows.filter(r => !r.note).map(r => r.code), Object.fromEntries(await Promise.all(sets.map(async c => [c, await store.areas(l.level, c)])))).best; assert.equal(census, l.census); }
    await match(rows, { releases: book.levels[l.level].filter(y => !census || book.census[y] === census), rule: l.rule, load: load(l.level) });
    rows.forEach((r, i) => { const [rank, tenth, score, span, note] = l.answers[i], got = cells(r); assert.deepEqual([got[0], got[1], got[3], got[4]], [rank ?? '', tenth ?? '', span, note].map(String), `${l.level} ${l.codes[i]} ${l.years?.[i]}`); if (score !== null) assert.ok(Math.abs(got[2] - score) < 1e-9); });
  }
});

test('codes in many shapes', () => {
  for (const t of ['08031004107', ' 08031004107 ', '1400000US08031004107', '08031-0041.07', '08031004107.0']) assert.equal(digits(t).code, '08031004107', t);
  assert.equal(digits('G0800310004107').code, '08031004107'); assert.equal(digits('G0800310').code, '08031'); assert.ok(digits('4.82E+10').broken); assert.deepEqual(digits('Harris'), {});
  assert.deepEqual(kindOf(['8031004107', '48201210100']), { level: 'tract', long: 11 }); assert.equal(kindOf(['48201', '8031']).level, 'county'); assert.equal(kindOf(['080310041071']).level, 'block_group'); assert.equal(kindOf(['80310041071', '60371011101']).level, 'block_group'); assert.equal(kindOf(['12', 'x']), null);
  assert.equal(codeOf('8031004107', { level: 'tract', long: 11 }).code, '08031004107'); assert.equal(codeOf('080310041071234', { level: 'block_group', long: 15 }).code, '080310041071'); assert.equal(codeOf('72001956300', { level: 'tract', long: 11 }).note, 'pr');
});

test('years', () => {
  assert.equal(wanted(2012, 'around'), 2014); assert.equal(wanted(2012, 'ending'), 2012); assert.deepEqual(nearest([2010, 2011, 2012, 2013], 2011), [2011, 2010, 2012, 2013]);
  const out = result(['id', 'readi_rank'], [['1', 'x']], [{ rank: 5, tenth: 1, score: -1.5, used: 2014, near: false }]); assert.deepEqual(out, [['id', 'readi_rank', 'readi_rank_2', 'readi_state_decile', 'readi_score', 'readi_years', 'readi_note'], ['1', 'x', '5', '1', '-1.500', '2010-2014', '']]);
});

test('the words are whole sentences', () => {
  for (const rank of [0, 37, 100]) assert.match(say.answer('Denver County', rank, 2014), /^Denver County .*\.$/);
  for (const tracts of [[], [{ rank: 4 }], [{ rank: 90 }, { rank: 3 }], [{ rank: 10 }, { rank: 3 }]]) { const t = say.mapText('Denver County', tracts); assert.match(t, /\.$/); assert.ok(!/undefined|NaN/.test(t), t); }
  for (const [one, rule] of [[null, 'around'], [null, 'ending'], [2014, 'around']]) for (const level of levels) { const t = say.methods({ level, rule, one, census: level === 'county' ? null : 2010, first: 2009, last: 2024 }); assert.match(t, /Gladish et al\., 2026/); assert.match(t, /Rosales, 2026/); assert.ok(!/undefined|null|NaN/.test(t), t); }
  assert.equal(say.tractName('08031004107'), '41.07'); assert.equal(say.tractName('48201210100'), '2101'); assert.deepEqual(Object.keys(say.MEASURES), book.measures);
});

test('the dictionary has every column of the download', async () => {
  const list = JSON.parse(await fs.readFile(new URL('dictionary.json', base))), sizes = JSON.parse(await fs.readFile(new URL('downloads.json', base)));
  for (const c of ['geoid', 'state', 'county', 'years', 'population', 'readi_rank', 'readi_state_decile', 'readi_score', 'filled', ...book.measures]) assert.ok(list.find(d => d.column === c)?.meaning, c);
  for (const level of levels) { assert.ok(sizes[level].all > 1e5); if (level !== 'county') assert.deepEqual(Object.keys(sizes[level]).filter(k => +k).map(Number), book.levels[level]); }
});
