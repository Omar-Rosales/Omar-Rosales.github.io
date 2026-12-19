// Opens a zip file for the tests: a Map from the name of each file to its text. It stops when a checksum is wrong.
import zlib from 'node:zlib';
import { checksum } from '../../assets/zip.js';

export function unzip(b) {
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])), files = new Map();
  let at = b.readUInt32LE(end + 16);
  for (let k = 0; k < b.readUInt16LE(end + 10); k++) {
    const way = b.readUInt16LE(at + 10), sum = b.readUInt32LE(at + 16), small = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24), long = b.readUInt16LE(at + 28), from = b.readUInt32LE(at + 42), name = b.toString('utf8', at + 46, at + 46 + long);
    const start = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28), body = b.subarray(start, start + small), whole = way === 8 ? zlib.inflateRawSync(body) : body;
    if (whole.length !== size || checksum(whole) !== sum) throw new Error(`${name} is damaged`);
    files.set(name, whole.toString('utf8')); at += 46 + long + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return files;
}
