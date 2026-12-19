// Run with: node --test "rate-calculator/tests/*.test.mjs"
// The calculator in Spanish: nothing left in English, and tables with Spanish titles are read as well as English ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPEN, ageName, parseAge } from '../rates.js';
import { readTable, toNumber } from '../table.js';
import { LANGUAGES, listed, speak, t } from '../words.js';

const read = text => { const r = readTable(text); return { ...r, names: r.groups.map(g => g.name), get: (name, what) => r.groups.find(g => g.name === name)[what].map(toNumber) }; };
const says = (text, message) => assert.throws(() => readTable(text), message);
const spanish = (name, run) => test(name, () => { speak('es-MX'); try { run(); } finally { speak('en'); } });

test('both languages have the same sentences', () => {
  const shape = v => typeof v === 'function' ? `takes ${v.length}` : Array.isArray(v) ? v.length : typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
  const { english, spanish } = LANGUAGES;
  assert.deepEqual(shape(spanish), shape(english)); assert.deepEqual(Object.keys(spanish), Object.keys(english));
  for (const [k, v] of Object.entries(english)) if (typeof v === 'string') assert.notEqual(spanish[k], v, k);
  assert.equal(english.heads('1', '2').length, spanish.heads('1', '2').length);
});

test('the language follows the page', () => {
  for (const es of ['es', 'es-MX', 'ES']) { speak(es); assert.equal(t.age, 'Edad', es); }
  for (const en of ['en', 'en-US', '', undefined]) { speak(en); assert.equal(t.age, 'Age', en); }
});

test('names the ages without people', () => {
  const { english, spanish } = LANGUAGES; assert.equal(english.without('Alder', 0, ['85+'], 0), 'Alder has nobody at ages 85+. The rate at those ages counts as 0, which lowers the age-adjusted rate. To avoid that, join them with the age group before.');
  assert.match(english.without('Alder', 2, ['70-74', '75-79', '80-84'], 2), /^Alder and 2 other groups have nobody at ages 70-74, 75-79, 80-84,? and 2 more age groups\./); speak('es'); assert.match(spanish.without('Colima', 1, ['85+'], 0), /^En Colima y 1 grupo más no hay nadie en estas edades: 85\+\./); speak('en');
});

test('age labels in Spanish', () => {
  const labels = {
    '45 a 49 años': [45, 49], '45-49 años': [45, 49], 'De 45 a 49 años': [45, 49], '1 a 4': [1, 4], '00 a 04': [0, 4], 'Edad 5 a 9': [5, 9],
    '85 y más': [85, OPEN], '85 y mas': [85, OPEN], '85 años y más': [85, OPEN], '85 y más años': [85, OPEN], '85 años o más': [85, OPEN], '85 en adelante': [85, OPEN], '85 años y mayores': [85, OPEN], 'Más de 84 años': [85, OPEN], 'Mayores de 84': [85, OPEN], 'A partir de 85 años': [85, OPEN],
    'Menores de 1 año': [0, 0], 'Menor de 1 año': [0, 0], 'Menores de un año': [0, 0], 'Menos de 1': [0, 0], '< 1 año': [0, 0], 'Menores de 5 años': [0, 4], 'Hasta 14 años': [0, 14], '37 años': [37, 37],
    '01-abr': [1, 4], '05-sep': [5, 9], 'oct-14': [10, 14], '04-ene': [1, 4], '09-may': [5, 9],
  };
  for (const [k, v] of Object.entries(labels)) assert.deepEqual(parseAge(k), v, k);
  for (const bad of ['', 'Total', 'Todas las edades', 'No especificada', 'Se ignora', '49 a 45', 'Ahuehuete', 'a']) assert.equal(parseAge(bad), null, bad);
});

