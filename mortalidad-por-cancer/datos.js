// Lo que la página lee de sus archivos: las defunciones, las esperadas, la razón frente al país y la tasa de un lugar.
// Nada aquí usa la página ni la red. mortalidad_por_cancer.py hace las mismas cuentas en Python.
import { countLimits, gammaBelow } from '../sir-calculator/sir.js';

// The letters of the sexes that a cancer group has: breast cancer is counted for women only
export const sexosDe = grupo => grupo.sexo ? [grupo.sexo] : ['a', 'm', 'h'];
export const archivo = (grupo, sexo) => `capas/${grupo}-${sexo}.gz`;

// d deaths, e expected deaths, the ratio with its exact limits (Poisson), and the adjusted rate with its limits (null with few deaths)
function medidas(d, e, tasa, li, ls) {
  const [low, high] = e > 0 ? countLimits(d, .95, 'exact').map(v => v / e) : [null, null];
  return { d, e, razon: e > 0 ? d / e : null, rli: low, rls: high, tasa, tli: tasa === null ? null : li, tls: tasa === null ? null : ls };
}
// The expected deaths are packed as three whole numbers, so that 0.02 expected deaths keep as many digits as 20,000
export const esperadas = (L, i, k) => (L.e.at(i, k) * 128 + L.ef.at(i, k)) / 2 ** L.ex.at(i, k);
// The numbers of the municipality at place i of a layer, in period k
export function deMunicipio(capa, i, k) {
  const L = capa.layers, d = L.d.at(i, k); if (d === null) return null;
  return medidas(d, esperadas(L, i, k), L.t.at(i, k), L.li.at(i, k), L.ls.at(i, k));
}
// The same for a state ('01' to '32') or the country ('00')
export function deEstado(capa, clave, k) { const s = capa.estados, j = +clave; return medidas(s.d[j][k], s.e[j][k], s.t[j][k], s.li[j][k], s.ls[j][k]); }

// Against the country: 0 far fewer deaths than expected, 1 fewer, 2 no clear difference, 3 more, 4 far more. A difference is clear when
// the interval of the ratio does not hold 1, which is the same as a Poisson probability below 2.5% on that side.
export const LEJOS = .25;
export function clase(d, e) {
  if (!(e > 0)) return null;
  if (1 - gammaBelow(d + 1, e) < .025) return d / e < 1 - LEJOS ? 0 : 1;
  if (d > 0 && gammaBelow(d, e) < .025) return d / e > 1 + LEJOS ? 4 : 3;
  return 2;
}
export function clases(capa, k) { const L = capa.layers; return capa.ids.map((_, i) => { const d = L.d.at(i, k); return d === null ? null : clase(d, esperadas(L, i, k)); }); }

// The municipalities that are counted together with municipality i in period k, because the death records did not tell them apart yet
export function juntoCon(municipios, i, k) { const g = municipios.juntos[k].find(list => list.includes(i)); return g ? g.filter(j => j !== i) : []; }

// How good the records are, in percent: r all deaths with an ill-defined cause, c cancer deaths that do not name the organ
export function calidad(pack, i, k) { return { r: pack.layers.r.at(i, k), c: pack.layers.c.at(i, k) }; }
export function calidadDe(pack, clave, k) { return { r: pack.estados.r[+clave][k], c: pack.estados.c[+clave][k] }; }

// Every type of cancer of one municipality in the last ten years: the files of perfil/ hold the deaths and the expected deaths of
// all pairs of group and sex. sexo 'a' also shows the types that only one sex has.
export function perfil(pack, index, clave, sexo) {
  const i = pack.find(clave); if (i < 0) return [];
  return index.pares.flatMap((par, n) => {
    const [grupo, s] = par.split('-'), solo = index.grupos.find(g => g.clave === grupo).sexo;
    if (s !== sexo && !(sexo === 'a' && solo === s)) return [];
    const d = pack.layers.d.at(i, n); if (d === null) return [];
    const m = medidas(d, esperadas(pack.layers, i, n), null); return [{ grupo, sexo: s, ...m, clase: clase(m.d, m.e) }];
  });
}
