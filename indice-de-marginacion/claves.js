// Reads the codes of places in Mexico and adds the marginalization index to every row of a list. Nothing here needs the network.
// indice_marginacion.py does the same in Python.
export const GRADOS = ['Muy bajo', 'Bajo', 'Medio', 'Alto', 'Muy alto'];
export const COLUMNS = [['im', 'Valor del índice de marginación. Un valor alto significa poca marginación'], ['im_normalizado', 'El mismo valor de 0 a 1'], ['im_grado', 'Grado de marginación'], ['im_quintil', 'Quinta parte de la población del país, de 1 (menos marginada) a 5 (más marginada)'], ['im_anio', 'Año del índice que se usó'], ['im_nota', 'Por qué una fila no tiene datos']];
const LONG = { mun: 5, loc: 9, ageb: 13 };
const clean = v => String(v).trim().replace(/^'/, '').replace(/\.0+$/, '').replace(/[\s-]/g, '').toUpperCase();
// The level of a code by its length, also when a spreadsheet has cut the zero at the start
export function levelOf(v) { const t = clean(v), k = t.length; if (/^\d+(\.\d+)?E\+?\d+$/.test(t)) return 'broken'; if (/^\d{4,5}$/.test(t)) return 'mun'; if (/^\d{8,9}$/.test(t)) return 'loc'; return (k === 12 || k === 13) && /^\d+[\dA-Z]$/.test(t) ? 'ageb' : null; }
export function codeOf(v, level) { const t = levelOf(v); if (t === 'broken') return { note: 'broken' }; if (t !== level) return { note: 'code' }; const code = clean(v).padStart(LONG[level], '0'), state = +code.slice(0, 2); return state >= 1 && state <= 32 ? { code } : { note: 'code' }; }
export const mexican = {
  kind(title, values) { const full = values.filter(Boolean).slice(0, 2000), n = { mun: 0, loc: 0, ageb: 0 }; for (const v of full) { const l = levelOf(v); if (l in n) n[l]++; else if (l === 'broken') n.ageb++; } const [level, count] = Object.entries(n).sort((a, b) => b[1] - a[1])[0]; return full.length && count / full.length >= .6 ? { ways: [level], level, share: count / full.length } : null; },
  code: (text, kind) => codeOf(text, kind.level), async census() { return null; },
};
// Many files have the state and the municipality in two columns, such as ent_resid and mun_resid in the death records of INEGI.
// This puts them together in a new column. Of several pairs, the one of the place of residence wins.
export function join(rows) {
  const [titles, ...body] = rows; if (!body.length) return rows; const some = body.slice(0, 400), filled = (i, test) => { const v = some.map(r => String(r[i] ?? '').trim()).filter(Boolean); return v.length > 0 && v.filter(test).length / v.length > .9; }, plain = titles.map(t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
  // Nothing to do where a complete code is there already. Years, postal codes and the four digits of a locality only look like one.
  if (plain.some((t, i) => !/(^|[^a-z])c\.?p\.?$|postal/.test(t) && filled(i, v => levelOf(v) && !(v.length === 4 && (+v >= 1900 && +v <= 2060 || /loc/.test(t)))))) return rows;
  const part = (word, most) => plain.flatMap((t, i) => { const m = t.match(word); return m && filled(i, v => /^\d+$/.test(v) && +v <= most) ? [{ i, rest: t.replace(word, '').replace(/[^a-z]/g, '').replace(/^(cve|clave|cv)|(cve|clave)$/g, '') }] : []; });
  const ent = part(/ent(idad)?(_?fed(erativa)?)?|edo|estado/, 99), mun = part(/mun(icipio)?|delegacion/, 999), loc = part(/loc(alidad)?/, 9999), pairs = ent.flatMap(e => mun.filter(m => m.rest === e.rest).map(m => ({ e, m, l: loc.find(l => l.rest === e.rest) }))); if (!pairs.length) return rows;
  const { e, m, l } = pairs.find(p => /res|domic|viv/.test(p.e.rest)) ?? pairs[0], digits = (r, c, k) => { const t = String(r[c.i] ?? '').trim(); return /^\d+$/.test(t) ? t.padStart(k, '0').slice(-k) : null; }, at = r => digits(r, e, 2) && digits(r, m, 3) ? digits(r, e, 2) + digits(r, m, 3) : '', whole = l && some.filter(r => { const t = digits(r, l, 4); return t && t !== '9999' && t !== '0000'; }).length / some.length > .6;
  const name = ['clave_municipio', 'clave_municipio_2'].find(n => !titles.includes(n)) ?? 'clave_mun'; return [[...titles, whole ? name.replace('municipio', 'localidad') : name], ...body.map(r => { const row = Array.from({ length: titles.length }, (_, i) => r[i] ?? ''), c = at(r); return [...row, c && whole ? (digits(r, l, 4) ? c + digits(r, l, 4) : '') : c]; })];
}

// The year of the index for a row: the closest one, or always the same
export const yearOf = (year, rule, years) => rule === 'cerca' ? years.reduce((a, y) => Math.abs(y - year) < Math.abs(a - year) ? y : a) : +rule;
const cells = r => [r.im.toFixed(r.level === 'mun' ? 4 : 2), r.imn.toFixed(4), GRADOS[r.grado], r.quintil, r.anio, ''];
// rows: [{ code, year, note }] from the list reader
export async function addIndex({ rows, way, rule, towns, book, store, tell = () => {} }) {
  if (way === 'mun') {
    const at = new Map(towns.claves.map((c, i) => [c, i]));
    for (const r of rows) { if (r.note) continue; const i = at.get(r.code); if (i === undefined) { r.note = 'code'; continue; } const y = yearOf(r.year, rule, towns.anios), k = towns.anios.indexOf(y), im = towns.im[k][i]; if (im === null) { r.note = 'nueva'; continue; } Object.assign(r, { level: way, im, imn: im / towns.tope[k], grado: towns.grado[k][i], quintil: towns.quintil[k][i], anio: y }); r.cells = cells(r); } return;
  }
  const folder = way === 'loc' ? 'localidades' : 'ageb', files = new Map(); for (const r of rows) if (!r.note) files.set(r.code.slice(0, 2), null); const jobs = [...files.keys()]; let done = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { for (let k; (k = jobs.pop());) { files.set(k, await store.pack(`${folder}/${k}.gz`)); tell(`Leyendo el archivo ${++done} de ${files.size}`); } }));
  for (const r of rows) { if (r.note) continue; const p = files.get(r.code.slice(0, 2)), i = p.find(r.code); if (i < 0) { r.note = 'code'; continue; } const im = p.layers.im.at(i, 2020); Object.assign(r, { level: way, im, imn: im / book.niveles[folder].tope, grado: p.layers.grado.at(i, 2020), quintil: p.layers.quintil.at(i, 2020), anio: 2020 }); r.cells = cells(r); }
}
