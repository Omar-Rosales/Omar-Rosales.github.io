// Reads the files of the cancer pattern explorer, which make_data.py writes from CDC's tables.
// A file is one line of JSON and then every layer as unsigned integers. 65535 and 4294967295 stand for a number that CDC does not give.

const NONE = { 2: 65535, 4: 4294967295 };
// bytes: the unzipped file. Gives the rates of the counties (place after place, period after period), of the states and the country by year, and of both by period.
export function unpack(bytes) {
  const cut = bytes.indexOf(10), head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, cut))), raw = {}; let at = cut + 1;
  for (const l of head.layers) {
    const size = l.count * l.bytes, part = bytes.slice(at, at + size); at += size; if (part.length !== size) throw new Error('The file does not have the size it should have');
    raw[l.key] = l.bytes === 1 ? part : l.bytes === 2 ? new Uint16Array(part.buffer) : new Uint32Array(part.buffer);
  }
  const rates = k => Float64Array.from(raw[k], v => v === NONE[2] ? NaN : v / head.scale), counts = k => Float64Array.from(raw[k], v => v === NONE[4] ? NaN : v);
  const n = head.counties, T = head.windows.length, A = head.areas.length, first = head.years[0], Y = head.years[1] - first + 1;
  return {
    head, n, T, A, Y, first, windows: head.windows, areas: head.areas,
    rate: rates('rate'), low: rates('low'), high: rates('high'), count: counts('count'), why: raw.why,
    year: { rate: rates('srate'), low: rates('slow'), high: rates('shigh'), count: counts('scount') },
    five: { rate: rates('frate'), low: rates('flow'), high: rates('fhigh'), count: counts('fcount') },
  };
}
export const fileOf = (event, cancer, sex) => `${event.toLowerCase()}-${cancer}-${sex.toLowerCase()}.gz`;
// '2011-2015' as it is said and as it fits under a chart
export const span = w => w.replace('-', ' to '), short = w => `${w.slice(2, 4)}\u2013${w.slice(7, 9)}`;
