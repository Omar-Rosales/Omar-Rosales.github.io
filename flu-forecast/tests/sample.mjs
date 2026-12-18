import { day, seasonOf, week } from '../figure.js';

// Four winters that peak around New Year. Forecasts are made on every week of the last two.
export function sample(scale = 100) {
  const first = day('2022-02-05'), counts = [], level = t => { const d = (t - Date.UTC(seasonOf(t), 11, 31)) / 6048e5; return Math.round(scale * (.05 + Math.exp(-d * d / 40))); };
  for (let t = first; t <= day('2026-01-10'); t = week(t)) counts.push(level(t));
  const made = []; for (let t = day('2024-10-05'); t <= day('2026-01-17'); t = week(t)) if (new Date(t).getUTCMonth() > 8 || new Date(t).getUTCMonth() < 5) made.push({ ref: new Date(t).toISOString().slice(0, 10), seen: [3, 2, 1].map(k => level(week(t, -k))), q: [0, 1, 2, 3].map(k => [.6, .8, 1, 1.25, 1.6].map(m => +(level(week(t, k)) * m).toFixed(1))) });
  return { weeks: { first: '2022-02-05', counts }, made };
}
