// Every sentence and name on the page
export const count = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const full = c => `${c.name}, ${c.state}`;
export const period = year => `${year - 4} to ${year}`;

const dollars = v => `$${Math.round(v).toLocaleString('en-US')}`, percent = v => `${v < 1 && v > 0 ? v.toFixed(1) : Math.round(v)}%`;
// In the order of the index. say turns the number behind the index into one that people can read.
export const MEASURES = {
  median_income: { name: 'Median household income', say: v => v > 250000 ? 'over $250,000' : dollars(v) },
  // The index uses a logarithm of how many low incomes there are for each high one
  income_disparity: { name: 'Low incomes for each high one', say: v => (Math.exp(v) / 100).toFixed(1) },
  poverty: { name: 'Households in poverty', say: percent },
  poverty_150: { name: 'People in or near poverty', say: percent },
  no_diploma: { name: 'Adults with no high school diploma', say: percent },
  bachelors: { name: 'Adults with a bachelor’s degree', say: percent },
  white_collar: { name: 'Workers in white-collar jobs', say: percent },
  unemployment: { name: 'Unemployment', say: v => `${v.toFixed(1)}%` },
  median_home_value: { name: 'Median home value', say: dollars },
  median_rent: { name: 'Median rent', say: dollars },
  median_mortgage: { name: 'Median cost with a mortgage', say: dollars },
  home_ownership: { name: 'Homes owned by the people in them', say: percent },
  single_parents: { name: 'Single-parent households', say: percent },
  no_vehicle: { name: 'Households without a car', say: percent },
  no_connection: { name: 'Households without internet', early: 'Households without a phone', say: v => `${v.toFixed(1)}%` },
  no_plumbing: { name: 'Homes without full plumbing', say: v => `${(Math.exp(v) > 100 ? 100 : Math.exp(v)).toFixed(1)}%` },
  crowding: { name: 'Crowded homes', say: v => `${v.toFixed(1)}%` },
};
export const PHONES = 2016;   // through this release, phones stand in for internet
export const nameOf = (key, year) => year <= PHONES && MEASURES[key].early ? MEASURES[key].early : MEASURES[key].name;

export function answer(name, rank, year, total) {
  const when = `from ${period(year)}`;
  if (rank === 0) return `${name} was among the <b>least deprived</b> counties in the country ${when}. It ranks <b>0 out of 100</b>.`;
  if (rank === 100) return `${name} was among the <b>most deprived</b> counties in the country ${when}. It ranks <b>100 out of 100</b>.`;
  return `${name} ranks <b>${rank} out of 100</b> ${when}. It was more deprived than ${rank}% of the counties in the country.`;
}
export function change(ranks, year) {
  const first = ranks[0], now = ranks.find(r => r.year === year); if (!now || now === first) return '';
  const off = now.rank - first.rank, most = `From ${period(first.year)}`;
  return Math.abs(off) < 5 ? `${most} it ranked ${first.rank}, so it has hardly moved.` : `${most} it ranked ${first.rank}. Compared with other counties it became ${off > 0 ? 'more' : 'less'} deprived.`;
}
// tracts: [{ rank }] of the county
export const share = (tracts, test) => tracts.length ? `${Math.round(100 * tracts.filter(test).length / tracts.length)}%` : '';
export const TOP = t => t.groups[1] === 5, BOTTOM = t => t.groups[1] === 1;   // the fifths of the country
export const mapText = (name, tracts) => !tracts.length ? `No tract of ${name} is ranked in these years.` : tracts.length === 1 ? `${name} is a single census tract. It ranks ${tracts[0].rank} out of 100 among all tracts in the country.` : `Each shape is a census tract, a neighborhood of about 4,000 people. ${name} has ${count(tracts.length, 'tract')}. ${tracts.filter(TOP).length === 0 ? 'None of them is' : tracts.filter(TOP).length === 1 ? 'One of them is' : `${tracts.filter(TOP).length} of them are`} among the most deprived fifth of the country.`;
export const countryText = year => `Each dot has the color of the county under it, ${period(year)}. Choose one to see its census tracts.`;
export function tractName(code) { const n = code.slice(-6); return `${+n.slice(0, 4)}${n.slice(4) === '00' ? '' : '.' + n.slice(4)}`; }
// The note over the map. The numbers stand in two columns, so that the country and the state can be compared.
export const tractText = (code, v, state) => `<b>Census tract ${tractName(code)}</b>${v ? `<table><thead><tr><td></td><th scope="col">U.S.</th><th scope="col">${state}</th></tr></thead><tbody>${[['Rank, 0 to 100', v.rank, v.stateRank], ...['Quartile', 'Quintile', 'Decile'].map((name, i) => [name, v.groups[i], v.stateGroups[i]])].map(([name, a, b]) => `<tr><th scope="row">${name}</th><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>` : '<br>Not ranked, because nobody lives there<br>'}Code ${code}`;

export const SOURCE = 'Source: omar-rosales.github.io/deprivation-index, with data from the American Community Survey and the ReADI method of Gladish and others (2026).';
const LEVEL = { county: 'counties', tract: 'census tracts', block_group: 'census block groups' };
// For the methods section of a paper
export function methods({ level, rule, one, years, census, first, last }) {
  const which = one ? `for ${period(one).replace(' to ', '–')}` : rule === 'ending' ? 'for the five-year period that ended in the year of each record' : 'for the five-year period centered on the year of each record';
  return `We measured neighborhood deprivation with the Reproducible Area Deprivation Index (ReADI), which combines 17 measures of income, education, employment and housing from the American Community Survey (Gladish et al., 2026). We took the index of ${LEVEL[level]} ${which} from the Deprivation Index tool (Rosales, 2026, omar-rosales.github.io/deprivation-index), which follows the ReADI method for every five-year release from ${period(first).replace(' to ', '–')} to ${period(last).replace(' to ', '–')}.${one ? '' : level === 'county' ? ' A record outside those periods got the nearest one.' : ` The codes are those of the ${census} census, and a record outside the years with those codes got the nearest period.`} The index ranks ${LEVEL[level]} of the 50 states and the District of Columbia from 0 (least deprived) to 100 (most deprived). Through 2012–2016 it counts households without a phone, and from 2013–2017 on households without internet.`;
}
