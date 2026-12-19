// Lets the tests read the files of the site from the disk instead of the network
import { readFile } from 'node:fs/promises';
import { readWith, Store } from '../store.js';
export const get = async url => { const raw = await readFile(url); return { ok: true, arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), json: async () => JSON.parse(raw) }; };
readWith(get);
export const storeOf = folder => new Store(new URL(`../../${folder}`, import.meta.url), get);
