// La mortalidad por cáncer de un municipio: sus números, su estado en un mapa, cada tipo de cáncer y los periodos
import { TractMap, unpackOutlines } from '../deprivation-index/map.js';
import { takeAlong } from '../places/files.js';
import { Store } from '../places/store.js';
import { $, busy, chart, copyText, fileName, Finder, forget, handOver, leave, option, picture, tip, toCsv, tooOld } from '../places/ui.js';
import { W } from '../places/words.js';
import { archivo, calidad, calidadDe, clases, deEstado, deMunicipio, juntoCon, perfil as leerPerfil } from './datos.js';
import { COLORES, perfil, tiempo } from './figura.js';
import * as di from './palabras.js';

const MAPA = ['#19c8ad', '#3e9d91', '#5d6b84', '#cb8c44', '#ffa63a'], NADA = '#2b3445', DIEZ = 5;   // the place of the last ten years among the periods
const store = new Store(new URL('data/', import.meta.url)), marco = new Store(new URL('../indice-de-marginacion/data/', import.meta.url));
let d, book, q, capa, cual = '', shapes, map, perfiles = null, i = 0, grupo = 'todos', sexo = 'a', k = DIEZ, view = 'estado', turno = 0;
const st = (j = i) => d.claves[j].slice(0, 2), estado = (j = i) => di.estado(d.estados[st(j)]), G = () => book.grupos.find(g => g.clave === grupo), span = () => book.periodos[k], listo = () => capa && cual === archivo(grupo, sexo);
const kept = new Map(), todas = () => { const key = `${cual} ${k}`; if (!kept.has(key)) { if (kept.size > 12) kept.clear(); kept.set(key, clases(capa, k)); } return kept.get(key); };
const juntos = (j = i, p = k) => juntoCon(d, j, p).map(n => d.nombres[n]);

