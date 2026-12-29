// Every county and every winter in one table. The cold wave page and the Tools page offer it as a zip file with a data dictionary.
import { LICENSE, bundle } from '../assets/download.js';
import { toCsv } from '../heat-waves/save.js';
import { Store, valueOf } from './data.js';
import { winterName } from './exposure.js';
import { longDate } from './words.js';

// The usual definition: the coldest 5% of days, and two or more of them in a row
export const COLUMNS = [['cold_days', 'cold-5'], ['cold_nights', 'night-5'], ['cold_waves', 'waves-5-2'], ['cold_wave_days', 'days-5-2'], ['longest_cold_wave', 'longest-5'], ['nights_32', 'frost'], ['days_32', 'ice'], ['nights_0', 'zero'], ['lowest_temp_f', 'lowest'], ['mean_temp_f', 'mean']];

// What every column means, with Chicago in the winter of 2018-19 as the example
export const DICTIONARY = [
  { column: 'county_fips', meaning: 'The code of the county (FIPS). The first two digits are the state. Use it to join this table to other data.', unit: 'text with 5 digits', values: '01001 to 56045, as of 2020', example: '17031' },
  { column: 'county', meaning: 'The name of the county.', unit: 'text', values: '', example: 'Cook County' },
  { column: 'state', meaning: 'The state, in two letters.', unit: 'text', values: 'the lower 48 states and DC', example: 'IL' },
  { column: 'winter', meaning: 'The winter, with the two years that it lies in. A winter runs from November 1 to March 31.', unit: 'text', values: '1951-52 to now', example: '2018-19' },
  { column: 'winter_end', meaning: 'The year in which the winter ended, as a number to sort and to join by.', unit: 'year', values: '1952 to now', example: '2019' },
  { column: 'cold_days', meaning: 'Days of the winter with a mean temperature under the limit in cold_day_limit_f. The mean is halfway between the low and the high of the day.', unit: 'days', values: '0 to 152' },
  { column: 'cold_nights', meaning: 'Days of the winter with a low under the limit in cold_night_limit_f.', unit: 'days', values: '0 to 152' },
  { column: 'cold_waves', meaning: 'How many cold waves there were. A cold wave is two or more cold days in a row.', unit: 'count', values: '0 or more' },
  { column: 'cold_wave_days', meaning: 'Cold days that were part of a cold wave. A cold day on its own does not count here.', unit: 'days', values: '0 to 152' },
  { column: 'longest_cold_wave', meaning: 'The length of the longest cold wave. It is 0 in a winter without one.', unit: 'days', values: '0, or 2 to 152' },
  { column: 'nights_32', meaning: 'Days of the winter with a low of 32 °F or less, wherever the county is.', unit: 'days', values: '0 to 152' },
  { column: 'days_32', meaning: 'Days of the winter with a high of 32 °F or less, wherever the county is.', unit: 'days', values: '0 to 152' },
  { column: 'nights_0', meaning: 'Days of the winter with a low of 0 °F or less, wherever the county is.', unit: 'days', values: '0 to 152' },
  { column: 'lowest_temp_f', meaning: 'The lowest temperature of the winter.', unit: '°F', values: 'tenths of a degree' },
  { column: 'mean_temp_f', meaning: 'The average of the daily mean temperature over the winter.', unit: '°F', values: 'tenths of a degree' },
  { column: 'cold_day_limit_f', meaning: 'How cold the mean temperature of a day has to be to count as cold in this county. Only 5% of its winter days from 1991 to 2020 were colder. It is the same in every winter.', unit: '°F', values: 'one for each county' },
  { column: 'cold_night_limit_f', meaning: 'How cold the low of a day has to be to count as a cold night in this county. Only 5% of its winter days from 1991 to 2020 had a lower one. It is the same in every winter.', unit: '°F', values: 'one for each county' },
];
const EXAMPLE = ['17031', '2019'];

// Only winters that are over are in the table
export async function everyCounty(store = new Store(new URL('data/', import.meta.url))) {
  const book = await store.index(), values = await Promise.all(COLUMNS.map(([, file]) => store.winters(file))), have = book.closed - book.first + 1;
  const rows = [DICTIONARY.map(d => d.column)];
  for (const c of book.counties) for (let y = 0; y < have; y++) rows.push([c.fips, c.name, c.state, winterName(book.first + y), String(book.first + y), ...values.map((v, k) => String(valueOf(COLUMNS[k][1], v[c.i * book.winters + y]))), String(c.cold[5]), String(c.night[5])]);
  const example = rows.find(r => r[0] === EXAMPLE[0] && r[4] === EXAMPLE[1]) ?? rows[1], dictionary = DICTIONARY.map((d, i) => ({ ...d, example: example[i] }));
  return { name: `cold-waves-by-county-${book.first - 1}-${book.closed}`, csv: toCsv(rows), rows, dictionary, book };
}

export async function forDownload(store) {
  const { name, csv, dictionary, book } = await everyCounty(store);
  return bundle({ csv, dictionary, words: {
    name, license: LICENSE, path: 'cold-waves/', codes: ['county_fips'], title: `Cold waves by county, ${winterName(book.first)} to ${winterName(book.closed)}`,
    about: [`How cold every winter since ${winterName(book.first)} was in ${book.counties.length.toLocaleString('en-US')} counties of the lower 48 states and D.C. One row is one county in one winter.`],
    know: [
      'Each county is compared with itself. A cold day in Miami would be a mild day in Minneapolis. To compare places by the same number, use nights_32, days_32, nights_0 or lowest_temp_f.',
      'A winter runs from November 1 to March 31. Cold days and cold waves only count in those months.',
      book.open ? `The winter of ${winterName(book.last)} is not over and is not in the table. The page has its numbers through ${longDate(book.through)}.` : `The numbers go through ${longDate(book.through)}.`,
      'The temperatures are those of the air in a thermometer shelter. Wind chill is not included.',
      'The counties are those of 2020, also for earlier years. Connecticut has its eight old counties.',
    ],
    sources: ['Temperature: NOAA nClimGrid-Daily, https://doi.org/10.1175/JTECH-D-22-0024.1'],
    also: ['Durre I, Arguez A, Schreck CJ, Squires MF, Vose RS. Daily high-resolution temperature and precipitation fields for the contiguous United States from 1951 to present. J Atmos Ocean Technol. 2022;39(12):1837-1855. https://doi.org/10.1175/JTECH-D-22-0024.1'],
  } });
}
