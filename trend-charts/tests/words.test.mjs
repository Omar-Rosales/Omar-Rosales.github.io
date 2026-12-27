// The chart maker in Spanish: nothing left in English, tables with Spanish titles, and the words inside the figure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { draw } from '../figure.js';
import { readFiles } from '../read.js';
import { fileName } from '../save.js';
import { trend } from '../trends.js';
import { EXAMPLE } from '../example.js';
import { LANGUAGES, listed, speak, t } from '../words.js';

const years = Array.from({ length: 12 }, (_, i) => 2005 + i);
const read = text => readFiles([{ name: '', text }]), names = r => r.groups.map(g => g.name), first = r => r.groups[0].points[0];
const table = (head, row, mark = '\t') => [head.join(mark), ...years.map((y, i) => row(y, i).join(mark))].join('\n');
const spanish = (name, run) => test(name, async () => { speak('es-MX'); try { await run(); } finally { speak('en'); } });

test('both languages have the same sentences', () => {
  const shape = v => typeof v === 'function' ? `takes ${v.length}` : Array.isArray(v) ? v.map(shape) : typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
  const { english, spanish } = LANGUAGES;
  assert.deepEqual(shape(spanish), shape(english)); assert.deepEqual(Object.keys(spanish), Object.keys(english));
  for (const [k, v] of Object.entries(english)) if (typeof v === 'string') assert.notEqual(spanish[k], v, k);
  for (const k of ['heads', 'yearly', 'columns']) english[k].forEach((word, i) => { if (word !== 'p') assert.notEqual(spanish[k][i], word); });
  assert.equal(english.example.groups.length, EXAMPLE.length);
});

test('says which groups were weighted and what correlation was found', () => {
  const { english, spanish } = LANGUAGES, text = (say, weighted, x) => say.methods(weighted, '', [2], 2, 2, ['2000 to 2020'], '', x);
  assert.match(text(english, true), /rates, weighted by their standard errors\. The number/); assert.match(text(english, false), /rates, with every year weighted equally\. The/);
  assert.match(text(english, ['Men']), /weighted by their standard errors\. Every year of Men got the same weight, because some of the rates have no standard error\. The/); assert.match(text(english, 'ABCDEFGH'.split('')), /Every year of A, B, C, D, E,? and 3 other groups got/);
  assert.match(text(english, true, { phi: 'estimate', phiFound: [0] }), /was estimated at 0, so they were treated as independent\./); assert.match(text(english, true, { phi: 'estimate', phiFound: [0, .213] }), /correlations estimated from the data \(0 to 0\.21\)\./); assert.match(text(spanish, true, { phi: 'estimate', phiFound: [0, 0] }), /se estimó en 0 en todos los grupos, así que/);
  assert.equal(english.carried([.1, .1]), 'The estimated correlation of the errors is 0.10.');
});

