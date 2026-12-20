// The page of a tool about places in the United States: a county with its numbers, its census tracts on a map, the whole country, and the years.
// Each tool gives its measures, its words and its own charts.
import { STATES } from '../deprivation-index/data.js';
import { TractMap, unpackOutlines } from '../deprivation-index/map.js';
import { HeatMap } from '../heat-waves/map.js';
import { counties, countryMap, outlines, Store, zips } from './store.js';
import { $, Finder, forget, leave, tip, tooOld, Years } from './ui.js';
import { W } from './words.js';

// Colors between stops: [[0, r, g, b], ..., [1, r, g, b]]
export function ramp(stops) {
  const at = v => { v = Math.min(1, Math.max(0, v)); let i = 1; while (stops[i][0] < v) i++; const [a, b] = [stops[i - 1], stops[i]], t = (v - a[0]) / (b[0] - a[0] || 1); return `rgb(${[1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * t)).join(',')})`; };
  const kept = Array.from({ length: 101 }, (_, i) => at(i / 100)), color = v => kept[Math.round(Math.min(1, Math.max(0, v)) * 100)];
  return { color, css: `linear-gradient(90deg, ${stops.map(([v]) => `${at(v)} ${v * 100}%`).join(', ')})` };
}
export const full = c => `${c.name}, ${c.state}`;
const NOTHING = '#6b6396';

// config: { base, home, opens (the year to begin with), view ('county' or 'country'), measures: { key: { paint(value) => 0 to 1, scale: [[percent, text]] } }, measure, colors, show(page), tract(page, id, value), place(page, county, value), map(page), country(page), heading(page) }
export class CountyPage {
  constructor(config) { Object.assign(this, { view: 'county' }, config); this.store = new Store(config.base); this.loaded = null; this.charts = []; }

  async start() {
    if (tooOld()) { $('answer').textContent = W.old; return; }
    const [book, list, pack] = await Promise.all([this.store.json('index.json'), counties(), this.store.pack('counties.gz')]);
    this.book = book; this.counts = pack; this.where = new Map(list.ids.map((f, i) => [f, i]));
    this.counties = list.ids.map((fips, i) => ({ i, fips, name: list.names[i], people: list.people[i], state: STATES[fips.slice(0, 2)][0], stateName: STATES[fips.slice(0, 2)][1], k: pack.find(fips) }));
    this.year = this.opens ?? this.latest(); this.county = this.counties[this.where.get(location.hash.slice(1)) ?? this.where.get(this.home)];
    this.map = new TractMap($('map'), v => v === undefined || v === null ? NOTHING : this.colorOf(v)); this.years = new Years(this.yearList(), this.year, (y, moving) => this.setYear(y, moving));
    const full0 = () => full(this.county);
    this.finder = new Finder($('county'), $('options'), { items: this.counties.map(c => ({ name: c.name, more: c.stateName, also: c.state, weight: c.people })), choose: i => this.choose(i), now: full0, code: async q => {
      if (q.length !== 5) return []; const z = (await zips()).get(q), a = z && this.where.get(z.slice(0, 5)), b = this.where.get(q), out = []; if (a !== undefined) out.push([a, `${W.zip} ${q}`]); if (b !== undefined && b !== a) out.push([b, `${W.code} ${q}`]); return out; } });
    $('county').value = full(this.county); for (const b of $('view').children) b.onclick = () => this.setView(b.value);
    $('map').onpointermove = e => this.overTracts(e); $('map').onpointerleave = leave($('maptip')); $('map').onclick = e => this.pickTract(e);
    $('country').onpointermove = e => this.overCountry(e); $('country').onpointerleave = leave($('maptip')); $('country').onclick = e => { const d = this.dots?.find(e), i = d ? this.where.get(d.fips) : undefined; if (i !== undefined) { this.choose(i); this.setView('county'); } };
    const m = $('measure'); if (m) m.onchange = () => this.setMeasure(m.value);
    new ResizeObserver(() => requestAnimationFrame(() => { if (this.view === 'county') this.map.draw(); else this.dots?.redraw(); this.draw(); })).observe($('heat'));
    addEventListener('hashchange', () => { const i = this.where.get(location.hash.slice(1)); if (i !== undefined) this.choose(i, false); });
    this.legend(); if (this.view !== 'county') this.setView(this.view).catch(e => this.failed(e)); await this.showCounty(); $('heat').classList.add('ready'); document.fonts?.ready.then(() => { forget(); this.draw(); });
  }
  failed(error) { console.error(error); $('answer').textContent = W.notLoaded; }

  // ---- numbers ----
  get layer() { return this.measures[this.measure].layer ?? this.measure; }
  yearList() { const l = this.counts.layers[this.layer]; return Array.from({ length: l.count }, (_, i) => l.first + i); }
  latest() { return this.book.whole ?? this.yearList().at(-1); }
  value(year = this.year, c = this.county, layer = this.layer) { return this.counts.layers[layer].at(c.k, year); }
  values(c = this.county, layer = this.layer) { return this.counts.layers[layer].row(c.k); }
  national(layer = this.layer) { const l = this.counts.layers[layer]; return (this.book.national[layer] ?? []).map((value, i) => ({ year: l.first + i, value })).filter(q => q.value !== null); }
  colorOf(v) { return this.colors.color(this.measures[this.measure].paint(v)); }
  // The tracts of the county: [{ id, people, value }]
  tracts(year = this.year, layer = this.layer) { const p = this.loaded, l = p?.layers[layer]; if (!p || p.state !== this.county.fips.slice(0, 2)) return []; return p.ids.flatMap((id, i) => id.startsWith(this.county.fips) ? [{ id, people: p.people[i], value: l.at(i, year) }] : []); }

