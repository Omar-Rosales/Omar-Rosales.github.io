// The words that the tools about places share, in English and in Spanish
const EN = {
  play: 'Play', stop: 'Stop', playAll: 'Play all years', copied: 'Copied', selected: 'Selected, now copy it', failed: 'That did not work. Try again',
  notLoaded: 'The numbers did not load. Check the connection and reload the page.', old: 'This browser is too old to open the numbers. Any browser from 2023 or later can.',
  digits: 'Type all five digits', noCode: 'This code was not found', noName: 'No county with this name', zip: 'ZIP code', code: 'County code',
  excel: 'This is an Excel file. Save it as CSV and open that, or copy the cells and paste them here.', large: 'This file is too large for the browser. The Python version below can read it.',
  column: 'Column', noColumn: 'No column with codes', sameYear: 'The same year for every row', oneDate: 'There is only one date', noDate: 'No column with dates', looking: 'Looking up the codes', noList: 'The list of codes did not load. Check the connection and try again.', noFiles: 'Some files did not load. Check the connection and try again.',
  rows: n => `${n.toLocaleString('en-US')} ${n === 1 ? 'row' : 'rows'}`, with: kind => `with ${kind}`, all: 'All of them can be used.', bad: (n, why) => `${n} ${n === 1 ? 'has' : 'have'} ${why}`,
  why: { code: 'no code that can be read', broken: 'a code that a spreadsheet has damaged, such as 4.82E+10', year: 'no year', date: 'no date that can be read', order: 'an end before the start', pr: 'a code in Puerto Rico, which is not included' },
  notes: { order: 'ends before it starts', long: 'longer than five years', place: 'not in the lower 48 states', code: 'code not found', broken: 'code damaged by a spreadsheet', year: 'year not found', date: 'date not found', pr: 'Puerto Rico is not included', range: 'no data for these years', road: 'no road inside the U.S. to a cancer center', dialysis: 'no road inside the U.S. to a dialysis facility' },
  kinds: { 2000: 'tracts of the 2000 census', 2010: 'tracts of the 2010 census', 2020: 'tracts of the 2020 census', county: 'county codes', zip: 'ZIP codes' }, found: share => `${Math.round(share * 100)}% found`,
  got: (n, of) => `${n.toLocaleString('en-US')} of ${of.toLocaleString('en-US')} ${of === 1 ? 'row' : 'rows'} got numbers.`, first: (n, columns) => `These are the first 8 of ${n.toLocaleString('en-US')} rows. The file has all of them, with ${columns} new columns.`, every: columns => `The file has your columns and ${columns} new ones.`,
};
const ES = {
  play: 'Ver todos los años', stop: 'Detener', playAll: 'Ver todos los años', copied: 'Copiado', selected: 'Seleccionado, ahora cópialo', failed: 'No funcionó. Inténtalo de nuevo',
  notLoaded: 'Los datos no cargaron. Revisa la conexión y vuelve a cargar la página.', old: 'Este navegador es muy antiguo para abrir los datos. Cualquiera de 2023 o después puede hacerlo.',
  digits: 'Escribe los cinco dígitos', noCode: 'No se encontró esta clave', noName: 'No hay un municipio con este nombre', code: 'Clave',
  excel: 'Este es un archivo de Excel. Guárdalo como CSV y abre ese, o copia las celdas y pégalas aquí.', large: 'Este archivo es muy grande para el navegador.',
  column: 'Columna', noColumn: 'Ninguna columna tiene claves', sameYear: 'El mismo año para todas las filas', noDate: 'Ninguna columna tiene fechas', looking: 'Buscando las claves', noList: 'La lista de claves no cargó. Revisa la conexión e inténtalo de nuevo.', noFiles: 'Algunos archivos no cargaron. Revisa la conexión e inténtalo de nuevo.',
  rows: n => `${n.toLocaleString('es-MX')} ${n === 1 ? 'fila' : 'filas'}`, with: kind => `con ${kind}`, all: 'Todas se pueden usar.', bad: (n, why) => `${n} no ${n === 1 ? 'tiene' : 'tienen'} ${why}`,
  why: { code: 'una clave que se pueda leer', broken: 'la clave completa, porque una hoja de cálculo la dañó', year: 'año', date: 'una fecha que se pueda leer' },
  notes: { code: 'clave no encontrada', broken: 'clave dañada por una hoja de cálculo', year: 'año no encontrado', date: 'fecha no encontrada', range: 'no hay datos de ese año', nueva: 'municipio creado después de ese año' },
  kinds: { mun: 'claves de municipio', loc: 'claves de localidad', ageb: 'claves de AGEB' }, found: share => `${Math.round(share * 100)}% encontradas`,
  got: (n, of) => `${n.toLocaleString('es-MX')} de ${of.toLocaleString('es-MX')} ${of === 1 ? 'fila tiene' : 'filas tienen'} datos.`, first: (n, columns) => `Estas son las primeras 8 de ${n.toLocaleString('es-MX')} filas. El archivo las tiene todas, con ${columns} columnas nuevas.`, every: columns => `El archivo tiene tus columnas y ${columns} nuevas.`,
};
export const spanish = typeof document !== 'undefined' && document.documentElement.lang.startsWith('es');
export const W = spanish ? ES : EN, LOCALE = spanish ? 'es-MX' : 'en-US';
export const number = (v, digits = 0) => v.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });
