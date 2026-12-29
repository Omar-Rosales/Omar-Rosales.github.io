// Se corre con: node --test mortalidad-por-cancer/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { unpackOutlines } from '../../deprivation-index/map.js';
import { onPage } from '../../heat-waves/figure.js';
import { table } from '../../heat-waves/list.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { countLimits } from '../../sir-calculator/sir.js';
import { archivo, calidad, calidadDe, clase, clases, deEstado, deMunicipio, esperadas, juntoCon, perfil, sexosDe } from '../datos.js';
import { perfil as dibujaPerfil, tiempo } from '../figura.js';
import * as di from '../palabras.js';

const store = storeOf('mortalidad-por-cancer/data/'), d = await store.json('municipios.gz'), book = await store.json('index.json'), q = await store.pack('calidad.gz'), at = c => d.claves.indexOf(c);
const read = async name => readFile(new URL(name, import.meta.url), 'utf8'), DIEZ = 5, near = (a, b, most) => Math.abs(a - b) <= most;
// One municipality of every group that is counted together, so that nobody counts twice
const solas = k => { const skip = new Set(d.juntos[k].flatMap(g => g.slice(1))); return d.claves.map((_, i) => i).filter(i => !skip.has(i)); };

test('da lo mismo que la versión de Python', async () => {
  const { columnas, combinaciones, casos } = JSON.parse(await read('casos.json')); assert.equal(combinaciones, book.pares.length * book.periodos.length); assert.ok(casos.length > 1500); let rates = 0, together = 0;
  for (const row of casos) {
    const c = Object.fromEntries(columnas.map((n, i) => [n, row[i]])), capa = await store.pack(archivo(c.grupo, c.sexo)), town = c.clave.length === 5, m = town ? deMunicipio(capa, at(c.clave), c.periodo) : deEstado(capa, c.clave, c.periodo), que = `${c.clave} ${c.grupo} ${c.sexo} ${c.periodo}`;
    assert.equal(m.d, c.defunciones, que); assert.ok(near(m.e, c.esperadas, town ? 2.5e-7 * c.esperadas : 5.1e-7), que);
    // The limits of the ratio are those of the count, divided by the expected deaths
    if (c.esperadas > 0) for (const [mine, theirs] of [[m.razon, c.razon], [m.rli, c.razon_li], [m.rls, c.razon_ls]]) assert.ok(near(mine, theirs, 3e-7 * theirs + 1e-9), `${que} ${mine} ${theirs}`);
    assert.equal(m.tasa === null, c.tasa === null, que); if (c.tasa !== null) { rates++; for (const [mine, theirs] of [[m.tasa, c.tasa], [m.tli, c.tasa_li], [m.tls, c.tasa_ls]]) assert.ok(near(mine, theirs, .0501), que); }
    if (town) { assert.equal(juntoCon(d, at(c.clave), c.periodo).map(j => d.claves[j]).join(' '), c.junto_con, que); if (c.junto_con) together++; }
  }
  assert.ok(rates > 500 && together > 100);
});

