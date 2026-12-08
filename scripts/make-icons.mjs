/* Generates the PNG icons Tauri needs for desktop and Android bundles.
   Pure Node (zlib only) so it runs anywhere without ImageMagick or Pillow.
   Run: npm run icons */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const NAVY = [11, 27, 51];
const INK = [249, 246, 239];
const ACCENT = [31, 59, 255];

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc(size * (stride + 1));
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const corner = size * 0.22;
  const ringOuter = size * 0.31;
  const ringInner = size * 0.245;
  const dot = size * 0.075;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      // rounded-square mask
      const dx = Math.max(corner - x, 0, x - (size - corner));
      const dy = Math.max(corner - y, 0, y - (size - corner));
      if (dx * dx + dy * dy > corner * corner) { rgba[i + 3] = 0; continue; }

      let color = NAVY;
      const r = Math.hypot(x - cx, y - cy);
      if (r <= ringOuter && r >= ringInner) color = INK;
      // accent "hand" of the dial: from centre up-right
      const ang = Math.atan2(y - cy, x - cx);
      if (r < ringInner && ang > -1.05 && ang < -0.75) color = ACCENT;
      const dotR = Math.hypot(x - (cx + Math.cos(-Math.PI / 2) * ringOuter * 0.005), y - (cy - ringOuter * 0.0));
      if (r < ringInner && dotR < dot && ang > -2.4 && ang < -2.1) color = ACCENT;

      rgba[i] = color[0];
      rgba[i + 1] = color[1];
      rgba[i + 2] = color[2];
      rgba[i + 3] = 255;
    }
  }
  return encodePng(size, rgba);
}

const outDir = new URL('../src-tauri/icons/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const targets = [
  ['32x32.png', 32],
  ['128x128.png', 128],
  ['128x128@2x.png', 256],
  ['icon.png', 512],
  ['Square30x30Logo.png', 30],
  ['Square44x44Logo.png', 44],
  ['Square71x71Logo.png', 71],
  ['Square89x89Logo.png', 89],
  ['Square107x107Logo.png', 107],
  ['Square142x142Logo.png', 142],
  ['Square150x150Logo.png', 150],
  ['Square284x284Logo.png', 284],
  ['Square310x310Logo.png', 310],
  ['StoreLogo.png', 50],
];

for (const [name, size] of targets) {
  writeFileSync(new URL(name, outDir), drawIcon(size));
}
writeFileSync(new URL('../icon-512.png', outDir), drawIcon(512));
console.log(`Wrote ${targets.length} icons to src-tauri/icons/`);
