// How far the people of a place live from the closest center, in bands of time
import { spread } from '../places/chart.js';
export const BANDS = ['Under 30 min', '30 min to 1 h', '1 to 1½ h', '1½ to 2 h', '2 to 3 h', '3 to 4 h', 'Over 4 h', 'No road'];
const COLORS = ['#1f5f9e', '#2f78b8', '#4a90c8', '#6f9fc6', '#8f9cc4', '#8a82b0', '#6a5c98', '#9a94ad'];
// The last row only shows where somebody has no road
export const bands = (p, { shares, country, names }, box, measure) => spread(p, { rows: shares.map((value, i) => ({ value, country: country[i], label: BANDS[i], color: COLORS[i] })).filter((r, i) => i < 7 || r.value >= .5 || r.country >= .5), names }, box, measure);
