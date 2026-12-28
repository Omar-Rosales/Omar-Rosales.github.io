// Small things that the pages about places share: notes that follow the pointer, the search box, the years and the buttons
import { onPage, toSave } from '../heat-waves/figure.js';
import { fileName, handOver, toCsv, toPng } from '../trend-charts/save.js';
import { W } from './words.js';

export const $ = id => document.getElementById(id);
export const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const option = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });
export { fileName, handOver, toCsv };

// ---- charts ----
const pen = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d'), widths = new Map();
const measurer = font => (text, size) => { const key = font + text; if (!widths.has(key)) { pen.font = `100px ${font}`; if (widths.size > 3000) widths.clear(); widths.set(key, pen.measureText(text).width / 100); } return widths.get(key) * size; };
export const measure = measurer('"Funnel Sans", "Segoe UI", system-ui, sans-serif'), arial = measurer('Arial, Helvetica, sans-serif'), forget = () => widths.clear();
// Draws a chart into a box of the page. height is a number, or works it out from the width.
export function chart(id, draw, data, height, label) {
  const box = $(id), width = Math.floor(box.clientWidth); if (!width) return null; const size = width < 460 ? 13 : 14;
  const made = onPage(draw, data, { width, height: typeof height === 'function' ? height(width, size) : height, size }, measure); box.innerHTML = made.svg; if (label) box.setAttribute('aria-label', label); return made;
}
export async function picture(draw, data, words, name, size) { const f = toSave(draw, data, words, arial, size); await handOver(fileName(name, '.png'), await toPng(f, 2, 192)); }
export const busy = (id, work) => { $(id).onclick = async () => { const b = $(id), was = b.textContent; b.disabled = true; try { await work(); } catch (error) { console.error(error); b.textContent = W.failed; setTimeout(() => { b.textContent = was; }, 4000); } b.disabled = false; }; };
// What is saved has to belong to the place and the year that the page names at that moment, so this waits until their numbers are there
export async function caughtUp(there, then) { for (let k = 0; k < 150; k++) { if (there()) return then(); await new Promise(next => setTimeout(next, 100)); } throw new Error('The numbers did not load'); }
export async function copyText(button, from) { const was = button.textContent; try { await navigator.clipboard.writeText(from.textContent); button.textContent = W.copied; } catch { getSelection().selectAllChildren(from); button.textContent = W.selected; } setTimeout(() => { button.textContent = was; }, 2500); }

// ---- notes that follow the pointer ----
export function tip(note, html, x, y) { if (!html) { note.hidden = true; return; } note.innerHTML = html; note.hidden = false; const w = note.parentElement.clientWidth, half = note.offsetWidth / 2; note.style.left = `${Math.min(w - half - 4, Math.max(half + 4, x))}px`; const above = y - note.offsetHeight - 14; note.style.top = `${above < -8 ? y + 18 : above}px`; }
// A finger leaves the screen right away, so the note stays a little longer
export const leave = note => e => { clearTimeout(note.later); if (e.pointerType === 'mouse') tip(note, ''); else note.later = setTimeout(() => tip(note, ''), 4000); };

