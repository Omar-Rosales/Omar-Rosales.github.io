import test from 'node:test';
import assert from 'node:assert/strict';
import { dateText, finder, placeOf, readDate, table, understand } from '../list.js';
import { exposure, firstDay, HOT, NIGHT, SUMMER, waves } from '../exposure.js';

const counties = [['48201', 'Harris County', 'TX'], ['01001', 'Autauga County', 'AL'], ['29510', 'St. Louis city', 'MO'], ['29189', 'St. Louis County', 'MO'], ['22071', 'Orleans Parish', 'LA'], ['51600', 'Fairfax city', 'VA'], ['51059', 'Fairfax County', 'VA'], ['24510', 'Baltimore city', 'MD'], ['24005', 'Baltimore County', 'MD'], ['11001', 'District of Columbia', 'DC'], ['08005', 'Arapahoe County', 'CO'], ['35013', 'Doña Ana County', 'NM'], ['51683', 'Manassas city', 'VA']].map(([fips, name, state]) => ({ fips, name, state }));
const zips = new Map([['77030', 0], ['80010', 10], ['48201', 10], ['02139', 3]]), find = finder(counties, zips), fips = i => counties[i]?.fips;

test('dates in many shapes', () => {
  for (const t of ['2015-07-04', '7/4/2015', '07/04/15', '04JUL2015', 'July 4, 2015', '4 Jul 2015', '20150704', '2015-07-04 00:00:00', '42189', '2015/7/4', '2015-07-04T13:20']) assert.equal(dateText(readDate(t)), '2015-07-04', t);
  assert.equal(dateText(readDate('4/7/2015', true)), '2015-07-04');
  for (const t of ['', 'x', '2015-02-30', '13/13/2015', '48201.5', '1234']) assert.ok(Number.isNaN(readDate(t)), t);
});

test('counties by code, name and state', () => {
  assert.equal(fips(find.code('1001')), '01001'); assert.equal(fips(find.code('48201.0')), '48201'); assert.equal(find.code('99999'), undefined);
  const some = finder([{ fips: '12086', name: 'Miami-Dade County', state: 'FL' }, { fips: '09003', name: 'Hartford County', state: 'CT' }]); assert.equal(some.code('12025'), 0); assert.equal(some.code('9110'), 1); assert.equal(some.code('46113'), undefined);
  for (const [t, want] of [['Harris County, TX', '48201'], ['Harris, Texas', '48201'], ['harris tx', '48201'], ['Orleans, LA', '22071'], ['Orleans Parish, Louisiana', '22071'], ['Saint Louis County, Missouri', '29189'], ['St. Louis city, MO', '29510'], ['St. Louis, MO', '29189'], ['Fairfax, VA', '51059'], ['Fairfax City, VA', '51600'], ['Baltimore City, MD', '24510'], ['District of Columbia, DC', '11001'], ['Dona Ana County (NM)', '35013'], ['Manassas, VA', '51683']]) assert.equal(fips(find.name(t)), want, t);
  assert.equal(fips(find.name('Arapahoe', 'Colorado')), '08005'); assert.equal(fips(find.parts('8', '5')), '08005'); assert.equal(fips(find.parts('CO', '005')), '08005'); assert.equal(fips(find.zip('77030-1234')), '48201'); assert.equal(fips(find.zip('2139')), '29189');
});

const read = text => { const u = understand(table(text), find); return { ...u, where: u.body.map(r => u.place && fips(placeOf(find, u.place, r))), when: u.body.map(r => [u.start, u.end].map(c => c === undefined ? null : dateText(readDate(r[c], u.dayFirst)))) }; };
test('finds the columns', () => {
  let u = read('id,fips,start_date,end_date\n1,48201,2014-03-01,2014-11-25\n2,1001,2015-01-05,2015-10-01');
  assert.deepEqual(u.where, ['48201', '01001']); assert.deepEqual(u.when[0], ['2014-03-01', '2014-11-25']); assert.equal(u.place.kind, 'code');
  u = read('zip\tadmit_date\n77030\t7/4/2015\n80010\t12/25/2016');
  assert.deepEqual(u.where, ['48201', '08005']); assert.deepEqual(u.when, [['2015-07-04', null], ['2016-12-25', null]]);
  u = read('County;State;Date of birth\nHarris;TX;25/12/2016\nArapahoe;CO;04/07/2015');
  assert.deepEqual(u.where, ['48201', '08005']); assert.deepEqual(u.when, [['2016-12-25', null], ['2015-07-04', null]]);
  u = read('Harris County, TX\t2015-07-01\t2015-07-31');
  assert.deepEqual(u.where, ['48201']); assert.deepEqual(u.titles, ['Column 1', 'Column 2', 'Column 3']);
  u = read('DOB,conception,"county name"\n2015-07-04,2014-10-11,"Harris County, TX"');
  assert.deepEqual(u.when, [['2014-10-11', '2015-07-04']]);
  u = read('code,when\n48201,2015-07-04'); assert.equal(u.place.kind, 'code'); assert.ok(u.place.guess);   // also a ZIP code in Detroit
  u = read('statefp,countyfp,date\n48,201,2015-07-04'); assert.deepEqual(u.where, ['48201']);
  assert.equal(read('a,b\n1,2').place, null);
});

test('heat in a period', () => {
  const year = y => { const n = y % 4 ? 365 : 366, heat = new Float32Array(n).fill(80), low = new Float32Array(n).fill(60), flags = new Uint8Array(SUMMER); if (y === 2015) { for (const d of [60, 61, 62, 70, 80, 81]) { flags[d] = HOT[5] | HOT[10]; heat[d + 120] = 105; } flags[90] = HOT[10]; flags[91] = HOT[10] | NIGHT[5]; } return { heat, low, flags }; };
  const day = t => readDate(t);
  assert.deepEqual(waves(year(2015).flags, HOT[5]), [[60, 62], [80, 81]]); assert.deepEqual(waves(year(2015).flags, HOT[5], 3), [[60, 62]]);
  let r = exposure(year, day('2015-01-01'), day('2015-12-31')); assert.equal(r.days, 365); assert.equal(r.hotDays, 6); assert.equal(r.waves, 2); assert.equal(r.waveDays, 5); assert.equal(r.longest, 3); assert.equal(r.over100, 6); assert.equal(r.hotNights, 1); assert.equal(r.maxHeat, 105); assert.equal(r.meanLow, 60);
  r = exposure(year, day('2015-07-01'), day('2015-07-01')); assert.deepEqual([r.days, r.hotDays, r.waves, r.waveDays], [1, 1, 1, 1]);   // July 1 is day 61
  r = exposure(year, day('2014-12-01'), day('2015-01-31')); assert.deepEqual([r.days, r.hotDays], [62, 0]);
  r = exposure(year, day('2015-01-01'), day('2015-12-31'), { level: 10 }); assert.deepEqual([r.hotDays, r.waves, r.waveDays], [8, 3, 7]);
  assert.equal(exposure(() => null, day('2015-01-01'), day('2015-01-03')).days, 0);
  assert.equal(firstDay(1970), 0);
});
