// Run with: node --test "trend-charts/tests/*.test.mjs"
// Reading pasted variance-covariance matrices, and what the trends do with them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assign, partOf, readMatrices } from '../matrix.js';
import { checkMatrix, chiTail, cholesky, prepare, tLimit, tTail, trend, zTail } from '../trends.js';

const M = [[4, 1, .5, .2], [1, 3, .8, .1], [.5, .8, 5, 1.5], [.2, .1, 1.5, 2]], text = (m, mark = '\t', write = String) => m.map(r => r.map(write).join(mark)).join('\n');

test('a pasted matrix is read with tabs, commas, semicolons, spaces and decimal commas', () => {
  for (const mark of ['\t', ',', ', ', ';', ' ', '   ']) assert.deepEqual(readMatrices(text(M, mark)), [{ label: null, matrix: M }], JSON.stringify(mark));
  const comma = v => String(v).replace('.', ',');
  for (const mark of ['\t', ';', ' ']) assert.deepEqual(readMatrices(text(M, mark, comma))[0].matrix, M, 'decimal commas with ' + JSON.stringify(mark));
  assert.deepEqual(readMatrices('1e-4\t2E-5\n2e-5\t.5\n')[0].matrix, [[1e-4, 2e-5], [2e-5, .5]]);
  assert.deepEqual(readMatrices(text(M) + '\r\n\r\n')[0].matrix, M, 'line ends of Windows and empty lines at the end');
  assert.deepEqual(readMatrices(''), []); assert.deepEqual(readMatrices(' \n\n ,, \n'), []);
});

test('names around a matrix are left out', () => {
  const years = [2005, 2006, 2007, 2008], named = years.map(y => 'y' + y);
  const cases = {
    'a line of names': [named.join('\t'), text(M)].join('\n'),
    'a name before every row': M.map((r, i) => [named[i], ...r].join(',')).join('\n'),
    'names on both sides with an empty corner': [['', ...named].join(','), ...M.map((r, i) => [named[i], ...r].join(','))].join('\n'),
    'names on both sides with a word in the corner': [['Year', ...named].join(';'), ...M.map((r, i) => [named[i], ...r].join(';'))].join('\n'),
    'years as names on both sides, as SAS prints them': [['', ...years].join('\t'), ...M.map((r, i) => [years[i], ...r].join('\t'))].join('\n'),
    'years as names on both sides without a corner': [years.join(' '), ...M.map((r, i) => [years[i], ...r].join(' '))].join('\n'),
    'years as a line of names': [years.join(' '), text(M, ' ')].join('\n'),
    'years before every row': M.map((r, i) => [years[i], ...r].join(' ')).join('\n'),
    'decimal commas after a name': M.map((r, i) => [named[i], ...r.map(v => String(v).replace('.', ','))].join(' ')).join('\n'),
  };
  for (const [name, pasted] of Object.entries(cases)) assert.deepEqual(readMatrices(pasted)[0].matrix, M, name);
});

test('several matrices go to their groups by name or in order', () => {
  const other = M.map(r => r.map(v => 2 * v)), third = M.map(r => r.map(v => 3 * v));
  const blocks = readMatrices(['Women', text(M), '', text(other), '', ' men ', text(third, ',')].join('\n'));
  assert.deepEqual(blocks.map(b => b.label), ['Women', null, 'men']);
  const found = assign(blocks, ['Men', 'Women', 'All']);
  assert.deepEqual(found.of(0).matrix, third); assert.deepEqual(found.of(1).matrix, M); assert.deepEqual(found.of(2).matrix, other); assert.equal(found.spare, 0);
  const few = assign(readMatrices(text(M)), ['Men', 'Women']); assert.deepEqual(few.of(0).matrix, M); assert.equal(few.of(1), null);
  const many = assign(readMatrices([text(M), '', text(other)].join('\n')), ['Men']); assert.deepEqual(many.of(0).matrix, M); assert.equal(many.spare, 1);
  // A name that no group has is a line of words above the matrix, and the matrix goes by its place. A group named with a number works too.
  assert.deepEqual(assign(readMatrices('Covariance of the means\n' + text(M)), ['Men']).of(0).matrix, M);
  assert.deepEqual(assign(readMatrices([text(M, ' '), '', 'Group 2', text(other, ' ')].join('\n')), ['Group 2', 'Group 1']).of(0).matrix, other);
  assert.deepEqual(assign(readMatrices([text(M, ' '), '', '65', text(other, ' ')].join('\n')), ['65', '45']).of(0).matrix, other);
});

