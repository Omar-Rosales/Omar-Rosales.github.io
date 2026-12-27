// Reads the variance-covariance matrices that someone pastes for estimates from a survey: one matrix for each group, with an
// empty line between two of them. page.js asks it for the matrix of each group. The math is in trends.js.

// A number as people and programs write it, with a decimal comma where commas do not separate the cells
const number = (cell, comma) => { const v = comma ? cell.replace(',', '.') : cell; return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v) ? +v : NaN; };

// The cells of every line. Tabs separate them if there are any, then semicolons, then commas, and otherwise spaces.
function cut(lines) {
  const mark = lines.some(l => l.includes('\t')) ? '\t' : lines.some(l => l.includes(';')) ? ';' : null;
  if (mark) return { rows: lines.map(l => l.split(mark).map(c => c.trim())), comma: true };
  const spaced = lines.map(l => l.trim().split(/\s+/));
  if (!lines.some(l => l.includes(','))) return { rows: spaced, comma: false };
  // With commas, the last line decides: they separate unless that line is numbers with decimal commas and spaces between them
  // (a name may stand before them)
  const last = spaced.at(-1), parted = lines.at(-1).split(',').map(c => c.trim()), from = list => list.slice(Number.isNaN(number(list[0], true)) ? 1 : 0);
  const decimal = from(last).length > 1 && from(last).every(c => !Number.isNaN(number(c, true))) && !from(parted).every(c => !Number.isNaN(number(c, false)));
  return decimal ? { rows: spaced, comma: true } : { rows: lines.map(l => l.split(',').map(c => c.trim())), comma: false };
}

// One matrix from its lines. A first line that names the group, a line that names the columns and a name before every row are
// all fine. The answer has the matrix, or says what is wrong with it.
function one(lines) {
  let { rows, comma } = cut(lines), label = null;
  rows = rows.map(r => { r = r.slice(); while (r.length && r.at(-1) === '') r.pop(); return r; });
  const value = c => number(c, comma), plain = c => !Number.isNaN(value(c));
  // A first line without numbers, or much shorter than the rows, names the group or the columns
  if (rows.length > 1 && (!rows[0].some(plain) || rows[0].length < rows[1].length - 1)) { label = lines[0].replace(/[\t;,\s]+$/, '').trim(); rows.shift(); }
  const high = rows.length, wide = Math.max(...rows.map(r => r.length)), even = rows.every(r => r.length === wide), bare = () => { rows.shift(); rows = rows.map(r => r.slice(1)); };
  if (even && high === wide) { if (!plain(rows[0][0])) bare(); }                     // names on both sides, with a corner cell that is not a number
  else if (even && high === wide + 1) rows.shift();                                  // a line of names for the columns
  else if (even && wide === high + 1) rows = rows.map(r => r.slice(1));              // a name before every row
  else if (high === wide && rows[0].length === wide - 1 && rows.slice(1).every(r => r.length === wide)) bare();   // names on both sides, without a corner cell
  else return { label, problem: 'shape', rows: high, columns: wide };
  const matrix = rows.map(r => r.map(value));
  if (matrix.length < 2 || matrix.some(r => r.length !== matrix.length)) return { label, problem: 'shape', rows: high, columns: wide };
  if (matrix.some(r => r.some(Number.isNaN))) return { label, problem: 'number' };
  return { label, matrix };
}

// Every matrix in a text, in the order in which they come. An empty line ends a matrix.
export function readMatrices(text) {
  const blocks = []; let now = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) { if (/^[\s,;]*$/.test(line)) { if (now.length) blocks.push(now); now = []; } else now.push(line); }
  if (now.length) blocks.push(now);
  return blocks.map(one);
}

// Which matrix belongs to which group. A matrix under the name of a group goes to that group. The others go to the remaining
// groups in their order. of(i) is the matrix of group i or null, and spare counts the matrices that no group took.
export function assign(blocks, names) {
  const key = s => String(s).trim().toLowerCase(), taken = new Map(), free = [];
  for (const b of blocks) { const i = b.label === null ? -1 : names.findIndex(n => key(n) === key(b.label)); if (i >= 0 && !taken.has(i)) taken.set(i, b); else free.push(b); }
  for (let i = 0; i < names.length && free.length; i++) if (!taken.has(i)) taken.set(i, free.shift());
  return { of: i => taken.get(i) ?? null, spare: free.length };
}

// The part of a matrix that belongs to the points in the fit. The matrix has a row for every point of the group, or only for the
// points in the fit. used holds the places of those among all points, and errors the standard errors of all points.
// A matrix with ones on its diagonal holds correlations, which the standard errors turn into variances and covariances.
export function partOf(matrix, every, used, errors) {
  const n = matrix.length, whole = n === every;
  if (!whole && n !== used.length) return { problem: 'size', rows: n, every, used: used.length };
  const keep = whole ? used : used.map((_, i) => i), error = whole ? i => errors[i] : i => errors[used[i]];
  if (!matrix.every((row, i) => Math.abs(row[i] - 1) < 1e-9)) return { cov: keep.map(i => keep.map(j => matrix[i][j])) };
  if (!keep.every(i => error(i) > 0)) return { problem: 'errors' };
  return { cov: keep.map(i => keep.map(j => matrix[i][j] * error(i) * error(j))), correlations: true };
}
