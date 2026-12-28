// Every county and every year in one table, put together from the files of the six tools. The page offers it as a zip file.
// Each number is read with the code of its own tool, so the table always agrees with the tools.
import { bundle } from '../assets/download.js';
import { STATES } from '../deprivation-index/data.js';
import { place, span } from '../deprivation-index/match.js';
import { closest } from '../drive-times/match.js';
import { toCsv } from '../heat-waves/save.js';
import { everyCounty } from '../heat-waves/table.js';
import { rank } from '../light-at-night/match.js';
import { count, firstOf } from '../smoke-days/match.js';

const HEAT = ['hot_days', 'hot_nights', 'heat_waves', 'heat_wave_days', 'longest_heat_wave', 'days_90', 'days_100', 'highest_heat_index'];
export const ODBL = 'This file is under the Open Database License (ODbL) 1.0, because the drive times follow the streets of OpenStreetMap. You may use, change and share it, also in commercial work, if you credit Omar Rosales as below and OpenStreetMap contributors. A database that you make from it and publish has to keep the same license. The other columns are also in the files of their own tools under CC BY 4.0. https://opendatacommons.org/licenses/odbl/1-0/';
export const DICTIONARY = [
  { column: 'county_fips', meaning: 'The code of the county (FIPS). The first two digits are the state. Use it to join this table to other data.', unit: 'text with 5 digits', values: 'counties as of 2020', example: '08031' },
  { column: 'county', meaning: 'The name of the county.', unit: 'text', values: '', example: 'Denver County' }, { column: 'state', meaning: 'The state, in two letters.', unit: 'text', values: '50 states and DC', example: 'CO' },
  { column: 'year', meaning: 'The calendar year. For heat it is the summer of that year, from May 1 to September 30.', unit: 'year', values: '', example: '2020' }, { column: 'people_2020', meaning: 'People who lived in the county in the 2020 census.', unit: 'people', values: '', example: '715522' },
  { column: 'hot_days', meaning: 'Days of the summer when the heat index went over the limit of the county, which only 5% of its summer days exceed. Lower 48 states only.', unit: 'days', values: '0 to 153' }, { column: 'hot_nights', meaning: 'Days of the summer when the lowest temperature stayed over the limit of the county.', unit: 'days', values: '0 to 153' },
  { column: 'heat_waves', meaning: 'Heat waves in the summer. A heat wave is two or more hot days in a row.', unit: 'count', values: '0 or more' }, { column: 'heat_wave_days', meaning: 'Hot days that were part of a heat wave.', unit: 'days', values: '0 to 153' }, { column: 'longest_heat_wave', meaning: 'The length of the longest heat wave of the summer.', unit: 'days', values: '0, or 2 to 153' },
  { column: 'days_90', meaning: 'Days of the summer with a heat index of 90 °F or more.', unit: 'days', values: '0 to 153' }, { column: 'days_100', meaning: 'Days of the summer with a heat index of 100 °F or more.', unit: 'days', values: '0 to 153' }, { column: 'highest_heat_index', meaning: 'The highest heat index of the summer.', unit: '°F', values: 'whole degrees' },
  { column: 'smoke_days', meaning: 'Days of the year with medium or heavy wildfire smoke over at least half of the residents.', unit: 'days', values: '0 to 366, from 2011 on' }, { column: 'heavy_smoke_days', meaning: 'Days of the year with heavy smoke.', unit: 'days', values: '0 to 366' }, { column: 'any_smoke_days', meaning: 'Days of the year with smoke of any density.', unit: 'days', values: '0 to 366' },
  { column: 'smoke_days_known', meaning: 'Days of the year that NOAA has a smoke file for. In the current year it is the number of days so far.', unit: 'days', values: '0 to 366' },
  { column: 'pm25', meaning: 'Fine particles (PM2.5) in the air where the average resident lives, as the average of the year.', unit: 'micrograms per cubic meter', values: '0 or more, for 2000 to 2024' }, { column: 'pm25_rank', meaning: 'Share of all people in the country who lived in a census tract with less PM2.5 in that year.', unit: 'percent', values: '0 to 100' },
  { column: 'light', meaning: 'Light at night where the average resident lives, from the measured record.', unit: 'nanowatts per square centimeter and steradian', values: '0 or more, for 2012 to 2024' }, { column: 'light_rank', meaning: 'Share of all people in the country who lived in a darker census tract in that year, from the measured record.', unit: 'percent', values: '0 to 100' },
  { column: 'light_long_rank', meaning: 'The same rank from the long record, which is coarser.', unit: 'percent', values: '0 to 100, from 1992 on, without 2009' },
  { column: 'readi_us_rank', meaning: 'Rank of the county by the Reproducible Area Deprivation Index among all counties, for the five years that end with this year.', unit: 'percent', values: '0 (least deprived) to 100 (most deprived), from 2009 on' }, { column: 'readi_state_rank', meaning: 'The same rank among the counties of its state.', unit: 'percent', values: '0 to 100' }, { column: 'readi_years', meaning: 'The five years that the index describes.', unit: 'years', values: '' },
  { column: 'drive_minutes', meaning: 'Minutes by car to the closest NCI-designated cancer center among those designated on December 31 of this year, averaged over the residents of the county.', unit: 'minutes', values: '0 or more, from 1985 on' }, { column: 'drive_miles', meaning: 'Miles on the road of that drive.', unit: 'miles', values: '0 or more' }, { column: 'closest_center', meaning: 'The name of that center.', unit: 'text', values: '' },
];

