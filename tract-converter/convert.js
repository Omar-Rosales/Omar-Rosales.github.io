// How census tracts of two censuses fit together, and how numbers move from one to the other. build.py writes the files.
export const PAIRS = [[2010, 2020], [2000, 2020], [2000, 2010]];
const WHOLE = .995;                          // a tract that goes to one place with nearly all of its people counts as whole

// One state: every piece is [old tract, new tract, people then, people now]
export function unpackPairs(state, { old, new: now, i, j, then, now: today }) {
  const a = old.split(' ').map(c => state + c), b = now.split(' ').map(c => state + c); let x = 0, y = 0; return i.map((step, k) => { x += step; y += j[k]; return [a[x], b[y], then[k], today[k]]; });
}

// Where the people of every tract are in the other census. Where nobody lived then, the people of now decide.
export class Crosswalk {
  constructor(pieces, forward) {
    this.forward = forward; this.parts = new Map(); this.people = new Map();      // code => [[code in the other census, share, people]]
    for (const [a, b, then, now] of pieces) { const [from, to, mine, other] = forward ? [a, b, then, now] : [b, a, now, then]; if (!this.parts.has(from)) this.parts.set(from, []); this.parts.get(from).push([to, mine, other]); }
    for (const [from, list] of this.parts) { const sum = list.reduce((s, p) => s + p[1], 0), rest = list.reduce((s, p) => s + p[2], 0); this.parts.set(from, list.map(([to, mine, other]) => [to, sum > 0 ? mine / sum : other / rest, sum > 0 ? mine : other * 1e-6]).filter(p => p[1] > 0)); }
    for (const list of this.parts.values()) for (const [to, , people] of list) this.people.set(to, (this.people.get(to) ?? 0) + people);
  }
  get(code) { return this.parts.get(code) ?? null; }
  // The one tract that holds most of the people of a tract
  main(code) { const list = this.parts.get(code); return list ? list.reduce((a, b) => b[1] > a[1] ? b : a) : null; }
}

// rows: [{ code, group, values }], kinds: 'count' or 'rate' for every value.
// Counts are divided among the new tracts by where the people lived. Rates become the average of the people of the new tract.
// covered is the share of those people who come from tracts with a number. Where the columns differ, the lowest share counts.
export function moveNumbers(rows, kinds, walk) {
  const out = new Map(), missing = new Set();
  for (const r of rows) {
    const list = walk.get(r.code); if (!list) { missing.add(r.code); continue; }
    if (!out.has(r.group)) out.set(r.group, new Map()); const group = out.get(r.group);
    for (const [to, share, people] of list) {
      let t = group.get(to); if (!t) group.set(to, t = { sum: kinds.map(() => 0), weight: kinds.map(() => 0), any: kinds.map(() => false), known: kinds.map(() => new Map()), all: 0, cut: 0 });
      t.all += people; if (share < WHOLE) t.cut += people;
      r.values.forEach((v, k) => { if (v === null) return; t.any[k] = true; t.known[k].set(r.code, people); if (kinds[k] === 'count') t.sum[k] += v * share; else { t.sum[k] += v * people; t.weight[k] += people; } });
    }
  }
  const done = []; for (const [group, places] of out) for (const [code, t] of places) { const all = walk.people.get(code), known = t.known.filter(m => m.size).map(m => [...m.values()].reduce((s, p) => s + p, 0)); done.push({ group, code, values: kinds.map((kind, k) => !t.any[k] ? null : kind === 'count' ? t.sum[k] : t.sum[k] / t.weight[k]), covered: known.length ? Math.min(1, Math.min(...known) / all) : 0, estimated: t.cut / t.all }); }
  const order = new Map([...out.keys()].map((g, i) => [g, i])); done.sort((a, b) => order.get(a.group) - order.get(b.group) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)); return { rows: done, missing: [...missing] };
}

// What happened to every new tract of a county: { code, people, kind, from: [[old tract, share of the people of the new one, share of the old one]] }
export function history(pieces, county) {
  const back = new Map(), all = new Map(), rest = new Map(); for (const [a, b, then, now] of pieces) { all.set(a, (all.get(a) ?? 0) + then); rest.set(a, (rest.get(a) ?? 0) + now); if (b.startsWith(county)) { if (!back.has(b)) back.set(b, []); back.get(b).push([a, then, now]); } }
  return [...back].map(([code, list]) => {
    const people = list.reduce((s, p) => s + p[2], 0), before = list.reduce((s, p) => s + p[1], 0), from = list.map(([a, then, now]) => [a, people > 0 ? now / people : then / before, all.get(a) > 0 ? then / all.get(a) : now / rest.get(a)]).filter(p => p[1] >= .01).sort((p, q) => q[1] - p[1]), whole = from.every(p => p[2] >= .99);
    return { code, people, kind: from.length === 1 ? whole ? 'same' : 'split' : whole ? 'merged' : 'redrawn', from };
  }).sort((a, b) => a.code < b.code ? -1 : 1);
}

// All the old and new tracts that hang together with one tract, for the picture: { old: [[code, people]], now: [[code, people]], bands: [[i, j, people then, people now]] }
export function family(pieces, code, most = 14) {
  const seen = { a: new Set(), b: new Set() }, big = pieces.filter(([, , then, now]) => then >= 1 || now >= 1), byA = new Map(), byB = new Map(); for (const p of big) { (byA.get(p[0]) ?? byA.set(p[0], []).get(p[0])).push(p); (byB.get(p[1]) ?? byB.set(p[1], []).get(p[1])).push(p); }
  const share = (p, list, k) => p[k] / (list.reduce((s, q) => s + q[k], 0) || 1), keep = p => share(p, byA.get(p[0]), 2) >= .02 || share(p, byB.get(p[1]), 3) >= .02, queue = [['b', code]];
  while (queue.length && seen.a.size + seen.b.size < most) { const [side, c] = queue.shift(); if (seen[side].has(c)) continue; seen[side].add(c); for (const p of (side === 'a' ? byA : byB).get(c) ?? []) if (keep(p)) queue.push(side === 'a' ? ['b', p[1]] : ['a', p[0]]); }
  const old = [...seen.a].sort(), now = [...seen.b].sort(), bands = big.filter(p => seen.a.has(p[0]) && seen.b.has(p[1]) && keep(p)).map(p => [old.indexOf(p[0]), now.indexOf(p[1]), p[2], p[3]]);
  return { old: old.map(c => [c, byA.get(c).reduce((s, p) => s + p[2], 0)]), now: now.map(c => [c, byB.get(c).reduce((s, p) => s + p[3], 0)]), bands, more: queue.some(([side, c]) => !seen[side].has(c)) };
}

// What a column probably holds: a count, or a rate, percentage or average
const RATE = /\b(rates?|percent\w*|pct|perc|prop\w*|share|ratio|mean|avg|average|median|med|index|idx|score|rank|per|density|income|smr|sir|rr|or|hr|p ?value|lat|lon\w*)\b|%|_p\b/i;
export function kindOf(title, values) { const v = values.filter(x => x !== null); return RATE.test(title.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_.]+/g, ' ')) || v.some(x => !Number.isInteger(x)) || v.some(x => x < 0) ? 'rate' : 'count'; }