// ---- the search box ----
// items: [{ name, more, weight }]. code(text) gives [[place in items, text]] for a number that somebody types, and may take time. Without it, numbers are searched like names.
// A page with two search boxes gives the second one a prefix of its own, so that the choices of the two lists have different ids.
export class Finder {
  constructor(input, list, { items, code, choose, now, none = W.noName, prefix = 'o' }) {
    Object.assign(this, { input, list, items, code, choose, now, none, prefix }); this.names = items.map(c => plain(`${c.name} ${c.more} ${c.also ?? ''}`).split(' ')); this.firsts = items.map(c => plain(c.name)); this.states = items.map(c => plain(c.also ?? '')); this.shown = []; this.active = -1;
    input.oninput = () => this.suggest(); input.onkeydown = e => this.keys(e); input.onfocus = () => input.select(); input.onclick = () => { if (list.hidden) setTimeout(() => input.select()); }; input.onblur = () => { this.close(); input.value = now(); };
  }
  async search(text) {
    const q = plain(text); if (!q) return []; if (this.code && /^\d{3,}$/.test(q)) return this.code(q);
    const words = q.split(' '), hits = []; this.names.forEach((parts, i) => { if (words.every(w => parts.some(p => p.startsWith(w)))) hits.push([words.length > 1 && this.states[i] && words.at(-1) === this.states[i] ? -1 : this.firsts[i] === q ? 0 : this.firsts[i].startsWith(q) ? 1 : this.firsts[i].startsWith(words[0]) ? 2 : 3, -this.items[i].weight, i]); });   // Jefferson CO means Colorado
    return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 8).map(h => [h[2], this.items[h[2]].more]);
  }
  close() { this.list.hidden = true; this.input.setAttribute('aria-expanded', 'false'); this.input.removeAttribute('aria-activedescendant'); this.active = -1; }
  mark(k) { this.active = k; [...this.list.children].forEach((o, i) => { o.setAttribute('aria-selected', i === k); if (i === k) o.scrollIntoView({ block: 'nearest' }); }); if (k >= 0) this.input.setAttribute('aria-activedescendant', `${this.prefix}${k}`); else this.input.removeAttribute('aria-activedescendant'); }
  async suggest() {
    const text = this.input.value, found = await this.search(text).catch(() => []); if (this.input.value !== text) return; this.shown = found; this.list.innerHTML = '';
    found.forEach(([i, more], k) => { const o = Object.assign(document.createElement('li'), { id: `${this.prefix}${k}` }); o.setAttribute('role', 'option'); o.append(this.items[i].name, Object.assign(document.createElement('span'), { textContent: more })); o.onpointerdown = e => { e.preventDefault(); this.pick(k); this.input.blur(); }; this.list.append(o); });
    if (!found.length && plain(text).length > 1) { const o = document.createElement('li'); o.className = 'none'; o.textContent = this.code && /^\d+$/.test(plain(text)) ? plain(text).length < 5 ? W.digits : W.noCode : this.none; this.list.append(o); }
    this.list.hidden = !this.list.children.length; this.input.setAttribute('aria-expanded', String(!this.list.hidden)); this.mark(found.length ? 0 : -1);
  }
  pick(k) { const [i] = this.shown[k]; this.close(); this.choose(i); this.input.value = this.now(); }
  keys(e) {
    const n = this.shown.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (this.list.hidden) return this.suggest(); if (n) this.mark((this.active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n); }
    else if (e.key === 'Enter') { e.preventDefault(); if (this.shown[this.active] && !this.list.hidden) { this.pick(this.active); this.input.select(); } }
    else if (e.key === 'Escape') { this.close(); this.input.value = this.now(); }
  }
}

// ---- the years ----
export class Years {
  // ids: play, strip, year, firstyear, lastyear. list: the years there are. heights: one number from 0 to 1 for each year
  constructor(list, year, change) {
    Object.assign(this, { list, year, change }); this.still = matchMedia('(prefers-reduced-motion: reduce)');
    $('year').oninput = e => { this.stop(); this.set(this.list[+e.target.value]); }; $('play').onclick = () => this.play(); $('play').textContent = W.play; $('play').setAttribute('aria-label', W.playAll); this.use(list, year);
  }
  use(list, year, heights) { this.list = list; this.year = year; Object.assign($('year'), { min: 0, max: list.length - 1 }); $('firstyear').textContent = list[0]; $('lastyear').textContent = list.at(-1); this.bars(heights ?? list.map(() => .5)); this.show(); }
  bars(heights) { this.heights = heights; const n = this.list.length; $('strip').setAttribute('viewBox', `0 0 ${n * 10} 100`); $('strip').innerHTML = this.list.map((y, i) => { const h = heights[i] === null ? 0 : Math.max(4, heights[i] * 96); return `<rect data-y="${y}" x="${i * 10 + 1}" y="${(100 - h).toFixed(1)}" width="8" height="${h.toFixed(1)}"/>`; }).join(''); this.show(); }
  show() { $('year').value = this.list.indexOf(this.year); $('year').setAttribute('aria-valuetext', String(this.year)); for (const r of $('strip').querySelectorAll('rect')) r.classList.toggle('on', +r.dataset.y === this.year); }
  set(year) { if (!this.list.includes(year) || year === this.year) return this.show(); this.year = year; this.show(); this.change(year, !!this.timer); }
  stop() { if (!this.timer) return; clearInterval(this.timer); this.timer = null; $('play').textContent = W.play; $('play').setAttribute('aria-label', W.playAll); this.change(this.year, false); }
  play() {
    if (this.timer) return this.stop(); if (this.year === this.list.at(-1)) this.set(this.list[0]); $('play').textContent = W.stop; $('play').setAttribute('aria-label', W.stop);
    this.timer = setInterval(() => { const next = this.list[this.list.indexOf(this.year) + 1]; if (next === undefined) return this.stop(); this.set(next); }, this.still.matches ? 1400 : this.list.length > 24 ? 420 : 700);
  }
}
export const tooOld = () => typeof DecompressionStream === 'undefined';