test('los archivos tienen lo que dicen', async () => {
  assert.deepEqual([book.primero, book.ultimo, book.minimo, book.municipios], [2000, 2024, 20, d.claves.length]); assert.deepEqual(book.periodos, [[2000, 2004], [2005, 2009], [2010, 2014], [2015, 2019], [2020, 2024], [2015, 2024]]);
  assert.equal(book.grupos.length, 17); assert.equal(book.pares.length, 41); assert.deepEqual(book.pares, book.grupos.flatMap(g => sexosDe(g).map(s => `${g.clave}-${s}`))); assert.equal(Object.keys(d.estados).length, 32);
  // El mapa del buscador del índice de marginación tiene los mismos municipios
  const shapes = unpackOutlines(await storeOf('indice-de-marginacion/data/').json('mapa.gz')).shapes.map(s => s.id); assert.deepEqual([...shapes].sort(), d.claves);
  for (const par of book.pares) for (const [k] of book.periodos.entries()) {
    const capa = await store.pack(`capas/${par}.gz`), L = capa.layers, pais = capa.estados, una = solas(k), sum = list => list.reduce((a, b) => a + b, 0), states = Array.from({ length: 32 }, (_, n) => n + 1); assert.deepEqual(capa.ids, d.claves);
    // Las defunciones esperadas de todos los municipios, y las de todos los estados, suman las defunciones del país
    const e = sum(una.map(i => esperadas(L, i, k))), all = pais.d[0][k]; assert.ok(near(e, all, 1e-6 * all + 1e-6), `${par} ${k} ${e} ${all}`); assert.ok(near(sum(states.map(n => pais.e[n][k])), all, 1e-4), `${par} ${k}`); assert.ok(near(pais.e[0][k], all, 1e-6));
    // Las defunciones sin municipio cuentan para el estado, y las que no tienen estado para el país
    const seen = sum(una.map(i => L.d.at(i, k))), inStates = sum(states.map(n => pais.d[n][k])); assert.ok(seen <= inStates && inStates <= all && all - seen <= Math.max(5, .02 * all), `${par} ${k} ${seen} ${inStates} ${all}`);
    // Los municipios que se cuentan juntos tienen los mismos números, y la tasa solo aparece con 20 defunciones o más
    for (const g of d.juntos[k]) for (const j of g) for (const key of ['d', 'e', 'ef', 'ex', 't', 'li', 'ls']) assert.equal(L[key].at(j, k), L[key].at(g[0], k));
    for (const i of una) { const n = L.d.at(i, k), t = L.t.at(i, k); if (t !== null) assert.ok(n >= book.minimo && L.li.at(i, k) <= t && t <= L.ls.at(i, k)); else assert.ok(n < book.minimo, `${par} ${k} ${d.claves[i]}`); }
    for (const n of [0, ...states]) assert.equal(pais.t[n][k] === null, pais.d[n][k] < book.minimo, `${par} ${k} ${n}`);
  }
});

test('las revisiones que la página cita salieron bien', () => {
  const r = book.revision; assert.deepEqual(r.inegi.map(y => y.anio), [2022, 2023, 2024, 2025]); for (const y of r.inegi) { assert.equal(y.defunciones, y.publicadas); if (y.cancer_publicado !== null) assert.equal(y.cancer, y.cancer_publicado); }
  assert.equal(r.oms.distintas, 0); assert.ok(r.oms.celdas >= 270 && r.oms.de === 2015); assert.equal(r.tasas.probadas, 400); assert.ok(r.tasas.mayor_diferencia < 1e-9 && r.tasas.mayor_diferencia_razones < 1e-9);
  assert.equal(book.cuentas.sin_tasa_por_edad, 0); assert.ok(book.cuentas.todas > 1.8e6);
  // El censo, que es del INEGI, frente a la población de CONAPO: casi todos los municipios a menos de 5%, y CONAPO un poco arriba
  for (const y of ['2010', '2020']) { const c = r.censo.anios[y]; assert.ok(c.dentro_de_5 > 99 && c.conapo > c.censo && c.conapo < 1.03 * c.censo && c.municipios > 2450, y); }
  // De los municipios de origen que nombran los documentos, solo aquel con el que se cuenta el municipio nuevo perdió gente
  const origen = r.censo.origen; assert.ok(new Set(origen.map(o => o.nuevo)).size >= 19); for (const o of origen) { assert.equal(d.nuevos[o.nuevo][o.unido ? 'padres' : 'otros'].includes(o.de), true, o.nuevo); if (!o.unido) assert.ok(o.perdio < 3, `${o.nuevo} ${o.de}`); else assert.ok(o.perdio > 1, `${o.nuevo} ${o.de}`); }
});

