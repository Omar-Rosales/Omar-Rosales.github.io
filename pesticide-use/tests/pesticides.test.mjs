// Run with: node --test pesticide-use/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { CHANGED } from '../../heat-waves/list.js';
import { american, loadRegions, old, toTracts } from '../../places/list.js';
import { counties } from '../../places/store.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { W } from '../../places/words.js';
import { addPesticides, columns, windowOf } from '../match.js';
import { cap, densities, landOf, rankAmong, readCompound, readTop, slug, summary } from '../read.js';
import * as say from '../words.js';

const store = storeOf('pesticide-use/data/'), book = await store.json('index.json'), land = landOf(await store.json('land.gz')), list = await counties();
const text = async name => readFile(new URL(name, import.meta.url), 'utf8'), n0 = v => v.toLocaleString('en-US'), of = name => book.pesticides.find(p => p.name.toLowerCase() === name.toLowerCase());
const compound = async name => readCompound(await store.bytes(`compounds/${of(name).id}.gz`)), nameOf = fips => list.names[list.ids.indexOf(fips)];
// A file of a pesticide, made by hand: two counties and three years, the second year without estimates
const made = (high, low, years = '101') => { const head = new TextEncoder().encode(JSON.stringify({ id: 'x', name: 'x', first: 2000, count: 3, ids: '08001 08123', years, high: [30, null, 9], low: [20, null, 9] }) + '\n'), body = new Uint8Array(new Uint32Array([...high, ...low]).buffer), all = new Uint8Array(head.length + body.length); all.set(head); all.set(body, head.length); return all; };

test('reads the file of a pesticide', () => {
  const SAME = 0xFFFFFFFF, f = readCompound(made([100, 0, 40, 200, 0, 50], [SAME, SAME, 45, 150, SAME, SAME]));
  assert.deepEqual(f.use('08001', 2000), { low: 10, high: 10 }); assert.deepEqual(f.use('08123', 2000), { low: 15, high: 20 }); assert.deepEqual(f.use('08001', 2002), { low: 4.5, high: 4 }); assert.deepEqual(f.use('08123', 2002), { low: 5, high: 5 });
  // A year without estimates gives nothing, and a county without a row gives no use
  assert.equal(f.use('08001', 2001), null); assert.deepEqual(f.use('08031', 2000), { low: 0, high: 0 }); assert.deepEqual(f.years, [2000, 2002]); assert.equal(f.estimated(2002), true); assert.equal(f.estimated(1999), false); assert.equal(f.estimated(2003), false);
  assert.throws(() => readCompound(made([1, 2, 3], [1, 2, 3])), /size/);
  // The share of the other counties with less
  const sorted = Float64Array.from([0, 0, 0, 1, 2, 2, 5]); assert.equal(rankAmong(sorted, 0), 0); assert.equal(rankAmong(sorted, 1), 50); assert.equal(rankAmong(sorted, 2), 4 / 6 * 100); assert.equal(rankAmong(sorted, 5), 100);
  const acres = new Map([['08001', 10], ['08123', 100], ['08031', 1]]), s = summary(f, '08001', [2000, 2002], acres); assert.deepEqual([s.low, s.high, s.used, s.density], [7.25, 7, 2, .7]); assert.equal(s.rank, 100);
  assert.equal(summary(f, '08123', [2000, 2000], acres).rank, 50); assert.equal(summary(f, '08031', [2000, 2000], acres).rank, 0); assert.equal(summary(f, '08001', [2001, 2001], acres).used, 0); assert.equal(summary(f, '99999', [2000, 2000], acres), null);
  assert.equal(densities(f, 2000, acres), densities(f, 2000, acres));
  assert.equal(slug('2,4-D'), '2_4_d'); assert.equal(slug('metolachlor & metolachlor-S'), 'metolachlor_metolachlor_s'); assert.equal(cap('glyphosate'), 'Glyphosate'); assert.equal(cap('2,4-D'), '2,4-D'); assert.equal(cap('1-methyl cyclopropene'), '1-Methyl cyclopropene'); assert.equal(cap('Bacillus thuringiensis'), 'Bacillus thuringiensis');
  assert.deepEqual(windowOf(2015, 'same'), [2015, 2015]); assert.deepEqual(windowOf(2015, '3'), [2012, 2014]);
  assert.deepEqual(columns([{ name: 'glyphosate' }, { name: '2,4-D' }]).map(c => c[0]), ['glyphosate_low_kg', 'glyphosate_high_kg', 'glyphosate_kg_km2', 'glyphosate_rank', 'glyphosate_years_used', '2_4_d_low_kg', '2_4_d_high_kg', '2_4_d_kg_km2', '2_4_d_rank', '2_4_d_years_used', 'pesticide_county', 'pesticide_years', 'pesticide_note']);
});

