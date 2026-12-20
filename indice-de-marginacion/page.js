// El buscador del índice de marginación: un municipio, su estado en un mapa, sus indicadores y la lista de cada quien
import { TractMap, unpackOutlines } from '../deprivation-index/map.js';
import { ListTool } from '../places/list.js';
import { Store } from '../places/store.js';
import { $, busy, chart, fileName, Finder, forget, handOver, leave, picture, tip, toCsv, tooOld } from '../places/ui.js';
import { takeAlong } from '../places/files.js';
import { W } from '../places/words.js';
import { addIndex, COLUMNS, GRADOS, join, mexican } from './claves.js';
import { grados, indicadores } from './figura.js';
import * as di from './palabras.js';

const MAPA = ['#4b4590', '#8559a0', '#c8607f', '#f0904f', '#ffe07a'], NADA = '#6b6396', store = new Store(new URL('data/', import.meta.url));
let d, book, shapes, map, i = 0, year = 2020, view = 'estado';
const k = () => d.anios.indexOf(year), st = (j = i) => d.claves[j].slice(0, 2), estado = (j = i) => di.estado(d.estados[st(j)]), mine = s => d.claves.flatMap((c, j) => c.startsWith(s) ? [j] : []), at = (list, j = i, y = k()) => d[list][y][j];
// The share of the people of some municipalities in each grade, from the lowest to the highest
const partes = list => { const s = [0, 0, 0, 0, 0]; let all = 0; for (const j of list) { const g = at('grado', j), n = at('pob', j); if (g !== null) { s[g] += n; all += n; } } return s.map(v => all ? v / all * 100 : 0); };
const de = (y = k()) => d.im[y].filter(v => v !== null).length;

function show() {
  const e = estado(), g = at('grado'), same = mine(st()).filter(j => at('im', j) !== null), first = d.grado.findIndex(y => y[i] !== null);
  $('answer').innerHTML = di.respuesta(d.nombres[i], e, year, g); $('records').textContent = di.registros({ lugar: at('lugar'), de: de(), estatal: same.filter(j => at('im', j) <= at('im')).length, deEstado: same.length, e, anio: year, antes: first >= 0 ? { anio: d.anios[first], grado: d.grado[first][i] } : null });
  const row = (label, f) => { const r = document.createElement('tr'); r.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: label }), ...d.anios.map((a, y) => Object.assign(document.createElement('td'), { className: a === year ? 'on' : '', textContent: d.im[y][i] === null ? '' : f(y) }))); return r; };
  $('numbers').replaceChildren(row('Grado', y => GRADOS[d.grado[y][i]]), row('Lugar en el país', y => d.lugar[y][i].toLocaleString('es-MX')), row('Índice de 0 a 1', y => (d.im[y][i] / d.tope[y]).toFixed(3)), row('Población', y => d.pob[y][i].toLocaleString('es-MX')));
  for (const b of $('years').children) b.setAttribute('aria-pressed', +b.value === year); $('h-nine').textContent = `${d.nombres[i]}, indicador por indicador`; $('h-people').textContent = `Dónde vive la gente ${di.de(e)}, ${year}`; drawMap(); draw();
}
function drawMap() {
  if (!shapes) return; const country = view === 'pais', at2 = new Map(d.claves.map((c, j) => [c, j])); map.chosen = d.claves[i]; map.show(shapes, country ? '' : st(), { get: id => { const j = at2.get(id); return j === undefined ? undefined : at('grado', j) ?? undefined; } });
  const list = country ? d.claves.map((_, j) => j) : mine(st()); $('h-map').textContent = `${country ? 'México' : estado()}, ${year}`; $('mapsay').textContent = di.mapa(country ? 'México' : estado(), year, partes(list), list.filter(j => at('im', j) === null).length);
}
const nine = names => ({ filas: Object.entries(di.NUEVE).map(([key, [nombre, corto]]) => ({ nombre, corto, valores: d.indicadores[key].map(v => v[i]), pais: d.pais[key][k()] })), anios: d.anios, anio: year, names });
const people = names => ({ partes: partes(mine(st())), pais: partes(d.claves.map((_, j) => j)), names });
function draw() {
  if (!d) return; const n = nine(), q = people();
  chart('nine', indicadores, n, w => w < 520 ? 560 : 400, `Gráfica de los nueve indicadores de ${d.nombres[i]} en ${year}: ${n.filas.map(f => `${f.nombre}, ${f.valores[k()] ?? 'sin dato'}%, en el país ${f.pais}%`).join('; ')}.`);
  chart('people', grados, q, w => w < 460 ? 220 : 230, `Gráfica de la gente ${di.de(estado())} según el grado de su municipio: ${q.partes.map((v, g) => `${GRADOS[g]} ${Math.round(v)}%`).join(', ')}.`);
}
function choose(j, keep = true) { i = j; $('county').value = `${d.nombres[i]}, ${estado()}`; tip($('maptip'), ''); if (keep) history.replaceState(null, '', '#' + d.claves[i]); show(); }
const find = e => { const s = map.find(e), j = s ? d.claves.indexOf(s.id) : -1; return { s, j }; };
$('map').onpointermove = e => { const { s, j } = find(e); $('map').style.cursor = j >= 0 ? 'pointer' : ''; if (!s) return tip($('maptip'), ''); const b = $('map').getBoundingClientRect(); tip($('maptip'), j < 0 ? 'Municipio creado después de 2020' : di.nota(d.nombres[j], estado(j), at('grado', j), at('lugar', j), de(), year), e.clientX - b.left, e.clientY - b.top); };
$('map').onpointerleave = leave($('maptip')); $('map').onclick = e => { const { j } = find(e); if (j >= 0) choose(j); };
for (const b of $('view').children) b.onclick = () => { view = b.value; for (const c of $('view').children) c.setAttribute('aria-pressed', c === b); drawMap(); };
for (const b of $('years').children) b.onclick = () => { year = +b.value; show(); };
busy('saveyears', () => picture(indicadores, nine([d.nombres[i], 'País']), { title: `${d.nombres[i]}, ${estado()}, indicador por indicador`, about: `Los nueve indicadores del índice de marginación de CONAPO, en porcentaje. Grado de ${year}: ${(GRADOS[at('grado')] ?? 'sin dato').toLowerCase()}.`, source: di.FUENTE }, `marginacion ${d.nombres[i]} ${estado()}`));
busy('savesecond', () => picture(grados, people([estado(), 'el país']), { title: `La gente ${di.de(estado())} según la marginación de su municipio`, about: `Porcentaje de la población que vivía en municipios de cada grado en ${year}.`, source: di.FUENTE }, `marginacion ${estado()}`));
busy('savenumbers', () => handOver(fileName(`marginacion ${d.nombres[i]} ${estado()}`, '.csv'), toCsv([['clave', 'municipio', 'estado', 'anio', 'poblacion', 'im', 'im_normalizado', 'im_grado', 'im_lugar', ...Object.values(di.NUEVE).map(v => v[1])], ...d.anios.flatMap((a, y) => d.im[y][i] === null ? [] : [[d.claves[i], d.nombres[i], estado(), a, d.pob[y][i], d.im[y][i], (d.im[y][i] / d.tope[y]).toFixed(4), GRADOS[d.grado[y][i]], d.lugar[y][i], ...Object.keys(di.NUEVE).map(n => d.indicadores[n][y][i])].map(String)])])));

