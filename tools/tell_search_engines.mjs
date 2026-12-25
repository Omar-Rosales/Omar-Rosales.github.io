// Tells Bing and the other search engines that take part in IndexNow which pages changed, so they come and read them.
// Google does not take part. It finds pages through the sitemap and Search Console.
//
//   node tools/tell_search_engines.mjs note _site changed.json   before the site goes online: notes which pages differ from the ones online now
//   node tools/tell_search_engines.mjs send changed.json         after it is online: sends that list
//
// The site keeps a short fingerprint of every page in page-versions.json. A page is sent only when its fingerprint changed,
// because search engines ask to be told about real changes and not about every build.
// The key in tools/site-data.json is not a password. It only shows that a notice comes from this site, which also serves it as a file.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSIONS = 'page-versions.json';

// A page's address in the sitemap, and the file that holds it
export const fileOf = (address, site) => address.slice(site.length + 1).replace(/\/$/, '/index.html') || 'index.html';
export const listed = sitemap => [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(found => found[1]);

// What a visitor reads on a page: its title, its description and its main part. The menu, the footer and the names of
// style and script files are left out, so a change to the look of the whole site does not count as a change to every page.
export const HOW = 'title, description and main part';
export function readable(html) {
  const title = html.match(/<title>[\s\S]*?<\/title>/)?.[0] ?? '', about = html.match(/<meta name="description"[^>]*>/)?.[0] ?? '';
  const main = html.match(/<main[\s\S]*<\/main>/)?.[0];
  return main ? title + about + main : html;
}

export function fingerprints(folder, site) {
  const pages = {};
  for (const address of listed(readFileSync(join(folder, 'sitemap.xml'), 'utf8')))
    pages[address] = createHash('sha256').update(readable(readFileSync(join(folder, fileOf(address, site)), 'utf8'))).digest('hex').slice(0, 16);
  return { how: HOW, pages };
}

// New pages, changed pages and pages that are gone. With nothing to compare to, every page counts as new.
// When the earlier list was made in another way, the fingerprints cannot be compared, so only new and removed pages count.
export function changed(before, now) {
  if (!before) return Object.keys(now.pages).sort();
  const same = before.how === now.how, earlier = before.pages ?? before;
  const fresh = Object.keys(now.pages).filter(address => !(address in earlier) || (same && earlier[address] !== now.pages[address]));
  const gone = Object.keys(earlier).filter(address => address !== 'how' && !(address in now.pages));
  return [...fresh, ...gone].sort();
}

export function notice(addresses, data) {
  const host = new URL(data.site).host;
  return { host, key: data.indexNow.key, keyLocation: `${data.site}/${data.indexNow.key}.txt`, urlList: addresses };
}

const WHAT = { 200: 'taken', 202: 'taken, and the key will be checked', 400: 'refused as badly formed', 403: 'refused, because the key file was not found on the site',
  422: 'refused, because an address does not belong to the site', 429: 'refused for now, because too many were sent' };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(readFileSync(new URL('site-data.json', import.meta.url), 'utf8')), [, , what, first, second] = process.argv;
  if (what === 'note') {
    let before = null;
    try {
      const answer = await fetch(`${data.site}/${VERSIONS}`, { signal: AbortSignal.timeout(20000) });
      if (answer.ok) before = await answer.json();
    } catch { /* without the earlier list, every page is sent once */ }
    const now = fingerprints(first, data.site), list = changed(before, now);
    writeFileSync(join(first, VERSIONS), JSON.stringify(now, null, 1) + '\n');
    writeFileSync(second, JSON.stringify(list));
    console.log(!before ? `No earlier list was found, so all ${list.length} pages count as new.`
      : before.how !== now.how ? `The earlier list was made in another way, so only new and removed pages count. There are ${list.length}.`
      : `${list.length} of ${Object.keys(now.pages).length} pages changed.`);
    for (const address of list.slice(0, 60)) console.log('  ' + address);
  } else if (what === 'send') {
    const list = JSON.parse(readFileSync(first, 'utf8'));
    if (!list.length) console.log('No page changed, so there is nothing to tell.');
    else {
      const answer = await fetch(data.indexNow.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(notice(list, data)), signal: AbortSignal.timeout(30000) });
      console.log(`Told the search engines about ${list.length} pages. Their answer was ${answer.status}, which means ${WHAT[answer.status] ?? 'something this script does not know'}.`);
      if (answer.status >= 400) process.exitCode = 1;
    }
  } else throw new Error('Say note or send');
}
