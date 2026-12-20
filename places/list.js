// Reads the list that somebody brings, finds the codes and the dates in it, and adds the numbers of a tool to every row.
// The list stays in the browser. Only the files for the places in it are asked for.
import { CHANGED, readDate, startAndEnd, table } from '../heat-waves/list.js';
import { censusOf, codeOf, digits, kindOf, yearOf } from '../deprivation-index/match.js';
import { areas, counties, newer, zips } from './store.js';
import { $, busy, copyText, handOver, option, toCsv } from './ui.js';
import { W } from './words.js';

const HEAD = { zip: /\b(zip\w*|zcta\w*|postal|cp)\b/i, code: /\b(geo ?id\w*|fips|tract\w*|census|ct|bg|block|gisjoin|county ?(code|fips|id)|cve\w*|clave\w*|mun\w*|ageb)\b/i, year: /\b(year|yr|date|dt|dx\w*|diag\w*|admi\w+|birth|dob|visit|event|onset|a(n|ñ)o|fecha)\b/i };
const spaced = s => String(s).normalize('NFC').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/[^A-Za-z0-9ñ]+/g, ' ');
// The five digits of a county or a ZIP code. It also reads 80045-1234, 0500000US08031, 860Z200US80045 and the G0800310 of NHGIS.
const five = v => { const s = String(v).trim().replace(/^\w*US(?=\d{5}$)/i, '').replace(/^G(\d\d)0(\d{3})0$/i, '$1$2'); return (/^(\d{3,5})(\.0+)?$/.exec(s) ?? /^(\d{5})-\d{4}$/.exec(s))?.[1].padStart(5, '0') ?? null; };
const zipCode = v => { const code = five(v); return code ? { code } : { note: 'code' }; };

// What the codes of a column can be in the United States: { level, long } for tracts and block groups, and counties or ZIP codes for five digits
export const american = {
  kind(title, values, known) {
    const k = kindOf(values), full = values.filter(Boolean); if (!full.length) return null;
    if (k && k.level !== 'county') return { ways: ['2020', '2010', '2000'], level: 'tract', long: k.long, from: k.level };
    const some = full.slice(0, 2000), codes = some.map(five).filter(Boolean), starts = test => some.some(v => test.test(v.trim())); if (codes.length < some.length * .6) return null;
    // Five digits can be a county or a ZIP code. The title settles it, and without one the counties win only if nearly every code is one.
    const share = codes.filter(c => known?.has(c) || c in COUNTIES).length / some.length, zip = starts(/^86\w*US/i) ? true : starts(/^050\w*US|^G\d{7}$/i) ? false : HEAD.zip.test(spaced(title)) ? true : /\b(fips|county|cnty|geo ?id)\b/i.test(spaced(title)) ? false : share < .97;
    return { ways: zip ? ['zip', 'county'] : ['county', 'zip'], level: 'five', share };
  },
  code: (text, kind, way) => way === 'zip' ? zipCode(text) : way === 'county' ? oldCounty(codeOf(text, { level: 'county', long: 5 })) : kind.from === 'block_group' ? cutBlock(codeOf(text, { level: 'block_group', long: kind.long })) : codeOf(text, { level: 'tract', long: kind.long }),
  // Which census the tracts come from: the one that knows the most of them
  async census(codes) { const list = Object.fromEntries(await Promise.all([2000, 2010, 2020].map(async c => [c, await areas(c)]))), found = censusOf(codes.map(c => old(c)), list); return { best: String(found.best), share: Object.fromEntries(Object.entries(found.share)) }; },
};
// Counties that changed, each with the county of 2020 that holds the same people
const COUNTIES = { ...CHANGED, '02261': '02063', '02270': '02158' };
const oldCounty = c => c.code in COUNTIES ? { ...c, code: COUNTIES[c.code] } : c;
const cutBlock = c => c.code ? { ...c, code: c.code.slice(0, 11) } : c;
// Connecticut has had planning regions instead of counties since 2022, but its tracts kept their six digits. Every other code stays as it is.
let regions; export const loadRegions = async () => { regions ??= new Map((await areas(2020)).filter(c => c.startsWith('090')).map(c => [c.slice(5), c])); };
// Tracts that got another code after 2010, each with the one that it had in that census. The American Community Survey uses the new ones.
export const RENAMED = { '02158000100': '02270000100', '04019002704': '04019002701', '04019002906': '04019002903', '04019004118': '04019410501', '04019004121': '04019410502', '04019004125': '04019410503', '04019005200': '04019470400', '04019005300': '04019470500', '06037137000': '06037930401',
  36053030101: '36053940101', 36053030102: '36053940102', 36053030103: '36053940103', 36053030200: '36053940200', 36053030300: '36053940300', 36053030401: '36053940401', 36053030402: '36053940700', 36053030403: '36053940403', 36053030600: '36053940600', 36065024700: '36065940100', 36065024800: '36065940000', 36065024900: '36065940200', 46102940500: '46113940500', 46102940800: '46113940800', 46102940900: '46113940900', 51019050100: '51515050100' };
