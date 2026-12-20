// Reads a table of places and dates that somebody pastes or opens, and finds out which column is which.
// Nothing here needs the network, and nothing leaves the browser.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], DAY = 864e5;
export const dayNumber = (y, m, d) => { const t = Date.UTC(y, m - 1, d), back = new Date(t); return back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? t / DAY : NaN; };
export const dateText = n => new Date(n * DAY).toISOString().slice(0, 10);
const century = y => y < 100 ? y + (y > 50 ? 1900 : 2000) : y;

// 2015-07-04, 7/4/2015, 04JUL2015, July 4, 2015 and the day numbers that Excel uses. In 4/7/2015 the order has to be known.
export function readDate(text, dayFirst = false) {
  const s = String(text).trim().replace(/[T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*([ap]m|z)?$/i, '');
  let m;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s)) || (m = /^((?:19|20)\d{2})(\d{2})(\d{2})(?:\.0+)?$/.exec(s))) return dayNumber(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(s))) return dayFirst ? dayNumber(century(+m[3]), +m[2], +m[1]) : dayNumber(century(+m[3]), +m[1], +m[2]);
  if ((m = /^(\d{1,2})[- ]?([a-z]{3})[a-z]*\.?,?[- ]?(\d{4}|\d{2})$/i.exec(s)) && MONTHS.includes(m[2].toLowerCase())) return dayNumber(century(+m[3]), MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  if ((m = /^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})$/i.exec(s)) && MONTHS.includes(m[1].toLowerCase())) return dayNumber(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  if (/^\d{5}(\.0+)?$/.test(s) && +s > 28000 && +s < 48000) return Math.floor(+s) - 25569;
  return NaN;
}

function cut(text, separator) {
  const rows = [[]]; let cell = '', quoted = false;
  const end = () => { rows.at(-1).push(cell.trim()); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === separator) end();
    else if (c === '\n') { end(); rows.push([]); }
    else cell += c;
  }
  end();
  return quoted ? cut(text.replaceAll('"', ''), separator) : rows;
}
// The separator that gives the most rows of the same width, and more than one column
export function table(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\0/g, '').replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  const ways = ['\t', ';', ',', '|'].filter(s => text.includes(s)).map(s => cut(text, s));
  ways.push(text.split('\n').map(l => l.trim().split(/\s{2,}/)));
  const good = rows => { const n = new Map(); for (const r of rows) if (r.length > 1) n.set(r.length, (n.get(r.length) || 0) + 1); return Math.max(0, ...n.values()); };
  return ways.reduce((a, b) => good(b) > good(a) ? b : a).filter(r => r.some(Boolean));
}

const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const STATES = { AL: 'Alabama', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
export const stateName = code => STATES[code] || code;
const short = name => plain(name).replace(/\b(county|parish|city and borough)\b/g, '').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\s+/g, ' ').trim();

// Codes that changed, each with the county of 2020 that holds the same people. Dade became Miami-Dade, Shannon became Oglala Lakota and three
// cities in Virginia joined a county. The nine planning regions that replaced Connecticut's counties in 2022 get the old county where most of their people live.
export const CHANGED = { 12025: '12086', 30113: '30031', 46113: '46102', 51515: '51019', 51560: '51005', 51780: '51083', '09110': '09003', '09120': '09001', '09130': '09007', '09140': '09009', '09150': '09015', '09160': '09005', '09170': '09009', '09180': '09011', '09190': '09001' };
// Finds a county by its code or by its name and state. counties: [{ fips, name, state }], zips: Map from ZIP code to a place in that list
export function finder(counties, zips) {
  const codes = new Map(counties.map((c, i) => [c.fips, i])), names = new Map(), byState = new Map(Object.entries(STATES).flatMap(([k, v]) => [[k.toLowerCase(), k], [plain(v), k]]));
  for (const [old, now] of Object.entries(CHANGED)) if (codes.has(now) && !codes.has(old)) codes.set(old, codes.get(now));
  const digits = new Map(counties.map(c => [c.fips.slice(0, 2), c.state]));
  for (const [code, state] of digits) byState.set(code, state).set(String(+code), state);
  // Where a city and a county share a name, as in Virginia and Maryland, the short name means the county
  counties.forEach((c, i) => { const long = `${plain(c.name)} ${c.state}`, brief = `${short(c.name)} ${c.state}`; names.set(long, i); if (!names.has(brief) || /county|parish/i.test(c.name)) names.set(brief, i); });
  counties.forEach((c, i) => { if (/ city$/.test(c.name)) { const k = `${short(c.name.replace(/ city$/, ''))} ${c.state}`; if (!names.has(k)) names.set(k, i); } });
  const state = s => byState.get(plain(s));
  const code = v => { const s = String(v).trim().replace(/\.0+$/, ''); return /^\d{4,5}$/.test(s) ? codes.get(s.padStart(5, '0')) : undefined; };
  const zip = v => { const s = String(v).trim().replace(/\.0+$/, '').replace(/-\d{4}$/, ''); return /^\d{3,5}$/.test(s) ? zips?.get(s.padStart(5, '0')) : undefined; };
  const name = (county, where) => {
    let c = String(county), s = where;
    if (s === undefined) { const m = /^(.*?)(?:,\s*|\s+\()([^,()]+)\)?$/.exec(c) || /^(.*)\s([A-Za-z]{2})$/.exec(c); if (!m) return undefined; [c, s] = [m[1], m[2]]; }
    const k = state(s); return k ? names.get(`${plain(c)} ${k}`) ?? names.get(`${short(c)} ${k}`) : undefined;
  };
  const parts = (s, c) => { const k = state(s), n = String(c).trim().replace(/\.0+$/, ''); if (!k || !/^\d{1,3}$/.test(n)) return undefined; for (const [two, st] of digits) if (st === k) return codes.get(two + n.padStart(3, '0')); };
  return { code, zip, name, parts, state };
}

