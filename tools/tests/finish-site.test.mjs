// Checks what the site tells search engines: node --test tools/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readHead, tidySitemap, describeTool, describeData, describeTrail, readList, addToHead, dropIcons, finish, plain } from '../finish_site.mjs';

const root = new URL('../../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8');
const data = JSON.parse(read('tools/site-data.json')), SITE = 'https://omar-rosales.github.io';
const page = (title, more = '') => `<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en" xml:lang="en"><head>
<meta name="description" content="Days of smoke &amp; more, for Omar&#39;s list.">
<title>${title} – Omar Rosales</title>
<meta property="og:title" content="${title}">
<meta property="og:image" content="${SITE}/assets/img/card.png">
<link rel="canonical" href="${SITE}/smoke-days/">${more}
</head><body><div class="citing" data-title="${title}" data-path="smoke-days/" data-year="2026" data-key="k"></div></body></html>`;

test('a page is read the way it was built', () => {
  const seen = readHead(page('Smoke day finder'));
  assert.deepEqual(seen, { title: 'Smoke day finder', description: "Days of smoke & more, for Omar's list.", image: `${SITE}/assets/img/card.png`,
    address: `${SITE}/smoke-days/`, language: 'en', hidden: false, year: '2026' });
  assert.equal(readHead(page('CV', '\n<meta name="robots" content="noindex">')).hidden, true);
  assert.equal(readHead(page('MINDSET – Omar Rosales')).title, 'MINDSET');   // some pages carry the name of the site in this title
  assert.equal(plain('a &lt; b &#x26; c&nbsp;d &unknown;'), 'a < b & c\u00a0d &unknown;');
});

test('the sitemap gives the addresses that the pages give, without the hidden pages', () => {
  const url = name => `  <url>\n    <loc>${SITE}/${name}</loc>\n    <lastmod>2026-12-20T07:05:33.982Z</lastmod>\n  </url>\n`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${url('smoke-days/index.html')}${url('cv.html')}${url('index.html')}${url('about.html')}</urlset>\n`;
  const tidy = tidySitemap(xml, address => address.endsWith('/cv.html'));
  assert.deepEqual([...tidy.matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => m[1]), [`${SITE}/smoke-days/`, `${SITE}/`, `${SITE}/about.html`]);
  assert.equal((tidy.match(/<lastmod>/g)).length, 3);
  assert.ok(tidy.endsWith('</urlset>\n'));
});

test('a tool and its data are described in full, and only once', () => {
  const html = page('Smoke day finder'), seen = readHead(html);
  const tool = describeTool(seen, data), set = describeData(seen, data.datasets['smoke-days'], data);
  assert.equal(tool.name, 'Smoke day finder');
  assert.equal(tool.author.name, 'Omar Rosales');
  assert.equal(tool.datePublished, '2026');
  assert.equal(set.creator['@id'], `${SITE}/#omar-rosales`);
  assert.equal(set.url, `${SITE}/smoke-days/`);
  const once = addToHead(html, [tool, set]), twice = addToHead(once, [tool, set]);
  assert.equal(once, twice);
  const block = once.match(/<script type="application\/ld\+json" id="about-this-page">([\s\S]*?)<\/script>\n<\/head>/);
  assert.deepEqual(JSON.parse(block[1])['@graph'].map(t => t['@type']), ['WebApplication', 'Dataset']);
  const trail = describeTrail(seen, { name: 'Tools', address: `${SITE}/tools.html` }, data);
  assert.deepEqual(trail.itemListElement.map(step => [step.position, step.name]), [[1, 'Home'], [2, 'Tools'], [3, 'Smoke day finder']]);
  assert.deepEqual(readList('<p class="crumb"><a href="../projects.html">All projects</a></p>', data), { name: 'Projects', address: `${SITE}/projects.html` });
  assert.equal(readList('<p>no list</p>', data), null);
  assert.ok(!addToHead(html, [{ name: '</script><b>' }]).includes('</script><b>'));
});

test('every tool and data set in the list has a page, and what search engines ask for', () => {
  const pages = [...read('_quarto.yml').matchAll(/"([a-z/-]+)\/index\.qmd"/g)].map(m => m[1]).filter(page => page !== 'es');   // es is the home page in Spanish, not a tool
  assert.deepEqual([...data.apps].sort(), [...pages].sort());
  for (const [tool, set] of Object.entries(data.datasets)) {
    assert.ok(data.apps.includes(tool), tool);
    assert.ok(set.name.length >= 20 && set.name.length <= 110, `${tool}: name`);
    assert.ok(set.description.length >= 50 && set.description.length <= 5000, `${tool}: description`);
    assert.ok(set.keywords.length >= 3, `${tool}: keywords`);
    assert.match(set.temporalCoverage, /^\d{4}\/(\d{4}|\.\.)$/, tool);
    assert.match(set.license, /^https:\/\/(creativecommons\.org\/licenses\/by\/4\.0\/|opendatacommons\.org\/licenses\/odbl\/1-0\/)$/, tool);
  }
  // Mexico's index belongs to CONAPO, so it is not offered as a data set of this site
  assert.equal(data.datasets['indice-de-marginacion'], undefined);
  // Mexico's deaths come from INEGI under its own terms and the population from CONAPO, so that tool offers no data set of this site either
  assert.equal(data.datasets['mortalidad-por-cancer'], undefined);
  for (const tool of ['drive-times', 'dialysis-drive-times']) assert.equal(data.datasets[tool].license, 'https://opendatacommons.org/licenses/odbl/1-0/');
});

