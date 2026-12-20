// What every column of the files to download means. The page of the tool and the Tools page show it. model/files.py and model/days.py put the same into the zip files.
export default [
  { column: 'tract', meaning: 'The Census code of the tract, from the 2020 census. The first two digits are the state, and the first five the county.', unit: 'text with 11 digits', example: '08031004404' },
  { column: 'summer', meaning: 'The year of the summer.', unit: 'year', example: '2012' },
  { column: 'heat_index_mean', meaning: 'The highest heat index of each day, averaged over June, July and August.', unit: '°F' },
  { column: 'heat_index_highest', meaning: 'The highest heat index of the summer.', unit: '°F' },
  { column: 'days_90, days_100', meaning: 'Days from May to September with a heat index of 90 °F or more, and of 100 °F or more.', unit: 'days', values: '0 to 153' },
  { column: 'hot_days, hot_nights', meaning: 'Days from May to September when the heat index went over hot_day_limit_f, and when the lowest temperature stayed over hot_night_limit_f.', unit: 'days', values: '0 to 153' },
  { column: 'heat_waves, heat_wave_days, longest_heat_wave', meaning: 'How many heat waves there were, the days in them, and the length of the longest one. A heat wave is two or more hot days in a row.', unit: 'count or days' },
  { column: 'hot_day_limit_f, hot_night_limit_f', meaning: 'The limits for a hot day and a hot night in this tract. They are the same in every year.', unit: '°F' },
  { column: 'own_limit_f', meaning: 'The limit for a hot day in this summer alone, as in the Houston pilot. Only 5% of its days from June to August had a higher heat index.', unit: '°F' },
  { column: 'own_heat_waves, own_heat_wave_days, own_longest_heat_wave', meaning: 'The same three numbers as above, by the limit of the summer.', unit: 'count or days' },
  { column: 'date', meaning: 'The day, in the daily file.', unit: 'date', values: 'May 1 to September 30', example: '2012-07-04' },
  { column: 'heat_index_f, high_f, low_f', meaning: 'The highest heat index, the highest temperature and the lowest temperature of the day, in the daily file.', unit: '°F' },
  { column: 'humidity_pct', meaning: 'The relative humidity at the warmest time of the day, in the daily file.', unit: 'percent', values: '0 to 100' },
];
