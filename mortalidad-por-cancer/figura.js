// Las dos gráficas: cada tipo de cáncer frente al país, y la tasa del municipio a lo largo de los periodos
import { niceStep } from '../places/chart.js';
const INK = '#12151b', SOFT = '#565e6c', GRID = '#e5e8ee', AXIS = '#9299a6', BAND = '#d8dde7';
// From far fewer deaths than expected to far more, on white
export const COLORES = ['#0b7c6c', '#3f9c8d', '#7b8494', '#c98a3c', '#b8520e'], MUNICIPIO = '#4d3aa0', ESTADO = '#b08fd8', PAIS = '#12151b';
const r1 = v => Math.round(v * 10) / 10, dos = v => v.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), una = v => v.toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

// filas: [{ nombre, corto, d, razon, rli, rls, clase, on }], one for each type of cancer. The axis is a ratio, so equal steps are equal factors.
export function perfil(p, { filas }, { x, y, width, height, size }, measure) {
  const narrow = width < 520, LOW = .25, HIGH = 4, foot = size * 1.7, head = size * 1.5, tall = (height - foot - head) / filas.length;
  const name = f => f.corto ?? f.nombre, left = narrow ? x + 2 : x + Math.max(...filas.map(f => measure(name(f), size) * (f.on ? 1.08 : 1))) + 14, right = x + width - measure('0.00', size) - 16;
  const at = v => left + (Math.log(Math.min(HIGH, Math.max(LOW, v))) - Math.log(LOW)) / (Math.log(HIGH) - Math.log(LOW)) * (right - left), top = y + head, end = y + height - foot;
  p.put(narrow ? 'Menos' : 'Menos que las esperadas', at(1) - 10, y + size, { size, anchor: 'end', fill: SOFT }); p.put(narrow ? 'Más' : 'Más que las esperadas', at(1) + 10, y + size, { size, fill: SOFT });
  for (const [v, text] of [[.25, '0.25'], [.5, '0.5'], [1, '1'], [2, '2'], [4, '4']]) { p.line(at(v), top, at(v), end, v === 1 ? INK : GRID, v === 1 ? 1.6 : 1); p.put(text, at(v), y + height - size * .25, { size, anchor: 'middle', fill: SOFT }); }
  filas.forEach((f, i) => {
    const m = top + tall * (i + (narrow ? .7 : .5));
    if (f.on) p.box(x, top + tall * i, width, tall, '#f3f1fa');
    if (narrow) p.put(name(f), x, m - size * .72, { size: size * .93, fill: f.on ? INK : SOFT, bold: f.on, halo: !f.on }); else p.put(name(f), left - 14, m + size * .35, { size, anchor: 'end', fill: f.on ? INK : SOFT, bold: f.on });
    if (f.razon === null) return;
    p.line(at(f.rli), m, at(f.rls), m, BAND, size * .3, ' stroke-linecap="round"');
    // An arrow where the interval or the ratio leaves the chart
    if (f.rls > HIGH) p.out.push(`<path d="M${r1(right + 7)} ${r1(m)}l-6 -4v8z" fill="${AXIS}"/>`); if (f.rli < LOW) p.out.push(`<path d="M${r1(left - 7)} ${r1(m)}l6 -4v8z" fill="${AXIS}"/>`);
    const clear = f.clase !== 2; p.out.push(`<circle cx="${r1(at(f.razon))}" cy="${r1(m)}" r="${r1(size * .42)}" fill="${clear ? COLORES[f.clase] : '#fff'}" stroke="${clear ? '#fff' : COLORES[2]}" stroke-width="${clear ? 1.5 : 2.2}"/>`);
    p.put(dos(f.razon), x + width, m + size * .35, { size, bold: clear, anchor: 'end', fill: clear ? INK : SOFT });
  });
  return { at, row: px => Math.floor((px - top) / tall) };
}

