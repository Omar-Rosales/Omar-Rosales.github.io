// The flu forecast page. update.py writes the files in data/ each week, and this shows them.
import { ask } from '../assets/ask.js';
import { use } from './disease.js';
import { about, count, day, draw, longDate, seasonName, seasonOf, shortDate, week } from './figure.js';
import { HEADLINE, STEPS, describe, errors, heading, held, inPlace, nameOf, now, old, range, results, verdict } from './words.js';

// Where each state sits on the map of squares: column, row
const SPOTS = { US: [4, 0], AK: [0, 0], ME: [10, 0], VT: [9, 1], NH: [10, 1], WA: [0, 2], ID: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2], IL: [5, 2], WI: [6, 2], MI: [7, 2], NY: [8, 2], RI: [9, 2], MA: [10, 2], OR: [0, 3], NV: [1, 3], WY: [2, 3], SD: [3, 3], IA: [4, 3], IN: [5, 3], OH: [6, 3], PA: [7, 3], NJ: [8, 3], CT: [9, 3], CA: [0, 4], UT: [1, 4], CO: [2, 4], NE: [3, 4], MO: [4, 4], KY: [5, 4], WV: [6, 4], VA: [7, 4], MD: [8, 4], DE: [9, 4], AZ: [1, 5], NM: [2, 5], KS: [3, 5], AR: [4, 5], TN: [5, 5], NC: [6, 5], SC: [7, 5], DC: [8, 5], OK: [3, 6], LA: [4, 6], MS: [5, 6], AL: [6, 6], GA: [7, 6], HI: [0, 7], TX: [3, 7], FL: [8, 7], PR: [10, 7] };

const $ = id => document.getElementById(id), pen = document.createElement('canvas').getContext('2d'), files = {};
const measure = (text, size) => { pen.font = `${size}px "Funnel Sans", "Segoe UI", system-ui, sans-serif`; return pen.measureText(text).width; };
use(document.getElementById('flu')?.dataset.disease);   // the pages for COVID-19 and RSV name their illness, and the flu is the usual one
const get = name => files[name] ??= ask(`data/${name}.json`, { cache: 'no-cache' }).then(answer => { if (!answer.ok) throw new Error(answer.status); return answer.json(); }).catch(error => { delete files[name]; throw error; });
let index, entry, place, at, picture, timer, whose = 'states';

const seasonAt = n => seasonOf(day(place.made[n].ref));
const inSeason = s => place.made.map((_, n) => n).filter(n => seasonAt(n) === s);
// This season opens at the newest forecast, and earlier ones around New Year, when most happened
const opening = s => { const all = inSeason(s), off = n => Math.abs(day(place.made[n].ref) - Date.UTC(s + 1, 0, 1)); return all.includes(place.made.length - 1) ? all.at(-1) : all.reduce((a, n) => off(n) < off(a) ? n : a); };

function drawChart() {
  const width = Math.floor($('drawing').clientWidth); if (!width || !place) return;
  // beside the answer, the chart is as tall as the answer
  const sheet = document.querySelector('.sheet'), beside = sheet.offsetTop === document.querySelector('.picture').offsetTop, height = beside ? Math.max(360, Math.min(540, sheet.offsetHeight - ($('paper').offsetHeight - $('drawing').offsetHeight))) : undefined;
  picture = draw(place, at, { width, height, text: width < 460 ? 13 : 14 }, measure);
  $('drawing').innerHTML = picture.svg; $('drawing').setAttribute('aria-label', describe(place, entry, at)); $('k-came').classList.toggle('off', !picture.came); $('tip').hidden = true;
}

function show(n) {
  at = n;
  const s = seasonAt(n), all = inSeason(s), newest = place.made.length - 1, when = $('when');
  when.min = all[0]; when.max = all.at(-1); when.value = n;
  when.setAttribute('aria-valuetext', `Made with the counts through ${longDate(week(day(place.made[n].ref), -1))}`);
  $('season').value = s; $('earlier').disabled = n === 0; $('later').disabled = n === newest;
  $('verdict').textContent = verdict(place, n); $('results').innerHTML = results(place, n); drawChart();
}

function stop() { clearInterval(timer); timer = null; $('play').textContent = 'Play the season'; }
function play() {
  if (timer) return stop();
  const all = inSeason(seasonAt(at)); $('play').textContent = 'Stop'; show(all[0]);
  timer = setInterval(() => { if (at >= all.at(-1)) return stop(); show(at + 1); if (at === all.at(-1)) stop(); }, 450);
}

function showScore() {
  const score = whose === 'states' ? index.scores : place.scores;
  $('score').innerHTML = held(score) + errors(score, day(index.live ?? index.ref));
  for (const b of $('whose').children) { b.setAttribute('aria-pressed', b.value === whose); if (b.value === 'place') b.textContent = nameOf(entry); }
}

