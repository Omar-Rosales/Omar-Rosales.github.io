// Finishes the built site for search engines: node tools/finish_site.mjs _site
// 1. The sitemap lists each page by the same address that the page itself gives, and leaves out the pages that ask not to be listed.
// 2. Every tool page says, in a form that search engines read, what the tool is, who made it and which data it offers.
// What the tools and data sets are is in tools/site-data.json. Titles, descriptions and pictures come from the built pages.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
export const plain = text => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code) =>
  code[0] !== '#' ? ENTITIES[code.toLowerCase()] ?? all
    : String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : +code.slice(1)));

// What a built page says about itself in its head
export function readHead(html) {
  const head = html.slice(0, html.indexOf('</head>')), meta = (key, name) =>
    plain(head.match(new RegExp(`<meta ${key}="${name}" content="([^"]*)"`))?.[1] ?? '');
  return {
    title: meta('property', 'og:title'), description: meta('name', 'description'), image: meta('property', 'og:image'),
    address: plain(head.match(/<link rel="canonical" href="([^"]*)"/)?.[1] ?? ''),
    language: html.match(/<html[^>]*\blang="([^"]*)"/)?.[1] ?? 'en',
    hidden: /<meta name="robots" content="[^"]*noindex/.test(head),
    year: html.match(/class="citing"[^>]*data-year="(\d{4})"/)?.[1],
  };
}

export function tidySitemap(xml, isHidden) {
  return xml.replace(/[ \t]*<url>\s*<loc>([^<]*)<\/loc>[\s\S]*?<\/url>\n?/g, (entry, address) =>
    isHidden(address) ? '' : entry.replace(address, address.replace(/\/index\.html$/, '/')));
}

export function describeTool(page, data) {
  const tool = {
    '@type': 'WebApplication', '@id': page.address + '#tool', name: page.title, url: page.address, description: page.description,
    applicationCategory: 'HealthApplication', operatingSystem: 'Any', browserRequirements: 'Needs JavaScript', inLanguage: page.language,
    isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    author: data.person, license: data.codeLicense,
  };
  if (page.image) tool.image = page.image;
  if (page.year) tool.datePublished = page.year;
  return tool;
}

export function describeData(page, set, data) {
  return {
    '@type': 'Dataset', '@id': page.address + '#data', name: set.name, description: set.description, url: page.address,
    keywords: set.keywords, temporalCoverage: set.temporalCoverage, spatialCoverage: { '@type': 'Place', name: set.spatialCoverage },
    license: set.license, isAccessibleForFree: true, inLanguage: 'en', creator: data.person, publisher: data.person,
  };
}

const MARK = '<script type="application/ld+json" id="about-this-page">';
export function addToHead(html, things) {
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': things }).replace(/</g, '\\u003c');
  const clean = html.replace(new RegExp(MARK.replace(/[+/]/g, '\\$&') + '[\\s\\S]*?</script>\\n?'), '');
  return clean.replace('</head>', `${MARK}${json}</script>\n</head>`);
}

export function finish(folder, data) {
  const file = address => join(folder, address.slice(data.site.length + 1).replace(/\/$/, '/index.html') || 'index.html');
  const map = join(folder, 'sitemap.xml'), before = readFileSync(map, 'utf8');
  const after = tidySitemap(before, address => address.startsWith(data.site + '/') && existsSync(file(address)) && readHead(readFileSync(file(address), 'utf8')).hidden);
  writeFileSync(map, after);
  for (const tool of data.apps) {
    const path = join(folder, tool, 'index.html');
    if (!existsSync(path)) throw new Error(`The tool ${tool} is in tools/site-data.json but has no page in ${folder}`);
    const html = readFileSync(path, 'utf8'), page = readHead(html);
    if (!page.title || !page.description || !page.address) throw new Error(`The page of ${tool} lacks a title, a description or its address`);
    const things = [describeTool(page, data)];
    if (data.datasets[tool]) things.push(describeData(page, data.datasets[tool], data));
    writeFileSync(path, addToHead(html, things));
  }
  const count = text => (text.match(/<url>/g) ?? []).length;
  return { listed: count(after), leftOut: count(before) - count(after), tools: data.apps.length, datasets: Object.keys(data.datasets).length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(readFileSync(new URL('site-data.json', import.meta.url), 'utf8'));
  const done = finish(process.argv[2] ?? '_site', data);
  console.log(`Sitemap: ${done.listed} pages listed, ${done.leftOut} left out. Structured data: ${done.tools} tools, ${done.datasets} data sets.`);
}