function show() {
  if (!listo()) return; const m = deMunicipio(capa, i, k), e = estado(), junto = juntos(), g = G();
  $('answer').innerHTML = di.respuesta({ nombre: d.nombres[i], e, span: span(), grupo: g, sexo, m, junto });
  $('records').textContent = di.registros({ m, minimo: book.minimo, pais: deEstado(capa, '00', k), deEstado: deEstado(capa, st(), k), e, junto });
  $('quality').textContent = di.calidad({ ...calidad(q, i, k), pais: calidadDe(q, '00', k), grupo: g });
  const cell = (text, on) => Object.assign(document.createElement('td'), { className: on ? 'on' : '', textContent: text });
  $('numbers').replaceChildren(...book.periodos.map((s, p) => { const n = deMunicipio(capa, i, p), r = document.createElement('tr'), on = p === k; r.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: di.periodo(s), className: on ? 'on' : '' }), cell(di.num(n.d), on), cell(n.razon === null ? '' : di.num(n.razon, 2), on), cell(n.tasa === null ? '' : di.num(n.tasa, 1), on)); return r; }));
  for (const b of $('periods').children) b.setAttribute('aria-pressed', +b.value === k);
  $('h-profile').textContent = `${d.nombres[i]}, cada tipo de cáncer`; $('h-time').textContent = `${d.nombres[i]}, de ${book.primero} a ${book.ultimo}`; drawMap(); draw();
}
function drawMap() {
  if (!shapes || !listo()) return; const country = view === 'pais', all = todas(), at = new Map(d.claves.map((c, j) => [c, j])), lugar = country ? 'México' : estado(); map.chosen = d.claves[i];
  map.show(shapes, country ? '' : st(), { get: id => { const j = at.get(id); return j === undefined ? undefined : all[j] ?? undefined; } });
  const cuentas = [0, 0, 0, 0, 0]; let vagas = 0; d.claves.forEach((c, j) => { if ((country || c.startsWith(st())) && all[j] !== null) { cuentas[all[j]]++; if (calidad(q, j, k).r >= di.MUCHAS) vagas++; } });
  $('h-map').textContent = `${lugar}, ${di.periodo(span())}`; $('mapsay').textContent = di.mapa({ lugar, span: span(), grupo: G(), sexo, cuentas, vagas });
}
// The profile is of the last ten years, whatever period is chosen
const profile = () => { const pack = perfiles?.st === st() ? perfiles.pack : null; return pack ? leerPerfil(pack, book, d.claves[i], sexo).map(f => ({ ...f, nombre: book.grupos.find(g => g.clave === f.grupo).nombre, corto: di.CORTO[f.grupo], on: f.grupo === grupo })) : []; };
const times = () => ({ puntos: [0, 1, 2, 3, 4].map(p => { const m = deMunicipio(capa, i, p), [a, b] = book.periodos[p]; return { texto: `${a} a ${b}`, corto: `${a}-${String(b).slice(2)}`, tasa: m.tasa, li: m.tli, ls: m.tls }; }), estado: [0, 1, 2, 3, 4].map(p => deEstado(capa, st(), p).tasa), pais: [0, 1, 2, 3, 4].map(p => deEstado(capa, '00', p).tasa), nombres: [d.nombres[i], estado(), 'México'] });
let made = null;
function draw() {
  if (!listo()) return; const filas = profile(), t = times(), que = di.causa(G(), sexo);
  if (filas.length) made = chart('profile', perfil, { filas }, w => filas.length * (w < 520 ? 46 : 31) + 56, `Gráfica de la razón entre las defunciones registradas y las esperadas en ${d.nombres[i]} de ${di.periodo(book.periodos[DIEZ])}, por tipo de cáncer: ${filas.map(f => `${di.CORTO[f.grupo]} ${f.razon === null ? 'sin dato' : di.num(f.razon, 2)}`).join(', ')}.`);
  chart('time', tiempo, t, w => w < 460 ? 300 : 320, `Gráfica de la tasa ajustada por edad de ${que} por 100,000 habitantes en cada periodo. ${d.nombres[i]}: ${t.puntos.map(p => `${p.texto} ${p.tasa === null ? 'sin tasa' : di.num(p.tasa, 1)}`).join(', ')}. ${estado()}: ${t.estado.map(v => v === null ? 'sin tasa' : di.num(v, 1)).join(', ')}. México: ${t.pais.map(v => v === null ? 'sin tasa' : di.num(v, 1)).join(', ')}.`);
  $('timesay').hidden = t.puntos.some(p => p.tasa !== null);
}
async function load() {
  const name = archivo(grupo, sexo), mine = ++turno; $('heat').classList.add('waiting');
  try { const pack = await store.pack(name); if (mine !== turno) return; capa = pack; cual = name; show(); } finally { if (mine === turno) $('heat').classList.remove('waiting'); }
}
async function loadProfile() { const s = st(); if (perfiles?.st === s) return; const pack = await store.pack(`perfil/${s}.gz`); if (st() !== s) return; perfiles = { st: s, pack }; draw(); }
function choose(j, keep = true) { i = j; $('county').value = `${d.nombres[i]}, ${estado()}`; tip($('maptip'), ''); if (keep) history.replaceState(null, '', '#' + d.claves[i]); show(); loadProfile().catch(console.error); }
function pick(clave) {
  const g = book.grupos.find(x => x.clave === clave), era = G().sexo; grupo = clave; sexo = g.sexo ?? (era ? 'a' : sexo);   // after a type that only one sex has, both sexes again
  $('group').value = grupo; $('sex').value = sexo; $('sex').disabled = !!g.sexo; load().catch(fail);
}
const fail = e => { console.error(e); $('answer').textContent = W.notLoaded; };
const find = e => { const s = map.find(e), j = s ? d.claves.indexOf(s.id) : -1; return { s, j }; };
$('map').onpointermove = e => { if (!listo()) return; const { s, j } = find(e); $('map').style.cursor = j >= 0 ? 'pointer' : ''; if (!s || j < 0) return tip($('maptip'), ''); const b = $('map').getBoundingClientRect(); tip($('maptip'), di.nota(d.nombres[j], estado(j), deMunicipio(capa, j, k), todas()[j]), e.clientX - b.left, e.clientY - b.top); };
$('map').onpointerleave = leave($('maptip')); $('map').onclick = e => { const { j } = find(e); if (j >= 0) choose(j); };
for (const b of $('view').children) b.onclick = () => { view = b.value; for (const c of $('view').children) c.setAttribute('aria-pressed', c === b); drawMap(); };
$('group').onchange = () => pick($('group').value); $('sex').onchange = () => { sexo = $('sex').value; load().catch(fail); };
// A click on a row of the first chart chooses that type of cancer
$('profile').onclick = e => { if (!made) return; const rows = profile(), n = made.row(e.clientY - $('profile').getBoundingClientRect().top - 2), f = rows[n]; if (f && f.grupo !== grupo) pick(f.grupo); };
const quien = () => `${d.nombres[i]}, ${estado()}`;
busy('saveprofile', () => picture(perfil, { filas: profile() }, { title: `${quien()}, cada tipo de cáncer frente al país`, about: `Razón entre las defunciones registradas y las esperadas con las tasas del país por edad y sexo, de ${di.periodo(book.periodos[DIEZ])}. La línea es el intervalo de confianza de 95%.`, marks: [[COLORES[1], 'Menos que las esperadas'], [COLORES[2], 'Sin diferencia clara'], [COLORES[3], 'Más que las esperadas']], source: di.FUENTE }, `mortalidad cancer ${d.nombres[i]} ${estado()} tipos`, { width: 1280, height: 900 }));
busy('savetime', () => picture(tiempo, times(), { title: `${quien()}, ${di.causa(G(), sexo)}`, about: `Tasa ajustada por edad por 100,000 habitantes al año, con la población estándar mundial de la OMS. Las barras son el intervalo de confianza de 95%.`, source: di.FUENTE }, `mortalidad ${grupo} ${d.nombres[i]} ${estado()}`));
busy('savenumbers', () => {
  const head = ['clave', 'municipio', 'estado', 'grupo', 'sexo', 'periodo', 'defunciones', 'esperadas', 'razon', 'razon_li', 'razon_ls', 'tasa', 'tasa_li', 'tasa_ls', 'junto_con'], sexos = { a: 'ambos', m: 'mujeres', h: 'hombres' }, f = (v, n) => v === null ? '' : v.toFixed(n);
  const row = (g, s, p, m) => [d.claves[i], d.nombres[i], estado(), g, sexos[s], book.periodos[p].join('-'), m.d, f(m.e, 2), f(m.razon, 3), f(m.rli, 3), f(m.rls, 3), f(m.tasa, 1), f(m.tli, 1), f(m.tls, 1), juntoCon(d, i, p).map(n => d.claves[n]).join(' ')].map(String);
  return handOver(fileName(`mortalidad cancer ${d.nombres[i]} ${estado()}`, '.csv'), toCsv([head, ...book.periodos.map((_, p) => row(grupo, sexo, p, deMunicipio(capa, i, p))), ...profile().filter(x => x.grupo !== grupo || x.sexo !== sexo).map(x => row(x.grupo, x.sexo, DIEZ, x))]));
});
$('copy').onclick = () => copyText($('copy'), $('methods'));

