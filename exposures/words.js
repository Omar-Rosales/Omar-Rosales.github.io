// What the exposure linker says. The numbers are worked out in link.js.
import { NAMES } from './link.js';

export const SOURCE = 'Data: Daymet, gridMET, NOAA Hazard Mapping System, SatPM2.5, VIIRS and Harmonized Nighttime Lights, American Community Survey, NIH RePORTER and OpenStreetMap. Tool: omar-rosales.github.io/exposures';
const PLACE = { zip: 'ZIP code', 2020: '2020 census tract', 2010: '2010 census tract', 2000: '2000 census tract' };
const count = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const daysText = days => `the ${days} days before the date of the record`;
export const yearText = annual => annual === 'same' ? 'the year of the record' : 'the year before the year of the record';

// For the methods section of a paper: one sentence for each measure that was added
export function methods({ way, parts, days, annual, record }) {
  const year = yearText(annual), each = {
    heat: `Heat was the daily heat index by census tract from the heat wave finder, which combines temperatures from Daymet on a 1 km grid with humidity from gridMET and averages them over the residents of each tract. It was summarized over ${daysText(days)}, with hot days defined as the hottest 5% of days by a limit that stays the same every year, and heat waves as at least 2 hot days in a row.${way === '2020' ? '' : ` Each ${PLACE[way]} took the heat of the 2020 census tract where most of its residents live.`}`,
    smoke: `Wildfire smoke came from the smoke day finder, which uses the smoke plumes that analysts of the National Oceanic and Atmospheric Administration draw every day from satellite images (Hazard Mapping System). Days with any smoke, with medium or heavy smoke, and with heavy smoke were counted over ${parts.includes('heat') ? 'the same period' : daysText(days)}.`,
    air: `Ambient fine particulate matter (PM2.5) came from the air pollution finder, which averages the annual mean concentrations of SatPM2.5 V6.GL.03 (Shen et al., 2024) at 0.01° × 0.01° over the residents of each area, for ${year}.`,
    light: `Outdoor light at night came from the light at night finder, from ${record === 'light' ? 'annual composites of the Visible Infrared Imaging Radiometer Suite (VIIRS)' : 'a harmonized series of the Operational Linescan System and VIIRS'}, averaged over the residents of each area, for ${year}.`,
    readi: `Neighborhood deprivation was the Reproducible Area Deprivation Index (ReADI) from the deprivation index tool, for the five-year period of the American Community Survey that ended in ${year}. A record outside the years with its tract codes took the nearest period, which the notes column reports.`,
    drive: `Drive time was the fastest route by car to the closest NCI-designated cancer center among those designated on December 31 of ${year}, from the drive time finder.`,
  };
  return `Area-level exposures were assigned to the ${PLACE[way]} of each record with the exposure linker (Rosales, 2026, omar-rosales.github.io/exposures), which applies the method of a separate tool to each measure. ${parts.map(p => each[p]).join(' ')} The data sources and the validation of each measure are described on the page of its tool.`;
}

export const summary = (good, parts) => { const all = good.filter(r => r.filled === parts.length).length; return `${all === good.length ? (all === 1 ? 'It has' : 'All of them have') : `${count(all, 'row has', 'rows have')}`} every measure that you asked for.`; };
export function remark(good, parts) {
  const missing = parts.map(p => [p, good.filter(r => !r.parts[p].cells || (p === 'readi' && r.parts[p].rank === undefined)).length]).filter(([, n]) => n);
  return missing.length ? `Some rows lack a measure, mostly because the date lies outside its years. ${missing.map(([p, n]) => `${NAMES[p]}: ${count(n, 'row', 'rows')}`).join('. ')}. The note column of each measure gives the reason.` : '';
}
export const HEADS = { heat: ['Hot days', 'Heat waves', 'Highest heat'], smoke: ['Smoke days'], air: ['PM2.5'], light: ['Light rank'], readi: ['Deprivation'], drive: ['Drive'] };