// sources: { heat: the store of the heat wave finder, smoke, air, light, drive: { book, counts, store }, readi: { book, store }, counties: { ids, names, people } }
export async function countyTable({ heat, smoke, air, light, drive, readi, counties }) {
  const hot = await everyCounty(heat), heatOf = new Map(hot.rows.slice(1).map(r => [r[0] + r[3], r.slice(4, 4 + HEAT.length)])), first = hot.book.first, last = Math.max(hot.book.last, smoke.book.last, light.book.last, drive.book.last);
  const days = new Map(await Promise.all(Array.from({ length: smoke.book.last - smoke.book.first + 1 }, async (_, i) => [smoke.book.first + i, await smoke.store.bytes(`days/counties/${smoke.book.first + i}.gz`)])));
  const releases = new Map(await Promise.all(readi.book.levels.county.map(async y => [y, { list: await readi.store.areas('county', readi.book.census[y]), ...await readi.store.release('county', y) }])));
  const blank = n => Array(n).fill(''), steps = y => light.book.steps[y - light.book.measured[0]], measured = light.counts.layers.light, long = light.counts.layers.long, particles = air.counts.layers.pm, rows = [DICTIONARY.map(d => d.column)];
  counties.ids.forEach((fips, i) => {
    const k = { smoke: smoke.counts.find(fips), air: air.counts.find(fips), light: light.counts.find(fips), drive: drive.counts.find(fips) };
    for (let y = first; y <= last; y++) {
      const row = [fips, counties.names[i], STATES[fips.slice(0, 2)][0], String(y), String(counties.people[i]), ...(heatOf.get(fips + y) ?? blank(HEAT.length))];
      const b = days.get(y);
      if (b && k.smoke >= 0) { const size = b.length / smoke.counts.ids.length, start = firstOf(y), c = count(start + size - 1, [0, size - 1], d => b[k.smoke * size + d - start]); row.push(c.medium, c.heavy, c.any, c.known); } else row.push(...blank(4));
      const pm = k.air < 0 || y < air.book.first || y > air.book.last ? null : particles.at(k.air, y); row.push(pm === null ? '' : pm.toFixed(2), pm === null ? '' : rank(pm, air.book.steps[y - air.book.first]).toFixed(1));
      const v = k.light < 0 ? null : measured.at(k.light, y), l = k.light < 0 ? null : long.at(k.light, y); row.push(v === null ? '' : v, v === null ? '' : rank(v, steps(y)).toFixed(1), l === null ? '' : l);
      const t = releases.get(y), at = t ? place(t.list, fips) : -1, us = at < 0 ? 255 : t.rank[at]; row.push(...(us >= 254 ? blank(2) : [us, t.stateRank[at] >= 254 ? '' : t.stateRank[at]]), us >= 254 ? '' : span(y));
      const near = k.drive < 0 ? 'none' : closest(drive.counts, k.drive, y, drive.book); row.push(...(typeof near === 'string' ? blank(3) : [Number.isInteger(near.minutes) ? near.minutes : near.minutes.toFixed(1), near.miles.toFixed(1), drive.book.places[near.center].name]));
      rows.push(row.map(String));
    }
  });
  const example = rows.find(r => r[0] === '08031' && r[3] === '2020');
  return { rows, first, last, name: `exposures-by-county-${first}-${last}`, dictionary: DICTIONARY.map((d, i) => ({ ...d, example: example?.[i] ?? d.example ?? '' })), through: { heat: hot.book.through, smoke: smoke.book.through } };
}

export async function forDownload(sources) {
  const t = await countyTable(sources), n = sources.counties.ids.length.toLocaleString('en-US');
  return bundle({ csv: toCsv(t.rows), dictionary: t.dictionary, words: {
    name: t.name, license: ODBL, path: 'exposures/', codes: ['county_fips'], title: `Heat, smoke, fine particles, light at night, deprivation and drive time by county, ${t.first} to ${t.last}`,
    about: [`Six area-level exposures for ${n} counties of the United States in one table. One row is one county in one year.`],
    know: ['Each measure starts in a different year, so the early years have empty cells. Heat starts in 1979 and covers the lower 48 states, the drive to a cancer center starts in 1985, light at night in 1992, fine particles in 2000, the deprivation index in 2009 and wildfire smoke in 2011.',
      'Hot days and heat waves compare each county with itself. To compare places by the same number, use days_90, days_100 or highest_heat_index.',
      `Smoke goes through ${t.through.smoke}, and the column smoke_days_known says how many days of each year were counted.`,
      'The deprivation index of a year describes the five years that end with it. A county whose code the survey did not use in those years has no index.',
      'The counties are those of 2020, also for earlier years.', 'Every number equals the one in the tool that it comes from, where each measure is explained and validated.'],
    sources: ['Heat: heat wave finder, https://omar-rosales.github.io/heat-waves/', 'Wildfire smoke: smoke day finder, https://omar-rosales.github.io/smoke-days/', 'Fine particles: air pollution finder, https://omar-rosales.github.io/air-pollution/', 'Light at night: light at night finder, https://omar-rosales.github.io/light-at-night/', 'Deprivation: deprivation index, https://omar-rosales.github.io/deprivation-index/', 'Drive time: drive time finder, https://omar-rosales.github.io/drive-times/'],
  } });
}