test('the sentences for the special options are whole, in both languages', () => {
  const found = { ratio: .9446, low: .9213, high: .9685 };
  for (const say of Object.values(LANGUAGES)) for (const x of [{}, { scale: 'linear' }, { intervals: 'resampled', draws: 5001 }, { jump: 1999, found }, { jump: 1999 }, { jump: 1999, ratio: .9677, spread: .0032 }, { phi: .2 }, { phi: 'estimate', phiFound: [.13] }, { phi: 'estimate', phiFound: [0, .21] }, { phi: 'estimate', phiFound: [0, 0] }, { finer: 3 }, { worth: .5 }, { worth: .5, scale: 'linear' }, { between: 3 }, { fewest: 1 }, { fewest: 2, between: 2 }, { level: .9, intervals: 'resampled', draws: 1001 }, { level: .99 }, { kind: 'count' }, { kind: 'percent', scale: 'linear' }, { kind: 'proportion' }, { kind: 'adjusted' }]) {
    const text = [say.methods(true, say.rules.data[1], [3], 1, 2, ['1992 to 2022'], '', x), say.caption('Rate', 1992, 2022, true, true, true, false, false, x.scale === 'linear', x.jump), ...say.verdict('A', 'B', true, false, '< 0.001', '= 0.31', [1, 1], '4,499'), ...say.verdict('A', 'B', false, true, '= 0.2', '= 0.01', [1, 2], '999'), say.apartLine('+0.44', '+0.14', '+0.74', '= 0.004', 95, x.scale === 'linear'), say.pairsNote('4,499', 90, x.scale === 'linear', 0.05), say.carries('A', '0.35', 2, 1), say.carries('A', '0.35', 2, 2), say.carries('A', '0.35', 1, undefined), say.rulesAgree(1), say.everyRule('a 1, b 2'), say.steps([say.step(0, 3, '< 0.001', 0.0167), say.step(1, 3, '= 0.20', 0.025, '212')]), say.shuffled('999', '0.1'), say.comparingAll(1, 3), say.fromData, say.methodOf.adjusted('X', '100,000', true), say.methodOf.adjusted('X', '1,000', false), say.methodOf.rate('1,000'), say.methodOf.count, say.methodOf.percent, say.methodOf.proportion, say.didAdjust('X', 19, '100,000', true), say.didCrude('100'), say.halfCount(1), say.halfCount(3), ...Object.values(say.cannotAdjust).flatMap(f => [f('A', 2001), f('', 2001)]), say.otherAges('', 2001), say.otherAges('A', 2001), say.badShare('A', 2001), say.badCount('', 2001), say.cannotSplit('X', '0-2'), say.notAnAge('x'), say.unitOf.crude('1,000'), say.unitOf.adjusted('1,000'), say.unitOf.delay('1,000'), say.pairOf('A', 'B'), say.modelsOf('A'), say.estimatesOf('A'), say.withError('1.0', '0.1', '0.03'), say.changedWithin([[2009, 2008, 2011], [2012, 2012, 2012]]), say.tangled(['A']), say.jumpEdge(1999), say.jumpOnce(1999), say.newWay(1999), say.newWay(null)].join(' ');
    assert.ok(!/undefined|NaN|null|\$\{| {2}|\.\./.test(text), text); if (x.level) assert.ok(text.includes(`${100 * x.level}%`) && !/95\s?%.{0,40}(confidence|confianza)|(confidence|confianza).{0,40}95\s?%/.test(say.methods(true, '', [3], 1, 2, ['1992 to 2022'], '', x)), text); if (x.between) assert.ok(/either end|cada extremo/.test(text) === (x.between !== 2)); if (x.fewest) assert.ok(/at least [12] joinpoints?\.|al menos [12] puntos? de inflexión\./.test(text), text); for (const q of ['jump', 'ratio']) if (x[q]) assert.ok(text.includes(String(x[q]))); if (x.found) assert.ok(text.includes('0.945'));
  }
  assert.equal(LANGUAGES.english.changedWithin([[2003, 2002, 2005], [2012, 2010, 2014]]), 'The trend changed in 2003 (95% interval 2002 to 2005) and 2012 (2010 to 2014)');
});

spanish('tables with Spanish titles', () => {
  const a = read(['Sexo\tAño\tTasa ajustada por edad\tError estándar', ...['Hombres', 'Mujeres'].flatMap((s, k) => years.map((y, i) => `${s}\t${y}\t${50 - i - 9 * k}.5\t0.${k + 3}`))].join('\n'));
  assert.deepEqual(names(a), ['Hombres', 'Mujeres']); assert.deepEqual(first(a), { year: 2005, rate: 50.5, se: .3 }); assert.equal(a.unit, 'Tasa ajustada por edad'); assert.deepEqual(a.notes, ['Se leyeron 2 grupos, de 2005 a 2016.']);
  for (const head of [['Año', 'Tasa', 'EE'], ['Año de defunción', 'Tasa estandarizada por edad', 'Error estandar'], ['anio_ano', 'TASA', 'se'], ['Periodo', 'Tasa de mortalidad', 'Error est.'], ['Año', 'Mortalidad', 'EE'], ['Fecha', 'Tasa x 100,000', 'Error estándar']]) {
    const r = read(table(head, (y, i) => [y, 60 - i, 1.5])); assert.deepEqual(first(r), { year: 2005, rate: 60, se: 1.5 }, head.join());
  }
});

spanish('one column for each group, and years across the top', () => {
  assert.deepEqual(names(read(table(['Año', 'Hombres', 'Mujeres'], (y, i) => [y, 60 - i, 40 - i]))), ['Hombres', 'Mujeres']);
  const r = read(table(['Año', 'Tasa ajustada por edad en hombres', 'EE hombres', 'Tasa ajustada por edad en mujeres', 'EE mujeres'], (y, i) => [y, 60 - i, 1, 40 - i, .9]));
  assert.deepEqual(names(r), ['hombres', 'mujeres']); assert.equal(r.groups[1].points[0].se, .9);
  const wide = read(['Entidad\t' + years.join('\t'), 'Chihuahua\t' + years.map((y, i) => 60 - i).join('\t'), 'Hidalgo\t' + years.map((y, i) => 50 - i).join('\t')].join('\n'));
  assert.deepEqual(names(wide), ['Chihuahua', 'Hidalgo']); assert.equal(wide.unit, 'Tasa');
});

spanish('standard errors from limits, from cases, or from nothing', () => {
  const a = read(table(['Año', 'Tasa', 'IC95% inferior', 'IC95% superior'], (y, i) => [y, 60 - i, 58.040036 - i, 61.959964 - i])); assert.ok(Math.abs(first(a).se - 1) < 1e-6); assert.match(a.notes.join(' '), /límites de confianza/);
  const b = read(table(['Año', 'Tasa', 'Defunciones'], (y, i) => [y, 60 - i, '2,500'])); assert.equal(first(b).se, 1.2); assert.match(b.notes.join(' '), /se estimó con el número de casos/);
  const c = read(table(['Año', 'Casos', 'Población'], y => [y, '400', '1,000,000'])); assert.equal(first(c).rate, 40); assert.equal(c.unit, 'Tasa cruda por 100,000 habitantes');
  assert.match(read(table(['Año', 'Tasa'], (y, i) => [y, 60 - i])).notes.join(' '), /todos los años pesan lo mismo/);
});

spanish('decimal commas, also with points between thousands', () => {
  const a = read(table(['Año', 'Tasa', 'EE'], (y, i) => [y, `${60 - i},25`, '1,5'], ';')); assert.deepEqual(first(a), { year: 2005, rate: 60.25, se: 1.5 });
  const b = read(table(['Año', 'Tasa', 'EE'], (y, i) => [y, `1.${234 - i},5`, '10,25'], ';')); assert.deepEqual(first(b), { year: 2005, rate: 1234.5, se: 10.25 });
  const c = read(table(['Año', 'Tasa', 'Casos', 'Población'], (y, i) => [y, `${60 - i},5`, '2.500', '1.234.567'], ';')); assert.equal(first(c).rate, 60.5); assert.ok(Math.abs(first(c).se - 60.5 / 50) < 1e-9);
});

spanish('mistakes are explained in Spanish', () => {
  const wrong = (text, say) => assert.throws(() => read(text), e => say.test(e.message), text.slice(0, 40));
  wrong('Estimado Omar,\nesta es una carta.', /no parece una tabla de tasas anuales/);
  wrong([...years, 2005].map((y, i) => `${y}\t${60 - i}`).join('\n'), /Hay dos filas para 2005\./);
  wrong(['Sexo\tAño\tTasa', ...[...years, 2005].map((y, i) => `Hombres\t${y}\t${60 - i}`), ...years.map((y, i) => `Mujeres\t${y}\t${40 - i}`)].join('\n'), /Hay dos filas para 2005 en Hombres\./);
  assert.throws(() => readFiles([{ name: 'run.jpo', text: 'PK' }]), /solo se abre en Joinpoint/);
  assert.equal(t.zero(['2010']), 'La tasa es 0 en 2010. El ajuste usa el logaritmo de la tasa, y el 0 no tiene logaritmo. Combina años o zonas, o excluye ese año.');
});

spanish('the figure speaks Spanish', async () => {
  const measure = (text, size) => String(text).length * size * .52, groups = [];
  for (const [i, { points }] of EXAMPLE.entries()) { const use = points.filter(p => p.year !== 2020), f = await trend({ years: use.map(p => p.year), rates: use.map(p => p.rate), errors: use.map(p => p.se) }); groups.push({ name: t.example.groups[i], segments: f.segments, points: points.map(p => ({ year: p.year, rate: p.rate, out: p.year === 2020 })) }); }
  const words = look => [...draw(groups, { layout: 'one', ...look }, { width: 648, text: 12, pad: 12 }, measure).svg.matchAll(/>([^<>]+)<\/text>/g)].map(m => m[1]).join('|');
  const one = words({}); for (const say of ['Tasa observada', '2020, fuera de la tendencia', 'Tendencia estimada', 'No significativo', 'Cambio porcentual anual', 'Hombres', 'Mujeres']) assert.ok(one.includes(say), say);
  assert.match(words({ layout: 'many' }), /Los números debajo de cada gráfica son el cambio porcentual anual\./);
  groups[0].points[3].out = true; assert.match(words({}), /2003 y 2020, fuera de la tendencia/);
  for (const g of groups) for (const i of [4, 5, 6]) g.points[i].out = true; assert.match(words({}), /Algunos años, fuera de la tendencia/);
});

spanish('sentences read well', () => {
  assert.equal(listed(['Colima', 'Hidalgo']), 'Colima e Hidalgo'); assert.equal(t.changed([2002, 2012]), 'La tendencia cambió en 2002 y 2012');
  assert.equal(t.gone([2020], true), 'Se excluyó 2020 de las tendencias.'); assert.equal(t.gone([2020, 2021], false), 'Se excluyeron 2020 y 2021 de la tendencia.'); assert.equal(t.gone(null, true), 'Se excluyeron algunos años de las tendencias.');
  assert.equal(t.fixed(1), 'Ajuste con 1 punto de inflexión.'); assert.equal(t.chosen(t.rules.wbic[0], 3), 'Puntos de inflexión elegidos con el BIC ponderado, hasta 3.');
  assert.equal(t.close([['Hombres', 1, 2], ['Mujeres', 0, 1]]), 'En Hombres, 1 y 2 puntos de inflexión se ajustan casi igual de bien y en Mujeres, 0 y 1 puntos de inflexión se ajustan casi igual de bien. Cambios pequeños en las tasas podrían inclinar la elección.');
  assert.equal(t.methods(true, t.rules.wbic[1], [1], 1, 2, ['2000 a 2021'], '').split('. ')[1], 'Se permitió hasta 1 punto de inflexión (joinpoints), y el número se eligió con el criterio de información bayesiano ponderado');
  assert.equal(t.onPaper(7, 5.9, 600, 9, false), '17.8 por 15 cm a 600 puntos por pulgada, con letra de 9 puntos.');
  assert.equal(fileName('', '.png'), 'grafica-de-tendencias.png'); assert.equal(fileName('Cáncer de mama, 2000 a 2024', '.png'), 'cancer-de-mama-2000-a-2024.png');
});
