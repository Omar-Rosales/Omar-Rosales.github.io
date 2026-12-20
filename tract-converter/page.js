// The census tract converter: what happened to the tracts of a county, and how a table moves from one census to another
import { STATES } from '../deprivation-index/data.js';
import { TractMap, unpackOutlines } from '../deprivation-index/map.js';
import { table } from '../heat-waves/list.js';
import { takeAlong } from '../places/files.js';
import { american, loadRegions, old } from '../places/list.js';
import { counties, outlines, Store, zips } from '../places/store.js';
import { $, busy, caughtUp, chart, copyText, fileName, Finder, forget, handOver, leave, option, picture, tip, toCsv, tooOld } from '../places/ui.js';
import { W } from '../places/words.js';
import { Crosswalk, family, history, moveNumbers, unpackPairs } from './convert.js';
import { flowHeight, flows } from './figure.js';
import { isList, roles, toNumber } from './read.js';
import * as say from './words.js';

const store = new Store(new URL('data/', import.meta.url)), full = c => `${c.name}, ${c.state}`;
const pieces = (a, b, st) => store.once(`pieces ${a} ${b} ${st}`, async () => unpackPairs(st, await store.json(`${a}-${b}/${st}.gz`))), shapes = (st, census) => store.once(`shapes ${st} ${census}`, async () => unpackOutlines(await outlines(st, census)));
let book, list, where, map, county, pair = [2010, 2020], all = [], tracts = [], byCode = new Map(), chosen, drawn, wanted = null, shown = '';
const asShown = () => shown === `${county.fips} ${pair.join(' ')}`;

// ---- what happened to a county ----
async function show() {
  const c = county, [a, b] = pair, st = c.fips.slice(0, 2), [got, now, before] = await Promise.all([pieces(a, b, st), shapes(st, b), shapes(st, a)]); if (c !== county || pair[0] !== a || pair[1] !== b) return;
  all = got; tracts = history(all, c.fips); byCode = new Map(tracts.map(t => [t.code, t])); const older = new Set(all.filter(p => p[0].startsWith(c.fips)).map(p => p[0])).size, key = `${a}-${b}`;
  $('answer').innerHTML = say.answer(c, older, tracts.length, pair); $('records').textContent = say.records(tracts, book[key].kinds.same[1]);
  const people = tracts.reduce((s, t) => s + t.people, 0) || 1; $('kinds').replaceChildren(...Object.entries(say.KINDS).map(([k, [name, color]]) => { const mine = tracts.filter(t => t.kind === k), r = document.createElement('tr'), h = Object.assign(document.createElement('th'), { scope: 'row' }), i = document.createElement('i'), box = document.createElement('span'); i.style.background = color; box.append(i, name); h.append(box); r.append(h, ...[mine.length.toLocaleString('en-US'), `${Math.round(mine.reduce((s, t) => s + t.people, 0) / people * 100)}%`].map(t => Object.assign(document.createElement('td'), { textContent: t }))); return r; }));
  $('h-map').textContent = `${c.name}, ${a} to ${b}`; $('mapsay').textContent = say.mapText(c, pair); map.show(now, c.fips.slice(2), { get: id => byCode.get(st + id) }, before);
  const order = { redrawn: 3, merged: 2, split: 1, same: 0 }, best = tracts.reduce((x, y) => (order[y.kind] - order[x.kind] || y.people - x.people) > 0 ? y : x, tracts[0]); choose(wanted && byCode.has(wanted) ? wanted : best.code); wanted = null; shown = `${c.fips} ${a} ${b}`;
}
function choose(code) {
  chosen = byCode.get(code); map.chosen = code.slice(2); map.draw(); const first = chosen.from[0][0], others = new Set(all.filter(p => p[0] === first && p[2] >= 1 && p[2] / all.filter(q => q[0] === first).reduce((s, q) => s + q[2], 0) >= .01).map(p => p[1])).size;
  $('h-flow').textContent = `What happened to tract ${say.tractName(code)}`; $('flowsay').textContent = say.tract(chosen, pair, others); chosen.family = family(all, code); flow();
}
function flow() { if (!chosen) return; drawn = chart('flow', flows, { family: chosen.family, chosen: chosen.code, years: pair }, (w, size) => flowHeight(chosen.family, size), $('flowsay').textContent); }
const failed = error => { console.error(error); $('answer').textContent = W.notLoaded; };