const HEAD = {
  zip: /\b(zip|zcta|postal)/, code: /\b(fips|geo ?id|cnty ?code|county ?(code|fips|id)|cntyfips|stcofips|stcnty)\b/, county: /\b(county|cnty|parish|place|location)\b/, state: /\b(state|st|stfips|statefp)\b/,
  start: /\b(start|begin|beginning|from|first|conception|lmp|index|enrol\w*|entry|onset)\b/, end: /\b(end|to|stop|until|last|birth|dob|delivery|exit|discharge|death|censor\w*)\b/, date: /\b(date|day|dt|dob|admi\w+|event|visit)\b/,
};

// Which of the columns with dates begin and end a period, by their titles
export function startAndEnd(titles, days) {
  const is = (i, kind) => HEAD[kind].test(plain(titles[i])); let start = days.find(i => is(i, 'start')), end = days.find(i => i !== start && is(i, 'end'));
  if (start === undefined && end !== undefined && days.length > 1) start = days.find(i => i !== end);
  if (start === undefined) return days.length > 1 ? { start: days[0], end: days[1] } : { start: days[0] };
  return { start, end: end ?? days.find(i => i !== start) };
}

// Says which columns hold the place and the dates. rows come from table().
export function understand(rows, find) {
  const sample = rows.slice(0, 400), width = Math.max(...rows.map(r => r.length)), dated = v => !Number.isNaN(readDate(v)) || !Number.isNaN(readDate(v, true));
  const titled = !rows[0].some(v => dated(v) || find.code(v) !== undefined || find.zip(v) !== undefined);
  const titles = Array.from({ length: width }, (_, i) => (titled && rows[0][i]) || `Column ${i + 1}`), heads = titles.map(plain), body = titled ? rows.slice(1) : rows, some = titled ? sample.slice(1) : sample;
  const share = (i, test) => { const v = some.map(r => r[i] ?? '').filter(Boolean); return v.length ? v.filter(test).length / v.length : 0; };
  const cols = titles.map((_, i) => i), is = (i, kind) => titled && HEAD[kind].test(heads[i]);
  const rate = { zip: cols.map(i => share(i, v => find.zip(v) !== undefined)), code: cols.map(i => share(i, v => find.code(v) !== undefined)), name: cols.map(i => share(i, v => find.name(v) !== undefined)) };
  const best = (kind, from) => from.filter(i => rate[kind][i] > .6).sort((a, b) => rate[kind][b] - rate[kind][a])[0];
  let place = null, i;
  // A title settles it. Without one, a column of five digits counts as ZIP codes only if it cannot be county codes.
  if ((i = best('code', cols.filter(i => is(i, 'code')))) !== undefined) place = { kind: 'code', column: i };
  else if ((i = best('zip', cols.filter(i => is(i, 'zip')))) !== undefined) place = { kind: 'zip', column: i };
  else if ((i = best('name', cols)) !== undefined) place = { kind: 'name', column: i };
  else {
    const states = cols.filter(i => share(i, v => find.state(v) !== undefined) > .8).sort((a, b) => is(b, 'state') - is(a, 'state'));
    pairs: for (const s of states) for (const c of cols) {
      if (c === s) continue;
      for (const kind of ['name', 'parts']) { const ok = some.filter(r => r[c]).filter(r => (kind === 'name' ? find.name(r[c], r[s]) : find.parts(r[s], r[c])) !== undefined).length; if (ok > .6 * some.filter(r => r[c]).length && ok) { place = { kind, column: c, state: s }; break pairs; } }
    }
  }
  if (!place) { const c = best('code', cols), z = best('zip', cols); if (c !== undefined && (z === undefined || rate.code[c] >= rate.zip[z] - .02)) place = { kind: 'code', column: c, guess: z === c }; else if (z !== undefined) place = { kind: 'zip', column: z }; }
  // Columns that are mostly dates. Day first only if month first is impossible.
  const days = cols.filter(i => i !== place?.column && i !== place?.state && share(i, dated) > .7 && !(/^\d{5}$/.test(some[0]?.[i] ?? '') && !is(i, 'date') && !is(i, 'start') && !is(i, 'end')));
  const dayFirst = days.some(i => share(i, v => !Number.isNaN(readDate(v))) < .98 && share(i, v => !Number.isNaN(readDate(v, true))) > share(i, v => !Number.isNaN(readDate(v))));
  return { titles, body, place, dates: days, ...startAndEnd(titles, days), dayFirst };
}
export const placeOf = (find, place, row) => place.kind === 'name' || place.kind === 'parts' ? (place.kind === 'name' ? place.state === undefined ? find.name(row[place.column] ?? '') : find.name(row[place.column] ?? '', row[place.state] ?? '') : find.parts(row[place.state] ?? '', row[place.column] ?? '')) : find[place.kind](row[place.column] ?? '');