// ---- la lista ----
const rule = () => $('rule').value;
const list = new ListTool({
  when: 'year', options: ['rule'], codes: mexican, join, file: 'lista-con-marginacion.csv', example: 'folio,clave_municipio,anio_dx\n1,19039,2019\n2,07078,2012\n3,20067,2016\n4,14039,2021\n5,12028,2010\n6,02006,2014',
  need: 'Cada fila necesita la clave del lugar: 5 dígitos para un municipio, 9 para una localidad o 13 caracteres para una AGEB.', columns: () => COLUMNS,
  run: ({ rows, way, say }) => addIndex({ rows, way, rule: rule(), towns: d, book, store, tell: say }),
  head: () => ['Clave', 'Año', 'Índice', 'De 0 a 1', 'Grado', 'Quintil', 'Año del índice'], preview: r => [r.code, r.year, ...r.cells.slice(0, -1)],
  summary: good => { const n = good.filter(r => r.grado >= 3).length; return `${n ? n.toLocaleString('es-MX') : 'Ninguna'} ${n === 1 ? 'está' : 'están'} en un lugar con grado alto o muy alto.`.replace('Ninguna están', 'Ninguna está'); },
  remark: good => good.length && good[0].level !== 'mun' ? 'Para las localidades y las AGEB solo hay datos de 2020.' : '', methods: ({ way }) => di.metodos({ way, rule: rule() }),
});
$('one').replaceChildren(...Array.from({ length: 27 }, (_, n) => Object.assign(document.createElement('option'), { value: 2026 - n, textContent: 2026 - n })));

async function start() {
  if (tooOld()) { $('answer').textContent = W.old; return; }
  [d, book] = await Promise.all([store.json('municipios.gz'), store.json('index.json')]); const where = new Map(d.claves.map((c, j) => [c, j])), last = d.anios.length - 1;
  new Finder($('county'), $('options'), { items: d.claves.map((c, j) => ({ name: d.nombres[j], more: di.estado(d.estados[c.slice(0, 2)]), weight: d.pob[last][j] })), choose, now: () => `${d.nombres[i]}, ${estado()}`, code: async q => { const j = where.get(q.padStart(5, '0')); return j === undefined ? [] : [[j, `Clave ${d.claves[j]}`]]; } });
  map = new TractMap($('map'), g => g === undefined ? NADA : MAPA[g]); i = where.get(location.hash.slice(1)) ?? where.get('20067'); choose(i, false); $('heat').classList.add('ready');
  addEventListener('hashchange', () => { const j = where.get(location.hash.slice(1)); if (j !== undefined) choose(j, false); }); new ResizeObserver(() => requestAnimationFrame(() => { map.draw(); draw(); })).observe($('heat')); document.fonts?.ready.then(() => { forget(); draw(); });
  shapes = unpackOutlines(await store.json('mapa.gz')); drawMap();
}
takeAlong(store, './diccionario.js', import.meta.url);
start().catch(e => { console.error(e); $('answer').textContent = W.notLoaded; });