test('gives the same as the Python version for every kind of code', async () => {
  const cases = JSON.parse(await text('cases.json')); await loadRegions(); let filled = 0, close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
  for (const c of cases) {
    const kind = c.way === 'county' || c.way === 'zip' ? { level: 'five' } : { level: 'tract', long: 11, from: 'tract' }, rows = c.codes.map((t, i) => ({ ...american.code(t, kind, c.way), year: c.years[i] })), picked = c.pesticides.map(of);
    assert.ok(picked.every(Boolean), c.pesticides.join()); assert.deepEqual(columns(picked).map(x => x[0]), c.columns);
    await addPesticides({ rows, way: c.way, choice: c.before ? String(c.before) : 'same', picked, land, store, old, toTracts, changed: CHANGED });
    rows.forEach((r, i) => {
      const want = [...c.rows[i]], note = want.pop(), what = `${c.way} ${c.codes[i]} ${c.years[i]} before ${c.before}`; if (note) { assert.equal(W.notes[r.note], note, what); assert.equal(r.cells, undefined, what); return; } filled++;
      const span = want.pop(), county = want.pop(); assert.equal(r.county, county, what); assert.equal(r.span[0] === r.span[1] ? String(r.span[0]) : `${r.span[0]}-${r.span[1]}`, span, what); assert.equal(r.cells.length, c.columns.length, what);
      picked.forEach((p, k) => { const [low, high, per, rank, used] = want.slice(k * 5, k * 5 + 5), s = r.parts[k]; assert.equal(s.used, used, `${what} ${p.name}`); if (!used) { assert.equal(low, null, what); return; } for (const [a, b] of [[s.low, low], [s.high, high], [s.density, per], [s.rank, rank]]) assert.ok(close(a, b), `${what} ${p.name}: ${a} and ${b}`); });
    });
  }
  assert.ok(filled > 400, String(filled));
});