test('las clases del mapa siguen al intervalo', async () => {
  for (const [obs, e] of [[0, .4], [0, 5], [3, 1], [10, 10], [12, 20], [30, 20], [100, 60], [100, 85], [50, 80], [80, 90], [2609, 2184.2], [129, 418]]) {
    const [low, high] = countLimits(obs, .95, 'exact').map(v => v / e), c = clase(obs, e); assert.equal(c > 2, low > 1, `${obs} ${e}`); assert.equal(c < 2, high < 1, `${obs} ${e}`); if (c === 0) assert.ok(obs / e < .75); if (c === 4) assert.ok(obs / e > 1.25);
  }
  assert.equal(clase(5, 0), null); const capa = await store.pack(archivo('todos', 'a')), all = clases(capa, DIEZ); assert.equal(all.length, d.claves.length); assert.ok(all.every(c => c !== null));
  // La ciudad de Oaxaca tiene los 17 tipos para los dos sexos juntos, 16 para mujeres y 13 para hombres
  const pp = await store.pack('perfil/20.gz'); assert.deepEqual(['a', 'm', 'h'].map(s => perfil(pp, book, '20067', s).length), [17, 16, 13]);
  const mine = perfil(pp, book, '20067', 'a').find(f => f.grupo === 'todos'), same = deMunicipio(capa, at('20067'), DIEZ); assert.equal(mine.d, same.d); assert.equal(mine.e, same.e);
});

test('la calidad de los registros acompaña a la razón', async () => {
  const capa = await store.pack(archivo('todos', 'a')), sum = { poca: [0, 0], mucha: [0, 0] };
  for (const i of solas(DIEZ)) { const { r, c } = calidad(q, i, DIEZ), m = deMunicipio(capa, i, DIEZ); assert.ok(r >= 0 && r <= 100 && (c === null || c >= 0 && c <= 100)); const s = r >= di.MUCHAS ? sum.mucha : r < 2 ? sum.poca : null; if (s) { s[0] += m.d; s[1] += m.e; } }
  // Donde muchas causas están mal definidas se registran menos defunciones por cáncer que las esperadas
  assert.ok(sum.mucha[0] / sum.mucha[1] < .85 && sum.poca[0] / sum.poca[1] > .95); const pais = calidadDe(q, '00', DIEZ); assert.ok(pais.r > 0 && pais.r < 5 && pais.c > 0 && pais.c < 15);
});

