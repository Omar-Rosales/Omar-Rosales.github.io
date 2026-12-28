// The exposure linker: one list, and the measures of six tools in one step. link.js does the work, with the code of each tool.
import { ListTool, loadRegions, old, RENAMED, toTracts } from '../places/list.js';
import { Store } from '../places/store.js';
import { $ } from '../places/ui.js';
import { W } from '../places/words.js';
import { downloadButton } from '../assets/download.js';
import { acsCode, columns, link, PARTS } from './link.js';
import * as say from './words.js';

const site = new URL('../', import.meta.url), kept = new Map(), once = (name, make) => kept.get(name) ?? kept.set(name, make().catch(error => { kept.delete(name); throw error; })).get(name);
// The files of a tool about places: its index, its counties and the store that reads the rest
const place = folder => () => once(folder, async () => { const store = new Store(new URL(`${folder}/data/`, site)), [book, counts] = await Promise.all([store.json('index.json'), store.pack('counties.gz')]); return { store, book, counts }; });
const sources = {
  heat: () => once('heat', async () => { const { TractHeat } = await import('../heat-waves/tracts/data.js'), heat = new TractHeat(new URL('heat-waves/tracts/data/', site)); await heat.start(); return heat; }),
  smoke: place('smoke-days'), air: place('air-pollution'), light: place('light-at-night'), drive: place('drive-times'),
  readi: () => once('readi', async () => { const { Store: Readi } = await import('../deprivation-index/data.js'), store = new Readi(new URL('deprivation-index/data/', site)), book = await store.index(); return { book, store, load: async y => ({ list: await store.areas('tract', book.census[y]), ...await store.release('tract', y) }) }; }),
};
acsCode.set(RENAMED);

const parts = () => PARTS.filter(p => $(`p-${p}`).checked), days = () => +$('daily').value, annual = () => $('annual').value, record = () => $('record').value;
const tool = new ListTool({
  when: 'date', options: ['daily', 'annual', 'record', ...PARTS.map(p => `p-${p}`)], only: ['2020', '2010', '2000', 'zip'], file: 'list-with-exposures.csv',
  example: 'id,tract,diagnosis_date\n1,08031001701,2019-03-14\n2,08031004107,2016-11-02\n3,08059009834,2021-07-19\n4,48201310200,2018-05-30\n5,06037207400,2020-09-08\n6,04013107500,2017-01-25',
  need: 'Every row needs a Census code or a ZIP code: 11 digits for a tract, 12 for a block group, 5 for a ZIP code. For counties, download the county file below.',
  columns: () => columns(parts(), record()),
  changed: () => { const chosen = parts(); $('recordbox').hidden = !chosen.includes('light'); $('daysbox').hidden = !chosen.some(p => p === 'heat' || p === 'smoke'); $('annualbox').hidden = !chosen.some(p => p === 'air' || p === 'light' || p === 'readi' || p === 'drive'); },
  run: async ({ rows, way, say: tell }) => { await loadRegions(); return link({ rows, way, parts: parts(), days: days(), annual: annual(), record: record(), sources, toTracts, old, notes: W.notes, tell }); },
  head: () => ['Code', 'Date', ...parts().flatMap(p => say.HEADS[p])],
  preview: r => { const cell = (p, pick) => r.parts[p].cells ? pick(r.parts[p]) : ['—']; return [r.code, new Date(r.day * 864e5).toISOString().slice(0, 10), ...parts().flatMap(p => p === 'heat' ? (r.parts.heat.cells ? [r.parts.heat.heat.hotDays, r.parts.heat.heat.waves, Number.isNaN(r.parts.heat.heat.max) ? '' : `${Math.round(r.parts.heat.heat.max)} °F`] : ['—', '—', '—']) : p === 'smoke' ? cell(p, x => [x.medium]) : p === 'air' ? cell(p, x => [x.pm.toFixed(1)]) : p === 'light' ? cell(p, x => [x.rank.toFixed(0)]) : p === 'readi' ? (r.parts.readi.rank === undefined ? ['—'] : [r.parts.readi.rank]) : cell(p, x => [`${Math.round(x.minutes)} min`]))]; },
  summary: good => say.summary(good, parts()), remark: good => say.remark(good, parts()),
  methods: ({ way }) => say.methods({ way, parts: parts(), days: days(), annual: annual(), record: record() }),
});
// A list cannot be run without a measure
const check = tool.check.bind(tool); tool.check = async event => { await check(event); if (!parts().length) { $('go').disabled = true; if (tool.seen) $('listsay').textContent = 'Choose at least one measure.'; } };
tool.changed();

// The county table is put together when somebody asks for it, from the current files of the six tools
downloadButton($('whole'), $('wholesay'), async () => {
  const [{ forDownload }, { Store: Heat }, { counties }] = await Promise.all([import('./county.js'), import('../heat-waves/data.js'), import('../places/store.js')]), [smoke, air, light, drive, readi] = await Promise.all([sources.smoke(), sources.air(), sources.light(), sources.drive(), sources.readi()]);
  return forDownload({ heat: new Heat(new URL('heat-waves/data/', site)), smoke, air, light, drive, readi, counties: await counties() });
});
$('dictionary').closest('details').addEventListener('toggle', async () => { const [{ showDictionary }, words] = await Promise.all([import('../assets/download.js'), import('./dictionary.js')]); showDictionary($('dictionary'), words.default); }, { once: true });
