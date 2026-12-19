// The files that people can download: their sizes, and the data dictionary once somebody opens it
import { $ } from './ui.js';
const size = b => b < 1e6 ? `${Math.round(b / 1e3)} KB` : `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`;
export function takeAlong(store, dictionary, from) {
  store.json('downloads.json').then(sizes => { for (const a of document.querySelectorAll('#files a')) { const b = sizes[a.dataset.file]; if (b) a.nextElementSibling.textContent = size(b); } }).catch(() => {});
  $('dictionary').closest('details').addEventListener('toggle', async () => { const [{ showDictionary }, words] = await Promise.all([import('../assets/download.js'), import(new URL(dictionary, from))]); showDictionary($('dictionary'), words.default); }, { once: true });
}
