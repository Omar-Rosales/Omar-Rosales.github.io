// Turns the drawing into files. PNG files carry their resolution, so a journal figure opens at its printed size.

const table = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ c >>> 1 : c >>> 1; return c >>> 0; });
const checksum = bytes => { let c = 0xFFFFFFFF; for (const b of bytes) c = table[(c ^ b) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0; };

// Adds the resolution right after the first block of a PNG file
export function stamp(png, dpi) {
  const block = new Uint8Array(21), view = new DataView(block.buffer), perMeter = Math.round(dpi / .0254);
  view.setUint32(0, 9); block.set([112, 72, 89, 115], 4); view.setUint32(8, perMeter); view.setUint32(12, perMeter); block[16] = 1; view.setUint32(17, checksum(block.subarray(4, 17)));
  const out = new Uint8Array(png.length + 21); out.set(png.subarray(0, 33)); out.set(block, 33); out.set(png.subarray(33), 54);
  return out;
}

// Some phones cannot hold a picture of more than 16 million dots, so very tall figures get a little less detail
export const detail = (figure, scale) => Math.min(scale, Math.sqrt(16.5e6 / (figure.width * figure.height)), 8000 / figure.height, 8000 / figure.width);

export async function toPng(figure, want, dpi) {
  const scale = detail(figure, want), w = Math.round(figure.width * scale), h = Math.round(figure.height * scale);
  const big = figure.svg.replace(/width="[\d.]+" height="[\d.]+"/, `width="${w}" height="${h}"`), url = URL.createObjectURL(new Blob([big], { type: 'image/svg+xml' })), image = new Image();
  try {
    await new Promise((yes, no) => { image.onload = yes; image.onerror = () => no(new Error('The picture could not be drawn.')); image.src = url; });
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const pen = canvas.getContext('2d'); pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); pen.drawImage(image, 0, 0, w, h);
    const blob = await new Promise(done => canvas.toBlob(done, 'image/png')); if (!blob) throw new Error('This browser could not make the picture.');
    return new Blob([stamp(new Uint8Array(await blob.arrayBuffer()), dpi * scale / want)], { type: 'image/png' });
  } finally { URL.revokeObjectURL(url); }
}

export const toSvg = figure => new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + figure.svg], { type: 'image/svg+xml' });
export const toCsv = rows => new Blob(['\ufeff' + rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv' });
export const fileName = (title, end) => (String(title || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'trend-chart') + end;

// A preview of this page can hand files over in its own way, by setting window.saveFile
export async function handOver(name, blob) {
  if (window.saveFile) return window.saveFile(name, blob);
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}