  // ---- showing ----
  async showCounty() {
    const c = this.county, st = c.fips.slice(0, 2); this.show(this); this.heights(); this.draw();
    const [pack, shapes] = await Promise.all([this.store.pack(`tracts/2020/${st}.gz`), outlines(st)]); if (c !== this.county) return;
    pack.state = st; this.loaded = pack; this.shapes = this.shapes?.from === shapes ? this.shapes : { from: shapes, ...unpackOutlines(shapes) }; this.show(this); this.drawMap(); this.draw();
  }
  heights() { const list = this.yearList(), v = list.map(y => this.value(y)), top = Math.max(...v.filter(x => x !== null), 1e-9); this.years.bars(v.map(x => x === null ? null : x / top)); }
  draw() { for (const f of this.charts) f(this); }
  drawMap() {
    if (!this.loaded) return; const l = this.loaded.layers[this.layer], st = this.loaded.state; this.map.chosen = null;
    this.map.show(this.shapes, this.county.fips.slice(2), { get: id => { const i = this.loaded.find(st + id); return i < 0 ? undefined : l.at(i, this.year) ?? undefined; } });
    if (this.view === 'county') $('mapsay').textContent = this.mapText(this); $('h-map').textContent = this.heading(this);
  }
  drawCountry() {
    if (!this.dots || this.view !== 'country') return; const l = this.counts.layers[this.layer], paint = this.measures[this.measure].paint;
    this.dots.draw(this.counties.map(c => { const v = l.at(c.k, this.year); return v === null ? 0 : Math.max(.004, paint(v)); }), 1, this.dots.centers[this.county.fips] ? this.county.fips : undefined); $('mapsay').textContent = this.countryText(this); $('h-map').textContent = this.heading(this);
  }
  legend() { const m = this.measures[this.measure]; $('scale').firstElementChild.style.background = this.colors.css; $('scale').lastElementChild.innerHTML = m.scale.map(([p, t]) => `<li style="left:${p}%">${t}</li>`).join(''); }

  // ---- choosing ----
  setYear(year, moving) { this.year = year; this.show(this, moving); this.drawMap(); this.drawCountry(); this.draw(moving); }
  setMeasure(key) {
    this.years.stop(); this.measure = key; const list = this.yearList(); if (!list.includes(this.year)) this.year = Math.min(list.at(-1), Math.max(list[0], this.year));
    this.years.use(list, this.year); this.heights(); this.legend(); this.show(this); this.drawMap(); this.drawCountry(); this.draw();
  }
  choose(i, keep = true) { this.years.stop(); this.county = this.counties[i]; $('county').value = full(this.county); tip($('maptip'), ''); if (keep) history.replaceState(null, '', '#' + this.county.fips); this.drawCountry(); return this.showCounty().catch(e => this.failed(e)); }
  async setView(view) {
    this.view = view; for (const b of $('view').children) b.setAttribute('aria-pressed', b.value === view); $('map').hidden = view !== 'county'; $('country').hidden = view !== 'country'; tip($('maptip'), '');
    if (view === 'county') { this.map.draw(); this.drawMap(); } else { this.dots ??= new HeatMap($('country'), await countryMap(), f => this.where.get(f), this.colors.color); this.drawCountry(); }
  }

  // ---- notes on the maps ----
  overTracts(e) {
    const t = this.map.find(e); $('map').style.cursor = t ? 'pointer' : ''; if (!t || !this.loaded) return tip($('maptip'), '');
    const box = $('map').getBoundingClientRect(), id = this.loaded.state + t.id, i = this.loaded.find(id), other = t.mine ? '' : `<br>${full(this.counties[this.where.get(id.slice(0, 5))] ?? this.county)}`;
    tip($('maptip'), this.tractText(this, id, i < 0 ? null : this.loaded.layers[this.layer].at(i, this.year), i) + other, e.clientX - box.left, e.clientY - box.top);
  }
  pickTract(e) { const t = this.map.find(e); if (!t) return; if (!t.mine) { const i = this.where.get(this.loaded.state + t.id.slice(0, 3)); if (i !== undefined) this.choose(i); return; } this.map.chosen = this.map.chosen === t.id ? null : t.id; this.map.draw(); this.overTracts(e); }
  overCountry(e) {
    const d = this.dots?.find(e), i = d ? this.where.get(d.fips) : undefined; $('country').style.cursor = i === undefined ? '' : 'pointer'; if (i === undefined) return tip($('maptip'), '');
    const c = this.counties[i], s = this.dots.spot(d); tip($('maptip'), `<b>${full(c)}</b><br>${this.placeText(this, c, this.value(this.year, c))}`, s.x, s.y);
  }
}
// The name of a tract as people write it: 48201311500 is tract 3115 and 48201310102 is tract 3101.02
export const tractName = id => `${+id.slice(5, 9)}${id.slice(9) === '00' ? '' : '.' + id.slice(9)}`;
// The table next to the county: rows of [label, text then, text now]
export function fillTable(years, rows) {
  const cells = $('spans').children; [1, 2].forEach(i => { cells[i].textContent = years[i - 1] ?? ''; });
  $('numbers').replaceChildren(...rows.map(([label, ...texts]) => { const r = document.createElement('tr'), h = Object.assign(document.createElement('th'), { scope: 'row', textContent: label }); r.append(h, ...texts.map(t => Object.assign(document.createElement('td'), { textContent: t ?? '' }))); return r; }));
}