spanish('a table with Spanish titles', () => {
  const r = read('Municipio\tGrupo de edad\tDefunciones\tPoblación\nAhuehuete\t0 a 64 años\t10\t1,900\nAhuehuete\t65 años y más\t20\t100\nHidalgo del Parral\t0 a 64 años\t1\t800\nHidalgo del Parral\t65 años y más\t2\t200\n');
  assert.deepEqual([r.names, r.ages], [['Ahuehuete', 'Hidalgo del Parral'], [[0, 64], [65, OPEN]]]);
  assert.deepEqual([r.get('Ahuehuete', 'cases'), r.get('Ahuehuete', 'population')], [[10, 20], [1900, 100]]);
  assert.deepEqual(r.notes, ['Se leyeron 2 grupos con 2 grupos de edad, separados por municipio.']);
});

spanish('codes, rates, totals and ages that nobody recorded are left out', () => {
  const rows = ['Clave\tEntidad\tEdad\tCasos\tPoblación\tTasa\tIC95% inferior\tIC95% superior\tError estándar'];
  for (const [k, e] of [['08', 'Chihuahua'], ['26', 'Sonora']]) rows.push(`${k}\t${e}\tTodas las edades\t33\t2,100\t1\t1\t1\t1`, `${k}\t${e}\tMenores de un año\t1\t100\t1\t1\t1\t1`, `${k}\t${e}\t1 a 64\t12\t1,800\t1\t1\t1\t1`, `${k}\t${e}\t65 y más\t20\t200\t1\t1\t1\t1`, `${k}\t${e}\tNo especificada\t1\t\t\t\t\t`);
  const r = read(rows.join('\n'));
  assert.deepEqual([r.names, r.get('Sonora', 'cases'), r.get('Sonora', 'population')], [['Chihuahua', 'Sonora'], [1, 12, 20], [100, 1800, 200]]);
  assert.deepEqual(r.notes, ['Se leyeron 2 grupos con 3 grupos de edad, separados por entidad.', 'Se dejaron fuera 2 filas de totales y 2 filas de edad desconocida.']);
});

spanish('many ways to name the same columns', () => {
  for (const head of ['edad,casos,poblacion', 'Edad,Núm. de casos,Población total', 'GPO_EDAD,DEFUNCIONES,POB', 'Grupo etario;Muertes;Habitantes', 'grupo_edad,n,personas', 'Edad quinquenal,Fallecimientos,Años-persona', 'Grupos de edad,Conteo,Población en riesgo', 'Edad,Diagnósticos,Población']) {
    const mark = head.includes(';') ? ';' : ',';
    assert.deepEqual(read(`${head}\n0-64${mark}1${mark}900\n65+${mark}2${mark}100`).get('Total', 'cases'), [1, 2], head);
  }
});

spanish('points between thousands, as in Spain, Chile or Colombia', () => {
  const r = read('Edad;Casos;Población\n0-64;1.002;1.234.567\n65+;20;34.567');
  assert.deepEqual([r.get('Total', 'cases'), r.get('Total', 'population')], [[1002, 20], [1234567, 34567]]);
  assert.match(r.notes.join(' '), /Los puntos se leyeron como separadores de miles, así que 1\.002 es 1,002\./);
  const big = read('Edad;Casos;Población\n0-64;12;1.234.567\n65+;20;2.034.567'); assert.deepEqual(big.get('Total', 'population'), [1234567, 2034567]);
  // Real decimals stay as they are
  for (const people of [['1234.5', '34.567'], ['900.25', '100.5'], ['0.567', '12.345']]) assert.deepEqual(read(`Edad,Casos,Población\n0-64,1,${people[0]}\n65+,2,${people[1]}`).get('Total', 'population'), people.map(Number));
});

spanish('text copied from a PDF in Spanish', () => {
  const r = read('Cuadro 2. Casos por edad\nEdad Casos Población\nDistrito 5 Menores de un año 2 1,567\nDistrito 5 1 a 49 años 12 34,567\nDistrito 5 50 años y más 20 1,000\nDistrito 6 Menores de un año 0 1,200\nDistrito 6 1 a 49 años 3 30,000\nDistrito 6 50 años y más 7 900');
  assert.deepEqual([r.names, r.ages, r.get('Distrito 5', 'population')], [['Distrito 5', 'Distrito 6'], [[0, 0], [1, 49], [50, OPEN]], [1567, 34567, 1000]]);
});

