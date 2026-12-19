// Every county and every summer in one table. The heat page and the Tools page offer it as a zip file with a data dictionary.
import { LICENSE, bundle } from '../assets/download.js';
import { Store } from './data.js';
import { toCsv } from './save.js';
import { longDate } from './words.js';

// The usual definition: the hottest 5% of days, and two or more of them in a row
export const COLUMNS = [['hot_days', 'hot-5'], ['hot_nights', 'night-5'], ['heat_waves', 'waves-5-2'], ['heat_wave_days', 'days-5-2'], ['longest_heat_wave', 'longest-5'], ['days_90', 'over-90'], ['days_100', 'over-100'], ['highest_heat_index', 'highest']];

// What every column means, with Denver in 2012 as the example
export const DICTIONARY = [
  { column: 'county_fips', meaning: 'The code of the county (FIPS). The first two digits are the state. Use it to join this table to other data.', unit: 'text with 5 digits', values: '01001 to 56045, as of 2020', example: '08031' },
  { column: 'county', meaning: 'The name of the county.', unit: 'text', values: '', example: 'Denver County' },
  { column: 'state', meaning: 'The state, in two letters.', unit: 'text', values: 'the lower 48 states and DC', example: 'CO' },
  { column: 'summer', meaning: 'The year of the summer. A summer runs from May 1 to September 30.', unit: 'year', values: '1979 to now', example: '2012' },
  { column: 'hot_days', meaning: 'Days of the summer when the highest heat index went over the limit in hot_day_limit_f. The heat index is what the air feels like with its humidity.', unit: 'days', values: '0 to 153' },
  { column: 'hot_nights', meaning: 'Days of the summer when the lowest temperature stayed over the limit in hot_night_limit_f.', unit: 'days', values: '0 to 153' },
  { column: 'heat_waves', meaning: 'How many heat waves there were. A heat wave is two or more hot days in a row.', unit: 'count', values: '0 or more' },
  { column: 'heat_wave_days', meaning: 'Hot days that were part of a heat wave. A hot day on its own does not count here.', unit: 'days', values: '0 to 153' },
  { column: 'longest_heat_wave', meaning: 'The length of the longest heat wave. It is 0 in a summer without one.', unit: 'days', values: '0, or 2 to 153' },
  { column: 'days_90', meaning: 'Days of the summer with a heat index of 90 °F or more, wherever the county is.', unit: 'days', values: '0 to 153' },
  { column: 'days_100', meaning: 'Days of the summer with a heat index of 100 °F or more, wherever the county is.', unit: 'days', values: '0 to 153' },
  { column: 'highest_heat_index', meaning: 'The highest heat index of the summer.', unit: '°F', values: 'whole degrees' },
  { column: 'hot_day_limit_f', meaning: 'How hot a day has to be to count as hot in this county. Only 5% of its summer days from 1991 to 2020 had a higher heat index. It is the same in every year.', unit: '°F', values: 'one for each county' },
  { column: 'hot_night_limit_f', meaning: 'How warm the lowest temperature of a day has to be to count as a hot night in this county. Only 5% of its summer days from 1991 to 2020 stayed warmer. It is the same in every year.', unit: '°F', values: 'one for each county' },
];
const EXAMPLE = ['08031', '2012'];

export async function everyCounty(store = new Store(new URL('data/', import.meta.url))) {
  const book = await store.index(), values = await Promise.all(COLUMNS.map(([, file]) => store.summers(file)));
  const rows = [DICTIONARY.map(d => d.column)];
  for (const c of book.counties) for (let y = 0; y < book.years; y++) rows.push([c.fips, c.name, c.state, String(book.first + y), ...values.map(v => String(v[c.i * book.years + y])), String(c.heat[5]), String(c.low[5])]);
  const example = rows.find(r => r[0] === EXAMPLE[0] && r[3] === EXAMPLE[1]), dictionary = DICTIONARY.map((d, i) => ({ ...d, example: example[i] }));
  return { name: `heat-waves-by-county-${book.first}-${book.last}`, csv: toCsv(rows), rows, dictionary, book };
}

export async function forDownload(store) {
  const { name, csv, dictionary, book } = await everyCounty(store), open = book.through < `${book.last}-09-30`;
  return bundle({ csv, dictionary, words: {
    name, license: LICENSE, path: 'heat-waves/', codes: ['county_fips'], title: `Heat waves by county, ${book.first} to ${book.last}`,
    about: [`How hot every summer since ${book.first} was in ${book.counties.length.toLocaleString('en-US')} counties of the lower 48 states and D.C. One row is one county in one summer.`],
    know: [
      'Each county is compared with itself. A hot day in Denver would be an ordinary day in Houston. To compare places by the same number, use days_90, days_100 or highest_heat_index.',
      'Hot days and heat waves only count from May to September.',
      open ? `The summer of ${book.last} is not over. Its numbers go through ${longDate(book.through)}.` : `The numbers go through ${longDate(book.through)}.`,
      'On days that felt like 100 °F or more, the heat index here comes out about 1.4 °F too low. Before 1999 the table has about one hot day less per summer than airport records do.',
      'The counties are those of 2020, also for earlier years. Connecticut has its eight old counties.',
    ],
    sources: ['Temperature: NOAA nClimGrid-Daily, https://doi.org/10.1175/JTECH-D-22-0024.1', 'Humidity: gridMET, https://doi.org/10.1002/joc.3413, corrected with airport records from 2010 on'],
    also: ['Durre I, Arguez A, Schreck CJ, Squires MF, Vose RS. Daily high-resolution temperature and precipitation fields for the contiguous United States from 1951 to present. J Atmos Ocean Technol. 2022;39(12):1837-1855. https://doi.org/10.1175/JTECH-D-22-0024.1', 'Abatzoglou JT. Development of gridded surface meteorological data for ecological applications and modelling. Int J Climatol. 2013;33(1):121-131. https://doi.org/10.1002/joc.3413'],
  } });
}