const ceiling0 = (high, gap) => Math.ceil(high / gap - 1e-9) * gap - high < gap * .15;   // room above the highest number for its label
// puntos: [{ texto, corto, tasa, li, ls }] for the municipality (tasa null with few deaths), estado and pais: one rate for each period
export function tiempo(p, { puntos, estado, pais, nombres }, { x, y, width, height, size }, measure) {
  // The key: a dot for the municipality and a line for the state and the country, on as many lines as they need
  const items = [[q => p.out.push(`<circle cx="${r1(q.x + size * .6)}" cy="${r1(q.y - size * .34)}" r="${r1(size * .42)}" fill="${MUNICIPIO}"/>`), nombres[0]], [q => p.line(q.x, q.y - size * .34, q.x + size * 1.15, q.y - size * .34, ESTADO, 3), nombres[1]],
    [q => p.line(q.x, q.y - size * .34, q.x + size * 1.15, q.y - size * .34, PAIS, 2, ' stroke-dasharray="2 4" stroke-linecap="round"'), nombres[2]]];
  let kx = x, ky = y + size; for (const [draw, text] of items) { const w = size * 1.5 + measure(text, size); if (kx > x && kx + w > x + width) { kx = x; ky += size * 1.5; } draw({ x: kx, y: ky }); p.put(text, kx + size * 1.5, ky, { size, fill: SOFT }); kx += w + size * 1.2; }
  const n = puntos.length, narrow = width < 520, head = ky + size * 1.6, foot = y + height - size * 1.9;
  // The rates are far from zero for most types of cancer, so the axis starts just below the lowest number. It says so with its first label.
  const all = [...puntos.flatMap(q => q.tasa === null ? [] : [q.li, q.ls]), ...estado, ...pais].filter(v => v !== null), high = Math.max(...all, .1), low = Math.min(...all), gap = niceStep(Math.max(high - low, high * .08), 5) || 1;
  const floor = low < high * .45 ? 0 : Math.max(0, Math.floor(low / gap + 1e-9) * gap - (low % gap < gap * .15 ? gap : 0)), ceiling = Math.ceil(high / gap - 1e-9) * gap + (ceiling0(high, gap) ? gap : 0), ticks = Array.from({ length: Math.round((ceiling - floor) / gap) + 1 }, (_, i) => floor + i * gap);
  const text = t => String(Math.round(t * 100) / 100), left = x + Math.max(...ticks.map(t => measure(text(t), size))) + 10, right = x + width - measure('000.0', size) - 4, each = (right - left) / n, middle = i => left + (i + .5) * each, at = v => foot - (v - floor) / (ceiling - floor) * (foot - head);
  for (const t of ticks) { p.line(left, at(t), right, at(t), t === floor ? AXIS : GRID); p.put(text(t), left - 8, at(t) + size * .35, { size, anchor: 'end', fill: SOFT }); }
  // A period in which a state has few deaths has no rate, and the line stops there
  const path = list => list.map((v, i) => v === null ? '' : `${i && list[i - 1] !== null ? 'L' : 'M'}${r1(middle(i))} ${r1(at(v))}${list[i - 1] == null && list[i + 1] == null ? 'h.01' : ''}`).join('');
  p.out.push(`<path d="${path(estado)}" fill="none" stroke="${ESTADO}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`, `<path d="${path(pais)}" fill="none" stroke="${PAIS}" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round"/>`);
  puntos.forEach((q, i) => {
    p.put(narrow ? q.corto : q.texto, middle(i), foot + size * 1.45, { size, anchor: 'middle', fill: SOFT });
    if (q.tasa === null) return;
    p.line(middle(i), at(q.ls), middle(i), at(q.li), MUNICIPIO, 2); for (const v of [q.li, q.ls]) p.line(middle(i) - 5, at(v), middle(i) + 5, at(v), MUNICIPIO, 2);
    p.out.push(`<circle cx="${r1(middle(i))}" cy="${r1(at(q.tasa))}" r="${r1(size * .44)}" fill="${MUNICIPIO}" stroke="#fff" stroke-width="1.6"/>`);
    p.put(una(q.tasa), middle(i) + size * .7, at(q.tasa) + size * .35, { size, bold: true, halo: true });
  });
  return { middle, at };
}
