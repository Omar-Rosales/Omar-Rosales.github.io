// What differs between the illnesses that the forecast pages cover. The flu is the one that everything starts with,
// and a page for another illness calls use() before it draws anything.
export const DISEASES = {
  // start: the month (0 is January) and day on which the chart of a season begins, days: how long it runs, months: how many it names.
  // rests: the months in which no forecast is due because the season is over, next: the month in which forecasts begin again.
  flu: { key: 'flu', with: 'the flu', word: 'flu', start: [9, 1], days: 264, months: 9, rests: [5, 8], next: 'October', path: 'flu-forecast/', file: 'flu-forecasts-by-state', title: 'Flu forecasts by state, 2023 to now', confirmed: 'confirmed flu', first: '2023-10-07',
    hub: 'the teams of FluSight, https://github.com/cdcepi/FluSight-forecast-hub' },
  covid: { key: 'covid', with: 'COVID-19', word: 'COVID-19', start: [7, 1], days: 365, months: 12, rests: null, next: null, path: 'covid-forecast/', file: 'covid-forecasts-by-state', title: 'COVID-19 forecasts by state, 2024 to now', confirmed: 'confirmed COVID-19', first: '2024-11-23',
    hub: 'the teams of the COVID-19 Forecast Hub, https://github.com/CDCgov/covid19-forecast-hub' },
  rsv: { key: 'rsv', with: 'RSV', word: 'RSV', start: [8, 1], days: 294, months: 10, rests: [5, 7], next: 'September', path: 'rsv-forecast/', file: 'rsv-forecasts-by-state', title: 'RSV forecasts by state, 2024 to now', confirmed: 'confirmed RSV', first: '2024-11-23',
    hub: 'the teams of the RSV Forecast Hub, https://github.com/CDCgov/rsv-forecast-hub' },
};
export const ILL = { ...DISEASES.flu };
export const use = key => Object.assign(ILL, DISEASES[key] ?? DISEASES.flu);