test('the files fit together', async () => {
  const P = book.pesticides, years = book.last - book.first + 1, ids = [...land.keys()]; assert.deepEqual([book.first, book.last, book.k], [1992, 2019, 8]); assert.equal(ids.length, book.counties); assert.equal(ids.length, 3108);
  assert.ok(ids.every(f => list.ids.includes(f) && !/^(02|15)/.test(f))); assert.ok(Math.abs(land.get('08123') / 10327 - 1) < .01, String(land.get('08123'))); assert.ok([...land.values()].every(v => v > 0));
  assert.equal(new Set(P.map(p => p.id)).size, P.length); assert.equal(new Set(P.map(p => p.name.toLowerCase())).size, P.length); assert.ok(P.every(p => /^[a-z0-9-]+$/.test(p.id) && p.years.length === years && p.years.includes('1')));
  // Every file of a pesticide can be read and says what the list says. The counties with use add up to the country, and all files together have the rows that the list counts.
  let rows = 0, above = 0, california = 0; const byYear = Array(years).fill(0), best = new Map(), watch = ['08123', '19169', '06019', '48303', '12086', '53077'], seen = [1992, 2005, 2013, 2017, 2019];
  for (const [k, p] of P.entries()) {
    const f = readCompound(await store.bytes(`compounds/${p.id}.gz`)); assert.deepEqual([f.id, f.name, f.first, f.count], [p.id, p.name, book.first, years]); assert.equal(f.years.map(y => y - book.first).join(), [...p.years].flatMap((c, i) => c === '1' ? [i] : []).join(), p.name);
    assert.equal(f.ids.length, p.counties, p.name); assert.ok(f.ids.every((c, i) => land.has(c) && (!i || c > f.ids[i - 1])), p.name);
    for (const y of f.years) {
      let high = 0, low = 0; byYear[y - book.first]++;
      for (const c of f.ids) { const u = f.use(c, y); high += u.high; low += u.low; if (u.high > 0 || u.low > 0) rows++; if (u.low > u.high) above++; if (c.startsWith('06') && u.low !== u.high) california++; }
      assert.ok(Math.abs(high - f.high[y - book.first]) < .06 && Math.abs(low - f.low[y - book.first]) < .06, `${p.name} ${y}: ${high} and ${f.high[y - book.first]}`);
      if (seen.includes(y) && !p.sum) for (const c of watch) { const u = f.use(c, y); if (u.high > 0) { const key = `${c} ${y}`; if (!best.has(key)) best.set(key, []); best.get(key).push([k, u.high]); } }
    }
    const last = f.years.at(-1); assert.ok(Math.abs(f.high[last - book.first] - p.kg) <= .5, p.name);
  }
  assert.equal(rows, book.rows); assert.equal(above, book.low_above); assert.deepEqual(byYear, book.by_year); assert.ok(book.read - book.zero >= book.rows && book.read - book.zero - book.rows < 50, 'only the rows of an ingredient with two names are joined'); assert.equal(book.low_above_share, Math.round(above / rows * 1e4) / 100);
  // In California the two estimates are the same, as USGS says
  assert.equal(california, 0);
  // The list of the most used pesticides of a county is what the files of all pesticides give, without the two sums
  for (const st of new Set(watch.map(c => c.slice(0, 2)))) {
    const t = readTop(await store.bytes(`top/${st}.gz`)); assert.deepEqual(t.ids, ids.filter(c => c.startsWith(st)));
    for (const c of watch.filter(x => x.startsWith(st))) for (const y of seen) { const mine = (best.get(`${c} ${y}`) ?? []).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, book.k), theirs = t.of(c, y); assert.deepEqual(theirs.map(x => [x.p, x.kg]), mine, `${c} ${y}`); assert.ok(theirs.every(x => !P[x.p].sum)); }
  }
  assert.deepEqual(P.filter(p => p.sum).map(p => p.name), ['dimethenamid & dimethenamid-P', 'metolachlor & metolachlor-S']);
});

test('the numbers look like the farming of the country', async () => {
  const g = await compound('glyphosate'), a = await compound('atrazine'), at = (f, c, y) => summary(f, c, [y, y], land);
  // Glyphosate grew more than tenfold, and atrazine stayed where it was
  assert.ok(g.high[2012 - 1992] > 10 * g.high[0]); assert.ok(g.high.every((v, i) => v >= g.low[i])); for (const v of a.high) assert.ok(v > 25e6 && v < 45e6, String(v));
  // The Corn Belt uses more atrazine for its size than the Rocky Mountains, and a county of the high mountains has almost none
  assert.ok(at(a, '19169', 2017).rank > 85); assert.ok(at(a, '08111', 2017).rank < 30); assert.ok(at(g, '17113', 2017).density > 20 * at(g, '08111', 2017).density);
  // Seed treatments are not counted from 2015 on, which halves imidacloprid
  const i = await compound('imidacloprid'); assert.ok(i.high[2015 - 1992] < .55 * i.high[2014 - 1992]); assert.equal(i.estimated(1993), false); assert.equal(i.estimated(1994), true);
});

