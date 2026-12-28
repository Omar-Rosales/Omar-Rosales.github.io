// One list, six tools: adds heat, wildfire smoke, fine particles, light at night, the deprivation index and the drive to a cancer center to every row.
// Each part is worked out by the code of its own tool, so a column here always equals the same column there.
// Nothing here needs the network except the files of the places in the list. link_exposures.py does the same in Python.
import { addHeat, COLUMNS as HEAT } from '../heat-waves/tracts/match.js';
import { addSmoke, COLUMNS as SMOKE } from '../smoke-days/match.js';
import { addParticles, COLUMNS as AIR } from '../air-pollution/match.js';
import { addLight, COLUMNS as LIGHT } from '../light-at-night/match.js';
import { addDrive, COLUMNS as DRIVE } from '../drive-times/match.js';
import { cells as readiCells, COLUMNS as READI, match as addReadi } from '../deprivation-index/match.js';

export const PARTS = ['heat', 'smoke', 'air', 'light', 'readi', 'drive'];
export const NAMES = { heat: 'Heat', smoke: 'Wildfire smoke', air: 'Fine particles', light: 'Light at night', readi: 'Deprivation index', drive: 'Drive to a cancer center' };
// Two columns of the heat tool have names that would be unclear beside the columns of the other tools
const RENAME = { days: 'heat_days', summer_days: 'heat_summer_days' };
export const columnsOf = (part, record = 'long') => part === 'heat' ? HEAT.map(([n, m]) => [RENAME[n] ?? n, m]) : part === 'smoke' ? SMOKE : part === 'air' ? AIR : part === 'light' ? LIGHT[record] : part === 'readi' ? READI : DRIVE;
export const columns = (parts, record) => parts.flatMap(p => columnsOf(p, record));
// The year that the yearly measures are taken from: the year before the date, or the year of the date
export const yearUsed = (year, annual) => annual === 'same' ? year : year - 1;
// Tracts that the American Community Survey gave a new code after 2010. The deprivation index has them under the new one.
const renamed = old => { const back = new Map(); return { set: table => { for (const [now, was] of Object.entries(table)) back.set(was, now); }, get: c => back.get(c) ?? c }; };
export const acsCode = renamed();

// rows: [{ code, day, year, note }] from the list reader, with day counted from 1970. way: '2020', '2010', '2000' or 'zip'.
// days: how many days before the date the daily measures cover. annual: 'before' or 'same'. record: 'long' or 'light'.
// sources: { heat(), smoke, air, light, drive: { book, counts, store }, readi: { book, load(year) } }, each asked for only if its part is wanted.
export async function link({ rows, way, parts = PARTS, days = 365, annual = 'before', record = 'long', sources, toTracts, old = c => c, notes = {}, tell = () => {} }) {
  const out = {}, fresh = () => rows.map(r => ({ ...r }));
  for (const part of parts) {
    const list = fresh(), say = text => tell(`${NAMES[part]}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`); say('Starting');
    if (part === 'heat') {
      // The period is the given number of days and ends on the day before the date
      for (const r of list) if (!r.note) { r.to = r.day - 1; r.day -= days; }
      await addHeat({ rows: list, way, rule: 'fixed', level: 5, shortest: 2, heat: await sources.heat(), toTracts, tell: say });
    } else if (part === 'smoke') await addSmoke({ rows: list, way, span: [1, days], ...await sources.smoke(), toTracts, tell: say });
    else if (part === 'air') await addParticles({ rows: list, way, choice: annual === 'same' ? 'same' : '1', ...await sources.air(), old, tell: say });
    else if (part === 'light') await addLight({ rows: list, way, choice: annual === 'same' ? 'same' : '1', record, ...await sources.light(), old, tell: say });
    else if (part === 'drive') await addDrive({ rows: list, way, rule: annual === 'same' ? 'same' : 'before', ...await sources.drive(), old, tell: say });
    else if (part === 'readi') {
      const { book, load } = await sources.readi(), census = way === 'zip' ? 2020 : +way, releases = book.levels.tract.filter(y => book.census[y] === census);
      // A ZIP code gets the index of the tract where most of its people live
      const tracts = way === 'zip' ? await toTracts(list, way) : null;
      list.forEach((r, i) => { if (r.note) return; if (tracts) { if (!tracts[i]) { r.note = 'code'; return; } r.code = tracts[i]; } else if (way === '2010') r.code = acsCode.get(r.code); r.release = yearUsed(r.year, annual); });
      await addReadi(list, { releases, rule: 'ending', load, progress: n => say(`Reading period ${n}`) });
      for (const r of list) if (r.rank !== undefined || r.used) r.cells = readiCells(r);
    }
    out[part] = list;
  }
  const blank = (part, note) => columnsOf(part, record).map((_, k, all) => k === all.length - 1 ? notes[note] ?? note ?? '' : '');
  rows.forEach((r, i) => {
    const got = parts.map(p => out[p][i]), filled = got.filter((g, k) => g.cells && (parts[k] !== 'readi' || g.rank !== undefined));
    if (!filled.length) { r.note ??= got.find(g => g.note)?.note ?? 'code'; return; }
    r.cells = parts.flatMap((p, k) => got[k].cells ?? blank(p, got[k].note)); r.filled = filled.length; r.parts = Object.fromEntries(parts.map((p, k) => [p, got[k]]));
  });
  return rows;
}
