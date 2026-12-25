// Checks the color scheme: node --test tools/tests/*.test.mjs
// The site is graphite with one blue. Charts of data keep their own scales, and nothing else brings back the old purple.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8');
// The colors that the old scheme was built from: its darks, its tints, its yellow button and its teal underline
const OLD = ['#1d1447', '#140d33', '#1a1536', '#43387a', '#5a5478', '#8d82bf', '#7468ad', '#a79dd3', '#cbc3ea', '#dedaec', '#e5e0f6', '#f5f3fb', '#f4f2fb'];

test('the styles, scripts and templates use the new scheme', () => {
  const styles = read('styles/site.scss');
  for (const [name, color] of [['night', '#0f1218'], ['deep', '#0a0c10'], ['ink', '#12151b'], ['bright', '#8fe1ff'], ['accent', '#2f6fed'], ['accent-text', '#1c4fc4'], ['figure', '#2a5bd7']]) assert.match(styles, new RegExp(`^\\$${name}: ${color};`, 'm'), name);
  const files = ['styles/site.scss', 'assets/site-script.html', 'assets/site-head.html', 'assets/img/favicon.svg', 'index.qmd', 'cv.qmd',
    ...readdirSync(new URL('templates/', root)).map(name => `templates/${name}`),
    ...readdirSync(root, { recursive: true }).filter(name => /^[a-z-]+(\/tracts)?\/[a-z_.-]+\.(css|js)$/.test(name.replaceAll('\\', '/')) && !/node_modules|_site|site_libs|dashboards/.test(name)).map(name => name.replaceAll('\\', '/'))];
  assert.ok(files.length > 60, `${files.length} files looked at`);
  for (const file of files) { const text = read(file).toLowerCase(); for (const color of OLD) assert.ok(!text.includes(color), `${file} still has ${color}`); }
  // The old names said what the colors looked like. The new ones say what they are for.
  for (const file of files) assert.doesNotMatch(read(file), /var\(--(teal|teal-text|blue)\)/, file);
});

test('the map on the home page has eleven blues, from deep to ice, and the icon matches', () => {
  const colors = read('assets/site-script.html').match(/const colors = \[([^\]]+)\]/)[1].match(/#[0-9a-f]{6}/g);
  assert.equal(colors.length, 11);
  const light = color => [1, 3, 5].reduce((sum, at) => sum + parseInt(color.slice(at, at + 2), 16), 0);
  for (let i = 1; i < colors.length; i++) assert.ok(light(colors[i]) > light(colors[i - 1]), `${colors[i]} is lighter than ${colors[i - 1]}`);
  for (const color of colors) { const [r, g, b] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)); assert.ok(b > r && b >= g, `${color} is a blue`); }
  const icon = read('assets/img/favicon.svg');
  assert.match(icon, /fill="#0f1218"/); assert.match(icon, /fill="#8fe1ff"/);
  for (const picture of ['apple-touch-icon.png', 'assets/img/share-card.png']) assert.ok(existsSync(new URL(picture, root)), picture);
  assert.match(read('index.qmd'), /The larger, lighter ones are a good place to start\./);
});
