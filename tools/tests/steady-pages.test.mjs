// Checks what keeps a page from jumping while it loads: node --test tools/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8');
const TOOLS = ['heat-waves', 'heat-waves/tracts', 'cold-waves', 'smoke-days', 'air-pollution', 'pesticide-use', 'light-at-night', 'deprivation-index', 'drive-times', 'dialysis-drive-times', 'tract-converter', 'indice-de-marginacion', 'mortalidad-por-cancer'];

test('each tool holds the room for its first answer', () => {
  // The hidden text is what the tool shows first. When its first place or its wording changes, change the text in the page too.
  for (const tool of TOOLS) {
    const page = read(`${tool}/index.qmd`);
    assert.match(page, /<p class="answer" id="answer" role="status"><span class="hold" aria-hidden="true">\S/, tool);
    assert.match(page, /<p id="records"><span class="hold" aria-hidden="true">[^<]/, tool);
  }
  for (const tool of ['trend-charts', 'graficas-de-tendencias', 'rate-calculator', 'calculadora-de-tasas', 'sir-calculator'])
    assert.match(read(`${tool}/index.qmd`), /<div class="say" id="say" role="status"><p class="hold" aria-hidden="true">[^<]/, tool);
  assert.match(read('styles/site.scss'), /^\.hold \{ visibility: hidden; \}$/m);
  assert.match(read('trend-charts/charts.css'), /#drawing:empty \{ aspect-ratio:/);
  assert.match(read('rate-calculator/calculator.css'), /#forest:empty \{ min-height:/);
});

test('the fonts are fetched early and the icon font is not fetched at all', () => {
  const head = read('assets/site-head.html'), styles = read('styles/site.scss');
  for (const font of ['funnel-sans', 'funnel-display']) {
    assert.ok(existsSync(new URL(`assets/fonts/${font}.woff2`, root)), font);
    assert.match(styles, new RegExp(`url\\("assets/fonts/${font}\\.woff2"\\)`));
    assert.match(head, new RegExp(`<link rel="preload" href="/site_libs/bootstrap/assets/fonts/${font}\\.woff2" as="font" type="font/woff2" crossorigin>`));
  }
  assert.match(styles, /\.code-copy-button > \.bi::before \{ font-family: inherit !important; \}/);
});

test('the round portrait on the home page has a small copy, and the full one stays for search engines', () => {
  const home = read('index.qmd');
  assert.match(home, /src="assets\/img\/omar-rosales\.jpg" srcset="assets\/img\/omar-rosales-276\.jpg 276w, assets\/img\/omar-rosales\.jpg 591w" sizes="92px"/);
  assert.ok(existsSync(new URL('assets/img/omar-rosales-276.jpg', root)));
  assert.match(read('_quarto.yml'), /^    - assets\/img\/omar-rosales-276\.jpg$/m);
});

test('the home page has a Spanish version, and each points to the other', () => {
  const es = read('es/index.qmd'), en = read('index.qmd');
  assert.match(es, /^lang: es-MX$/m);
  for (const page of [es, en]) {
    assert.match(page, /<link rel="alternate" hreflang="es" href="https:\/\/omar-rosales\.github\.io\/es\/">/);
    assert.match(page, /<link rel="alternate" hreflang="en" href="https:\/\/omar-rosales\.github\.io\/">/);
  }
  assert.match(es, /hreflang="en" lang="en">In English<\/a>/);
  assert.match(en, /<a href="es\/index\.html" hreflang="es">/);
  assert.match(read('templates/menu-es.html'), /navbar-brand'\)\?\.setAttribute\('href', '\/es\/'\)/);
});
