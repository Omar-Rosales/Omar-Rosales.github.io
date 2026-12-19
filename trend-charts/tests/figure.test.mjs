// Draws many figures and checks that nothing is missing, broken or outside the frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { COLORS, draw, signed } from '../figure.js';
import { detail, fileName, stamp, toCsv } from '../save.js';
import { trend } from '../trends.js';
import { EXAMPLE } from '../example.js';

const measure = (text, size, bold) => [...String(text)].reduce((w, c) => w + (/[ilI.,'|! ]/.test(c) ? .28 : /[mwMW]/.test(c) ? .85 : .56), 0) * size * (bold ? 1.06 : 1);
const groups = await Promise.all(EXAMPLE.map(async g => { const t = await trend({ years: g.points.filter(p => p.year !== 2020).map(p => p.year), rates: g.points.filter(p => p.year !== 2020).map(p => p.rate), errors: g.points.filter(p => p.year !== 2020).map(p => p.se) }); return { name: g.name, points: g.points.map(p => ({ year: p.year, rate: p.rate, out: p.year === 2020 })), segments: t.segments }; }));
const more = n => Array.from({ length: n }, (_, i) => { const g = groups[i % 2], k = 1 - i * .05; return { name: ['Alabama', 'District of Columbia', 'Non-Hispanic American Indian or Alaska Native', 'Iowa'][i % 4] + ' ' + i, points: g.points.map(p => ({ ...p, rate: p.rate * k })), segments: g.segments.map(s => ({ ...s, start: s.start + Math.log(k) })) }; });
const SIZES = { page: { width: 648, text: 12, least: 10.6, pad: 12 }, column: { width: 318, text: 10.67, least: 9.4, pad: 9 }, phone: { width: 340, text: 13, pad: 8 }, slide: { width: 1184, height: 624, text: 26, least: 23, pad: 48, share: .35 }, post: { width: 1104, height: 1104, text: 36, least: 32, pad: 48 } };

test('every size, layout and axis gives a whole picture', () => {
  for (const [size, box] of Object.entries(SIZES)) for (const n of [1, 2, 5, 9, 12]) for (const look of [{}, { axis: 'log' }, { layout: 'many' }, { timeline: false, colors: 'grey' }, { focus: 1 }]) {
    const list = n === 2 ? groups : more(n), name = `${size}, ${n} groups, ${JSON.stringify(look)}`;
    const f = draw(list, { title: 'A title that is long enough to need more than one line in a narrow column', unit: 'Cases per 100,000', source: 'Source: somewhere', layout: 'one', axis: 'auto', colors: 'color', timeline: true, ...look, focus: look.focus ? list[0].name : null }, box, measure);
    assert.ok(!/NaN|undefined|Infinity/.test(f.svg), name);
    for (const [, x, y, rest, words] of f.svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"([^>]*)>([^<]*)</g)) {
      const at = /text-anchor="(\w+)"/.exec(rest)?.[1] || 'start', px = +/font-size="([\d.]+)"/.exec(rest)[1], w = measure(words.replace(/&\w+;/g, '&'), px, /font-weight/.test(rest)), left = at === 'middle' ? x - w / 2 : at === 'end' ? x - w : +x;
      assert.ok(left >= -box.pad - 1 && left + w <= box.width + box.pad + 1, `${name}: “${words}” runs over the side`); assert.ok(+y <= f.height - box.pad + 1, `${name}: “${words}” runs over the bottom`);
    }
    for (const h of f.hits) assert.ok(h.x >= 0 && h.x <= box.width && h.y >= 0 && h.y <= f.height, name);
    if (box.height && n < 3) assert.ok(Math.abs(f.height - box.height - 2 * box.pad) < 1, `${name} is ${f.height} tall`);
  }
});

test('a jump breaks the line, and changes in the rate itself keep their digits', async () => {
  const years = Array.from({ length: 24 }, (_, i) => 1992 + i), rates = years.map((y, i) => (y < 1999 ? 3 : 2.7) * Math.exp(.01 * i) * (1 + .004 * Math.sin(i * 2.3))), points = years.map((y, i) => ({ year: y, rate: rates[i] })), words = f => [...f.svg.matchAll(/>([^<>]+)<\/text>/g)].map(m => m[1]);
  const a = await trend({ years, rates }, { jump: 1999 }), jumped = [{ name: 'All', points, segments: a.segments, jump: a.jump }, { name: 'Other', points, segments: a.segments, jump: a.jump }];
  for (const look of [{ layout: 'one' }, { layout: 'many' }, { layout: 'one', axis: 'log' }, { layout: 'one', focus: 'All' }]) for (const list of [jumped, jumped.slice(0, 1)]) { const f = draw(list, look, SIZES.page, measure); assert.ok(!/NaN|undefined|Infinity/.test(f.svg)); assert.ok(words(f).includes('Counted in a new way from 1999')); assert.ok([...f.svg.matchAll(/<path d="(M[^"]+)" fill="none" stroke="#2b50c8"/g)].some(m => m[1].match(/M/g).length === 2), JSON.stringify(look)); }
  assert.ok(Math.abs(a.jump.ratio - .9) < .01); const f = draw(jumped.slice(0, 1), { layout: 'one' }, SIZES.page, measure); for (const h of f.hits) assert.ok(Math.abs(h.trend / h.rate - 1) < .03);
  const b = await trend({ years, rates: rates.map(r => r / 100) }, { scale: 'linear', choose: 0 }), g = draw([{ name: 'All', points: points.map(p => ({ ...p, rate: p.rate / 100 })), segments: b.segments }], { layout: 'one' }, SIZES.page, measure); assert.ok(words(g).some(w => /^.?0\.0000?\d+\*?$/.test(w)) && words(g).includes('Change in the rate per year'), words(g).join('|'));
});

test('names cannot add markup to the page', () => {
  const f = draw([{ ...groups[0], name: '<img src=x onerror=alert(1)>' }, groups[1]], { title: '"><script>', unit: '&', source: "'", layout: 'one' }, SIZES.page, measure);
  assert.ok(!/<(img|script)/.test(f.svg) && f.svg.includes('&quot;&gt;&lt;script&gt;'));
});

test('the numbers on the bars are the percent changes', () => {
  const f = draw(groups, { layout: 'one' }, SIZES.page, measure), words = [...f.svg.matchAll(/>([^<>]+)<\/text>/g)].map(m => m[1]);
  for (const g of groups) for (const s of g.segments) assert.ok(words.includes(signed(s.apc) + (s.p < .05 ? '*' : '')), g.name);
  assert.equal(signed(-.04), '0.0'); assert.equal(signed(-1.25), '\u22121.3'); assert.equal(new Set(COLORS).size, 8);
});

test('saved pictures carry their resolution', () => {
  const chunk = (type, body) => { const b = Buffer.concat([Buffer.from(type), body]), out = Buffer.alloc(8 + body.length + 4); out.writeUInt32BE(body.length); b.copy(out, 4); out.writeUInt32BE(zlib.crc32(b), 8 + body.length); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(1, 0); head.writeUInt32BE(1, 4); head[8] = 8; head[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 1, 2, 3]))), chunk('IEND', Buffer.alloc(0))]), out = Buffer.from(stamp(new Uint8Array(png), 600));
  assert.equal(out.length, png.length + 21); assert.equal(out.toString('latin1', 37, 41), 'pHYs'); assert.equal(out.readUInt32BE(41), 23622); assert.equal(out.readUInt32BE(50), zlib.crc32(out.subarray(37, 50))); assert.deepEqual(out.subarray(54), png.subarray(33));
  assert.equal(detail({ width: 672, height: 560 }, 6.25), 6.25); assert.ok(detail({ width: 672, height: 2400 }, 6.25) < 3.4);
});

test('file names and CSV cells are safe', async () => {
  assert.equal(fileName('Cáncer: “colon” & rectum/2012', '.png'), 'cancer-colon-rectum-2012.png'); assert.equal(fileName('', '.svg'), 'trend-chart.svg');
  assert.equal(await toCsv([['Black, female', 1.5], ['5" line', '']]).text(), '"Black, female",1.5\r\n"5"" line",\r\n');
});