test('a matrix that cannot be read says why', () => {
  assert.equal(readMatrices('1 2 3 4\n5 6 7 8')[0].problem, 'shape'); assert.equal(readMatrices('1 2\n3 4\n5')[0].problem, 'shape'); assert.equal(readMatrices('1 2 3\n4 x 6\n7 8 9')[0].problem, 'number');
  const read = readMatrices('1 2 3 4\n5 6 7 8')[0]; assert.equal(read.rows, 2); assert.equal(read.columns, 4);
  // One column more than rows reads as a name before every row, such as a year
  assert.deepEqual(readMatrices('2005 2 3\n2006 3 6')[0].matrix, [[2, 3], [3, 6]]);
});

test('the part of a matrix for the points in the fit, and correlations with standard errors', () => {
  const errors = [2, 3, NaN, 5], pick = (m, list) => list.map(i => list.map(j => m[i][j]));
  assert.deepEqual(partOf(M, 4, [0, 1, 3], errors), { cov: pick(M, [0, 1, 3]) });
  assert.deepEqual(partOf(pick(M, [0, 1, 3]), 4, [0, 1, 3], errors), { cov: pick(M, [0, 1, 3]) });
  assert.deepEqual(partOf(M, 6, [0, 1, 2, 3, 5], errors), { problem: 'size', rows: 4, every: 6, used: 5 });
  const r = [[1, .5, .2, .1], [.5, 1, .3, .2], [.2, .3, 1, .4], [.1, .2, .4, 1]];
  for (const found of [partOf(r, 4, [0, 1, 3], errors), partOf(pick(r, [0, 1, 3]), 4, [0, 1, 3], errors)]) {
    assert.equal(found.correlations, true); found.cov.flat().forEach((v, i) => assert.ok(Math.abs(v - [4, 3, 1, 3, 9, 3, 1, 3, 25][i]) < 1e-12));
  }
  assert.deepEqual(partOf(r, 4, [0, 1, 2, 3], errors), { problem: 'errors' });
});

test('a matrix has to be square, symmetric and positive definite', () => {
  const fails = (m, why, n = m.length) => assert.throws(() => checkMatrix(m, n), e => e.matrix === why, why);
  fails([[1, 2], [2, 1], [0, 0]], 'size', 2); fails([[1, 0], [0, 1]], 'size', 3); fails([[1, NaN], [NaN, 1]], 'number'); fails([[1, 0], [0, 0]], 'diagonal'); fails([[1, .5], [.4, 1]], 'symmetric');
  checkMatrix(M, 4); checkMatrix([[1, .5], [.5 + 1e-9, 1]], 2);
  assert.throws(() => cholesky([[1, 2], [2, 1]]), e => e.matrix === 'definite'); assert.throws(() => cholesky([[1, 1], [1, 1]]), e => e.matrix === 'definite');
  const low = cholesky(M); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let v = 0; for (let l = 0; l < 4; l++) v += low[i][l] * low[j][l]; assert.ok(Math.abs(v - M[i][j]) < 1e-12); }
  assert.throws(() => prepare([1, 2, 3, 4, 5], [5, 6, 7, 8, 9], null, { cov: [[1, 2], [2, 1]] }), e => e.matrix === 'size');
});

test('chi-square tails, and the normal distribution where the degrees of freedom have no limit', () => {
  for (const [x, df, want] of [[3.841458820694124, 1, .05], [18.307038053275146, 10, .05], [2.5582121601872063, 10, .99], [124.34211340400407, 100, .05], [0.01, 3, 0.9997500624895839], [60, 20, 7.121750863e-6]]) assert.ok(Math.abs(chiTail(x, df) - want) < 1e-9 * Math.max(1, want / 1e-6), `${x} with ${df}: ${chiTail(x, df)}`);
  assert.equal(chiTail(0, 5), 1); assert.ok(Math.abs(tLimit(Infinity) - 1.959963984540054) < 1e-12); assert.ok(Math.abs(tLimit(Infinity, .9) - 1.6448536269514722) < 1e-9); assert.ok(Math.abs(tTail(1.959963984540054, Infinity) - .05) < 1e-12);
});

