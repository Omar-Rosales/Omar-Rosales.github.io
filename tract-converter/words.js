// What the page says about census tracts
export const SOURCE = 'Data: U.S. Census Bureau, worked out from census blocks. Chart: omar-rosales.github.io/tract-converter';
export const KINDS = { same: ['Still the same', '#5a4f96'], split: ['Part of a split', '#2fb29a'], merged: ['Merged', '#fde725'], redrawn: ['Redrawn', '#ff9d5c'] };
// 48201311500 is tract 3115, and 48201310102 is tract 3101.02
export const tractName = id => `${+id.slice(5, 9)}${id.slice(9) === '00' ? '' : '.' + id.slice(9)}`;
const n = v => Math.round(v).toLocaleString('en-US'), percent = v => v > 0 && v < .01 ? 'under 1%' : v < 1 && v > .99 ? 'over 99%' : `${Math.round(v * 100)}%`;
const and = list => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

export const answer = (c, old, now, [a, b]) => old === now ? `${c.name} had <b>${n(old)} ${old === 1 ? 'tract' : 'tracts'}</b> in ${a}, and as many in ${b}.` : `${c.name} went from <b>${n(old)} ${old === 1 ? 'tract' : 'tracts'}</b> in ${a} to <b>${n(now)}</b> in ${b}.`;
export function records(list, country) {
  const all = list.reduce((s, t) => s + t.people, 0), same = list.filter(t => t.kind === 'same').reduce((s, t) => s + t.people, 0) / (all || 1), us = percent(country);
  return same > .995 ? `Nothing changed for anyone there. In the whole country, ${us} of people live in a tract that is still the same.` : `${same < .005 ? 'None' : percent(same)} of its people live in a tract that is still the same. In the whole country it is ${us}.`;
}
// One tract: what it was made from. others is how many parts its old tract has.
export function tract(t, [a, b], others) {
  const name = `Tract ${tractName(t.code)}`, o = t.from, first = `${tractName(o[0][0])}`;
  if (t.kind === 'same') return o[0][0] === t.code ? `${name} is the same as in ${a}.` : `${name} is tract ${first} of ${a} with a new number.`;
  if (t.kind === 'split') return `${name} is one of ${others} parts of tract ${first}. ${percent(o[0][2])} of the people of that tract lived here in ${a}.`;
  if (t.kind === 'merged') return `${name} was put together from tracts ${and(o.map(p => tractName(p[0])))}.`;
  const shown = o.slice(0, 4), rest = o.length - shown.length, parts = shown.map((p, i) => `${percent(p[1])} ${i ? 'in tract' : 'live in what was tract'} ${tractName(p[0])}`);
  return `${name} has new borders. Of its people, ${and(rest ? [...parts, `the others in ${rest} more`] : parts)}.`;
}
export const mapText = (c, [a, b]) => `Every tract of ${b} has the color of what happened to it. White lines are the borders of ${a}.`;
export const ROLES = { count: 'Count', rate: 'Rate or average', apart: 'Keep rows apart', leave: 'Leave out' };

export const reading = (rows, tracts, kind, list) => `${rows.toLocaleString('en-US')} ${rows === 1 ? 'row' : 'rows'} with ${tracts.toLocaleString('en-US')} different ${kind}. ${list ? 'It looks like a list with one row for each person or event.' : 'It looks like a table with one row for each tract.'}`;
export const done = (from, to, b, list) => list ? `${from.toLocaleString('en-US')} ${from === 1 ? 'row has' : 'rows have'} a tract of ${b} now.` : `${from.toLocaleString('en-US')} ${from === 1 ? 'tract' : 'tracts'} became ${to.toLocaleString('en-US')}.`;
// What people should know about their result
export function remarks({ missing, blank, partly, unsure, totals, forward, b }) {
  const out = []; if (totals) out.push(totals);
  if (missing) out.push(`${missing.toLocaleString('en-US')} ${missing === 1 ? 'code is' : 'codes are'} not in that census, or nobody lived there. ${missing === 1 ? 'It was' : 'They were'} left out.`);
  if (blank) out.push(`${blank.toLocaleString('en-US')} ${blank === 1 ? 'cell is' : 'cells are'} empty or not a number, and ${blank === 1 ? 'counts' : 'count'} as missing.`);
  if (partly) out.push(`For ${partly.toLocaleString('en-US')} ${partly === 1 ? 'tract' : 'tracts'}, some of the people come from tracts without a number in your table. The column people_covered says how many it covers.`);
  if (unsure) out.push(`For ${unsure.toLocaleString('en-US')} ${unsure === 1 ? 'row' : 'rows'}, the old tract was divided so evenly that the choice of the new one is close to a coin toss. The column tract_share shows it.`);
  return out.join(' ');
}
const cite = 'census tract converter (Rosales, 2026)';
export function methods({ a, b, list, counts, rates }) {
  const [old, now] = a < b ? [a, b] : [b, a], where = a < b ? `in ${a}` : `in ${a}`;
  if (list) return `The ${a} census tract of each record was replaced by the ${b} tract where most of its residents lived, with the ${cite}. The tool works out where residents lived from census blocks and the Census Bureau’s block relationship files.`;
  return `Data by ${a} census tract were moved to ${b} census tracts with the ${cite}, which works out from census blocks and the Census Bureau’s block relationship files how many residents each pair of tracts shares.${counts ? ` Counts were divided among the ${b} tracts in proportion to the residents of the ${a} tract who lived in each of them ${where}.` : ''}${rates ? ` Rates and averages were combined as means weighted by the same numbers of residents.` : ''}`;
}
