import assert from 'node:assert/strict';
import test from 'node:test';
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