// Rates of 16 years with one bend, and standard errors that grow with the rate
const years = Array.from({ length: 16 }, (_, i) => 2005 + i), noise = [.3, -.5, .1, .8, -.2, -.9, .4, .6, -.7, .2, .5, -.4, -.1, .9, -.6, .3];
const rates = years.map((y, i) => +(Math.exp(3 + .04 * Math.min(i, 8) - .03 * Math.max(0, i - 8)) * (1 + .02 * noise[i])).toFixed(4)), errors = rates.map((r, i) => +(r * (.015 + .002 * (i % 4))).toFixed(5));
const numbers = r => [r.k, ...r.fits.flatMap(f => [f.sse, f.bic, f.wbic, f.weight, f.mbic]), ...r.segments.flatMap(g => [g.apc, g.low, g.high, g.p, g.se]), r.overall.aapc, r.overall.low, r.overall.high, ...r.estimates.flatMap(e => [e.intercept.se, e.slope.se, e.change?.se ?? 0, e.covariance]), ...(r.places ?? []).flatMap(p => [p.at, p.low, p.high])];
const close = (a, b, text, tol = 1e-8) => { assert.equal(a.length, b.length, text); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol * Math.max(1e-6, Math.abs(b[i])), `${text}, number ${i}: ${v} is not ${b[i]}`)); };

test('a matrix with only variances gives what the standard errors give', async () => {
  const cov = errors.map((a, i) => errors.map((b, j) => i === j ? a * a : 0));
  for (const o of [{}, { choose: 'data' }, { scale: 'linear' }, { jump: 2012 }, { jump: 2012, jumpAs: 'program' }, { jump: 2010, ratio: .95, spread: .01 }, { finer: 1, choose: 1 }, { choose: 'shuffle', draws: 199 }, { intervals: 'resampled', resamples: 101 }]) {
    const one = await trend({ years, rates, errors }, o), two = await trend({ years, rates, errors: null }, { ...o, cov });
    close(numbers(two), numbers(one), JSON.stringify(o)); assert.deepEqual(two.tests, one.tests); assert.ok(two.matrix && !one.matrix);
    if (one.jump && !one.jump.known) close([two.jump.ratio, two.jump.low, two.jump.high, two.jump.p, two.jump.valueSe, two.jump.df], [one.jump.ratio, one.jump.low, one.jump.high, one.jump.p, one.jump.valueSe, one.jump.df], 'jump');
  }
});

test('a matrix of errors that carry over gives what the option for autocorrelated errors gives', async () => {
  for (const [phi, o] of [[.3, {}], [.6, { choose: 2 }], [.2, { jump: 2012 }], [.4, { scale: 'linear', choose: 'bic' }], [.5, { finer: 1, choose: 1 }]]) {
    const cov = errors.map((a, i) => errors.map((b, j) => a * b * phi ** Math.abs(i - j)));
    const one = await trend({ years, rates, errors }, { ...o, phi }), two = await trend({ years, rates, errors }, { ...o, cov });
    close(numbers(two), numbers(one), JSON.stringify({ phi, ...o }), 1e-7);
  }
});

