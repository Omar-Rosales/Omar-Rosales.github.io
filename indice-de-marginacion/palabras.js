// Lo que dice la página sobre el índice de marginación
import { GRADOS } from './claves.js';
const num = (v, d = 0) => v.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
export const FUENTE = 'Datos: CONAPO, con base en los censos y la Encuesta Intercensal del INEGI. Gráfica: omar-rosales.github.io/indice-de-marginacion';
export const NUEVE = {
  ANALF: ['No saben leer ni escribir (15 años o más)', 'No saben leer ni escribir'], SBASC: ['Sin educación básica (15 años o más)', 'Sin educación básica'], OVSDE: ['Viven sin drenaje ni excusado', 'Sin drenaje ni excusado'], OVSEE: ['Viven sin electricidad', 'Sin electricidad'], OVSAE: ['Viven sin agua entubada', 'Sin agua entubada'],
  OVPT: ['Viven con piso de tierra', 'Con piso de tierra'], VHAC: ['Viviendas con hacinamiento', 'Viviendas con hacinamiento'], 'PL.5000': ['Viven en localidades de menos de 5,000', 'En localidades de menos de 5,000'], PO2SM: ['Ganan menos de 2 salarios mínimos', 'Ganan menos de 2 salarios mínimos'],
};
export const estado = n => ({ 'Coahuila de Zaragoza': 'Coahuila', 'Michoacán de Ocampo': 'Michoacán', 'Veracruz de Ignacio de la Llave': 'Veracruz', México: 'Estado de México' })[n] ?? n;
const en = e => /^(Ciudad de México)$/.test(e) ? `la ${e}` : /^Estado de/.test(e) ? `el ${e}` : e;
export const de = e => `de ${en(e)}`.replace(/^de el /, 'del ');
export const respuesta = (m, e, anio, grado) => grado === null ? `${m}, ${e}, todavía no era un municipio en ${anio}. Se creó después, con parte de otro.` : `En ${anio}, ${m}, ${e}, tuvo un grado de marginación <b>${GRADOS[grado].toLowerCase()}</b>.`;
export function registros({ lugar, de, estatal, deEstado, e, antes, anio }) {
  if (lugar === null) return 'Elige otro año para ver su índice.'; const first = lugar === 1 ? `Era el municipio más marginado de los ${num(de)} del país.` : lugar === de ? `Era el menos marginado de los ${num(de)} municipios del país.` : `Ocupaba el lugar ${num(lugar)} de los ${num(de)} municipios del país, del más al menos marginado.`;
  return `${first} En ${en(e)} ocupaba el lugar ${num(estatal)} de ${num(deEstado)}.${antes && antes.anio !== anio ? ` En ${antes.anio} su grado era ${GRADOS[antes.grado].toLowerCase()}.` : ''}`;
}
// partes: the share of the people in each grade, from the lowest to the highest
export function mapa(e, anio, partes, n) { const high = partes[3] + partes[4], all = v => v >= 99.5 ? 'Toda la gente' : v < .5 ? 'Casi nadie' : `El ${num(v)}% de la gente`; return `${all(high)} ${de(e)} vivía en ${anio} en un municipio con grado alto o muy alto, y ${all(partes[0] + partes[1]).replace(/^./, l => l.toLowerCase()).replace(' de la gente', '')} en uno con grado bajo o muy bajo. ${n ? `${num(n)} ${n === 1 ? 'municipio es más nuevo y no tiene' : 'municipios son más nuevos y no tienen'} datos de ese año.` : ''}`.trim(); }
export const nota = (m, e, grado, lugar, de, anio) => `<b>${m}</b>, ${e}<br>${grado === null ? `Se creó después de ${anio}` : `Grado ${GRADOS[grado].toLowerCase()}<br>Lugar ${num(lugar)} de ${num(de)}`}`;
export function metodos({ way, rule }) {
  const lugar = { mun: 'el municipio', loc: 'la localidad', ageb: 'la AGEB urbana' }[way], cual = way !== 'mun' ? 'de 2020' : rule === 'cerca' ? 'de 2010, 2015 o 2020, el año más cercano al de cada registro,' : `de ${rule}`;
  return `A cada registro se le asignó el índice de marginación del Consejo Nacional de Población (CONAPO) ${cual} según ${lugar} de residencia, con el buscador del índice de marginación (Rosales, 2026). El índice resume ${way === 'mun' ? 'nueve indicadores de educación, vivienda, distribución de la población e ingresos' : way === 'ageb' ? 'indicadores de educación, derechohabiencia, vivienda y bienes' : 'indicadores de educación, vivienda y bienes'} con el método de distancias DP2, y un valor alto indica poca marginación. Los quintiles dividen a la población del país en cinco partes iguales, de los lugares menos marginados a los más marginados.`;
}
