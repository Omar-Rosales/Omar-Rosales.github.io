// Adds the smoke of the days around a date to every row. Nothing here needs the network, and smoke_days.py does the same in Python.
export const COLUMNS = [
  ['smoke_level', 'The densest smoke on the date itself: 0 = none, 1 = light, 2 = medium, 3 = heavy'], ['smoke_days', 'Days with medium or heavy smoke in the window'], ['heavy_smoke_days', 'Days with heavy smoke in the window'], ['any_smoke_days', 'Days with smoke of any density in the window'],
  ['smoke_from', 'First day of the window'], ['smoke_to', 'Last day of the window'], ['smoke_days_known', 'Days of the window that NOAA has a file for'], ['smoke_note', 'Why a row has no numbers'],
];
const DAY = 864e5;
export const dateText = n => new Date(n * DAY).toISOString().slice(0, 10), yearOfDay = n => new Date(n * DAY).getUTCFullYear(), firstOf = year => Date.UTC(year, 0, 1) / DAY;

// Which years a window touches. before: how many days before the date it starts. after: how many before the date it ends.
export const yearsOf = (day, [after, before]) => { const out = []; for (let y = yearOfDay(day - before); y <= Math.max(yearOfDay(day - after), yearOfDay(day)); y++) out.push(y); return out; };
// level(day) gives the smoke of the place on a day: 0 to 3, or more where nothing is known
export function count(day, [after, before], level) {
  let any = 0, medium = 0, heavy = 0, known = 0;
  for (let d = day - before; d <= day - after; d++) { const c = level(d); if (c === undefined || c > 4) continue; known++; if (c > 0) any++; if (c === 2 || c === 3) medium++; if (c === 3) heavy++; }
  const now = level(day); return { now: now === undefined || now > 3 ? null : now, any, medium, heavy, known, from: day - before, to: day - after };
}
export const cells = r => [r.now ?? '', r.medium, r.heavy, r.any, dateText(r.from), dateText(r.to), r.known, ''];
