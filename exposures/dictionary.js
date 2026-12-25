// What every column that the linker adds means. The page shows it, and the tests make sure that no column is missing.
import { columns, PARTS } from './link.js';

// [unit or type, possible values, example] for each column. The meaning comes from the tool that the column belongs to.
const MORE = {
  tract_2020: ['text', '11 digits', '50013020100'], heat_days: ['days', '1 or more', '365'], heat_summer_days: ['days', '0 or more', '153'], heat_index_mean: ['°F', '', '74.6'], heat_index_max: ['°F', '', '96.3'], night_low_mean: ['°F', '', '56.1'],
  hot_days: ['days', '0 or more', '9'], hot_nights: ['days', '0 or more', '7'], heat_waves: ['heat waves', '0 or more', '2'], heat_wave_days: ['days', '0 or more', '5'], longest_heat_wave: ['days', '0 or more', '3'], days_90: ['days', '0 or more', '4'], days_100: ['days', '0 or more', '0'], heat_note: ['text', 'empty when the row has numbers', ''],
  smoke_level: ['class', '0, 1, 2 or 3', '1'], smoke_days: ['days', '0 or more', '6'], heavy_smoke_days: ['days', '0 or more', '1'], any_smoke_days: ['days', '0 or more', '31'], smoke_from: ['date', 'year-month-day', '2014-03-10'], smoke_to: ['date', 'year-month-day', '2015-03-09'], smoke_days_known: ['days', '0 or more', '365'], smoke_note: ['text', 'empty when the row has numbers', ''],
  light: ['nanowatts per square centimeter and steradian', '0 or more, for 2012 to 2024', '3.42'], light_rank: ['percent', '0 to 100', '12.5'], light_quintile: ['fifth of the people of the country', '1 (darkest) to 5 (brightest)', '1'], light_years: ['years', '', '2014'], light_years_used: ['years', '0 or more', '1'], light_note: ['text', 'empty when the row has numbers', ''],
  readi_us_rank: ['percent', '0 to 100', '41'], readi_us_quartile: ['group', '1 to 4', '2'], readi_us_quintile: ['group', '1 to 5', '3'], readi_us_decile: ['group', '1 to 10', '5'], readi_state_rank: ['percent', '0 to 100', '58'], readi_state_quartile: ['group', '1 to 4', '3'], readi_state_quintile: ['group', '1 to 5', '3'], readi_state_decile: ['group', '1 to 10', '6'],
  readi_score: ['score', '', '-0.214'], readi_years: ['years', 'five years', '2010-2014'], readi_note: ['text', 'empty, or the reason for other years', ''],
  drive_minutes: ['minutes', '0 or more', '145'], drive_miles: ['miles', '0 or more', '146.0'], closest_center: ['text', '', 'Dartmouth Cancer Center'], center_place: ['text', 'city and state', 'Lebanon, NH'], centers_of: ['year', '', '2014'], drive_note: ['text', 'empty when the row has numbers', ''],
};
const seen = new Set();
export default [...columns(PARTS, 'light'), ...columns(PARTS, 'long')].filter(([name]) => !seen.has(name) && seen.add(name)).map(([column, meaning]) => ({ column, meaning: /[.]$/.test(meaning) ? meaning : `${meaning}.`, unit: MORE[column]?.[0] ?? '', values: MORE[column]?.[1] ?? '', example: MORE[column]?.[2] ?? '' }));