async function start() {
  if (tooOld()) { $('answer').textContent = W.old; return; }
  [d, book, q] = await Promise.all([store.json('municipios.gz'), store.json('index.json'), store.pack('calidad.gz')]); const where = new Map(d.claves.map((c, j) => [c, j]));
  $('group').replaceChildren(...book.grupos.map(g => option(g.clave, g.nombre))); $('methods').textContent = di.metodos(book);
  $('periods').replaceChildren(...book.periodos.map((s, p) => { const b = Object.assign(document.createElement('button'), { type: 'button', value: p, textContent: di.periodo(s) }); b.setAttribute('aria-pressed', p === k); b.onclick = () => { k = p; show(); }; return b; }));
  new Finder($('county'), $('options'), { items: d.claves.map((c, j) => ({ name: d.nombres[j], more: di.estado(d.estados[c.slice(0, 2)]), weight: d.pob[j] })), choose, now: () => `${d.nombres[i]}, ${estado()}`, code: async text => { const j = where.get(text.padStart(5, '0')); return j === undefined ? [] : [[j, `Clave ${d.claves[j]}`]]; } });
  map = new TractMap($('map'), c => c === undefined ? NADA : MAPA[c]); i = where.get(location.hash.slice(1)) ?? where.get('20067');
  capa = await store.pack(archivo(grupo, sexo)); cual = archivo(grupo, sexo); choose(i, false); $('heat').classList.add('ready');
  addEventListener('hashchange', () => { const j = where.get(location.hash.slice(1)); if (j !== undefined) choose(j, false); }); new ResizeObserver(() => { map.draw(); draw(); }).observe($('heat')); document.fonts?.ready.then(() => { forget(); draw(); });
  shapes = unpackOutlines(await marco.json('mapa.gz')); drawMap();
}
takeAlong(store, './diccionario.js', import.meta.url);
start().catch(fail);
