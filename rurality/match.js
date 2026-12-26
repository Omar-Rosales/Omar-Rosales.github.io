// Rural and urban codes for the rows of a list: the county codes of USDA and NCHS, and USDA's codes for census tracts and ZIP codes.
// Nothing is estimated. Every number is the one in the source file of the edition that the row receives. rurality.py does the same in Python.
export const EDITIONS = { rucc: [1974, 1983, 1993, 2003, 2013, 2023], uic: [1993, 2003, 2013, 2024], nchs: [1990, 2006, 2013, 2023], zipRuca: [2010, 2020], zipFar: [2000, 2010, 2020] };
export const NAMES = { rucc: 'Rural-Urban Continuum Code', uic: 'Urban Influence Code', nchs: 'NCHS Urban-Rural Classification', ruca: 'Rural-Urban Commuting Area code', far: 'Frontier and Remote level' };
// Counties that got another code. A row is looked up under its own code first, then under the newer one, then under the older one.
export const FORWARD = { 12025: '12086', 46113: '46102', '02270': '02158', 51515: '51019', 51560: '51005', 51780: '51083', 30113: '30031', '02201': '02198' };
export const BACK = { 12086: '12025', 46102: '46113', '02158': '02270', '02063': '02261', '02066': '02261', '02275': '02280', '02195': '02280', '02230': '02232', '02105': '02232', '02198': '02201' };

/**
 * The edition for a year: the one that was made from the census at the start of the decade of that year.
 * A year before the first edition gets the first one, and a year after the last gets the last. choice 'newest' always gives the last.
 */
export function editionOf(kind, year, choice = 'year') {
  const list = EDITIONS[kind];
  if (choice === 'newest' || year == null || Number.isNaN(year)) return list.at(-1);
  const decade = Math.floor(year / 10) * 10;
  return list.find(e => Math.floor(e / 10) * 10 === decade) ?? (decade < list[0] ? list[0] : list.at(-1));
}
// Four groups of the primary commuting code, with USDA's names for them
export const groupOf = code => (code >= 1 && code <= 3 ? 'metropolitan' : code >= 4 && code <= 6 ? 'micropolitan' : code >= 7 && code <= 9 ? 'small town' : code === 10 ? 'rural' : '');
// Codes 0 to 3 are metropolitan counties in the editions of 1974 to 1993, and codes 1 to 3 since 2003
export const metroOf = code => (code == null ? '' : code <= 3 ? 'metro' : 'nonmetro');
export const second = v => (v == null ? '' : (v / 10).toFixed(1));

const COUNTY = [
  ['rucc', 'Rural-Urban Continuum Code of the county, from USDA. 1 to 3 are metropolitan and 4 to 9 are nonmetropolitan. The editions of 1974 to 1993 also have 0'],
  ['rucc_edition', 'Edition of the Rural-Urban Continuum Codes that the row received'],
  ['metro', 'metro or nonmetro, from the Rural-Urban Continuum Code'],
  ['uic', 'Urban Influence Code of the county, from USDA. The scale has 9 codes in the editions of 1993 and 2024 and 12 codes in 2003 and 2013'],
  ['uic_edition', 'Edition of the Urban Influence Codes that the row received'],
  ['nchs', 'NCHS Urban-Rural Classification of the county, from 1 (large central metro) to 6 (noncore)'],
  ['nchs_edition', 'Edition of the NCHS classification that the row received'],
];
const RUCA = [
  ['ruca', 'Primary Rural-Urban Commuting Area code, from 1 (metropolitan core) to 10 (rural). 99 is a place that was not coded'],
  ['ruca_secondary', 'Secondary Rural-Urban Commuting Area code, such as 4.1, which adds the second largest commuting flow'],
  ['ruca_group', 'metropolitan (1 to 3), micropolitan (4 to 6), small town (7 to 9) or rural (10), from the primary code'],
  ['ruca_edition', 'Edition of the commuting area codes, which is the census that they were made from'],
];
const NOTE = ['rural_note', 'Empty when the row has codes. Otherwise the reason, or what is missing'];
export const COLUMNS = {
  county: [...COUNTY, NOTE],
  tract: [...RUCA, ['far_level', 'Frontier and Remote level of the tract, from 0 (not remote) to 4 (the most remote level that applies). Empty for tracts of 2000'], ...COUNTY.map(([n, m]) => [n, m.replace('of the county', 'of the county that holds the tract')]), NOTE],
  zip: [...RUCA, ['far_level', 'Frontier and Remote level of the ZIP code, from 0 (not remote) to 4 (the most remote level that applies)'], ['far_edition', 'Edition of the Frontier and Remote codes that the row received'], NOTE],
};
export const columnsOf = way => COLUMNS[way === 'county' || way === 'zip' ? way : 'tract'];

