// Rates, proportions, percents and counts that the page works out from counts, against NCI's own program and against the Python version.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { adjusted, counted, crude, share } from '../counts.js';
import { readFiles } from '../read.js';
import { rateAt, trend } from '../trends.js';
import { speak } from '../words.js';

const file = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const read = (text, options) => readFiles([{ name: '', text }], null, options);
const nci = JSON.parse(file('nci_calculated.json'));
const close = (a, b, tolerance, text) => assert.ok(Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b)), `${text}: ${a} is not ${b}`);
// NCI's sample has codes for its 19 age groups. These are the groups that the codes stand for.
const AGES = ['00 years', '01-04 years', ...Array.from({ length: 16 }, (_, i) => `${String(5 * i + 5).padStart(2, '0')}-${String(5 * i + 9).padStart(2, '0')} years`), '85+ years'];

test('age-adjusted rates from NCI’s sample counts are those of NCI’s program, for every model', async () => {
  const table = read(file('nci_age_counts.txt'));
  assert.equal(table.kind, 'adjusted'); assert.equal(table.unit, 'Age-adjusted rate per 100,000'); assert.equal(table.groups.length, 3); assert.match(table.notes.join(' '), /19 age groups with the standard population in the table/);
  let models = 0;
  for (const [i, g] of table.groups.entries()) {
    const want = nci.age[i]; assert.equal(g.name, want.name); assert.deepEqual(g.points.map(p => p.year), want.years);
    g.points.forEach((p, j) => { close(p.rate, want.rates[j], 1e-9, `group ${g.name}, ${p.year}, rate`); close(p.se, want.errors[j], 1e-9, `group ${g.name}, ${p.year}, standard error`); });
    for (const [k, modeled] of want.models.entries()) {
      const r = await trend({ years: want.years, rates: g.points.map(p => p.rate), errors: g.points.map(p => p.se) }, { choose: k }); models++;
      want.years.forEach((y, j) => close(rateAt(r.segments, y, r.jump), modeled[j], 1e-7, `group ${g.name}, ${k} joinpoints, ${y}`));
    }
  }
  assert.equal(models, 15);
});

test('crude rates from NCI’s sample counts are those of NCI’s program, for every model', async () => {
  const table = read(file('nci_crude_counts.txt'));
  assert.equal(table.kind, 'rate'); assert.equal(table.unit, 'Crude rate per 100,000'); assert.equal(table.groups.length, 3);
  for (const [i, g] of table.groups.entries()) {
    const want = nci.crude[i]; assert.deepEqual(g.points.map(p => p.year), want.years);
    g.points.forEach((p, j) => close(p.rate, want.rates[j], 1e-9, `group ${g.name}, ${p.year}, rate`));
    // NCI ran this sample with constant variance, so every year counts the same
    for (const [k, modeled] of want.models.entries()) {
      const r = await trend({ years: want.years, rates: g.points.map(p => p.rate), errors: null }, { choose: k });
      want.years.forEach((y, j) => close(rateAt(r.segments, y, r.jump), modeled[j], 1e-7, `group ${g.name}, ${k} joinpoints, ${y}`));
    }
  }
});

test('a standard population that the page brings gives the same rates as the column in NCI’s sample', () => {
  const [head, ...rows] = file('nci_age_counts.txt').trim().split(/\r?\n/).map(line => line.split('\t'));
  const text = [['Sex', 'Year', 'Age group', 'Count', 'Population'], ...rows.map(r => [r[0], r[1], AGES[+r[2]], r[3], r[4]])].map(r => r.join('\t')).join('\n');
  const table = read(text, { standard: 'us2000' }); assert.equal(table.kind, 'adjusted'); assert.match(table.notes.join(' '), /with the 2000 U\.S\. standard population\./);
  table.groups.forEach((g, i) => g.points.forEach((p, j) => { close(p.rate, nci.age[i].rates[j], 1e-9, `group ${g.name}, ${p.year}, rate`); close(p.se, nci.age[i].errors[j], 1e-9, `group ${g.name}, ${p.year}, standard error`); }));
  // Without a standard population, every age group stays a group of its own, and the page says how to put them together
  const apart = read(text); assert.equal(apart.kind, 'rate'); assert.equal(apart.groups.length, 57); assert.match(apart.notes.join(' '), /choose a standard population/);
  assert.equal(read(text, { standard: 'none' }).groups.length, 57);
  // The rows may come in another order
  const mixed = read([text.split('\n')[0], ...text.split('\n').slice(1).reverse()].join('\n'), { standard: 'us2000' });
  close(mixed.groups.find(g => g.name === '0').points[0].rate, nci.age[0].rates[0], 1e-9, 'rows in another order');
});

