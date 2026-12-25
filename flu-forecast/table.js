// Every forecast in one table, next to the number that came. The flu page and the Tools page offer it as a zip file with a data dictionary.
import { ask } from '../assets/ask.js';
import { LICENSE, bundle } from '../assets/download.js';
import { unzip } from '../heat-waves/data.js';
import { toCsv } from '../trend-charts/save.js';
import { longDate } from '../heat-waves/words.js';
import { ILL } from './disease.js';

const QUANTILES = ['0.01', '0.025', '0.05', '0.1', '0.15', '0.2', '0.25', '0.3', '0.35', '0.4', '0.45', '0.5', '0.55', '0.6', '0.65', '0.7', '0.75', '0.8', '0.85', '0.9', '0.95', '0.975', '0.99'];
const share = q => `${+(100 * q).toFixed(1)}%`;

// What every column means, with the first live forecast for Colorado as the example
export const DICTIONARY = [
  { column: 'kind', meaning: 'A live forecast was saved before the real number came. A remade one is for a week before the page existed. It only uses what CDC had shared by then.', unit: 'text', values: 'live or remade', example: 'live' },
  { column: 'made_from', meaning: 'The newest week that CDC had counts for when the forecast was made. It is the Saturday that ends the week.', unit: 'date', values: '2023-10-07 to now', example: '2026-12-12' },
  { column: 'week', meaning: 'The week that the forecast is for. It is the Saturday that ends the week.', unit: 'date', values: 'one to four weeks after made_from', example: '2026-12-19' },
  { column: 'weeks_ahead', meaning: 'How many weeks lie between made_from and week.', unit: 'weeks', values: '1 to 4', example: '1' },
  { column: 'place_code', meaning: 'The code of the state (FIPS), or US for the whole country. Use it to join this table to other data.', unit: 'text with 2 characters', values: 'US, or 01 to 72', example: '08' },
  { column: 'place', meaning: 'The name of the place.', unit: 'text', values: 'the country, the 50 states, DC and Puerto Rico', example: 'Colorado' },
  { column: 'admissions', meaning: 'How many people were admitted to hospitals with confirmed flu in that week, by CDC’s newest count. It is empty when the week has not come yet.', unit: 'people', values: '0 or more', example: '' },
  ...QUANTILES.map(q => ({ column: `q${q}`, meaning: q === '0.5' ? 'The best guess. The model gives the real number the same chance to be higher or lower.' : `The model gives the real number a chance of ${share(q)} to be lower than this.`, unit: 'people', values: '0 or more' })),
];

const lines = text => text.trim().split(/\r?\n/).slice(1).map(l => l.split(','));
const later = (day, weeks) => new Date(Date.parse(day) + weeks * 7 * 864e5).toISOString().slice(0, 10);

// The same dictionary for the illness of the page: its name, and the first week that its forecasts were made from
export const dictionaryNow = () => ILL.key === 'flu' ? DICTIONARY : DICTIONARY.map(d => d.column === 'admissions' ? { ...d, meaning: d.meaning.replace('confirmed flu', ILL.confirmed) } : d.column === 'made_from' ? { ...d, values: `${ILL.first} to now` } : d);

export async function everyForecast(base = new URL('./', import.meta.url), get = ask) {
  const load = async name => { const a = await get(new URL(name, base)); if (!a.ok) throw new Error(`${name}: ${a.status}`); return a; };
  const [book, counts, remade] = await Promise.all([load('data/index.json').then(a => a.json()), load('data/counts.json').then(a => a.json()), load('model/tested.csv.gz').then(a => a.arrayBuffer()).then(unzip).then(b => new TextDecoder().decode(b))]);
  const live = await Promise.all(book.files.map(async f => [f, await (await load(`forecasts/${f}.csv`)).text()])), names = new Map(book.places.map(p => [p.id, p.id === 'US' ? 'United States' : p.name]));
  const came = (place, week) => { const v = counts.places[place]?.[Math.round((Date.parse(week) - Date.parse(counts.first)) / (7 * 864e5))]; return v === undefined || v === null ? '' : String(v); };
  const row = (kind, reference, [ahead, place, ...q]) => { const week = later(reference, +ahead); return [kind, later(reference, -1), week, String(+ahead + 1), place, names.get(place), came(place, week), ...q]; };
  const rows = [DICTIONARY.map(d => d.column), ...lines(remade).map(([reference, ...r]) => row('remade', reference, r)), ...live.flatMap(([f, text]) => lines(text).map(r => row('live', f, r)))];
  const example = rows.find(r => r[0] === 'live' && r[4] === '08' && r[3] === '1'), dictionary = dictionaryNow().map((d, i) => ({ ...d, example: example[i] }));
  return { name: ILL.file, csv: toCsv(rows), rows, dictionary, book };
}

export async function forDownload(base, get) {
  const { name, csv, dictionary, book } = await everyForecast(base, get);
  return bundle({ csv, dictionary, words: {
    name, license: LICENSE, path: ILL.path, codes: ['place_code'], title: ILL.title,
    about: [`Weekly forecasts of hospital admissions with ${ILL.confirmed} for the country, every state, D.C. and Puerto Rico, and the number that came. One row is one place in one week, as it was forecast one to four weeks before.`],
    know: [
      `The live forecasts begin with the week of ${longDate(book.live)}. Only they are a fair test, because ${ILL.key === 'flu' ? 'the model was designed with the earlier weeks in view' : 'the earlier ones were made after the fact, each with the counts that CDC had in its week'}.`,
      `The admissions go through the week of ${longDate(book.through)}. CDC corrects them for months, so a later download can have other numbers.`,
      'The likely range on the page goes from q0.1 to q0.9. It should hold 80% of the real numbers.',
      ...(ILL.key === 'flu' ? ['From the week of November 22, 2025 on, the remade forecasts also use the share of emergency visits that are for the flu. The live ones do from the second one on.',
        'The remade forecasts, and the live ones from the second one on, come from a model that also learns from older flu records. The first live forecast was made before they were added.']
        : [`The forecasts also use the share of emergency visits that are for ${ILL.with}, from the first week for which CDC shared it with the forecasting teams.`, 'The model is the one of the flu forecast, without its older records, which exist for the flu only.']),
      'Puerto Rico has no numbers for emergency visits, so its forecasts do without.',
    ],
    sources: [`Admissions and emergency visits: CDC, as shared with ${ILL.hub}`,
      ...(ILL.key === 'flu' ? ['Older flu records that the model learns from (ILINet, WHO/NREVSS laboratories and FluSurv-NET): CDC, as kept with the Flusion model, https://github.com/reichlab/flusion'] : [])],
  } });
}
