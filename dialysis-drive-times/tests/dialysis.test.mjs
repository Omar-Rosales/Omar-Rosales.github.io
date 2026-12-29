// Run with: node --test dialysis-drive-times/tests/*.test.mjs
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { american, loadRegions, old } from '../../places/list.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { W } from '../../places/words.js';
import { addDrive, changes, closest, facilities, yearOfFacilities } from '../match.js';
import * as say from '../words.js';

const store = storeOf('dialysis-drive-times/data/'), book = await store.json('index.json'), counts = await store.pack('counties.gz'), places = facilities(await store.json('facilities.gz')), at = f => counts.find(f);
const years = Array.from({ length: book.last - book.first + 1 }, (_, i) => book.first + i), text = async name => (await readFile(new URL(name, import.meta.url), 'utf8')).replace(/\u00a0/g, ' ');

test('only the facilities of that time count', async () => {
  assert.equal(yearOfFacilities(2018, 'before'), 2017); assert.equal(yearOfFacilities(2018, 'same'), 2018);
  // The closest facility of a place in a year was open at the end of that year, for counties, ZIP codes and tracts
  for (const layer of [counts, await store.pack('zips.gz'), await store.pack('tracts/2020/08.gz'), await store.pack('tracts/2000/48.gz')]) for (let i = 0; i < layer.ids.length; i += 7) for (const y of [1985, 1999, 2011, 2018, 2025]) { const r = closest(layer, i, y, book); if (typeof r !== 'string') { const p = places[r.place]; assert.ok(say.there(p, y), `${p.name} ${y}`); assert.ok(p.certified <= `${y}-12-31` && (!p.ended || p.ended > `${y}-12-31`), `${p.name} ${y}`); } }
  assert.equal(closest(counts, at('08123'), 1984, book), 'range'); assert.equal(closest(counts, at('08123'), 2026, book), 'range');
  // A county from which no road leads to a facility says so
  const none = counts.ids.findIndex((_, i) => counts.layers.minutes.at(i, 2020) === null); assert.ok(none >= 0); assert.equal(closest(counts, none, 2020, book), 'dialysis');
  // A facility that moved has one row for each address, and the rows do not overlap
  const rows = new Map(); for (const p of places) rows.set(p.ccn, [...(rows.get(p.ccn) ?? []), p]); let moved = 0;
  for (const list of rows.values()) { if (list.length > 1) moved++; list.sort((a, b) => a.from - b.from); for (let i = 1; i < list.length; i++) assert.ok(list[i].from > list[i - 1].to, list[i].ccn); for (const p of list) { assert.ok(p.from <= p.to && p.from >= book.first && p.to <= book.last); assert.equal(p.certified, list[0].certified); } }
  assert.ok(moved > 100);
});

test('gives the same as the Python version for every kind of code', async () => {
  const cases = JSON.parse(await readFile(new URL('cases.json', import.meta.url))); await loadRegions(); let filled = 0;
  for (const c of cases) {
    const kind = c.way === 'county' || c.way === 'zip' ? { level: 'five' } : { level: 'tract', long: 11, from: 'tract' }, rows = c.codes.map((t, i) => ({ ...american.code(t, kind, c.way), year: c.years[i] }));
    await addDrive({ rows, way: c.way, rule: c.rule, book, places, counts, store, old });
    rows.forEach((r, i) => { const [minutes, miles, name, ccn, place, as, note] = c.rows[i], what = `${c.way} ${c.codes[i]} ${c.years[i]}`; if (note) { assert.equal(W.notes[r.note], note, what); return; } filled++; assert.ok(Math.abs(r.minutes - minutes) < 1e-6, what); assert.ok(Math.abs(r.miles - miles) < 1e-6, what); assert.deepEqual([r.cells[2], r.cells[3], r.cells[4], r.as], [name, ccn, place, as], what); });
  }
  assert.ok(filled > 250);
});

test('the files fit together', async () => {
  assert.equal(counts.ids.length, 3143); assert.deepEqual([book.first, book.last], [1985, 2025]); const n = years.length; for (const list of [book.national.minutes, book.national.miles, book.middle, book.bands, book.open, book.over]) assert.equal(list.length, n);
  for (const b of book.bands) { assert.equal(b.length, 7); assert.ok(Math.abs(b.reduce((a, v) => a + v, 0) - 100) < .1); } assert.ok(book.national.minutes[0] > book.national.minutes.at(-1)); assert.ok(places.every(p => p.lat > 18 && p.lat < 72 && p.lon < -66 && /^\d{6}$/.test(p.ccn) && /^\d{5}$/.test(p.county)));
  // The facilities of a year in the list are as many as the page says, and those of a county as many as its row says
  years.forEach((y, j) => { if (y % 5 && y !== book.last) return; const open = places.filter(p => say.there(p, y)); assert.equal(open.length, book.open[j], y); for (const f of ['08123', '48201', '06037', '30069']) assert.equal(counts.layers.facilities.at(at(f), y), open.filter(p => p.county === f).length, `${f} ${y}`); });
  // The people of the tracts give the number of the county
  const co = await store.pack('tracts/2020/08.gz'); for (const y of [1985, 2005, 2025]) { let sum = 0, people = 0; co.ids.forEach((id, i) => { if (id.startsWith('08123')) { sum += co.people[i] * co.layers.minutes.at(i, y); people += co.people[i]; } }); assert.ok(Math.abs(sum / people - counts.layers.minutes.at(at('08123'), y)) < .06, y); }
});

