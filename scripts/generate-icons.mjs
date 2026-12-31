// Generates PWA icons (PNG) and favicon.svg without external dependencies.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icons');
mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const GLYPHS = {
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111']
};

function makeIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const bg = [15, 118, 110, 255]; // brand-700
  const fg = [255, 255, 255, 255];
  const radius = size * 0.22;
  const textScale = Math.floor((size * 0.42) / 7);
  const glyphW = 5 * textScale;
  const gap = textScale;
  const totalW = glyphW * 2 + gap;
  const startX = Math.floor((size - totalW) / 2);
  const startY = Math.floor((size - 7 * textScale) / 2);

  const inText = (x, y) => {
    const relX = x - startX;
    const relY = y - startY;
    if (relX < 0 || relY < 0 || relY >= 7 * textScale) return false;
    const which = relX < glyphW ? 'F' : relX >= glyphW + gap ? '2' : null;
    if (!which) return false;
    const gx = which === 'F' ? relX : relX - glyphW - gap;
    const col = Math.floor(gx / textScale);
    const row = Math.floor(relY / textScale);
    if (col < 0 || col > 4 || row < 0 || row > 6) return false;
    return GLYPHS[which][row][col] === '1';
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let color = bg;
      // rounded corners
      const dx = x < radius ? radius - x : x > size - radius ? x - (size - radius) : 0;
      const dy = y < radius ? radius - y : y > size - radius ? y - (size - radius) : 0;
      if (dx > 0 && dy > 0 && dx * dx + dy * dy > radius * radius) {
        color = [0, 0, 0, 0];
      } else if (inText(x, y)) {
        color = fg;
      }
      const i = (y * size + x) * 4;
      rgba[i] = color[0];
      rgba[i + 1] = color[1];
      rgba[i + 2] = color[2];
      rgba[i + 3] = color[3];
    }
  }
  return encodePng(size, size, rgba);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180], ['favicon-32.png', 32]]) {
  const buf = makeIcon(size);
  const target = name.startsWith('icon') ? join(outDir, name) : join(root, 'public', name);
  writeFileSync(target, buf);
  console.log('wrote', target, buf.length);
}

writeFileSync(
  join(root, 'public', 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f766e"/><text x="32" y="42" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="30" fill="#fff">F2</text></svg>\n`
);
console.log('wrote favicon.svg');