const index = (store, name) => store.json(name).then(file => { file.at ??= new Map(file.ids.map((id, i) => [id, i])); return file; });
/** The codes of one county in the editions for a year: { cells: [7 values], found } */
export function countyCodes(counties, code, year, choice) {
  counties.at ??= new Map(counties.ids.map((id, i) => [id, i]));
  const tries = [code, FORWARD[code], BACK[code]].filter(Boolean).map(c => counties.at.get(c)).filter(i => i !== undefined);
  const pick = kind => { const edition = editionOf(kind, year, choice), list = counties[`${kind}${edition}`], i = tries.find(k => list[k] != null); return [i === undefined ? null : list[i], edition]; };
  const [rucc, r] = pick('rucc'), [uic, u] = pick('uic'), [nchs, n] = pick('nchs'), missing = [rucc == null && `Continuum Code of ${r}`, uic == null && `Urban Influence Code of ${u}`, nchs == null && `NCHS code of ${n}`].filter(Boolean);
  return { found: tries.length > 0, cells: [rucc ?? '', r, metroOf(rucc), uic ?? '', u, nchs ?? '', n], missing };
}
const missed = list => (list.length ? `no ${list.join(', ')} for this county` : '');

/** Adds the codes to every row: sets r.cells, or r.note when the place is not in any file. rows: [{ code, year }], way: 'county', 'zip', '2000', '2010' or '2020'. */
export async function addRurality({ rows, way, choice = 'year', store, old = c => c, tell = () => {} }) {
  tell('Getting the codes');
  const counties = await index(store, 'counties.gz');
  if (way === 'county') {
    for (const r of rows) { if (r.note) continue; const c = countyCodes(counties, r.code, r.year, choice); if (!c.found) r.note = 'code'; else r.cells = [...c.cells, missed(c.missing)]; }
    return rows;
  }
  if (way === 'zip') {
    const zips = await index(store, 'zips.gz');
    for (const r of rows) {
      if (r.note) continue;
      const i = zips.at.get(r.code); if (i === undefined) { r.note = 'code'; continue; }
      const e = editionOf('zipRuca', r.year, choice), f = editionOf('zipFar', r.year, choice), ruca = zips[`ruca${e}`][i], far = zips[`far${f}`][i];
      r.cells = [ruca?.[0] ?? '', second(ruca?.[1]), groupOf(ruca?.[0]), e, far ?? '', f, [ruca == null && `no commuting area code of ${e}`, far == null && `no Frontier and Remote code of ${f}`].filter(Boolean).join(', ')];
    }
    return rows;
  }
  const states = [...new Set(rows.filter(r => !r.note).map(r => r.code.slice(0, 2)))], files = new Map();
  await Promise.all(states.map(async s => { try { files.set(s, await index(store, `tracts/${way}/${s}.gz`)); } catch (error) { if (error.status !== 404) throw error; } }));
  // Connecticut's tracts kept their six digits when planning regions replaced its counties, and USDA lists them under the counties
  const connecticut = files.get('09'), bySix = connecticut && new Map(connecticut.ids.map((id, i) => [id.slice(5), i]));
  for (const r of rows) {
    if (r.note) continue;
    const file = files.get(r.code.slice(0, 2)), five = r.code.slice(0, 5), swap = c => (c ? file?.at.get(c + r.code.slice(5)) : undefined);
    const i = file?.at.get(r.code) ?? file?.at.get(old(r.code, way)) ?? swap(FORWARD[five]) ?? swap(BACK[five]) ?? (r.code.startsWith('091') ? bySix?.get(r.code.slice(5)) : undefined);
    if (i === undefined) { r.note = 'code'; continue; }
    const county = countyCodes(counties, file.ids[i].slice(0, 5), r.year, choice);
    r.cells = [file.ruca[i] ?? '', second(file.second[i]), groupOf(file.ruca[i]), +way, file.far[i] ?? '', ...county.cells, missed(county.missing)];
  }
  return rows;
}
