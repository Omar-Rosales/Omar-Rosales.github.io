// Puts a few files into one zip file, right in the browser
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ c >>> 1 : c >>> 1; return c >>> 0; });
export const checksum = bytes => { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0; };

// Makes a file smaller where the browser can. Where it cannot, the file goes in as it is.
async function press(bytes) {
  try {
    const small = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    if (small.length < bytes.length) return [8, small];
  } catch { /* an older browser */ }
  return [0, bytes];
}
const numbers = (...list) => { const out = new Uint8Array(list.reduce((n, [size]) => n + size, 0)), view = new DataView(out.buffer); let at = 0; for (const [size, v] of list) { if (size === 2) view.setUint16(at, v, true); else view.setUint32(at, v, true); at += size; } return out; };

// files: [{ name, data }], where data is text, a Blob or bytes
export async function zip(files, day = new Date()) {
  const parts = [], book = [], time = day.getHours() << 11 | day.getMinutes() << 5 | day.getSeconds() >> 1, date = day.getFullYear() - 1980 << 9 | day.getMonth() + 1 << 5 | day.getDate();
  let at = 0;
  for (const { name, data } of files) {
    const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : typeof data === 'string' ? new TextEncoder().encode(data) : data, [way, body] = await press(bytes), title = new TextEncoder().encode(name);
    const facts = [[2, 20], [2, 0x0800], [2, way], [2, time], [2, date], [4, checksum(bytes)], [4, body.length], [4, bytes.length], [2, title.length], [2, 0]];
    parts.push(numbers([4, 0x04034b50], ...facts), title, body);
    book.push(numbers([4, 0x02014b50], [2, 20], ...facts, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), title);
    at += 30 + title.length + body.length;
  }
  const size = book.reduce((n, b) => n + b.length, 0);
  return new Blob([...parts, ...book, numbers([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0])], { type: 'application/zip' });
}