test('a built site is finished in place', () => {
  const folder = mkdtempSync(join(tmpdir(), 'site-')), small = { ...data, apps: ['smoke-days'] };
  mkdirSync(join(folder, 'smoke-days'));
  writeFileSync(join(folder, 'smoke-days/index.html'), page('Smoke day finder'));
  writeFileSync(join(folder, 'cv.html'), page('CV', '\n<meta name="robots" content="noindex">'));
  writeFileSync(join(folder, 'sitemap.xml'), `<urlset>\n  <url>\n    <loc>${SITE}/smoke-days/index.html</loc>\n  </url>\n  <url>\n    <loc>${SITE}/cv.html</loc>\n  </url>\n</urlset>\n`);
  mkdirSync(join(folder, 'projects'));
  writeFileSync(join(folder, 'projects/smoke-days.html'), page('Smoke day finder, how it was made').replace('/smoke-days/"', '/projects/smoke-days.html"')
    .replace('<body>', '<body><p class="crumb"><a href="../tools.html">All tools</a></p>'));
  writeFileSync(join(folder, 'projects/moved.html'), '<html><head><meta http-equiv="refresh" content="0; url=x.html"></head></html>');
  assert.deepEqual(finish(folder, small), { listed: 1, leftOut: 1, tools: 1, datasets: Object.keys(data.datasets).length, trails: 1, lighter: 0 });
  assert.match(readFileSync(join(folder, 'smoke-days/index.html'), 'utf8'), /"@type":"Dataset"/);
  const project = readFileSync(join(folder, 'projects/smoke-days.html'), 'utf8').match(/id="about-this-page">([\s\S]*?)<\/script>/);
  assert.deepEqual(JSON.parse(project[1])['@graph'][0].itemListElement.map(step => step.item),
    [`${SITE}/`, `${SITE}/tools.html`, `${SITE}/projects/smoke-days.html`]);
  assert.ok(!readFileSync(join(folder, 'projects/moved.html'), 'utf8').includes('about-this-page'));
  assert.equal(readFileSync(join(folder, 'sitemap.xml'), 'utf8'), `<urlset>\n  <url>\n    <loc>${SITE}/smoke-days/</loc>\n  </url>\n</urlset>\n`);
  assert.throws(() => finish(folder, { ...data, apps: ['no-such-tool'] }), /has no page/);
});

test('the pages about Omar name him and his other profiles', () => {
  const identity = read('assets/identity.html'), block = identity.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const graph = JSON.parse(block[1])['@graph'], person = graph.find(t => t['@type'] === 'Person'), site = graph.find(t => t['@type'] === 'WebSite');
  assert.equal(person['@id'], data.person['@id']);
  assert.equal(person.name, 'Omar Rosales');
  assert.equal(site.name, 'Omar Rosales');
  for (const host of ['linkedin.com', 'orcid.org', 'scholar.google.com', 'github.com/Omar-Rosales', 'researchgate.net'])
    assert.ok(person.sameAs.some(a => a.includes(host)), host);
  assert.ok(existsSync(new URL(person.image.url.replace(SITE + '/', ''), root)));
  for (const name of ['index.qmd', 'about.qmd', 'experience.qmd', 'publications.qmd']) assert.match(read(name), /assets\/identity\.html/, name);
  assert.match(read('index.qmd'), /^pagetitle: "Omar Rosales/m);
  assert.match(read('robots.txt'), /^Sitemap: https:\/\/omar-rosales\.github\.io\/sitemap\.xml$/m);
});

test('no page asks for the icon style sheet, and no page needs it', () => {
  const head = '<link href="../site_libs/bootstrap/bootstrap-1.min.css" rel="stylesheet">\n<link href="../site_libs/bootstrap/bootstrap-icons.css" rel="stylesheet">\n<script src="x.js"></script>';
  assert.equal(dropIcons(head), '<link href="../site_libs/bootstrap/bootstrap-1.min.css" rel="stylesheet">\n<script src="x.js"></script>');
  assert.equal(dropIcons('<p>nothing to take out</p>'), '<p>nothing to take out</p>');
  // An icon from Bootstrap (a class such as bi-download) would show as an empty box. Draw the icon as a picture instead,
  // or take dropIcons out of tools/finish_site.mjs.
  const skip = /^(\.|_site|node_modules|site_libs|flu-forecast\/data|heat-waves\/data)/;
  const sources = readdirSync(new URL('.', root), { recursive: true }).filter(n => /\.(qmd|ejs|html|js|mjs|scss|css)$/.test(n) && !skip.test(n) && !n.includes('/tests/') && !n.startsWith('dashboards'));
  const users = sources.filter(n => /class(Name)?\s*[=:]\s*["'`][^"'`]*\bbi-[a-z]/.test(read(n)));
  assert.deepEqual(users, []);
});