spanish('ages that Excel turned into dates where the day comes first', () => {
  const r = read('Edad,Casos,Población\n0,1,10\n01-abr,2,20\n05-sep,3,30\noct-14,4,40\n15+,5,50');
  assert.deepEqual(r.ages, [[0, 0], [1, 4], [5, 9], [10, 14], [15, OPEN]]); assert.match(r.notes.join(' '), /Excel había convertido/);
});

spanish('mistakes are explained in Spanish', () => {
  says('hola', /no parece una tabla/);
  says('Municipio,Edad,Casos,Población\nA,0-64,1,10\nA,5-ene,2,5', /La fila 3 dice “5-ene”/);
  says('Edad,Casos,Población\n0-64,1,10\n60+,2,5', /0–64 y 60\+ se traslapan/);
  says('Edad,Casos,Población\n0-44,1,10\n65 y más,2,5', /entre 0–44 y 65\+/);
  says('Edad,Casos,Población\n0-64,1,1,234\n65+,2,5,678', /más columnas que el encabezado/);
  says('0-64,1,10,50.1\n65+,2,5,60.2', /Agrega una fila de encabezado/);
  says('Edad,Casos,Tasa\n0-64,1,10\n65+,2,5', /No hay una columna con la población/);
  // A label that cannot be read stops the table instead of losing its people
  says('Edad,Casos,Población\n0-64,1,1000\n65-84,2,500\nPersonas mayores de 85 años,3,90', /Personas mayores de 85 años/);
});

test('an age that cannot be read is never dropped in silence', () => {
  says('Age,Cases,Population\n0-64,1,1000\n65-84,2,500\nOlder than 84 years,3,90', /Older than 84 years/);
  assert.deepEqual(read('\tCount\tPop\nDistrict 5\t33\t2,100\n  0-64\t11\t1,800\n  65+\t22\t300\nDistrict 6\t16\t1,050\n  0-64\t5\t900\n  65+\t11\t150').names, ['District 5', 'District 6']);
});

spanish('sentences read well', () => {
  assert.equal(listed(['Puebla', 'Hidalgo']), 'Puebla e Hidalgo'); assert.equal(listed(['2019', '2020', '2021']), '2019, 2020 y 2021'); assert.equal(listed(['agua', 'hierro']), 'agua y hierro'); assert.equal(listed(['Yucatán', 'Iztapalapa']), 'Yucatán e Iztapalapa');
  assert.equal(t.didRead(1, 1, []), 'Se leyó 1 grupo de edad.'); assert.equal(t.didSkip(1, 0), 'Se dejó fuera 1 fila de totales.');
  assert.equal(t.settings('100,000', t.standards.who[0], t.limit(0, 15)), 'Tasas por 100,000 habitantes, ajustadas por edad con la población estándar mundial de la OMS. Se marcan los conteos menores de 16.');
  assert.equal(t.methods('100,000', t.standards.who[1], 11, t.ages(20, null), '95%', true, t.limit(1, 10)), 'Las tasas son por 100,000 habitantes y se ajustaron por edad con el método directo, con la población estándar mundial de la OMS (2000 a 2025) y 11 grupos de edad, en personas de 20 años o más. Se calcularon con la Calculadora de tasas (Rosales, 2026, omar-rosales.github.io/calculadora-de-tasas). Los intervalos de confianza de 95% se calcularon con el método gamma de Fay y Feuer (1997), con la modificación de Tiwari y colaboradores (2006). No se muestran los conteos de 1 a 10 ni las tasas basadas en ellos.');
  assert.equal(ageName([0, 0]), 'Menos de 1'); assert.equal(ageName([85, OPEN]), '85+');
});