test('lo dice con palabras claras', () => {
  const g = { clave: 'todos', frase: 'cáncer', sexo: null }, mama = { clave: 'mama', frase: 'cáncer de mama', sexo: 'm' }, m = { d: 2609, e: 2184.2, razon: 1.1945, rli: 1.149, rls: 1.241, tasa: 84.6, tli: 81.4, tls: 87.9 }, top = { tasa: 65.4 }, pais = { tasa: 71.5 };
  assert.equal(di.respuesta({ nombre: 'Oaxaca de Juárez', e: 'Oaxaca', span: [2015, 2024], grupo: g, sexo: 'a', m }), 'De 2015 a 2024 se registraron <b>2,609 defunciones</b> por cáncer entre los residentes de Oaxaca de Juárez, Oaxaca.');
  assert.equal(di.respuesta({ nombre: 'Ensenada', e: 'Baja California', span: [2020, 2024], grupo: mama, sexo: 'm', m: { ...m, d: 1 }, junto: ['San Quintín'] }), 'De 2020 a 2024 se registró <b>1 defunción</b> por cáncer de mama en mujeres entre los residentes de Ensenada y San Quintín, Baja California.');
  assert.match(di.respuesta({ nombre: 'X', e: 'Oaxaca', span: [2020, 2024], grupo: g, sexo: 'h', m: { ...m, d: 0 } }), /no se registró <b>ninguna defunción<\/b> por cáncer en hombres/);
  assert.equal(di.registros({ m, minimo: 20, pais, deEstado: top, e: 'Oaxaca' }), 'Con las tasas del país por edad y sexo se esperaban 2,184. Hubo 19% más que las esperadas, y la razón es de 1.19, con un intervalo de confianza de 95% de 1.15 a 1.24. La tasa ajustada por edad fue de 84.6 por 100,000 habitantes al año, con un intervalo de 81.4 a 87.9. La de Oaxaca fue de 65.4 y la del país de 71.5.');
  assert.match(di.registros({ m: { d: 18, e: 29.7, razon: .606, rli: .36, rls: .96, tasa: null }, minimo: 20, pais, deEstado: top, e: 'Ciudad de México', junto: ['A', 'B'] }), /Hubo 39% menos que las esperadas, y la razón es de 0\.61.*Con menos de 20 defunciones no se da la tasa.*La de la Ciudad de México fue.*los 3 municipios juntos/);
  assert.match(di.registros({ m: { d: 11, e: 9.9, razon: 1.11, rli: .55, rls: 1.99, tasa: null }, minimo: 20, pais, deEstado: top, e: 'Estado de México' }), /pero la razón de 1\.11 tiene un intervalo de confianza de 95% de 0\.55 a 1\.99, que incluye el 1.*La del Estado de México fue/);
  assert.match(di.registros({ m: { d: 2, e: 1.9, razon: 1.05, rli: .13, rls: 3.8, tasa: null }, minimo: 20, pais, deEstado: { tasa: null }, e: 'Colima' }), /porque sería muy imprecisa\. La del país fue de 71\.5\.$/); assert.match(di.registros({ m: { d: 2, e: 1.9, razon: 1.05, rli: .13, rls: 3.8, tasa: null }, minimo: 20, pais: { tasa: null }, deEstado: { tasa: null }, e: 'Colima' }), /porque sería muy imprecisa\.$/);
  assert.deepEqual([[0, 0], [10, 1.002], [10, 2.31], [10, 1.4], [10, .7]].map(([n, r]) => di.frente(n, r)), ['ninguna', 'tantas como las esperadas', '2.3 veces las esperadas', '40% más que las esperadas', '30% menos que las esperadas']);
  assert.equal(di.calidad({ r: 14.3, c: 8.5, pais: { r: 1.3, c: 4.7 }, grupo: g }), 'En ese periodo, 14.3% de todas sus defunciones tuvieron una causa mal definida, frente a 1.3% en el país. Con tantas causas mal definidas es probable que falten defunciones por cáncer, y una razón baja puede deberse a eso.');
  assert.match(di.calidad({ r: .5, c: 5.9, pais: { r: 1.2, c: 4.7 }, grupo: mama }), /^En ese periodo, 0\.5% .* De sus defunciones por cáncer, 5\.9% no dicen en qué órgano empezó, frente a 4\.7% en el país\.$/);
  assert.equal(di.mapa({ lugar: 'Oaxaca', span: [2015, 2024], grupo: g, sexo: 'a', cuentas: [100, 49, 409, 10, 2], vagas: 79 }), 'De 2015 a 2024, 12 de los 570 municipios de Oaxaca tuvieron más defunciones por cáncer que las esperadas y 149 tuvieron menos. En los otros 409 la diferencia puede deberse al azar. En 79 de los 570, 10% o más de todas las defunciones tienen una causa mal definida, y ahí pueden faltar defunciones por cáncer.');
  assert.match(di.mapa({ lugar: 'Ciudad de México', span: [2000, 2004], grupo: mama, sexo: 'm', cuentas: [0, 0, 9, 7, 0] }), /^De 2000 a 2004, 7 de los 16 municipios de la Ciudad de México tuvieron más defunciones por cáncer de mama en mujeres que las esperadas y ninguno tuvo menos\. En los otros 9 la diferencia puede deberse al azar\.$/);
  // Nothing that the page says has a colon, a semicolon or a dash that joins two sentences
  const all = [di.metodos(book), di.FUENTE.replace(/^Fuente: /, '').replace('Cálculos y gráfica: ', ''), di.nota('A', 'B', m, 3), ...di.CLASES, ...Object.values(di.CORTO)]; for (const t of all) assert.doesNotMatch(t, /[;:—–]|undefined|NaN/, t);
  assert.deepEqual(Object.keys(di.CORTO), book.grupos.map(x => x.clave)); assert.equal(di.causa(book.grupos.find(x => x.clave === 'prostata'), 'h'), 'cáncer de próstata');
});

