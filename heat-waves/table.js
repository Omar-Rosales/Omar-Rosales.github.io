// Every county and every summer in one table. The heat page and the Tools page offer it as a file.
import { Store } from './data.js';
import { toCsv } from './save.js';

// The usual definition: the hottest 5% of days, and two or more of them in a row
export const COLUMNS = [['hot_days', 'hot-5'], ['hot_nights', 'night-5'], ['heat_waves', 'waves-5-2'], ['heat_wave_days', 'days-5-2'], ['longest_heat_wave', 'longest-5'], ['days_90', 'over-90'], ['days_100', 'over-100'], ['highest_heat_index', 'highest']];

export async function everyCounty(store = new Store(new URL('data/', import.meta.url))) {
  const book = await store.index(), values = await Promise.all(COLUMNS.map(([, file]) => store.summers(file)));
  const rows = [['county_fips', 'county', 'state', 'summer', ...COLUMNS.map(c => c[0]), 'hot_day_limit_f', 'hot_night_limit_f']];
  for (const c of book.counties) for (let y = 0; y < book.years; y++) rows.push([c.fips, c.name, c.state, String(book.first + y), ...values.map(v => String(v[c.i * book.years + y])), String(c.heat[5]), String(c.low[5])]);
  return { name: `heat-waves-by-county-${book.first}-${book.last}.csv`, file: toCsv(rows), rows };
}
