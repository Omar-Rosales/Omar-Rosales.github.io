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

export function fingerprints(folder, site) {
  const pages = {};
  for (const address of listed(readFileSync(join(folder, 'sitemap.xml'), 'utf8')))
    pages[address] = createHash('sha256').update(readFileSync(join(folder, fileOf(address, site)))).digest('hex').slice(0, 16);
  return pages;
}

// New pages, changed pages and pages that are gone. With nothing to compare to, every page counts as new.
export function changed(before, now) {
  const fresh = Object.keys(now).filter(address => before?.[address] !== now[address]);
  const gone = Object.keys(before ?? {}).filter(address => !(address in now));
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
    console.log(before ? `${list.length} of ${Object.keys(now).length} pages changed.` : `No earlier list was found, so all ${list.length} pages count as new.`);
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
