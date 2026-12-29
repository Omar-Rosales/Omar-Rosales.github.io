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
  // An island with a facility of its own drives on its own streets, and has no road before its first facility: Lanai and Molokai in Hawaii.
  // Santa Catalina in California has no facility and no car ferry, so it has no road in any year.
  const hawaii = await store.pack('tracts/2020/15.gz'), california = await store.pack('tracts/2020/06.gz'), island = (pack, tract, y) => { const i = pack.find(tract); assert.ok(i >= 0, tract); return pack.layers.minutes.at(i, y); };
  assert.equal(island(hawaii, '15009031601', 1998), null); assert.ok(island(hawaii, '15009031601', 2020) < 10); for (const tract of ['15009031700', '15009031801']) assert.ok(island(hawaii, tract, 2020) < 30, tract);
  for (const y of [1985, 2005, 2020]) assert.equal(island(california, '06037599000', y), null);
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
  assert.equal(say.answer('Weld County', 'minutes', 2017, 9.6), 'At the end of 2017, the average person in Weld County lived <b>10 minutes by car</b> from the closest dialysis facility.'); assert.equal(say.answer('Weld County', 'miles', 2025, 5.24), 'At the end of 2025, the average person in Weld County lived <b>5.2 miles by road</b> from the closest dialysis facility.'); assert.match(say.answer('Aleutians West Census Area', 'minutes', 2020, null), /^At the end of 2020, no road or car ferry on the map led from Aleutians West Census Area to a dialysis facility in the United States\.$/);
  const p = { name: 'DaVita Greeley Dialysis', city: 'Greeley', state: 'CO', certified: '1998-05-12', from: 1998, to: 2025 }; assert.equal(say.since(p), 'certified in May 1998'); assert.ok(say.there(p, 1998) && say.there(p, 2025) && !say.there(p, 1997));
  assert.equal(say.records([{ place: p, share: 100 }], 2020, 9.4, 'minutes', 1), 'For everybody there it was DaVita Greeley Dialysis in Greeley, CO, certified in May 1998. The county had 1 facility of its own. The national average was 9 minutes.');
  assert.equal(say.records([{ place: p, share: 62 }, { place: p, share: 38 }], 2020, 9.4, 'minutes', 0), 'For 62% of its people it was DaVita Greeley Dialysis in Greeley, CO, certified in May 1998. The county had no facility of its own. The national average was 9 minutes.');
  assert.equal(say.records([{ place: p, share: 28 }, { place: p, share: 22 }, { place: p, share: 20 }], 2020, 5.26, 'miles', 4), 'Its people were closest to 3 different facilities. For the most of them, 28%, it was DaVita Greeley Dialysis in Greeley, CO. The county had 4 facilities of its own. The national average was 5.3 miles.'); assert.equal(say.records([], 2020, 9.4, 'minutes', 2), 'The national average was 9 minutes.');
  assert.equal(say.changeText({ kind: 'opened', share: 60, from: 32.3, to: 14.3 }, p), 'DaVita Greeley Dialysis in Greeley, CO, opened. The average drive fell from 32 minutes to 14 minutes.'); assert.equal(say.changeText({ kind: 'closed', share: 30, from: 9.1, to: 9.4 }, p), 'DaVita Greeley Dialysis in Greeley, CO, closed. It was the closest one for 30% of the people, and the average drive stayed at about 9 minutes.'); assert.match(say.changeText({ kind: 'moved', share: 30, from: 9.4, to: 12.6 }, p), /, moved\. The average drive rose from 9 minutes to 13 minutes\.$/);
  assert.match(say.countryText(2025, 7014, [60, 25, 8, 4, 1.6, 1.1, .3]), /At the end of 2025, 7,014 facilities were open\. 85% of Americans lived within 20 minutes of one, and 1\.1% more than an hour away\.$/);
  for (const way of ['county', 'zip', '2010']) for (const rule of ['before', 'same']) assert.doesNotMatch(say.methods({ way, rule }), /—|undefined|;|:/);
});

