// Lo que dice la página sobre la mortalidad por cáncer de un municipio
export const num = (v, d = 0) => v.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
export const FUENTE = 'Fuente: INEGI, Estadísticas de Defunciones Registradas, y CONAPO, población de los municipios. Cálculos y gráfica: omar-rosales.github.io/mortalidad-por-cancer';
export const estado = n => ({ 'Coahuila de Zaragoza': 'Coahuila', 'Michoacán de Ocampo': 'Michoacán', 'Veracruz de Ignacio de la Llave': 'Veracruz', México: 'Estado de México' })[n] ?? n;
const en = e => /^(Ciudad de México)$/.test(e) ? `la ${e}` : /^Estado de/.test(e) ? `el ${e}` : e;
export const de = e => `de ${en(e)}`.replace(/^de el /, 'del ');
export const periodo = ([a, b]) => `${a} a ${b}`;
// Short names for the charts
export const CORTO = { todos: 'Todos los tipos', estomago: 'Estómago', colon: 'Colon, recto y ano', higado: 'Hígado', vesicula: 'Vesícula y vías biliares', pancreas: 'Páncreas', pulmon: 'Pulmón', mama: 'Mama', cervix: 'Cuello del útero', utero: 'Útero', ovario: 'Ovario', prostata: 'Próstata', rinon: 'Riñón', vejiga: 'Vejiga', encefalo: 'Encéfalo', linfoma: 'Linfoma no Hodgkin', leucemia: 'Leucemias' };
// "cáncer de mama en mujeres": the sex is named when the group has both and one was chosen, and for breast cancer, which men also have
export const causa = (grupo, sexo) => `${grupo.frase}${grupo.clave === 'mama' ? ' en mujeres' : grupo.sexo ? '' : sexo === 'm' ? ' en mujeres' : sexo === 'h' ? ' en hombres' : ''}`;
const lista = nombres => nombres.length < 2 ? nombres.join('') : `${nombres.slice(0, -1).join(', ')} ${/^(i|hi)/i.test(nombres.at(-1)) ? 'e' : 'y'} ${nombres.at(-1)}`;
// Expected deaths: with one decimal while they are few
export const esperadas = e => num(e, e < 100 ? 1 : 0);
// How the deaths compare with the expected ones
export function frente(d, razon) {
  if (d === 0) return 'ninguna';
  if (Math.abs(razon - 1) < .005) return 'tantas como las esperadas';
  if (razon >= 2) return `${num(razon, 1)} veces las esperadas`;
  return razon > 1 ? `${num((razon - 1) * 100)}% más que las esperadas` : `${num((1 - razon) * 100)}% menos que las esperadas`;
}
// m: what datos.js gives. junto: the names of the municipalities that are counted together with this one
export function respuesta({ nombre, e, span, grupo, sexo, m, junto = [] }) {
  const quien = junto.length ? `${lista([nombre, ...junto])}, ${e},` : `${nombre}, ${e},`, que = causa(grupo, sexo);
  if (m.d === 0) return `De ${periodo(span)} no se registró <b>ninguna defunción</b> por ${que} entre los residentes de ${quien.replace(/,$/, '')}.`;
  return `De ${periodo(span)} se ${m.d === 1 ? 'registró' : 'registraron'} <b>${num(m.d)} ${m.d === 1 ? 'defunción' : 'defunciones'}</b> por ${que} entre los residentes de ${quien.replace(/,$/, '')}.`;
}
export function registros({ m, minimo, pais, deEstado, e, junto = [] }) {
  if (m.razon === null) return 'No hay población con la que comparar.';
  const claro = m.rli > 1 || m.rls < 1, intervalo = `con un intervalo de confianza de 95% de ${num(m.rli, 2)} a ${num(m.rls, 2)}`;
  const uno = `Con las tasas del país por edad y sexo se esperaban ${esperadas(m.e)}.`;
  const dos = m.d === 0 ? `La razón es de 0, ${intervalo}${claro ? '' : ', que incluye el 1, así que la diferencia puede deberse al azar'}.`
    : claro ? `Hubo ${frente(m.d, m.razon)}, y la razón es de ${num(m.razon, 2)}, ${intervalo}.`
      : `Hubo ${frente(m.d, m.razon)}, pero la razón de ${num(m.razon, 2)} tiene un intervalo de confianza de 95% de ${num(m.rli, 2)} a ${num(m.rls, 2)}, que incluye el 1, así que la diferencia puede deberse al azar.`;
  const otras = [deEstado.tasa === null ? '' : `La ${de(e)} fue de ${num(deEstado.tasa, 1)}`, pais.tasa === null ? '' : `${deEstado.tasa === null ? 'La' : 'la'} del país ${deEstado.tasa === null ? 'fue ' : ''}de ${num(pais.tasa, 1)}`].filter(Boolean).join(' y ') + '.';
  const tres = (m.tasa === null ? `Con menos de ${minimo} defunciones no se da la tasa ajustada por edad, porque sería muy imprecisa. ${otras}`
    : `La tasa ajustada por edad fue de ${num(m.tasa, 1)} por 100,000 habitantes al año, con un intervalo de ${num(m.tli, 1)} a ${num(m.tls, 1)}. ${otras}`).replace(/ \.$/, '').trim();
  const cuatro = junto.length ? ` Los números son de ${junto.length + 1 === 2 ? 'los dos municipios juntos' : `los ${junto.length + 1} municipios juntos`}, porque en ese periodo los registros todavía no los separaban.` : '';
  return `${uno} ${dos} ${tres}${cuatro}`;
}
// r: percent of all deaths with an ill-defined cause, c: percent of cancer deaths that do not name the organ; pais: the same for the country
export const MUCHAS = 10;
export function calidad({ r, c, pais, grupo }) {
  if (r === null) return '';
  const uno = `En ese periodo, ${num(r, 1)}% de todas sus defunciones tuvieron una causa mal definida, frente a ${num(pais.r, 1)}% en el país.`;
  const dos = r >= MUCHAS ? ' Con tantas causas mal definidas es probable que falten defunciones por cáncer, y una razón baja puede deberse a eso.' : '';
  const tres = c === null || grupo.clave === 'todos' ? '' : ` De sus defunciones por cáncer, ${num(c, 1)}% no dicen en qué órgano empezó, frente a ${num(pais.c, 1)}% en el país.`;
  return uno + dos + tres;
}
// cuentas: how many municipalities of the map are in each of the five classes
export function mapa({ lugar, span, grupo, sexo, cuentas, vagas = 0 }) {
  const todos = cuentas.reduce((a, b) => a + b, 0), mas = cuentas[3] + cuentas[4], menos = cuentas[0] + cuentas[1], n = v => v === 0 ? 'ninguno' : num(v);
  const uno = `De ${periodo(span)}, ${n(mas)} de los ${num(todos)} municipios ${de(lugar)} ${mas <= 1 ? 'tuvo' : 'tuvieron'} más defunciones por ${causa(grupo, sexo)} que las esperadas y ${n(menos)} ${menos <= 1 ? 'tuvo' : 'tuvieron'} menos.`;
  const dos = cuentas[2] ? ` En ${cuentas[2] === 1 ? 'el otro' : `los otros ${num(cuentas[2])}`} la diferencia puede deberse al azar.` : '';
  const tres = vagas ? ` En ${vagas === 1 ? 'uno' : num(vagas)} de los ${num(todos)}, ${MUCHAS}% o más de todas las defunciones tienen una causa mal definida, y ahí pueden faltar defunciones por cáncer.` : '';
  return uno + dos + tres;
}
export const CLASES = ['Muchas menos que las esperadas', 'Menos que las esperadas', 'Sin diferencia clara', 'Más que las esperadas', 'Muchas más que las esperadas'];
export const nota = (nombre, e, m, clase) => `<b>${nombre}</b>, ${e}<br>${num(m.d)} ${m.d === 1 ? 'defunción' : 'defunciones'}, ${esperadas(m.e)} esperadas<br>${m.razon === null ? '' : `Razón de ${num(m.razon, 2)}. ${CLASES[clase]}`}`;
// For the methods section of somebody's paper
export const metodos = ({ primero, ultimo, minimo }) => `Las defunciones por cáncer (CIE-10 C00 a C97) de ${primero} a ${ultimo} se tomaron de las Estadísticas de Defunciones Registradas del INEGI, por año de registro y municipio de residencia, y la población de las proyecciones municipales de CONAPO, con la herramienta de mortalidad por cáncer en los municipios de México (Rosales, 2026). Para cada municipio se calcularon las defunciones esperadas con las tasas del país por edad y sexo del mismo periodo, la razón entre las defunciones registradas y las esperadas con su intervalo exacto de Poisson, y la tasa ajustada por edad con la población estándar mundial de la OMS y el intervalo gamma de Fay y Feuer con la modificación de Tiwari. La tasa se omitió con menos de ${minimo} defunciones.`;