test('las gráficas se dibujan en pantallas anchas y angostas', async () => {
  const measure = (t, s) => String(t).length * s * .55, pp = await store.pack('perfil/07.gz'), capa = await store.pack(archivo('cervix', 'm'));
  for (const width of [320, 644, 1184]) for (const clave of ['07023', '07052', '07101']) {
    const filas = perfil(pp, book, clave, 'a').map(f => ({ ...f, nombre: book.grupos.find(x => x.clave === f.grupo).nombre, corto: di.CORTO[f.grupo], on: f.grupo === 'cervix' })), one = onPage(dibujaPerfil, { filas }, { width, height: filas.length * 31 + 56, size: 14 }, measure);
    assert.doesNotMatch(one.svg, /NaN|undefined|Infinity/); assert.equal(one.row(2 + 21 + 31 * 3.5), 3);
    const i = at(clave), puntos = [0, 1, 2, 3, 4].map(p => { const m = deMunicipio(capa, i, p); return { texto: di.periodo(book.periodos[p]), corto: 'x', tasa: m.tasa, li: m.tli, ls: m.tls }; }), rate = c => [0, 1, 2, 3, 4].map(p => deEstado(capa, c, p).tasa);
    assert.doesNotMatch(onPage(tiempo, { puntos, estado: rate('07'), pais: rate('00'), nombres: [d.nombres[i], 'Chiapas', 'México'] }, { width, height: 320, size: 14 }, measure).svg, /NaN|undefined|Infinity/);
  }
});

test('los municipios nuevos se cuentan con el municipio que dicen los registros', async () => {
  const csv = async name => { const [head, ...rows] = table(await read(`../model/${name}`)); return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]]))); }, units = await csv('unidades.csv'), ev = await csv('evidencia.csv');
  assert.equal(units.length, 43); assert.deepEqual(Object.keys(d.nuevos).sort(), units.map(u => u.clave).sort());
  for (const u of units) {
    const n = d.nuevos[u.clave]; assert.deepEqual([String(n.aparece), n.propio === null ? '' : String(n.propio), n.padres.join(' '), n.otros.join(' ')], [u.aparece, u.propio, u.padres, u.otros]); assert.equal(u.padres.split(' ').length, 1); if (u.propio) assert.equal(+u.propio, +u.aparece + 2);
    // Among the municipalities that a document names, the one that it is joined with gave the most deaths, and no other gave 2% of its own
    const rows = ev.filter(r => r.nuevo === u.clave && r.documentado === '1'), joined = rows.find(r => r.unido === '1'); if (!rows.length) continue; assert.ok(joined, u.clave);
    for (const r of rows) if (r !== joined) { assert.ok(+r.salieron <= +joined.salieron || +r.pct < 2, `${u.clave} ${r.de}`); assert.ok(+r.pct < 2, `${u.clave} ${r.de}`); }
  }
  // A new municipality is on its own only in the periods that begin when the records have used its code for two years
  for (const [k, [a]] of book.periodos.entries()) for (const u of units) { const alone = juntoCon(d, at(u.clave), k).length === 0; assert.equal(alone, u.propio !== '' && +u.propio <= a, `${u.clave} ${a}`); }
});