test('rates per another number of people, proportions, percents and counts', () => {
  const rows = [[2010, 30, 200], [2011, 0, 210], [2012, 45, 220], [2013, 44, 230]], text = (a, b) => [['Year', a, b], ...rows].map(r => r.join('\t')).join('\n');
  const per = read(text('Cases', 'Population'), { per: 1000 }); assert.equal(per.unit, 'Crude rate per 1,000'); close(per.groups[0].points[0].rate, 150, 1e-12, 'rate per 1,000'); close(per.groups[0].points[0].se, Math.sqrt(30) / 200 * 1000, 1e-12, 'its standard error');
  // A count of 0 is half a case, as in NCI's program
  close(per.groups[0].points[1].rate, .5 / 210 * 1000, 1e-12, 'half a case'); assert.match(per.notes.join(' '), /1 count of 0 was taken as 0\.5/);
  const p = read(text('Numerator', 'Denominator'), { kind: 'proportion' }); assert.equal(p.unit, 'Proportion'); close(p.groups[0].points[0].rate, .15, 1e-12, 'proportion'); close(p.groups[0].points[0].se, Math.sqrt(.15 * .85 / 200), 1e-12, 'its standard error'); assert.equal(p.groups[0].points[1].rate, 0); assert.ok(Number.isNaN(p.groups[0].points[1].se), 'a proportion of 0 has no standard error');
  const q = read(text('Yes', 'Respondents').replace('\t0\t', '\t3\t'), { kind: 'percent' }); assert.equal(q.unit, 'Percent'); close(q.groups[0].points[0].rate, 15, 1e-12, 'percent'); close(q.groups[0].points[0].se, 100 * Math.sqrt(.15 * .85 / 200), 1e-12, 'its standard error');
  const c = read([['Year', 'Deaths'], ...rows.map(r => r.slice(0, 2))].map(r => r.join('\t')).join('\n')); assert.equal(c.kind, 'count'); assert.equal(c.unit, 'Count'); assert.equal(c.groups[0].points[0].rate, 30); close(c.groups[0].points[0].se, Math.sqrt(30), 1e-12, 'Poisson'); assert.equal(c.groups[0].points[1].rate, .5);
  assert.throws(() => read(text('Yes', 'Respondents').replace('\t30\t', '\t300\t'), { kind: 'percent' }), /larger than its total/);
  assert.throws(() => read([['Year', 'Deaths'], ...rows.map(r => r.slice(0, 2))].map(r => r.join('\t')).join('\n'), { kind: 'rate' }), /needs a second column/);
});

test('the arithmetic of each kind', () => {
  assert.deepEqual(crude(50, 1e6), { value: 5, se: Math.sqrt(50) / 10 }); assert.deepEqual(counted(49), { value: 49, se: 7 }); close(share(20, 80, true).se, 100 * Math.sqrt(.25 * .75 / 80), 1e-12, 'percent');
  const rows = [{ count: 10, people: 1000, standard: 3 }, { count: 40, people: 2000, standard: 1 }];
  const plain = adjusted(rows); close(plain.value, (.75 * .01 + .25 * .02) * 1e5, 1e-12, 'adjusted'); close(plain.se, Math.sqrt(.75 ** 2 * 10 / 1e6 + .25 ** 2 * 40 / 4e6) * 1e5, 1e-12, 'its standard error');
  // A delay factor multiplies the count in the rate and counts squared in the standard error
  const late = adjusted(rows.map((r, i) => ({ ...r, delay: i ? 1.2 : 1 }))); close(late.value, (.75 * .01 + .25 * .02 * 1.2) * 1e5, 1e-12, 'delay-adjusted'); close(late.se, Math.sqrt(.75 ** 2 * 10 / 1e6 + .25 ** 2 * 40 * 1.44 / 4e6) * 1e5, 1e-12, 'its standard error');
  assert.equal(adjusted(rows.map(r => ({ ...r, delay: 25 }))).problem, 'delay'); assert.equal(adjusted([rows[0]]).problem, 'oneAge'); assert.equal(adjusted([rows[0], { ...rows[1], standard: 0 }]).problem, 'standard');
  // An empty age group adds nothing, and cases without people count against as many people
  close(adjusted([...rows, { count: 0, people: 0, standard: 1 }]).value, (.6 * .01 + .2 * .02) * 1e5, 1e-12, 'an empty age group');
  close(adjusted([rows[0], { count: 5, people: 0, standard: 1 }]).value, (.75 * .01 + .25 * 1) * 1e5, 1e-12, 'cases without people');
});

test('the same answers as the Python version', () => {
  const saved = JSON.parse(file('counts.json')); assert.ok(saved.length >= 8);
  for (const [i, c] of saved.entries()) {
    const table = read(c.text, c.options), name = `case ${i} with ${JSON.stringify(c.options)}`; assert.equal(table.groups.length, c.answer.length, name);
    table.groups.forEach((g, k) => { if (c.answer[k].name) assert.equal(g.name, c.answer[k].name, name); assert.equal(g.points.length, c.answer[k].points.length, name);
      g.points.forEach((p, j) => { const [year, rate, se] = c.answer[k].points[j]; assert.equal(p.year, year, name); close(p.rate, rate, 1e-9, `${name}, ${g.name}, ${year}, rate`); if (se === null) assert.ok(!(p.se > 0), `${name}, ${g.name}, ${year} has no standard error`); else close(p.se, se, 1e-9, `${name}, ${g.name}, ${year}, standard error`); }); });
  }
});

test('the sentences about counts are whole in Spanish too', () => {
  speak('es');
  try {
    const table = read(file('nci_age_counts.txt')); assert.equal(table.unit, 'Tasa ajustada por edad por 100,000 habitantes'); assert.match(table.notes.join(' '), /19 grupos de edad y con la población estándar de la tabla/);
    assert.ok(!/undefined|NaN|\$\{/.test(table.notes.join(' ')));
  } finally { speak('en'); }
});
