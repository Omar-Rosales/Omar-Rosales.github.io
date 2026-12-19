// Se corre con: node --test indice-de-marginacion/tests/*.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { unpackOutlines } from '../../deprivation-index/map.js';
import { storeOf } from '../../places/tests/disk.mjs';
import { addIndex, codeOf, GRADOS, join, levelOf, mexican, yearOf } from '../claves.js';
import * as di from '../palabras.js';

const store = storeOf('indice-de-marginacion/data/'), d = await store.json('municipios.gz'), book = await store.json('index.json'), at = c => d.claves.indexOf(c);
const NOTAS = { code: 'clave no encontrada', broken: 'clave dañada por una hoja de cálculo', year: 'año no encontrado', nueva: 'municipio creado después de ese año' };

test('lee las claves del INEGI', () => {
  assert.deepEqual(['1001', '01001', '010010001', '10010001', '0100100010017', '010010001006A', '10010001006a', '1001000100a7', '123', 'Oaxaca', '1.00100010017E+12', '01-001', "'01001"].map(levelOf), ['mun', 'mun', 'loc', 'loc', 'ageb', 'ageb', 'ageb', null, null, null, 'broken', 'mun', 'mun']);
  assert.deepEqual(codeOf('1001', 'mun'), { code: '01001' }); assert.deepEqual(codeOf('10010001006a', 'ageb'), { code: '010010001006A' }); assert.deepEqual(codeOf('33001', 'mun'), { note: 'code' }); assert.equal(mexican.kind('clave', ['01001', '9002', '']).level, 'mun'); assert.equal(mexican.kind('nombre', ['Oaxaca', 'Puebla']), null);
  assert.deepEqual([2005, 2012, 2013, 2017, 2018, 2026].map(y => yearOf(y, 'cerca', d.anios)), [2010, 2010, 2015, 2015, 2020, 2020]); assert.equal(yearOf(2020, '2010', d.anios), 2010);
});

test('junta el estado y el municipio de dos columnas', () => {
  const uno = join([['ent_ocurr', 'mun_ocurr', 'ent_resid', 'mun_resid', 'anio_ocur', 'cp'], ['9', '15', '20', '67', '2019', '68000'], ['9', '15', '7', '78', '2020', '29200']]); assert.deepEqual(uno[0].at(-1), 'clave_municipio'); assert.deepEqual(uno.slice(1).map(r => r.at(-1)), ['20067', '07078']);
  assert.deepEqual(join([['CVE_ENT', 'CVE_MUN', 'CVE_LOC'], ['01', '001', '0001'], ['01', '002', '0007']]).map(r => r.at(-1)), ['clave_localidad', '010010001', '010020007']); assert.deepEqual(join([['Entidad', 'Municipio'], ['1', '1']]).map(r => r.at(-1)), ['clave_municipio', '01001']);
  const sola = [['clave_municipio', 'anio'], ['01001', '2020']]; assert.equal(join(sola), sola); const nombres = [['estado', 'municipio'], ['Oaxaca', 'Juchitán']]; assert.equal(join(nombres), nombres);
});

test('da lo mismo que la versión de Python', async () => {
  const casos = JSON.parse(await readFile(new URL('casos.json', import.meta.url))); let filled = 0;
  for (const c of casos) {
    const rows = c.codes.map((t, i) => ({ ...codeOf(t, c.way), year: c.years[i] })); await addIndex({ rows, way: c.way, rule: c.rule, towns: d, book, store });
    rows.forEach((r, i) => { const [im, imn, grado, quintil, anio, nota] = c.rows[i], que = `${c.way} ${c.codes[i]} ${c.years[i]}`; if (nota) { assert.equal(NOTAS[r.note], nota, que); return; } filled++; assert.ok(Math.abs(r.im - im) < 1e-6 && Math.abs(r.imn - imn) < 1e-6, que); assert.deepEqual([GRADOS[r.grado], r.quintil, r.anio], [grado, quintil, anio], que); });
  }
  assert.ok(filled > 350);
});

test('los datos son los de CONAPO', async () => {
  assert.equal(d.claves.length, 2469); assert.deepEqual(d.anios, [2010, 2015, 2020]); assert.deepEqual(d.im.map(y => y.filter(v => v !== null).length), [2456, 2457, 2469]); assert.equal(Object.keys(d.estados).length, 32);
  // Batopilas es el más marginado de 2020 y Benito Juárez, en la Ciudad de México, el menos
  assert.equal(d.nombres[d.lugar[2].indexOf(1)], 'Batopilas de Manuel Gómez Morín'); assert.equal(d.nombres[d.lugar[2].indexOf(2469)], 'Benito Juárez'); assert.equal(GRADOS[d.grado[2][at('09014')]], 'Muy bajo');
  // Cada quintil tiene una quinta parte de la gente, y el grado sube con el quintil
  for (const y of [0, 1, 2]) { const n = [0, 0, 0, 0, 0, 0]; let all = 0; d.quintil[y].forEach((q, i) => { if (q) { n[q] += d.pob[y][i]; all += d.pob[y][i]; } }); for (const q of [1, 2, 3, 4, 5]) assert.ok(Math.abs(n[q] / all - .2) < .012, `${y} ${q} ${n[q] / all}`); }
  // El mapa tiene todos los municipios del índice, y nueve más nuevos
  const shapes = unpackOutlines(await store.json('mapa.gz')).shapes.map(s => s.id); assert.equal(shapes.length, 2478); for (const c of d.claves) assert.ok(shapes.includes(c), c);
  for (const st of Object.keys(d.estados)) for (const folder of ['localidades', 'ageb']) { const p = await store.pack(`${folder}/${st}.gz`); assert.ok(p.ids.length > 100 || folder === 'ageb'); assert.ok(p.ids.every(c => c.startsWith(st))); }
});

test('lo dice con palabras claras', () => {
  assert.equal(di.respuesta('Tzimol', 'Chiapas', 2020, 3), 'En 2020, Tzimol, Chiapas, tuvo un grado de marginación <b>alto</b>.'); assert.match(di.respuesta('San Quintín', 'Baja California', 2010, null), /todavía no era un municipio en 2010/);
  assert.equal(di.registros({ lugar: 312, de: 2469, estatal: 40, deEstado: 124, e: 'Chiapas', antes: { anio: 2010, grado: 4 }, anio: 2020 }), 'Ocupaba el lugar 312 de los 2,469 municipios del país, del más al menos marginado. En Chiapas ocupaba el lugar 40 de 124. En 2010 su grado era muy alto.');
  assert.equal(di.mapa('Chiapas', 2020, [30, 10, 20, 25, 15], 1), 'El 40% de la gente de Chiapas vivía en 2020 en un municipio con grado alto o muy alto, y el 40% en uno con grado bajo o muy bajo. 1 municipio es más nuevo y no tiene datos de ese año.');
  for (const way of ['mun', 'loc', 'ageb']) for (const rule of ['cerca', '2020']) assert.doesNotMatch(di.metodos({ way, rule }), /—|undefined/);
});
