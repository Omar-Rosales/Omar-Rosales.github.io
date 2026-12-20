import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { ask } from '../../assets/ask.js';

const real = { fetch: globalThis.fetch, wait: globalThis.setTimeout };
const answers = list => { let n = 0; globalThis.fetch = async () => { const a = list[Math.min(n++, list.length - 1)]; if (a === 0) throw new TypeError('no connection'); return { ok: a < 400, status: a }; }; return () => n; };

test('a busy server is asked again, and a missing file is not', async () => {
  globalThis.setTimeout = go => real.wait(go, 0);
  try {
    for (const [list, status, tries] of [[[200], 200, 1], [[503, 200], 200, 2], [[0, 503, 200], 200, 3], [[404, 200], 404, 1], [[503, 503, 503, 200], 503, 3]]) { const count = answers(list); assert.equal((await ask('x')).status, status); assert.equal(count(), tries); }
    answers([0, 0, 0]); await assert.rejects(ask('x'));
  } finally { globalThis.fetch = real.fetch; globalThis.setTimeout = real.wait; }
});

test('what the head of a page asked for is used once, and a failed try is made again', async () => {
  globalThis.setTimeout = go => real.wait(go, 0);
  try {
    const count = answers([200]), good = { ok: true, status: 200, first: true };
    globalThis.early = new Map([['https://a/b', Promise.resolve(good)], ['https://a/c', Promise.resolve(null)], ['https://a/d', Promise.resolve({ ok: false, status: 503 })]]);
    assert.equal(await ask(new URL('https://a/b')), good); assert.equal(count(), 0);
    for (const name of ['b', 'c', 'd']) { const answer = await ask(new URL('https://a/' + name)); assert.equal(answer.status, 200); assert.equal(answer.first, undefined); }
    assert.equal(count(), 3); assert.equal(globalThis.early.size, 0);
  } finally { globalThis.fetch = real.fetch; globalThis.setTimeout = real.wait; delete globalThis.early; }
});

test('a page only asks early for files that its tool reads, under the address that the tool uses', () => {
  const root = new URL('../../', import.meta.url); let n = 0;
  for (const tool of readdirSync(root)) {
    const page = new URL(`${tool}/index.qmd`, root); if (!existsSync(page)) continue;
    for (const [, list] of readFileSync(page, 'utf8').matchAll(/var early = new Map\(\[([^\]]+)\]/g)) for (const [, file] of list.matchAll(/'([^']+)'/g)) { assert.ok(existsSync(new URL(file, page)), `${tool}: ${file}`); n++; }
  }
  assert.ok(n > 15, `${n} files`);
});