// The code that a tract had in its census. way: that census, 2020 if it is left out
export const old = (c, way = 2020) => +way === 2010 ? RENAMED[c] ?? c : +way === 2020 && c.startsWith('091') && c.length === 11 ? regions?.get(c.slice(5)) ?? c : c;

// The tract of 2020 for the code of any census or a ZIP code
export async function toTracts(rows, way) {
  if (way === 'zip') { const z = await zips(); return rows.map(r => r.note ? null : z.get(r.code) ?? null); }
  const now = await areas(2020), place = new Map(now.map((c, i) => [c, i])); if (way === '2020') return rows.map(r => r.note ? null : place.has(old(r.code)) ? old(r.code) : null);
  const [list, to] = await Promise.all([areas(+way), newer(way)]), at = new Map(list.map((c, i) => [c, i])); return rows.map(r => { const i = r.note ? undefined : at.get(old(r.code, way)); return i === undefined || to[i] < 0 ? null : now[to[i]]; });
}

// config: { join(rows) can add a column made of others, only: the kinds of codes that the tool can use, example, when: 'year' or 'date', first, last, options: [ids], need, run({ rows, kind, way, one, say }) which sets cells or note, columns(), head(), preview(row), summary(rows), methods({ way }), file, codes }
export class ListTool {
  constructor(config) {
    Object.assign(this, { codes: american }, config); this.seen = null; this.brought = null; this.asked = 0; let soon;
    $('list').oninput = () => { this.brought = null; $('opened').textContent = ''; clearTimeout(soon); soon = setTimeout(() => this.read(), 250); };
    for (const id of ['place', 'when', 'one', 'kind', ...this.options]) if ($(id)) $(id).onchange = e => this.check(e);
    $('open').onclick = () => $('file').click(); $('file').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 150e6) { $('listsay').textContent = W.large; return; }
      this.brought = await f.text(); const lines = this.brought.split(/\r\n?|\n/, 101); $('list').value = lines.slice(0, 100).join('\n') + (lines.length > 100 ? '\n…' : ''); $('opened').textContent = f.name; this.read();
    };
    $('example').onclick = () => { this.brought = null; $('opened').textContent = ''; $('list').value = this.example; this.read(); }; $('go').onclick = () => this.go(); this.label = $('go').textContent;
    busy('take', () => handOver(this.file, toCsv(this.done.map(r => r.map(v => String(v ?? ''))), this.separator))); $('copy').onclick = () => copyText($('copy'), $('methods'));
  }
  // Every change of the list or of its settings starts over, so that an answer to what was asked before is thrown away
  startOver() { $('result').hidden = true; $('go').textContent = this.label; return ++this.asked; }
  async read() {
    const text = this.brought ?? $('list').value; this.startOver(); $('listsay').textContent = ''; if (!text.trim()) { this.seen = null; $('columns').hidden = true; return; }
    if (/^PK/.test(text) && text.includes('\u0003')) { $('listsay').textContent = W.excel; $('columns').hidden = true; return; }
    let rows = table(text); if (!rows.length) return; if (rows.every(r => r.length === 1) && text.trim().split('\n').length > rows.length) rows = text.trim().split('\n').map(l => [l.trim()]); if (this.join) rows = this.join(rows);
    const number = v => /\d{3}/.test(v) && !/[a-z]{3}/i.test(String(v).replace(/us\d|^g\d/i, '')), titled = !rows[0].some(number), width = Math.max(...rows.map(r => r.length)), titles = Array.from({ length: width }, (_, i) => titled && rows[0][i] || `${W.column} ${i + 1}`), body = titled ? rows.slice(1) : rows, some = body.slice(0, 400); if (!body.length) return;
    this.known ??= this.codes === american ? new Set((await counties()).ids) : null;
    const values = i => some.map(r => r[i] ?? ''), rate = (i, test) => { const v = values(i).filter(Boolean); return v.length ? v.filter(test).length / v.length : 0; }, cols = titles.map((_, i) => i), dated = v => this.when === 'date' ? !Number.isNaN(readDate(v)) || !Number.isNaN(readDate(v, true)) : (y => y >= 1900 && y <= 2060)(yearOf(v));
    const usable = k => !k || !this.only ? k : this.only.includes(k.ways[0]) ? { ...k, ways: k.ways.filter(w => this.only.includes(w)) } : null, kinds = cols.map(i => usable(this.codes.kind(titles[i], values(i), this.known))), dates = cols.filter(i => rate(i, dated) > .6), best = (list, head) => list.find(i => titled && head.test(spaced(titles[i]))) ?? list[0];
    let codes = cols.filter(i => kinds[i] && !(dates.includes(i) && cols.some(j => j !== i && kinds[j]))); const long = codes.filter(i => kinds[i].level === 'tract'), code = best(codes, HEAD.code) ?? best(codes, HEAD.zip), chosen = long.length && !(titled && HEAD.code.test(spaced(titles[code]))) ? long[0] : code, date = best(dates.filter(i => i !== chosen), HEAD.year);
    this.seen = { titles, body, kinds }; const none = this.when === 'date' ? W.noDate : W.sameYear;
    $('place').replaceChildren(...(codes.length ? codes.map(i => option(i, titles[i])) : [option('', W.noColumn)])); $('place').value = chosen ?? ''; $('when').replaceChildren(...dates.filter(i => !codes.includes(i) || i === date).map(i => option(i, titles[i])), ...(this.when === 'date' && dates.length ? [] : [option('', none)])); $('when').value = date ?? '';
    // A period has a second column with dates
    if ($('end')) { const days = dates.filter(i => i !== chosen && !codes.includes(i)), p = startAndEnd(titled ? titles : titles.map(() => ''), days); $('end').replaceChildren(option('', W.oneDate), ...days.map(i => option(i, titles[i]))); $('when').value = p.start ?? ''; $('end').value = p.end ?? ''; }
    $('columns').hidden = false; await this.check();
  }
  async check(event) {
    const mine = this.startOver(), s = this.seen; if (!s) return; const p = $('place').value, w = $('when').value, go = $('go'); go.disabled = true; if ($('onebox')) $('onebox').hidden = this.when === 'date' || w !== ''; this.changed?.();
    const kind = p === '' ? null : s.kinds[+p]; if (!kind) { $('listsay').textContent = this.need; $('kindbox').hidden = true; return; }
    if (s.place !== p || event?.target?.id === 'place' || !s.way) {
      let ways = kind.ways, share = null; s.place = p;
      if (kind.level === 'tract') { $('listsay').textContent = W.looking; try { await Promise.all([loadRegions()]); const all = s.body.map(r => this.codes.code(r[+p] ?? '', kind, '2020').code).filter(Boolean), found = await this.codes.census(all); if (mine !== this.asked) return; share = found.share; ways = [found.best, ...ways.filter(y => y !== found.best)]; } catch (error) { console.error(error); if (mine === this.asked) $('listsay').textContent = W.noList; return; } }
      $('kind').replaceChildren(...ways.map(k => option(k, W.kinds[k] + (share ? ` (${W.found(share[k])})` : '')))); $('kind').value = ways[0]; s.way = ways[0]; $('kindbox').hidden = ways.length < 2;
    } else s.way = $('kind').value;
    const way = s.way, one = $('one') ? +$('one').value : null, ends = $('end')?.value ?? '', turned = k => { const v = s.body.slice(0, 2000).map(r => r[+k] ?? '').filter(Boolean); return v.filter(t => Number.isNaN(readDate(t))).length > v.length * .02 && v.filter(t => Number.isNaN(readDate(t, true))).length < v.filter(t => Number.isNaN(readDate(t))).length; }, dayFirst = this.when === 'date' && [w, ends].some(k => k !== '' && turned(k));
    s.rows = s.body.map(r => { const c = this.codes.code(r[+p] ?? '', kind, way); if (c.note) return { ...c, text: r[+p] ?? '' }; if (this.when === 'date') { const day = w === '' ? NaN : readDate(r[+w] ?? '', dayFirst), to = ends === '' ? undefined : readDate(r[+ends] ?? '', dayFirst); return Number.isNaN(day) || Number.isNaN(to) ? { note: 'date', code: c.code } : to < day ? { note: 'order', code: c.code } : { ...c, day, ...(to === undefined ? {} : { to }), year: new Date(day * 864e5).getUTCFullYear() }; } if (w === '') return { ...c, year: one }; const year = yearOf(r[+w] ?? ''); return Number.isNaN(year) ? { note: 'year', code: c.code } : { ...c, year }; });
    const good = s.rows.filter(r => !r.note), bad = {}; for (const r of s.rows) if (r.note) bad[r.note] = (bad[r.note] || 0) + 1;
    $('listsay').textContent = `${W.rows(s.rows.length)} ${W.with(W.kinds[way].replace(/^tracts/, 'codes of tracts'))}. ${Object.keys(bad).length ? `${Object.entries(bad).map(([k, n]) => W.bad(n, W.why[k])).join(', ')}.` : W.all}`; go.disabled = !good.length;
  }
  async go() {
    const s = this.seen, go = $('go'), mine = this.asked, still = () => mine === this.asked; go.disabled = true; const rows = s.rows.map(r => ({ ...r }));
    try {
      await this.run({ rows, way: s.way, say: text => { if (still()) go.textContent = text; } }); if (!still()) return; const names = this.columns(s.way).map(c => c[0]), taken = new Set(s.titles.map(t => t.toLowerCase())), free = names.map(n => { let name = n, k = 2; while (taken.has(name)) name = `${n}_${k++}`; return name; });
      this.done = [[...s.titles, ...free], ...s.body.map((b, i) => [...s.titles.map((_, k) => b[k] ?? ''), ...(rows[i].cells ?? names.map((_, k) => k === names.length - 1 ? W.notes[rows[i].note] ?? '' : ''))])]; this.show(rows, names.length);
    } catch (error) { console.error(error); if (!still()) return; $('listsay').textContent = W.noFiles; }
    go.textContent = this.label; go.disabled = false;
  }
  show(rows, added) {
    const good = rows.filter(r => r.cells), row = (tag, list) => { const r = document.createElement('tr'); r.append(...list.map(t => Object.assign(document.createElement(tag), { textContent: t ?? '' }))); return r; };
    $('resultsay').textContent = `${W.got(good.length, rows.length)} ${good.length ? this.summary(good) : ''}`; const near = this.remark?.(good) ?? ''; $('nearsay').hidden = !near; $('nearsay').textContent = near;
    $('preview').tHead.replaceChildren(row('th', this.head())); $('preview').tBodies[0].replaceChildren(...rows.slice(0, 8).map(r => { if (r.cells) return row('td', this.preview(r)); const line = row('td', [r.code ?? r.text ?? '', r.year ?? '', W.notes[r.note] ?? '']); Object.assign(line.lastChild, { colSpan: Math.max(1, this.head().length - 2), className: 'none' }); return line; }));
    $('more').textContent = rows.length > 8 ? W.first(rows.length, added) : W.every(added); $('methods').textContent = this.methods({ way: this.seen.way, same: $('when').value === '' }); $('result').hidden = false;
  }
}
export { digits };