async function choose(id, keep = true) {
  const next = index.places.find(p => p.id === id); if (!next) return;
  try { place = await get(id); } catch { $('now').innerHTML = '<p class="answer">The numbers for this place did not load. Check the connection and choose it again.</p>'; return; }
  stop(); entry = next; $('place').value = id; $('where').textContent = inPlace(entry); $('now').innerHTML = now(entry, index, Date.now());
  for (const t of $('tiles').children) t.setAttribute('aria-pressed', t.value === id);
  if (keep) history.replaceState(null, '', id === '08' ? location.pathname : `#${entry.ab}`);
  const seasons = [...new Set(place.made.map(m => seasonOf(day(m.ref))))].reverse(); $('season').innerHTML = seasons.map(s => `<option value="${s}">${seasonName(s)}</option>`).join('');
  show(place.made.length - 1); showScore();
}

function showMap() {
  const ref = day(index.ref);
  if (old(index, Date.now())) { $('h-now').textContent = 'The last forecast'; document.querySelector('.map').hidden = true; }
  $('mapsay').textContent = `Expected change from the week ending ${longDate(week(ref, -1))}, with late reports added, to the week ending ${longDate(week(ref, HEADLINE))}. Choose a state to see its forecast.`;
  $('tiles').innerHTML = index.places.filter(p => SPOTS[p.ab]).map(p => { const step = heading(p), [x, y] = SPOTS[p.ab]; return `<button type="button" tabindex="-1" value="${p.id}" class="${step.id}" style="--x:${x + 1};--y:${y + 1}" aria-pressed="false" aria-label="${p.ab}, ${nameOf(p)}. ${step.say}." title="${nameOf(p)}. ${step.say}."><b>${p.ab}</b><i aria-hidden="true">${step.mark}</i></button>`; }).join('');
  $('steps').innerHTML = STEPS.map(s => `<li><i class="${s.id}" aria-hidden="true">${s.mark}</i>${s.say}</li>`).join('');
}

// ---- pointing at the chart ----
function point(event) {
  if (!picture) return;
  const area = $('drawing').getBoundingClientRect(), scale = picture.width / area.width, x = (event.clientX - area.left) * scale, hit = picture.hits.reduce((a, h) => Math.abs(h.x - x) < Math.abs(a.x - x) ? h : a, picture.hits[0]), tip = $('tip');
  if (!hit || Math.abs(hit.x - x) > 40) { tip.hidden = true; return; }
  const lines = hit.q ? [`Best guess ${about(hit.q[2])}`, `Likely range ${range(hit.q)}`, ...(hit.now === null ? [] : [`What happened ${count(hit.now)}`])]
    : hit.full ? [`Counted ${count(hit.seen)} at that time`, `Expected with late reports ${about(hit.full)}`, ...(hit.now === null || hit.now === hit.seen ? [] : [`Now ${count(hit.now)}`])]
    : hit.seen === undefined ? [`What happened ${count(hit.now)}`] : hit.now === null || hit.now === hit.seen ? [`Counted ${count(hit.seen)}`] : [`Counted ${count(hit.seen)} at that time`, `Now ${count(hit.now)}`];
  tip.innerHTML = `<b>Week ending ${shortDate(hit.t)}</b>${lines.map(l => `<span>${l}</span>`).join('')}`; tip.hidden = false;
  const paper = $('paper').getBoundingClientRect(), left = area.left - paper.left + hit.x / scale, y = area.top - paper.top + hit.y / scale;
  tip.style.left = `${Math.max(6, Math.min(paper.width - tip.offsetWidth - 6, left - tip.offsetWidth / 2))}px`; tip.style.top = `${Math.max(4, y - tip.offsetHeight - 16)}px`;
}

async function start() {
  index = await get('index');
  const states = index.places.filter(p => p.id !== 'US').sort((a, b) => a.name.localeCompare(b.name, 'en'));
  $('place').innerHTML = [index.places.find(p => p.id === 'US'), ...states].map(p => `<option value="${p.id}">${p.id === 'US' ? 'the United States' : nameOf(p)}</option>`).join('');
  showMap();
  const asked = () => index.places.find(p => p.ab === location.hash.slice(1).toUpperCase())?.id;
  await choose(asked() ?? '08', false);
  $('place').addEventListener('change', event => choose(event.target.value));
  $('tiles').addEventListener('click', event => { const tile = event.target.closest('button'); if (tile) choose(tile.value); });
  $('when').addEventListener('input', event => { stop(); show(+event.target.value); });
  $('season').addEventListener('change', event => { stop(); show(opening(+event.target.value)); });
  $('earlier').addEventListener('click', () => { stop(); show(at - 1); }); $('later').addEventListener('click', () => { stop(); show(at + 1); });
  $('play').addEventListener('click', play);
  $('whose').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { whose = b.value; showScore(); } });
  $('drawing').addEventListener('pointermove', point); $('drawing').addEventListener('pointerdown', point); 
  // a finger leaves as soon as it lifts, so the tip stays until the next touch somewhere else
  $('paper').addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') $('tip').hidden = true; }); addEventListener('pointerdown', event => { if (!$('drawing').contains(event.target)) $('tip').hidden = true; });
  addEventListener('hashchange', () => { const id = asked(); if (id && id !== entry.id) choose(id, false); });
  let wide = 0; new ResizeObserver(() => { const w = $('paper').clientWidth; if (w !== wide) { wide = w; drawChart(); } }).observe($('paper'));
  document.fonts?.ready.then(drawChart);
  $('flu').classList.add('ready');
}
start().catch(() => { $('verdict').textContent = 'The earlier forecasts did not load. Reload the page to try again.'; });
