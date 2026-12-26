// What the rurality finder says. The codes are looked up in match.js.
import { EDITIONS } from './match.js';

export const SOURCE = 'Data: Economic Research Service of the U.S. Department of Agriculture, and the National Center for Health Statistics. Tool: omar-rosales.github.io/rurality';
const PLACE = { county: 'county', zip: 'ZIP code', 2020: '2020 census tract', 2010: '2010 census tract', 2000: '2000 census tract' };
export const NCHS = { 1: 'Large central metro', 2: 'Large fringe metro', 3: 'Medium metro', 4: 'Small metro', 5: 'Micropolitan', 6: 'Noncore' };
export const RUCA_TEXT = { 1: 'Metropolitan area core', 2: 'Metropolitan area, high commuting', 3: 'Metropolitan area, low commuting', 4: 'Micropolitan area core', 5: 'Micropolitan area, high commuting', 6: 'Micropolitan area, low commuting', 7: 'Small town core', 8: 'Small town, high commuting', 9: 'Small town, low commuting', 10: 'Rural area', 99: 'Not coded' };
export const FAR_TEXT = { 0: 'Not frontier or remote', 1: 'Level 1', 2: 'Level 2', 3: 'Level 3', 4: 'Level 4, the most remote' };
const list = years => years.join(', ').replace(/, (\d+)$/, ' and $1');

export function methods({ way, choice, same }) {
  const when = choice === 'newest' ? 'the most recent edition of each classification' : `the edition of each classification that was made from the census at the start of the decade of ${same ? 'the study year' : 'the year of each record'}`;
  const county = `the Rural-Urban Continuum Codes (editions of ${list(EDITIONS.rucc)}) and the Urban Influence Codes (${list(EDITIONS.uic)}) of the Economic Research Service of the U.S. Department of Agriculture, and the Urban-Rural Classification Scheme for Counties of the National Center for Health Statistics (${list(EDITIONS.nchs)})`;
  if (way === 'county') return `Counties were classified with ${county}. Each record received ${when}. Counties with codes 1 to 3 of the Rural-Urban Continuum Codes (0 to 3 before 2003) were considered metropolitan. Codes were added with the rurality finder of Rosales (https://omar-rosales.github.io/rurality/).`;
  if (way === 'zip') return `ZIP codes were classified with the Rural-Urban Commuting Area codes (ZIP code files of 2010 and 2020) and the Frontier and Remote Area codes (2000, 2010 and 2020) of the Economic Research Service of the U.S. Department of Agriculture. Each record received ${choice === 'newest' ? 'the most recent edition' : `the edition of the decade of ${same ? 'the study year' : 'its year'}, with the 2010 commuting area file for years before 2020`}. Primary codes 1 to 3 were grouped as metropolitan, 4 to 6 as micropolitan, 7 to 9 as small town and 10 as rural. Codes were added with the rurality finder of Rosales (https://omar-rosales.github.io/rurality/).`;
  return `Census tracts were classified with the Rural-Urban Commuting Area codes of the Economic Research Service of the U.S. Department of Agriculture for the ${PLACE[way]}s${way === '2000' ? '' : `, and with its Frontier and Remote Area codes of ${way}`}. Primary codes 1 to 3 were grouped as metropolitan, 4 to 6 as micropolitan, 7 to 9 as small town and 10 as rural. The county of each tract was classified with ${county}, and each record received ${when}. Codes were added with the rurality finder of Rosales (https://omar-rosales.github.io/rurality/).`;
}

export function summary(good, way) {
  const n = good.length, count = k => k.toLocaleString('en-US');
  if (way === 'county') { const non = good.filter(r => r.cells[2] === 'nonmetro').length; return `${count(non)} of them ${non === 1 ? 'is' : 'are'} in nonmetropolitan counties.`; }
  const rural = good.filter(r => r.cells[2] === 'rural' || r.cells[2] === 'small town').length;
  return `${count(rural)} of ${count(n)} ${rural === 1 ? 'is' : 'are'} in a small town or a rural area.`;
}