// ---- a table of somebody ----
let seen = null, brought = null, result = null;
// Every change of the list or of its settings starts over, so that an answer to what was asked before is thrown away
let asked = 0; const startOver = () => { $('result').hidden = true; return ++asked; };
async function read() {
  const text = brought ?? $('list').value, off = message => { seen = null; $('listsay').textContent = message; $('columns').hidden = true; }; startOver(); if (!text.trim()) return off(''); if (/^PK/.test(text) && text.includes('\u0003')) return off(W.excel);
  let rows = table(text); if (!rows.length) return; if (rows.every(r => r.length === 1) && text.trim().split('\n').length > rows.length) rows = text.trim().split('\n').map(l => [l.trim()]);
  const titled = !rows[0].some(v => /\d{4}/.test(v) && !/[a-z]{3}/i.test(v)), width = Math.max(...rows.map(r => r.length)), titles = Array.from({ length: width }, (_, i) => titled && rows[0][i] || `${W.column} ${i + 1}`), body = titled ? rows.slice(1) : rows; if (!body.length) return off('This needs at least one row under the titles.');
  const kinds = titles.map((t, i) => american.kind(t, body.slice(0, 5000).map(r => r[i] ?? ''), null)), places = kinds.flatMap((k, i) => k?.level === 'tract' ? [i] : []); if (!places.length) return off('There is no column with census tracts. Their codes have 11 digits, such as 08031001701.');
  seen = { titles, body, kinds }; $('place').replaceChildren(...places.map(i => option(i, titles[i]))); $('columns').hidden = false; await place();
}
async function place() {
  const mine = startOver(), s = seen, p = s.place = +$('place').value, kind = s.kinds[p]; s.role = null; $('go').disabled = true; $('listsay').textContent = W.looking;
  try { await loadRegions(); s.codes = s.body.map(r => american.code(r[p] ?? '', kind, '2020')); const found = await american.census(s.codes.flatMap(c => c.code ?? [])); if (mine !== asked) return; $('kind').replaceChildren(...[found.best, ...['2020', '2010', '2000'].filter(k => k !== found.best)].map(k => option(k, `the ${k} census (${W.found(found.share[k])})`))); $('kind').value = found.best; }
  catch (error) { console.error(error); if (mine === asked) $('listsay').textContent = W.noList; return; }
  s.role = roles(s.titles, s.body, p); s.list = isList(s.titles, s.body, p, s.role); $('mode').value = s.list ? 'list' : 'table'; target(); columns(); ready();
}
function target() { const from = $('kind').value, was = $('to').value, ways = ['2020', '2010', '2000'].filter(y => y !== from); $('to').replaceChildren(...ways.map(y => option(y, `the ${y} census`))); if (ways.includes(was)) $('to').value = was; }
function columns() {
  const s = seen; if (!s?.role) return; $('rolesbox').hidden = $('mode').value === 'list'; $('roles').replaceChildren(...s.titles.flatMap((t, i) => { if (i === s.place) return []; const p = document.createElement('p'), l = Object.assign(document.createElement('label'), { htmlFor: `role${i}`, textContent: t }), q = Object.assign(document.createElement('select'), { id: `role${i}` }); q.append(...Object.entries(say.ROLES).map(([k, v]) => option(k, v))); q.value = s.role[i]; q.onchange = () => { s.role[i] = q.value; ready(); }; p.append(l, q); return [p]; }));
}
function ready() {
  const s = seen; if (!s?.role) return; const list = $('mode').value === 'list', codes = new Set(s.codes.flatMap(c => c.code ?? [])), bad = s.codes.filter(c => c.note).length; startOver(); $('regionbox').hidden = $('to').value !== '2020' || ![...codes].some(c => c.startsWith('09'));
  $('listsay').textContent = `${say.reading(s.body.length, codes.size, s.kinds[s.place].from === 'block_group' ? 'block groups' : 'tracts', s.list)}${bad ? ` ${bad.toLocaleString('en-US')} ${bad === 1 ? 'row has' : 'rows have'} no code that can be read.` : ''}`;
  $('go').textContent = list ? 'Add the new tract' : 'Move the numbers'; $('go').disabled = !codes.size || !list && !s.role.some(r => r === 'count' || r === 'rate'); $('rolesay').textContent = !list && !s.role.some(r => r === 'count' || r === 'rate') ? 'Choose at least one column with a count or a rate.' : '';
}
const round = (v, kind) => v === null ? '' : String(kind === 'count' ? +v.toFixed(2) : +v.toPrecision(6)), hundred = v => String(Math.round(v * 1000) / 10);
async function go() {
  const s = seen, b = $('go'), was = b.textContent, from = +$('kind').value, to = +$('to').value, list = $('mode').value === 'list', forward = from < to, [x, y] = forward ? [from, to] : [to, from], mine = asked; b.disabled = true; b.textContent = 'Moving';
  try {
    const codes = s.codes.map(c => c.code ? old(c.code, from) : null), states = [...new Set(codes.filter(Boolean).map(c => c.slice(0, 2)))].filter(st => st in STATES), got = await Promise.all(states.map(st => pieces(x, y, st))), walk = new Crosswalk(got.flat(), forward), region = !$('regionbox').hidden && $('region').checked ? await store.json('connecticut.json') : null; if (mine !== asked) return;
    const name = c => region && c.startsWith('09') ? `09${region[c.slice(5)] ?? c.slice(2, 5)}${c.slice(5)}` : c, free = t => { const taken = new Set(s.titles.map(q => q.toLowerCase())); let k = t, i = 2; while (taken.has(k)) k = `${t}_${i++}`; return k; };
    if (list) {
      const found = codes.map(c => c && walk.main(c)); result = [[...s.titles, free(`tract_${to}`), free('tract_share')], ...s.body.map((r, i) => [...s.titles.map((_, k) => r[k] ?? ''), ...(found[i] ? [name(found[i][0]), hundred(found[i][1])] : ['', ''])])];
      const good = found.filter(Boolean); finish(say.done(good.length, 0, to, true), say.remarks({ missing: new Set(codes.filter((c, i) => c && !found[i])).size, unsure: good.filter(f => f[1] < .6).length }), say.methods({ a: from, b: to, list }), [s.place, s.titles.length, s.titles.length + 1]);
    } else {
      const apart = s.role.flatMap((r, i) => r === 'apart' ? [i] : []), move = s.role.flatMap((r, i) => r === 'count' || r === 'rate' ? [i] : []), kinds = move.map(i => s.role[i]); let blank = 0;
      const rows = s.body.flatMap((r, i) => codes[i] ? [{ code: codes[i], group: apart.map(k => r[k] ?? '').join('\u0001'), values: move.map(k => { const v = toNumber(r[k]); if (v === null) blank++; return v; }) }] : []), out = moveNumbers(rows, kinds, walk), keep = s.titles.flatMap((_, i) => i === s.place || apart.includes(i) || move.includes(i) ? [i] : []);
      result = [[...keep.map(i => i === s.place ? free(`tract_${to}`) : s.titles[i]), free('estimated_share'), free('people_covered')], ...out.rows.map(r => { const g = r.group.split('\u0001'); return [...keep.map(i => i === s.place ? name(r.code) : apart.includes(i) ? g[apart.indexOf(i)] : round(r.values[move.indexOf(i)], kinds[move.indexOf(i)])), hundred(r.estimated), hundred(r.covered)]; })];
      const sums = move.flatMap((i, k) => { if (kinds[k] !== 'count') return []; const was0 = rows.reduce((t, r) => t + (r.values[k] ?? 0), 0), now = out.rows.reduce((t, r) => t + (r.values[k] ?? 0), 0); return [[s.titles[i], was0, now]]; }), same = sums.every(([, a, b2]) => Math.abs(a - b2) <= Math.max(1e-6, Math.abs(a) * 1e-9));
      finish(say.done(new Set(rows.map(r => r.code)).size - out.missing.length, new Set(out.rows.map(r => r.code)).size, to), say.remarks({ missing: out.missing.length, blank, partly: new Set(out.rows.filter(r => r.covered < .95).map(r => r.code)).size, totals: sums.length && same ? `${sums.length === 1 ? `The total of ${sums[0][0]} is` : 'The totals are'} the same as before${sums.length === 1 ? `, ${Math.round(sums[0][1]).toLocaleString('en-US')}` : ''}.` : '' }), say.methods({ a: from, b: to, counts: kinds.includes('count'), rates: kinds.includes('rate') }), result[0].map((_, i) => i).slice(0, 9));
    }
  } catch (error) { console.error(error); if (mine !== asked) return; $('listsay').textContent = W.noFiles; }
  b.textContent = was; b.disabled = false;
}
function finish(title, remark, methods, show0) {
  const row = (tag, r) => { const q = document.createElement('tr'); q.append(...show0.map(i => Object.assign(document.createElement(tag), { textContent: r[i] ?? '' }))); return q; };
  $('resultsay').textContent = title; $('nearsay').textContent = remark; $('nearsay').hidden = !remark; $('preview').tHead.replaceChildren(row('th', result[0])); $('preview').tBodies[0].replaceChildren(...result.slice(1, 9).map(r => row('td', r))); const n = result.length - 1; $('more').textContent = n > 8 ? `These are the first 8 of ${n.toLocaleString('en-US')} rows.` : ''; $('methods').textContent = methods; $('result').hidden = false;
}
const EXAMPLES = {
  table: 'tract,year,cases,people,poverty_pct\n08031001702,2016,14,3105,18.2\n08031001702,2017,11,3170,17.5\n08031004107,2016,22,6210,24.9\n08031004107,2017,25,6420,23.1\n08031004106,2016,9,5904,12.4\n08031004106,2017,12,6105,11.8\n08031008388,2016,31,7402,9.7\n08031008388,2017,28,7950,9.1',
  list: 'id,tract,diagnosis_date\n1,08031001702,2016-03-14\n2,08031004107,2017-08-02\n3,08059009851,2015-01-20\n4,08001008526,2018-11-05\n5,08123002206,2019-04-30\n6,08005007101,2014-06-11',
};

