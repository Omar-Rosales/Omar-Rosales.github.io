// Adds the estimated use of pesticides to every row of a list. The county is the smallest place that the estimates have,
// so a census tract or a ZIP code gets the numbers of its county. pesticide_use.py does the same in Python.
import { cap, readCompound, slug, summary } from './read.js';

// Alaska, Hawaii and the territories have no estimates
const OUTSIDE = /^(02|15|60|66|69|72|78)/;
export const windowOf = (year, choice) => choice === 'same' ? [year, year] : [year - +choice, year - 1];
// The columns for the chosen pesticides: [name, what it means]
export const columns = picked => [...picked.flatMap(p => { const s = slug(p.name), n = cap(p.name); return [[`${s}_low_kg`, `${n}: the low estimate of the amount applied to crops in the county, in kilograms a year`], [`${s}_high_kg`, `${n}: the high estimate, in kilograms a year`],
  [`${s}_kg_km2`, `${n}: the high estimate per square kilometer of land in the county`], [`${s}_rank`, `${n}: share of the other counties of the lower 48 states with less of it per square kilometer, from 0 to 100`], [`${s}_years_used`, `${n}: how many of the years have estimates`]]; }),
['pesticide_county', 'The county that the numbers are from'], ['pesticide_years', 'The years that were averaged'], ['pesticide_note', 'Why a row has no numbers']];
const span = ([a, b]) => a === b ? String(a) : `${a}-${b}`;
export const cells = (r, picked) => [...picked.flatMap((_, k) => { const s = r.parts[k]; return s.used ? [s.low.toFixed(1), s.high.toFixed(1), s.density.toFixed(4), s.rank.toFixed(1), s.used] : ['', '', '', '', 0]; }), r.county, span(r.span), ''];

// rows: [{ code, year, note }] from the list reader. way: what the codes are. picked: [{ id, name }] from the index. land: the lookup of landOf.
export async function addPesticides({ rows, way, choice, picked, land, store, old = c => c, toTracts, changed = {}, tell = () => {} }) {
  const files = []; for (const [k, p] of picked.entries()) { tell(`Reading pesticide ${k + 1} of ${picked.length}`); files.push(readCompound(await store.bytes(`compounds/${p.id}.gz`))); }
  const tracts = way === 'zip' ? await toTracts(rows, way) : null;
  rows.forEach((r, i) => {
    if (r.note) return; const five = way === 'county' ? r.code : way === 'zip' ? tracts[i]?.slice(0, 5) : old(r.code, way).slice(0, 5), county = five === undefined ? undefined : changed[five] ?? five;
    if (county === undefined) { r.note = 'code'; return; } if (!land.has(county)) { r.note = OUTSIDE.test(county) ? 'place' : 'code'; return; }
    r.county = county; r.span = windowOf(r.year, choice); r.parts = files.map(f => summary(f, county, r.span, land));
    if (!r.parts.some(s => s.used)) { r.note = 'range'; return; } r.cells = cells(r, picked);
  });
}
