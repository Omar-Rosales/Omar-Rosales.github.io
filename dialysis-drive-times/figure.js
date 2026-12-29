// How far the people of a place live from the closest dialysis facility, in bands of time
import { spread } from '../places/chart.js';
export const BANDS = ['Under 10 min', '10 to 20 min', '20 to 30 min', '30 to 45 min', '45 min to 1 h', 'Over 1 h', 'No road'];
const COLORS = ['#1f5f9e', '#2f78b8', '#4a90c8', '#6f9fc6', '#8f9cc4', '#6b7689', '#9a9fa7'];
// The last row only shows where somebody has no road
export const bands = (p, { shares, country, names }, box, measure) => spread(p, { rows: shares.map((value, i) => ({ value, country: country[i], label: BANDS[i], color: COLORS[i] })).filter((r, i) => i < 6 || r.value >= .5 || r.country >= .5), names }, box, measure);