test('with a matrix, errors that go together change the trend, and the matrix as it is gives normal intervals', async () => {
  const cov = errors.map((a, i) => errors.map((b, j) => a * b * (i === j ? 1 : .2 + .5 * .7 ** Math.abs(i - j))));
  const plain = await trend({ years, rates, errors }, { choose: 1 }), scaled = await trend({ years, rates, errors }, { choose: 1, cov }), given = await trend({ years, rates, errors }, { choose: 1, cov, errorsAs: 'matrix' }), design = await trend({ years, rates, errors }, { choose: 1, cov, errorsAs: 'matrix', designDf: 12 });
  assert.ok(Math.abs(scaled.segments[0].se - plain.segments[0].se) > 1e-3 * plain.segments[0].se, 'the matrix changes the standard errors');
  assert.equal(given.df, Infinity); assert.equal(design.df, 12); assert.equal(scaled.df, 16 - 4 - 1);
  // The same estimates, and standard errors that differ by the root of the scatter of the lines of the segments
  close(given.segments.map(g => g.apc), scaled.segments.map(g => g.apc), 'changes'); close(design.segments.map(g => g.se), given.segments.map(g => g.se), 'errors as given');
  const ratio = scaled.segments.map((g, i) => g.se / given.segments[i].se); assert.ok(Math.abs(ratio[0] - ratio[1]) < 1e-9 * ratio[0]);
  for (const [r, far] of [[given, 1.959963984540054], [design, tLimit(12)]]) r.segments.forEach(g => { assert.ok(Math.abs(g.low - 100 * Math.expm1(g.slope - far * g.se)) < 1e-9); assert.equal(g.p, r === given ? zTail(g.slope / g.se) : tTail(g.slope / g.se, 12)); });
  assert.ok(given.matrix.given && !scaled.matrix.given); assert.equal(scaled.matrix.df, 12); assert.ok(Math.abs(scaled.matrix.scatter - scaled.fits[1].sse / 12) < 1e-12); assert.ok(Math.abs(scaled.matrix.p - chiTail(scaled.fits[1].sse, 12)) < 1e-12);
  assert.equal(scaled.check.flagged, false);
});

// ---- the sentences that go with a matrix
import { LANGUAGES } from '../words.js';
test('the sentences about a matrix are whole, in both languages', () => {
  for (const say of Object.values(LANGUAGES)) {
    const methods = x => say.methods(true, say.rules.wbic[1], [3], 1, 2, ['2005 to 2020'], '', x);
    const text = [methods({ matrix: true }), methods({ matrix: true, scale: 'linear' }), methods({ matrix: true, errorsAs: 'matrix' }), methods({ matrix: true, errorsAs: 'matrix', designDf: 30 }), methods({ matrix: true, errorsAs: 'matrix', intervals: 'resampled', draws: 5001 }),
      say.matrixNone, say.matrixShape(16, 12), say.matrixShape(1, 3), say.matrixNumber, say.matrixSize(15, 16, 16), say.matrixSize(15, 16, 14), say.matrixErrors, say.matrixDiagonal, say.matrixSymmetric, say.matrixDefinite, say.matrixSpare(1), say.matrixSpare(3), say.codeMatrix,
      say.scatterSaid('A', '1.40', '= 0.12', 0, false), say.scatterSaid('A', '2.74', '< 0.001', 1, false), say.scatterSaid('A', '2.74', '< 0.001', 1, true), say.scatterSaid('A', '0.21', '= 0.99', -1, false),
      say.jumpSaid('0.141', '0.031', '< 0.001', '1.151', '0.035', '1.073', '1.230', 10), say.jumpSaid('0.141', '0.031', '= 0.012', '1.151', '0.035', '1.073', '1.230', Infinity), say.capped(4)].join(' ');
    assert.ok(!/undefined|NaN|null|Infinity|\$\{| {2}|\.\.|= <|[:;—]/.test(text), text);
    assert.ok(/variance-covariance matrix|matriz de varianzas y covarianzas/.test(methods({ matrix: true }))); assert.ok(!/standard errors|errores estándar/.test(methods({ matrix: true }).split('.')[0]), 'a matrix takes the place of the standard errors in the first sentence');
    assert.ok(/normal/.test(methods({ matrix: true, errorsAs: 'matrix' })) && /30/.test(methods({ matrix: true, errorsAs: 'matrix', designDf: 30 })) && !/normal/.test(methods({ matrix: true, errorsAs: 'matrix', intervals: 'resampled', draws: 5001 })));
  }
  assert.match(LANGUAGES.english.jumpSaid('0.1', '0.03', '< 0.001', '1.1', '0.03', '1.0', '1.2', Infinity), /p < 0\.001, normal distribution\)/);
  assert.match(LANGUAGES.english.matrixSize(15, 16, 14), /^Its matrix has 15 rows and 15 columns\. It needs 16, one for every year with a rate, or 14 for the years in the fit\.$/);
});