// ---- start ----
async function start() {
  if (tooOld()) { $('answer').textContent = W.old; return; }
  const [info, got] = await Promise.all([store.json('index.json'), counties()]); book = info; where = new Map(got.ids.map((f, i) => [f, i])); list = got.ids.map((fips, i) => ({ fips, name: got.names[i], people: got.people[i], state: STATES[fips.slice(0, 2)][0], stateName: STATES[fips.slice(0, 2)][1] }));
  map = new TractMap($('map'), t => t ? say.KINDS[t.kind][1] : '#2b2160'); const [hash, code] = location.hash.slice(1).split('/'); county = list[where.get(hash) ?? where.get('08031')]; if (code?.length === 11) wanted = code;
  const open = (i, keep = true) => { county = list[i]; $('county').value = full(county); tip($('maptip'), ''); if (keep) history0(); show().catch(failed); }, history0 = () => window.history.replaceState(null, '', '#' + county.fips);
  const finder = new Finder($('county'), $('options'), { items: list.map(c => ({ name: c.name, more: c.stateName, also: c.state, weight: c.people })), choose: i => open(i), now: () => full(county), none: 'No county with this name', code: async q => {
    if (q.length === 11 || q.length === 10) { const t = old(q.padStart(11, '0')), i = where.get(t.slice(0, 5)); if (i === undefined) return []; wanted = t; return [[i, `tract ${say.tractName(t)}`]]; } if (q.length !== 5) return []; wanted = null;
    const z = (await zips()).get(q), a = z && where.get(z.slice(0, 5)), b = where.get(q), out = []; if (a !== undefined) out.push([a, `${W.zip} ${q}`]); if (b !== undefined && b !== a) out.push([b, `${W.code} ${q}`]); return out; } });
  $('county').value = full(county); void finder; $('pair').onchange = () => { pair = $('pair').value.split('-').map(Number); wanted = chosen?.code; show().catch(failed); };
  $('map').onpointermove = e => { const t = map.find(e), m = t?.mine && byCode.get(county.fips.slice(0, 2) + t.id), box = $('map').getBoundingClientRect(); $('map').style.cursor = t ? 'pointer' : ''; tip($('maptip'), m ? `<b>Tract ${say.tractName(m.code)}</b><br>${say.KINDS[m.kind][0]}${m.kind === 'same' ? '' : `<br>from ${m.from.slice(0, 4).map(p => say.tractName(p[0])).join(', ')}${m.from.length > 4 ? ' and more' : ''}`}` : t && !t.mine ? full(list[where.get(county.fips.slice(0, 2) + t.id.slice(0, 3))] ?? county) : '', e.clientX - box.left, e.clientY - box.top); };
  $('map').onpointerleave = leave($('maptip')); $('map').onclick = e => { const t = map.find(e); if (!t) return; const code = county.fips.slice(0, 2) + t.id; if (t.mine) { if (byCode.has(code)) choose(code); } else { const i = where.get(code.slice(0, 5)); if (i !== undefined) { wanted = code; open(i); } } };
  $('flow').onclick = e => { const box = $('flow').getBoundingClientRect(), c = drawn?.find(e.clientX - box.left, e.clientY - box.top); if (c && byCode.has(c)) choose(c); };
  busy('saveflow', () => caughtUp(asShown, () => picture(flows, { family: chosen.family, chosen: chosen.code, years: pair }, { title: $('h-flow').textContent, about: `${full(county)}. ${$('flowsay').textContent}`, source: say.SOURCE }, `tract ${say.tractName(chosen.code)} ${full(county)}`, { height: Math.max(420, flowHeight(chosen.family, 15)) })));
  busy('savetracts', () => caughtUp(asShown, () => handOver(fileName(`census tracts ${pair.join(' to ')} ${full(county)}`, '.csv'), toCsv([[`tract_${pair[1]}`, 'change', `people_${pair[1]}`, `tracts_of_${pair[0]}`, 'share_of_its_people'], ...tracts.map(t => [t.code, t.kind, String(Math.round(t.people)), t.from.map(p => p[0]).join(' '), t.from.map(p => hundred(p[1])).join(' ')])]))));
  let soon; $('list').oninput = () => { brought = null; $('opened').textContent = ''; clearTimeout(soon); soon = setTimeout(read, 250); }; $('open').onclick = () => $('file').click();
  $('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 150e6) { $('listsay').textContent = W.large; return; } brought = await f.text(); const lines = brought.split(/\r\n?|\n/, 101); $('list').value = lines.slice(0, 100).join('\n') + (lines.length > 100 ? '\n…' : ''); $('opened').textContent = f.name; read(); };
  for (const b of $('examples').querySelectorAll('button')) b.onclick = () => { brought = null; $('opened').textContent = ''; $('list').value = EXAMPLES[b.value]; read(); };
  $('place').onchange = place; $('kind').onchange = () => { target(); ready(); }; $('to').onchange = ready; $('mode').onchange = () => { columns(); ready(); }; $('region').onchange = ready; $('go').onclick = go; busy('take', () => handOver(fileName(`moved to tracts of ${$('to').value}`, '.csv'), toCsv(result))); $('copy').onclick = () => copyText($('copy'), $('methods'));
  addEventListener('hashchange', () => { const [f, t] = location.hash.slice(1).split('/'), i = where.get(f); if (i !== undefined) { wanted = t ?? null; open(i, false); } });
  new ResizeObserver(() => requestAnimationFrame(() => { map.draw(); flow(); })).observe($('heat')); await show(); $('heat').classList.add('ready'); document.fonts?.ready.then(() => { forget(); flow(); }); takeAlong(store, './dictionary.js', import.meta.url);
}
start().catch(failed);