// The job that builds the data skips this one: the page is brought up to date by hand when the numbers change, and the site's own
// tests, which run before anything goes online, hold the two together.
test('la página cita los números de los archivos', { skip: !!process.env.SOLO_DATOS }, async () => {
  const page = await read('../index.qmd'), r = book.revision, num = v => v.toLocaleString('es-MX'), last = r.inegi.find(y => y.anio === book.ultimo);
  assert.ok(page.includes(`que en ${book.ultimo} fueron ${num(last.defunciones)} y ${num(last.cancer)}`)); assert.ok(page.includes(`en las ${r.oms.celdas} combinaciones de año, tipo de cáncer y sexo, que suman ${num(r.oms.defunciones)} defunciones`)); assert.ok(page.includes(`De ${r.oms.de} a ${r.oms.a}, sus números`));
  assert.ok(page.includes(`en las ${book.pares.length * book.periodos.length} combinaciones de tipo de cáncer, sexo y periodo`)); assert.ok(page.includes(`${r.tasas.probadas} tasas elegidas al azar`));
  const fall = r.siguiente.estados, name = d.estados[fall[0].estado]; assert.equal(r.siguiente.anio, book.ultimo + 1); assert.ok(page.includes(`bajan ${Math.abs(fall[0].cambio)}% en ${name} frente a ${book.ultimo}, y más de 12% en otros ${['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete'][fall.length - 1]} estados`));
  assert.ok(page.includes(`Cerca de ${Math.round(r.tarde)}% de las defunciones por cáncer se registran en un año posterior`));
  const c = r.censo.anios['2020'], otros = r.censo.origen.filter(o => !o.unido); assert.ok(page.includes(`está a menos de 5% del conteo del Censo de Población y Vivienda 2020 del INEGI en ${c.dentro_de_5}% de los ${num(c.municipios)} municipios`)); assert.ok(page.includes(`CONAPO da ${((c.conapo / c.censo - 1) * 100).toFixed(1)}% más personas`));
  assert.ok(page.includes(`En los ${new Set(r.censo.origen.map(o => o.nuevo)).size} municipios nuevos en que se pueden comparar las dos cifras`)); assert.ok(page.includes(`perdieron a lo más ${Math.max(...otros.map(o => o.perdio))}% de la suya`));
  const capa = await store.pack(archivo('todos', 'a')), sum = { poca: [0, 0], mucha: [0, 0] }; for (const i of solas(DIEZ)) { const { r: share } = calidad(q, i, DIEZ), m = deMunicipio(capa, i, DIEZ), s = share >= di.MUCHAS ? sum.mucha : share < 2 ? sum.poca : null; if (s) { s[0] += m.d; s[1] += m.e; } }
  assert.ok(page.includes(`fueron ${Math.round((1 - sum.mucha[0] / sum.mucha[1]) * 100)}% menos que las esperadas. Donde ese porcentaje es menor de 2%, fueron ${Math.round((sum.poca[0] / sum.poca[1] - 1) * 100)}% más.`));
  // The texts that hold the room for the first answer are the first answer
  const i = at('20067'), m = deMunicipio(capa, i, DIEZ), g = book.grupos[0], hold = id => page.match(new RegExp(`id="${id}"[^>]*><span class="hold" aria-hidden="true">(.*?)</span></p>`))[1];
  assert.equal(hold('answer'), di.respuesta({ nombre: d.nombres[i], e: 'Oaxaca', span: book.periodos[DIEZ], grupo: g, sexo: 'a', m })); assert.equal(hold('records'), di.registros({ m, minimo: book.minimo, pais: deEstado(capa, '00', DIEZ), deEstado: deEstado(capa, '20', DIEZ), e: 'Oaxaca' }));
  assert.equal(hold('quality'), di.calidad({ ...calidad(q, i, DIEZ), pais: calidadDe(q, '00', DIEZ), grupo: g })); assert.ok(page.includes(`<p id="methods">${di.metodos(book)}</p>`));
});