test('finds what changed', () => {
  // Facility 0 is there all the time. Facility 1 opens in 2002. Facility 2 closes after 2000. Facility 3 moves in 2003: its first address ends in 2002 and its second begins in 2003.
  const list = [{ ccn: '000001', from: 2000, to: 2003 }, { ccn: '000002', from: 2002, to: 2003 }, { ccn: '000003', from: 2000, to: 2000 }, { ccn: '000004', from: 2000, to: 2002 }, { ccn: '000004', from: 2003, to: 2003 }], small = { first: 2000, last: 2003 };
  const found = changes([{ people: 60, at: y => y < 2002 ? 0 : 1, minutes: y => y < 2002 ? 40 : 10 }, { people: 30, at: y => y < 2001 ? 2 : 0, minutes: y => y < 2001 ? 5 : 25 }, { people: 10, at: y => y < 2003 ? 3 : 4, minutes: y => y < 2003 ? 8 : 20 }], small, list);
  assert.deepEqual(found.map(c => [c.year, c.kind, c.place, c.share, Math.round(c.from * 10) / 10, Math.round(c.to * 10) / 10]), [[2002, 'opened', 1, 60, 32.3, 14.3], [2001, 'closed', 2, 30, 26.3, 32.3], [2003, 'moved', 4, 10, 14.3, 15.5]]);
});

test('says it in plain words', () => {
  const t = (people, value) => ({ people, value }); assert.equal(say.mapText('Weld County', 2017, [t(50, 12), t(30, 40), t(20, null)]), 'At the end of 2017, 50% of the people in Weld County lived more than 30 minutes away, and 20% more than an hour.'); assert.equal(say.mapText('Denver County', 2017, [t(50, 12)]), 'At the end of 2017, nobody in Denver County lived more than 30 minutes away.'); assert.equal(say.mapText('Weld County', 2017, [t(970, 12), t(30, 44)]), 'At the end of 2017, 3.0% of the people in Weld County lived more than 30 minutes away, and nobody more than an hour.');
  assert.deepEqual([0, .04, 3.04, 9.96, 54.4, 99.96].map(say.percent), ['0%', '0%', '3.0%', '10%', '54%', '100%']);
  assert.equal(say.answer('Weld County', 'minutes', 2017, 9.6), 'At the end of 2017, the average person in Weld County lived <b>10 minutes by car</b> from the closest dialysis facility.'); assert.equal(say.answer('Weld County', 'miles', 2025, 5.24), 'At the end of 2025, the average person in Weld County lived <b>5.2 miles by road</b> from the closest dialysis facility.'); assert.match(say.answer('Aleutians West Census Area', 'minutes', 2020, null), /no road inside the United States led from Aleutians West Census Area to a dialysis facility/);
  const p = { name: 'DaVita Greeley Dialysis', city: 'Greeley', state: 'CO', certified: '1998-05-12', from: 1998, to: 2025 }; assert.equal(say.since(p), 'certified in May 1998'); assert.ok(say.there(p, 1998) && say.there(p, 2025) && !say.there(p, 1997));
  assert.equal(say.records([{ place: p, share: 100 }], 2020, 9.4, 'minutes', 1), 'For everybody there it was DaVita Greeley Dialysis in Greeley, CO, certified in May 1998. The county had 1 facility of its own. The national average was 9 minutes.');
  assert.equal(say.records([{ place: p, share: 62 }, { place: p, share: 38 }], 2020, 9.4, 'minutes', 0), 'For 62% of its people it was DaVita Greeley Dialysis in Greeley, CO, certified in May 1998. The county had no facility of its own. The national average was 9 minutes.');
  assert.equal(say.records([{ place: p, share: 28 }, { place: p, share: 22 }, { place: p, share: 20 }], 2020, 5.26, 'miles', 4), 'Its people were closest to 3 different facilities. For the most of them, 28%, it was DaVita Greeley Dialysis in Greeley, CO. The county had 4 facilities of its own. The national average was 5.3 miles.'); assert.equal(say.records([], 2020, 9.4, 'minutes', 2), 'The national average was 9 minutes.');
  assert.equal(say.changeText({ kind: 'opened', share: 60, from: 32.3, to: 14.3 }, p), 'DaVita Greeley Dialysis in Greeley, CO, opened. The average drive fell from 32 minutes to 14 minutes.'); assert.equal(say.changeText({ kind: 'closed', share: 30, from: 9.1, to: 9.4 }, p), 'DaVita Greeley Dialysis in Greeley, CO, closed. It was the closest one for 30% of the people, and the average drive stayed at about 9 minutes.'); assert.match(say.changeText({ kind: 'moved', share: 30, from: 9.4, to: 12.6 }, p), /, moved\. The average drive rose from 9 minutes to 13 minutes\.$/);
  assert.match(say.countryText(2025, 7014, [60, 25, 8, 4, 1.6, 1.1, .3]), /At the end of 2025, 7,014 facilities were open\. 85% of Americans lived within 20 minutes of one, and 1\.1% more than an hour away\.$/);
  for (const way of ['county', 'zip', '2010']) for (const rule of ['before', 'same']) assert.doesNotMatch(say.methods({ way, rule }), /—|undefined|;|:/);
});
