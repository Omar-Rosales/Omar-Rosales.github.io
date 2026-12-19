// Las dos gráficas: los nueve indicadores de un municipio, y cuánta gente de su estado vive en cada grado
import { spread } from '../places/chart.js';
import { GRADOS } from './claves.js';
const INK = '#1a1536', SOFT = '#5a5478', GRID = '#e6e2f1', AXIS = '#8f88b0';
export const COLORES = ['#8f8ac4', '#b187b6', '#d1788c', '#e08a4f', '#b8480f'], ANIOS = { 2010: '#c9bfe6', 2015: '#8f7cc8', 2020: '#4d3aa0' };
// filas: [{ nombre, corto, valores: [2010, 2015, 2020], pais }], anio: the chosen year
export function indicadores(p, { filas, anios, anio, names }, { x, y, width, height, size }, measure) {
  const narrow = width < 520, label = f => narrow ? f.corto : f.nombre, key = y + size, top = y + size * 2.2, tall = (height - size * 2.2 - size * 1.6) / filas.length, left = narrow ? x : x + Math.max(...filas.map(f => measure(f.nombre, size))) + 14, right = x + width - measure('100%', size) - 12, at = v => left + v / 100 * (right - left);
  let k = x; for (const a of anios) { p.out.push(`<circle cx="${k + size * .42}" cy="${key - size * .34}" r="${size * (a === anio ? .46 : .36)}" fill="${ANIOS[a]}"/>`); p.put(a, k + size * 1.2, key, { size, bold: a === anio }); k += size * 2.5 + measure(String(a), size); } p.line(k + 2, key - size * .85, k + 2, key + size * .15, INK, 2.2); p.put(names ? `${names[1]}, ${anio}` : `País, ${anio}`, k + 10, key, { size, fill: SOFT });
  for (const v of [0, 25, 50, 75, 100]) { p.line(at(v), top, at(v), y + height - size * 1.5, v ? GRID : AXIS); p.put(`${v}%`, at(v), y + height - size * .2, { size, anchor: v ? 'middle' : 'start', fill: SOFT }); }
  filas.forEach((f, i) => {
    const m = top + tall * (i + (narrow ? .72 : .5)), j = anios.indexOf(anio), list = f.valores.map((v, n) => ({ v, n })).filter(q => q.v !== null); if (narrow) p.put(label(f), x, m - size * .75, { size, fill: SOFT, halo: true }); else p.put(label(f), left - 14, m + size * .35, { size, anchor: 'end', fill: SOFT });
    if (list.length > 1) p.line(at(Math.min(...list.map(q => q.v))), m, at(Math.max(...list.map(q => q.v))), m, '#d8d1ee', size * .28, ' stroke-linecap="round"');
    p.line(at(f.pais), m - size * .62, at(f.pais), m + size * .62, INK, 2.2);
    for (const q of [...list].sort((a, b) => (a.n === j) - (b.n === j))) p.out.push(`<circle cx="${Math.round(at(q.v) * 10) / 10}" cy="${Math.round(m * 10) / 10}" r="${size * (q.n === j ? .46 : .36)}" fill="${ANIOS[anios[q.n]]}" stroke="#fff" stroke-width="1.5"/>`);
    if (f.valores[j] !== null) p.put(`${f.valores[j] < 10 ? f.valores[j].toFixed(1) : Math.round(f.valores[j])}%`, x + width, m + size * .35, { size, bold: true, anchor: 'end' });
  });
  return { at };
}
export const grados = (p, { partes, pais, names }, box, measure) => spread(p, { rows: [4, 3, 2, 1, 0].map(g => ({ label: GRADOS[g], value: partes[g], country: pais[g], color: COLORES[g] })), names, mark: 'La línea oscura es el país.' }, box, measure);
