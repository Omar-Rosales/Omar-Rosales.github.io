// What people press on the county population finder. The numbers are read in pop.js and the sentences are in words.js.
import { bundle, downloadButton, showDictionary } from '../assets/download.js';
import { Store } from '../places/store.js';
import { toCsv } from '../trend-charts/save.js';
import { AGES, AGES18, BEFORE, GROUPS, Populations, STATES, to18 } from './pop.js';
import { DICTIONARY, SOURCE, count, methods, summary } from './words.js';

const $ = id => document.getElementById(id), option = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });
const pop = new Populations(new Store(new URL('data/', import.meta.url)));
let last = null, asked = 0;

// The whole state is the sum of every code of its file, so that it is complete in the years when counties were combined
const whole = () => { const picked = [...$('counties').selectedOptions].map(o => o.value); return picked.includes('') || !picked.length; };
const chosen = () => (whole() ? pop.book.states[$('state').value].counties.filter(c => !Object.values(BEFORE).includes(c)) : [...$('counties').selectedOptions].map(o => o.value));
function placeName() {
  const state = STATES[$('state').value], picked = [...$('counties').selectedOptions].filter(o => o.value);
  if (!picked.length || [...$('counties').selectedOptions].some(o => !o.value)) return state;
  return picked.length === 1 ? `${picked[0].textContent}, ${state}` : picked.length === 2 ? `${picked[0].textContent} and ${picked[1].textContent}, ${state}` : `${picked.length} counties of ${state}`;
}
function fillCounties() {
  const list = pop.counties($('state').value);
  $('counties').replaceChildren(option('', `All of ${STATES[$('state').value]}`), ...list.map(c => option(c.code, c.name)));
}

async function draw() {
  const mine = ++asked, from = Math.min(+$('from').value, +$('to').value), to = Math.max(+$('from').value, +$('to').value), sex = $('sex').value, group = $('group').value, counties = chosen(), place = placeName();
  try {
    const t = await pop.table({ counties, from, to, sex, group }); if (mine !== asked) return;
    const wide = $('ages').value === '18', ages = wide ? to18(t.ages) : t.ages, labels = wide ? AGES18 : AGES, total = ages.reduce((a, b) => a + b, 0), years = Object.keys(t.byYear).length, top = Math.max(1, ...ages);
    last = { ...t, place, from, to, sex, group, labels, shown: ages, counties };
    $('sum').textContent = summary({ place, from, to, sex, group, total, years });
    $('bars').innerHTML = `<ul>${labels.map((l, i) => `<li><span>${l.replace('-', ' to ').replace('+', ' and over')}</span><b><i style="width:${Math.round(1000 * ages[i] / top) / 10}%"></i></b><em>${count(ages[i])}</em><small>${total ? `${(100 * ages[i] / total).toFixed(1)}%` : ''}</small></li>`).join('')}</ul>`;
    const notes = [];
    if (t.missing.length && !whole()) { const names = new Map(pop.counties($('state').value).map(c => [c.code, c.name])), m = t.missing.slice(0, 4).map(x => `${names.get(x.county) ?? x.county} (${x.years[0]}${x.years.length > 1 ? ` to ${x.years.at(-1)}` : ''})`); notes.push(`NCI’s file has no numbers for ${m.join(', ')}${t.missing.length > 4 ? ` and ${t.missing.length - 4} more` : ''} under ${t.missing.length === 1 ? 'this code' : 'these codes'}. See the section on counties that changed.`); }
    if (counties.some(c => ['08001', '08013', '08059', '08123'].includes(c)) && from <= 2001) notes.push('Through 2001, Adams, Boulder, Jefferson and Weld Counties have the boundaries from before Broomfield County was formed.');
    if ($('state').value === '15' && group !== 'all') notes.push('NCI adjusts the populations of Hawaii by race, so they differ from those of the Census Bureau.');
    $('notes').replaceChildren(...notes.map(n => Object.assign(document.createElement('p'), { textContent: n })));
    $('methods').textContent = methods({ place, from, to, sex, group }); $('take').hidden = !years;
  } catch (error) { console.error(error); if (mine === asked) { $('sum').textContent = 'The numbers did not load. Check the connection and try again.'; $('bars').replaceChildren(); } }
}

async function start() {
  await pop.index();
  $('state').replaceChildren(...Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => option(code, name))); $('state').value = '08'; fillCounties(); $('counties').value = '08031';
  for (const id of ['from', 'to']) $(id).replaceChildren(...pop.years.map(y => option(y, y)));
  $('from').value = 2018; $('to').value = 2022;
  $('group').replaceChildren(...Object.entries(GROUPS).map(([k, v]) => option(k, v)));
  $('state').onchange = () => { fillCounties(); $('counties').value = ''; draw(); };
  for (const id of ['counties', 'from', 'to', 'sex', 'group', 'ages']) $(id).onchange = draw;
  $('copy').onclick = async () => { await navigator.clipboard.writeText([['Age', 'Population'], ...last.labels.map((l, i) => [l, last.shown[i]])].map(r => r.join('\t')).join('\n')); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy age and population'; }, 2500); };
  $('copymethods').onclick = async () => { await navigator.clipboard.writeText($('methods').textContent); $('copymethods').textContent = 'Copied'; setTimeout(() => { $('copymethods').textContent = 'Copy this text'; }, 2500); };
  downloadButton($('save'), $('savesay'), () => { const names = new Map(pop.counties($('state').value).map(c => [c.code, c.name])); return bundle({ csv: toCsv([['county', 'name', 'year', 'sex', 'group', 'age', 'people'], ...last.rows.map(r => [r.county, names.get(r.county) ?? '', String(r.year), r.sex, last.group, r.age, String(r.people)])]), dictionary: DICTIONARY, words: {
    title: 'County populations by age', name: 'county-populations', path: 'populations/', codes: ['county'],
    about: [`One row for each county, year, sex and age group that you chose: ${last.place}, ${last.from === last.to ? last.from : `${last.from} to ${last.to}`}. The numbers are sums of the lines of the county population file of NCI's SEER Program, without any change.`],
    know: ['The estimates refer to July 1 of each year. Those for 2010 to 2019 are intercensal estimates that Woods & Poole Economics produced for NCI.', 'Races are bridged to four groups, and Hispanic origin is separate. The group hisp holds Hispanic people of any race, and the other groups hold people who are not Hispanic.', 'Through 2001, Adams, Boulder, Jefferson and Weld Counties of Colorado have the boundaries from before Broomfield County was formed.'],
    sources: [SOURCE], license: 'The estimates are published by the National Cancer Institute for public use. Please cite the SEER Program as the read-me of its site asks, and cite the tool.' } }); });
  showDictionary($('dictionary'), DICTIONARY);
  await draw();
}
start().catch(error => { console.error(error); $('sum').textContent = 'The numbers did not load. Check the connection and reload the page.'; });
