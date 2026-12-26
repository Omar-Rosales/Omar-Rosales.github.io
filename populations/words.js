// What the county population finder says. The numbers come from pop.js.
import { GROUPS } from './pop.js';

export const count = n => Math.round(n).toLocaleString('en-US');
export const SOURCE = 'U.S. county population data, 1990 to 2024, 19 age groups, bridged-race estimates adjusted for the hurricanes of 2005, SEER Program, National Cancer Institute, released February 2026. https://seer.cancer.gov/popdata/';
const SEX = { both: '', male: 'male ', female: 'female ' }, WHO = { all: 'residents', nhw: 'non-Hispanic White residents', nhb: 'non-Hispanic Black residents', nhaian: 'non-Hispanic American Indian or Alaska Native residents', nhapi: 'non-Hispanic Asian or Pacific Islander residents', hisp: 'Hispanic residents' };
export const who = (sex, group) => `${SEX[sex]}${WHO[group]}`;
const span = (from, to) => (from === to ? `in ${from}` : `from ${from} to ${to}`);

/** The headline: person-years, and the average of a year */
export function summary({ place, from, to, sex, group, total, years }) {
  if (!years) return `NCI’s file has no numbers for ${place} ${span(from, to)}.`;
  const one = years === 1 && from === to;
  return one ? `${place} had ${count(total)} ${who(sex, group)} in ${from}.` : `${place} had ${count(total)} person-years of ${who(sex, group)} ${span(from, to)}, which is an average of ${count(total / years)} people a year.`;
}

export function methods({ place, from, to, sex, group }) {
  return `Populations ${span(from, to)} for ${place}${sex === 'both' && group === 'all' ? '' : ` (${who(sex, group)})`} by age group were taken from the U.S. county population estimates of the Surveillance, Epidemiology, and End Results (SEER) Program of the National Cancer Institute (1990 to 2024, bridged-race estimates adjusted for the population shifts after Hurricanes Katrina and Rita, released February 2026), in which the estimates for 2010 to 2019 are the intercensal estimates of Woods & Poole Economics${from === to ? '' : ', and were summed over the years as person-years'}. They were retrieved with the county population finder of Rosales (https://omar-rosales.github.io/populations/).`;
}
export const groupNames = GROUPS;

export const DICTIONARY = [
  { column: 'county', meaning: 'County code, as you chose it.', unit: 'text', values: '5 digits', example: '08031' },
  { column: 'name', meaning: 'Name of the county.', unit: 'text', values: '', example: 'Denver County' },
  { column: 'year', meaning: 'Year of the estimate, which refers to July 1.', unit: 'year', values: '1990 to 2024', example: '2020' },
  { column: 'sex', meaning: 'Sex.', unit: 'text', values: 'male or female', example: 'female' },
  { column: 'group', meaning: 'Race and Hispanic origin of the people counted.', unit: 'text', values: 'all, nhw, nhb, nhaian, nhapi or hisp', example: 'all' },
  { column: 'age', meaning: 'Age group, in the 19 groups of cancer statistics.', unit: 'years', values: '0, 1-4, 5-9 and so on to 85+', example: '65-69' },
  { column: 'people', meaning: 'People of that county, year, sex, group and age, as a sum of the lines of NCI’s file.', unit: 'people', values: '0 or more', example: '15142' },
];