// The pages quote numbers of the files. This test waits until the tool is on the site, and the job that makes new numbers skips it,
// so that new numbers can be saved before the sentences are written again with them.
const onSite = existsSync(new URL('../../projects/dialysis-drive-times.qmd', import.meta.url)), inJob = process.env.GITHUB_WORKFLOW === 'Update the dialysis drive times';
test('the pages quote the numbers of the files', { skip: !onSite || inJob }, async () => {
  const c = JSON.parse(await text('../model/checks.json')), o = JSON.parse(await text('../model/osrm.json')), page = await text('../index.qmd'), project = await text('../../projects/dialysis-drive-times.qmd'), list = await text('../../checks.qmd');
  // Rounded half up on the decimal digits, as the script that wrote the sentences rounds
  const r = (v, d = 0) => Number(`${Math.round(Number(`${v}e${d}`))}e-${d}`).toFixed(d), n0 = v => v.toLocaleString('en-US'), F = book.first, L = book.last, of = (list, y) => list[y - F];
  const shares = Object.values(c.reports).map(v => v.both / v.open_here * 100), low = r(Math.min(...shares), 1), high = r(Math.max(...shares), 1), fiscal = Object.keys(c.reports).map(Number), u = c.units, li = c.listing, sg = c.second_geocoder, mv = c.moved, again = book.again;
  const day = new Date(`${li.day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }), worst = Math.max(...Object.values(c.providers).map(([a, b]) => Math.abs(b / a - 1) * 100));
  const located = Object.values(c.located).reduce((a, b) => a + b, 0), address = c.located.address / located * 100, street = (c.located.street ?? 0) / located * 100, band = Object.fromEntries(o.bands.map(b => [b.from, b.difference_middle])), short = o.bands.filter(b => b.to <= 20).reduce((a, b) => a + b.tracts, 0) / o.tracts * 100;
  assert.equal(again.same_time, again.tracts); assert.equal(again.none_closer, again.tracts); assert.ok([0, 5, 10].every(k => Math.abs(band[k]) < 1) && band[20] < 0 && band[40] < 0);
  for (const part of [`between ${low}% and ${high}% appear in the report issued two years later, for each of the ${fiscal.length} reports from fiscal year ${Math.min(...fiscal)} to ${Math.max(...fiscal)}`,
    `as ${[1985, 1986, 1987].map(y => n0(u[y][0])).join(', ')} and ${n0(u[1988][0])}. This list has ${[1985, 1986, 1987].map(y => n0(u[y][1])).join(', ')} and ${n0(u[1988][1])} facilities with hemodialysis`, `is within ${r(worst)}% of theirs in each of the ${Object.keys(c.providers).length} years`,
    `Of the ${n0(li.listed)} facilities on [Medicare's listing](https://data.cms.gov/provider-data/dataset/23ew-n7w9) of ${day}, ${n0(li.both)} are open on that day in this list, which is ${r(li.both / li.listed * 100, 1)}%`,
    `${r(address)}% of the facility addresses were located by their street address`, `the other ${r(100 - address - street)}% stand at`, `a median of ${r(c.zip_center_km.middle, 1)} km from that center`,
    `was asked for ${sg.asked} of the addresses that the first one had found. It located ${sg.at_a_house} of them at the level of a building, a median of ${sg.median_m} meters from the first, and ${r(sg.within_1_km)}% within one kilometer`,
    `For all ${n0(o.tracts)} census tracts of ${o.states}, the drive to the closest facility of the state in ${o.year}`, `a mean of ${r(o.miles_ours, 1) === r(o.miles_osrm, 1) ? `${r(o.miles_ours, 1)} miles in both` : `${r(o.miles_ours, 1)} miles here and ${r(o.miles_osrm, 1)} in OSRM`} and a correlation of ${r(o.correlation_miles, 3)}`, `the same facility for ${r(o.same_facility_people)}% of the population`,
    `a median of ${r(o.other_facility_longer_middle, 1)} minutes longer than the drive to its own`, `which are ${r(short)}% of the tracts`, `by a median of ${r(-band[20], 1)} minutes for drives of 20 to 40 minutes and ${r(-band[40], 1)} minutes for longer ones`,
    `the drive of each of the ${n0(again.tracts)} census tracts of ${again.state} was calculated a second time`, again.same_miles === again.tracts ? `All ${n0(again.tracts)} drives had the same duration and length.` : `All ${n0(again.tracts)} drives had the same duration, and ${n0(again.same_miles)} of them the same length`,
    `For all residents at the end of 2010, this tool obtains ${r(of(book.national.miles, 2010), 1)} miles`,
    `Of the ${n0(mv.both)} facilities that were open at the end of both 2011 and ${L}, ${r(mv.over_1_km / mv.both * 100)}% were more than a kilometer from their address of 2011 at the end, and ${r(mv.over_5_km / mv.both * 100)}% more than five kilometers`, `from the copy of ${book.streets} at`])
    assert.ok(page.includes(part), part);
  assert.doesNotMatch(page, /⟦/);
  // The counties without a value are the ones that the page names
  const without = counts.ids.filter((_, i) => counts.layers.minutes.at(i, L) === null), north = without.filter(f => f.startsWith('02'));
  assert.deepEqual(without.filter(f => !f.startsWith('02')), ['15005', '53055']);
  assert.ok(page.includes(`At the end of ${L}, ${r(book.bands.at(-1)[6], 2)}% of the population lived where none of them leads to a facility. Of the ${without.length} counties without any value, ${north.length} are in Alaska, and the others are Kalawao County in Hawaii and San Juan County in Washington.`));
  // The project page: what the list and the drives show
  const own = y => counts.ids.map((_, i) => counts.layers.facilities.at(i, y)), tenths = y => counts.ids.map((_, i) => { const v = counts.layers.minutes.at(i, y); return v === null ? null : Math.round(v * 10); }), most = Math.max(...book.open), top = F + book.open.indexOf(most);
  const pct = v => v >= 9.95 ? `${r(v)}%` : `${r(v, 1)}%`, first = own(F), last = own(L), then = own(top), a = tenths(top), b = tenths(L), moved = a.map((v, i) => v === null || b[i] === null ? null : b[i] - v);
  assert.ok(top < L && most > book.open.at(-1));
  for (const part of [`number: "${n0(c.in_center)}"`, `Dialysis Facility Reports of ${fiscal.length} fiscal years. At least ${low}% of the freestanding`, `counted ${n0(u[F][0])} outpatient dialysis units in ${F}. Medicare's files, read as for this tool, have ${n0(u[F][1])} facilities`,
    `Of the ${n0(li.listed)} facilities on Medicare's public listing of ${day}, ${n0(li.both)} are open in the list on that day.`, `from all ${n0(o.tracts)} census tracts in three states`, `The average distance is ${r(o.miles_ours, 1)} miles in both, and both choose the same facility for ${r(o.same_facility_people)}% of the population`,
    `the drives of all ${n0(again.tracts)} census tracts of ${again.state} were calculated a second time`, `This tool obtains ${r(of(book.national.miles, 2010), 1)} miles for all residents at the end of 2010`,
    `At the end of ${F}, ${n0(book.open[0])} facilities in the 50 states and D.C. offered hemodialysis, and the average person lived ${r(book.national.minutes[0])} minutes by car`, `At the end of ${L} there were ${n0(book.open.at(-1))} facilities, and the average drive was ${r(book.national.minutes.at(-1))} minutes`,
    `fell from ${pct(book.over[0])} to ${pct(book.over.at(-1))}, and the number of counties without a facility of their own from ${n0(first.filter(v => v === 0).length)} to ${n0(last.filter(v => v === 0).length)}`,
    `peaked at ${n0(most)} at the end of ${top} and has declined by ${n0(most - book.open.at(-1))} since then. In those ${L - top} years, ${then.filter((v, i) => v > 0 && last[i] === 0).length} counties lost their only facility and ${then.filter((v, i) => v === 0 && last[i] > 0).length} gained their first.`,
    `at least five minutes longer in ${moved.filter(v => v !== null && v >= 50).length} counties and at least five minutes shorter in ${moved.filter(v => v !== null && v <= -50).length}.`])
    assert.ok(project.includes(part), part);
  assert.equal(u[1986][1] / u[1986][0] > .99 && u[1988][1] / u[1988][0] < 1.01, true);
  // The row on the page about checks
  for (const part of [`### ${n0(u[F][1])} facilities at the end of ${F}, where the federal survey of the time counted ${n0(u[F][0])}`, `Of the ${n0(li.listed)} facilities on Medicare's public listing of ${day}, ${n0(li.both)} are open in the list on that day. Across ${n0(o.tracts)} census tracts in three states, another widely used routing engine chooses the same facility for ${r(o.same_facility_people)}% of the population.`,
    `leaves out the ${c.special_purpose} facilities of this kind`]) assert.ok(list.includes(part), part);
});
