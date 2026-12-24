// Checks the notice to Bing and the other IndexNow search engines: node --test tools/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprints, changed, notice, fileOf, listed, VERSIONS } from '../tell_search_engines.mjs';

const root = new URL('../../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8');
const data = JSON.parse(read('tools/site-data.json')), SITE = 'https://omar-rosales.github.io';

test('the key follows the rules of IndexNow and the site serves it', () => {
  const key = data.indexNow.key;
  assert.match(key, /^[a-f0-9]{32}$/);                    // 8 to 128 letters, digits or dashes
  assert.equal(read(`${key}.txt`), key);                  // the file holds the key and nothing else
  assert.match(read('_quarto.yml'), new RegExp(`^    - ${key}\\.txt$`, 'm'));
  assert.equal(data.indexNow.endpoint, 'https://api.indexnow.org/indexnow');
  assert.match(read('.github/workflows/publish.yml'), /tell_search_engines\.mjs note _site/);
  assert.match(read('.github/workflows/publish.yml'), /tell_search_engines\.mjs send/);
});

test('an address leads to its file', () => {
  assert.equal(fileOf(`${SITE}/`, SITE), 'index.html');
  assert.equal(fileOf(`${SITE}/about.html`, SITE), 'about.html');
  assert.equal(fileOf(`${SITE}/heat-waves/tracts/`, SITE), 'heat-waves/tracts/index.html');
  assert.deepEqual(listed('<url><loc>a</loc></url><url>\n<loc>b</loc></url>'), ['a', 'b']);
});

test('only new, changed and removed pages are sent', () => {
  const before = { a: '1', b: '2', c: '3' }, now = { a: '1', b: '9', d: '4' };
  assert.deepEqual(changed(before, now), ['b', 'c', 'd']);
  assert.deepEqual(changed(before, before), []);
  assert.deepEqual(changed(null, now), ['a', 'b', 'd']);    // the first time, every page is new
});

test('a page gets a new fingerprint only when it changes', () => {
  const folder = mkdtempSync(join(tmpdir(), 'site-'));
  mkdirSync(join(folder, 'smoke-days'));
  writeFileSync(join(folder, 'index.html'), '<h1>Home</h1>');
  writeFileSync(join(folder, 'smoke-days/index.html'), '<h1>Smoke</h1>');
  writeFileSync(join(folder, 'sitemap.xml'), `<urlset><url><loc>${SITE}/</loc></url><url><loc>${SITE}/smoke-days/</loc></url></urlset>`);
  const first = fingerprints(folder, SITE);
  assert.deepEqual(Object.keys(first), [`${SITE}/`, `${SITE}/smoke-days/`]);
  assert.match(first[`${SITE}/`], /^[a-f0-9]{16}$/);
  writeFileSync(join(folder, 'smoke-days/index.html'), '<h1>Smoke days</h1>');
  assert.deepEqual(changed(first, fingerprints(folder, SITE)), [`${SITE}/smoke-days/`]);
  assert.equal(VERSIONS, 'page-versions.json');
});

test('the notice names the site, the key file and the pages', () => {
  const sent = notice([`${SITE}/`, `${SITE}/about.html`], data);
  assert.deepEqual(Object.keys(sent), ['host', 'key', 'keyLocation', 'urlList']);
  assert.equal(sent.host, 'omar-rosales.github.io');
  assert.equal(sent.keyLocation, `${SITE}/${data.indexNow.key}.txt`);
  assert.deepEqual(sent.urlList, [`${SITE}/`, `${SITE}/about.html`]);
});