test('says it in plain words', async () => {
  assert.deepEqual([0, .04, .4, 5, 12.34, 99.96, 123.4, 4567, 310456, 999999, 1234567, 12345678, 124827735].map(say.kg), ['0', 'less than 0.1', '0.4', '5', '12.3', '100', '123', '4,570', '310,000', '1.00 million', '1.23 million', '12.3 million', '125 million']);
  assert.deepEqual([0, .0004, .0784, .784, 7.84, 78.4, 784].map(say.density), ['0', 'less than 0.001', '0.078', '0.78', '7.8', '78', '780']);
  assert.deepEqual([0, .2, .6, 54.5, 99.4, 99.97, 100].map(say.rankText), ['0', 'less than 1', '1', '55', '99', 'more than 99', 'more than 99']);
  assert.equal(say.span(10, 20), '10 to 20 kilograms'); assert.equal(say.span(20, 10), '10 to 20 kilograms'); assert.equal(say.span(15, 15), '15 kilograms'); assert.equal(say.span(1, 1), '1 kilogram');
  const s = { low: 199000, high: 206000, density: 19.95, rank: 63.4, used: 1 };
  assert.equal(say.answer('Weld County', 'glyphosate', 2017, s), 'In 2017, an estimated <b>199,000 to 206,000 kilograms</b> of glyphosate were applied to crops in Weld County. 63% of the other counties had less per square kilometer of land.');
  assert.equal(say.answer('San Juan County', 'atrazine', 2017, { low: 0, high: 0, density: 0, rank: 0, used: 1 }), 'For 2017, the U.S. Geological Survey estimated no use of atrazine on crops in San Juan County.');
  assert.equal(say.answer('Weld County', 'imidacloprid', 1993, { used: 0 }), 'The U.S. Geological Survey has no estimate of imidacloprid for 1993.');
  assert.match(say.answer('Fresno County', 'imidacloprid', 2017, { ...s, rank: 99.8 }), /More than 99% of the other counties had less/); assert.match(say.answer('X County', 'sulfur', 2017, { ...s, rank: .2 }), /Fewer than 1% of the other counties had less/);
  assert.equal(say.records(2019, s, { low: 123e6, high: 125e6 }, [2018, 2019]), 'By the high estimate, that is 20 kilograms per square kilometer of land. The estimate for the lower 48 states was 123 million to 125 million kilograms. The numbers for 2019 are preliminary.');
  assert.equal(say.yearsOf({ years: '0011100' }, 1992), '1994 to 1996'); assert.equal(say.yearsOf({ years: '0010100' }, 1992), '1994 to 1996, 2 years'); assert.equal(say.yearsOf({ years: '0000100' }, 1992), '1996');
  for (const way of ['county', 'zip', '2010']) for (const choice of ['same', '1', '5']) for (const names of [['glyphosate'], ['glyphosate', 'atrazine'], ['glyphosate', 'atrazine', '2,4-D']]) assert.doesNotMatch(say.methods({ way, choice, names }, book), /—|undefined|;|:/);
  assert.match(say.methods({ way: 'zip', choice: '5', names: ['glyphosate', 'atrazine', '2,4-D'] }, book), /use of glyphosate, atrazine and 2,4-D was assigned.*averaged over the 5 years before.*3,108 counties.*Each ZIP code received.*2018 and 2019 are preliminary/);
  assert.doesNotMatch(say.methods({ way: 'county', choice: 'same', names: ['glyphosate'] }, book), /Each /);
  // The page opens with Weld County and glyphosate in the last year that is not preliminary, and holds the room for exactly that answer
  const page = await text('../index.qmd'), g = await compound('glyphosate'), y = g.years.filter(t => !book.preliminary.includes(t)).at(-1), first = summary(g, '08123', [y, y], land), held = id => page.match(new RegExp(`id="${id}"[^>]*><span class="hold" aria-hidden="true">(.*?)</span></p>`))[1];
  assert.equal(held('answer'), say.answer(nameOf('08123'), 'glyphosate', y, first)); assert.equal(held('records'), say.records(y, first, { low: g.low[y - g.first], high: g.high[y - g.first] }, book.preliminary));
  const [a, b] = [g.years[0], g.years.at(-1)].map(t => summary(g, '08123', [t, t], land)), cells = [...page.match(/<table class="weeks">[\s\S]*?<\/table>/)[0].matchAll(/<span class="hold" aria-hidden="true">(.*?)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(cells, [String(g.years[0]), String(g.years.at(-1)), say.kg(a.low), say.kg(b.low), say.kg(a.high), say.kg(b.high), say.density(a.density), say.density(b.density), `${say.rankText(a.rank)}%`, `${say.rankText(b.rank)}%`]);
  assert.ok(page.includes(`<h2 id="h-map">Glyphosate, ${y}</h2>`));
});

test('the page quotes the numbers of the checks', async () => {
  const page = await text('../index.qmd'), c = book.checks.high, i = await compound('imidacloprid'), before = book.by_year.slice(0, -1);
  for (const part of [`have ${n0(book.read)} rows`, `two names of one ingredient were joined, ${n0(book.rows)} rows remain, for ${book.pesticides.length} pesticides`, `one of the ${n0(book.counties)} counties of 2020`, `the other ${n0(book.counties - 1)} counties`, `for ${n0(c.rows)} totals of a pesticide in a state and year`,
    `${c.close}% of the totals agree within 1 kilogram or 0.1%, and ${c.within1}% within 1%`, `the two sources differ by ${c.gap}%`, `All ${book.pesticides.length + book.joined} names in the tables`, `These ${book.joined} pairs were joined`, `joins ${book.joined} pesticides`,
    `is ${say.kg(i.high[2014 - i.first])} kilograms in 2014 and ${say.kg(i.high[2015 - i.first])} in 2015`, `The table of ${book.last} has ${book.by_year.at(-1)} pesticides, where the years before it have between ${Math.min(...before)} and ${Math.max(...before)}`, `In ${book.low_above_share}% of the rows, the low estimate of USGS is larger than the high one, in half of them by ${book.low_above_median}% or less`,
    `in each year from ${book.first} to ${book.last}`, `tables of all ${book.last - book.first + 1} years`])
    assert.ok(page.includes(part), part);
  assert.ok(c.close > 98 && c.within1 > 99.5 && c.gap < .001 && book.checks.low.close > 98, JSON.stringify(book.checks)); assert.deepEqual(book.preliminary, [2018, 2019]); assert.doesNotMatch(page.replace(/```[\s\S]*?```/g, ''), /—/);
});

// The job that builds the numbers runs once before the tool has its pages on the site. From then on this test always runs.
const onSite = (await text('../../_quarto.yml')).includes('"pesticide-use/index.qmd"');
test('the project page and the list of checks quote what the numbers give', { skip: !onSite && 'the tool is not on the site yet' }, async () => {
  const project = await text('../../projects/pesticide-use.qmd'), checks = await text('../../checks.qmd'), c = book.checks.high;
  for (const part of [`All ${n0(book.read)} rows`, `${n0(book.rows)} rows remain`, `any of ${book.pesticides.length} pesticides`, `Of ${n0(c.rows)} state totals, ${c.close}% agree within 1 kilogram or 0.1%, and all of them together differ by ${c.gap}%`, `All ${book.pesticides.length + book.joined} names`, `${book.joined} pairs`, `number: "${book.pesticides.length}"`]) assert.ok(project.includes(part), part);
  assert.ok(checks.includes(`Of ${n0(c.rows)} state totals`) && checks.includes(`${c.close}% agree within 1 kilogram or 0.1%`) && checks.includes(`in ${c.close}% of ${n0(c.rows)} cases`) && checks.includes(`differ by ${c.gap}%`));
  // What the project page says about the country: glyphosate, atrazine and imidacloprid in the lower 48 states, and the pesticide that leads in the most counties
  const g = await compound('glyphosate'), a = await compound('atrazine'), i = await compound('imidacloprid'), m = (f, y) => f.high[y - f.first] / 1e6, lead = y => { const n = new Map(); return { n, add: t => { const p = t[0]?.p; if (p !== undefined) n.set(p, (n.get(p) ?? 0) + 1); } }; }, first = { 1992: lead(), 2017: lead() };
  for (const st of new Set([...land.keys()].map(f => f.slice(0, 2)))) { const t = readTop(await store.bytes(`top/${st}.gz`)); for (const f of t.ids) for (const y of [1992, 2017]) first[y].add(t.of(f, y)); }
  const most = y => [...first[y].n].sort((p, q) => q[1] - p[1])[0], [early, late] = [most(1992), most(2017)]; assert.equal(book.pesticides[early[0]].name, 'atrazine'); assert.equal(book.pesticides[late[0]].name, 'glyphosate');
  for (const part of [`rose from ${m(g, 1992).toFixed(1)} million kilograms in 1992 to ${Math.round(m(g, 2012))} million in 2012, a factor of ${Math.round(m(g, 2012) / m(g, 1992))}`, `atrazine was the most used pesticide in ${n0(early[1])} counties`, `glyphosate was the most used pesticide in ${n0(late[1])} of the ${n0(book.counties)} counties`,
    `from ${Math.round(m(a, 1992))} million kilograms in 1992 to ${Math.round(m(a, 2017))} million in 2017`, `fell from ${say.kg(i.high[2014 - i.first])} kilograms in 2014 to ${say.kg(i.high[2015 - i.first])} kilograms in 2015`]) assert.ok(project.includes(part), part);
  // "It has stayed near that level since": never more than a tenth away from the level of 2012
  for (let y = 2012; y <= book.last; y++) assert.ok(Math.abs(m(g, y) / m(g, 2012) - 1) < .1, String(y));
});
