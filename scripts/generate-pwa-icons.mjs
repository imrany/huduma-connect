import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgbaBuffer) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    rgbaBuffer.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, {level: 9});
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function parsePNG(buf) {
  let offset = 8;
  let width = 0;
  let height = 0;
  const idatChunks = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(width * height * bpp);

  function paeth(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  }

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (1 + stride)];
    const rowIn = y * (1 + stride) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + x];
      const left = x >= bpp ? pixels[rowOut + x - bpp] : 0;
      const up = y > 0 ? pixels[rowOut - stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[rowOut - stride + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + left) & 0xff;
      else if (filter === 2) recon = (val + up) & 0xff;
      else if (filter === 3) recon = (val + Math.floor((left + up) / 2)) & 0xff;
      else if (filter === 4) recon = (val + paeth(left, up, upLeft)) & 0xff;
      pixels[rowOut + x] = recon;
    }
  }
  return {width, height, pixels};
}

function renderFromSourceEmblem(src, targetSize, maskable) {
  const out = Buffer.alloc(targetSize * targetSize * 4);
  const padRatio = maskable ? 0.18 : 0.1;
  const innerSize = targetSize * (1 - padRatio * 2);
  const offset = targetSize * padRatio;

  for (let y = 0; y < targetSize; y++) {
    for (let x = 0; x < targetSize; x++) {
      const nx = x / targetSize;
      const ny = y / targetSize;
      const outIdx = (y * targetSize + x) * 4;

      if (!maskable) {
        const rad = 0.22;
        const dx = Math.max(rad - nx, 0, nx - (1 - rad));
        const dy = Math.max(rad - ny, 0, ny - (1 - rad));
        if (dx * dx + dy * dy > rad * rad) {
          out[outIdx] = 0;
          out[outIdx + 1] = 0;
          out[outIdx + 2] = 0;
          out[outIdx + 3] = 0;
          continue;
        }
      }

      // White card background
      let r = 255;
      let g = 255;
      let b = 255;

      const sx = ((x - offset) / innerSize) * src.width;
      const sy = ((y - offset) / innerSize) * src.height;
      if (sx >= 0 && sx < src.width - 1 && sy >= 0 && sy < src.height - 1) {
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const fx = sx - x0;
        const fy = sy - y0;
        const sample = (px, py, ch) => src.pixels[(py * src.width + px) * 4 + ch];
        const bilerp = (ch) => {
          const v00 = sample(x0, y0, ch);
          const v10 = sample(x0 + 1, y0, ch);
          const v01 = sample(x0, y0 + 1, ch);
          const v11 = sample(x0 + 1, y0 + 1, ch);
          return (
            v00 * (1 - fx) * (1 - fy) +
            v10 * fx * (1 - fy) +
            v01 * (1 - fx) * fy +
            v11 * fx * fy
          );
        };
        const sa = bilerp(3) / 255;
        r = Math.round(bilerp(0) * sa + 255 * (1 - sa));
        g = Math.round(bilerp(1) * sa + 255 * (1 - sa));
        b = Math.round(bilerp(2) * sa + 255 * (1 - sa));
      }

      out[outIdx] = r;
      out[outIdx + 1] = g;
      out[outIdx + 2] = b;
      out[outIdx + 3] = 255;
    }
  }
  return encodePNG(targetSize, targetSize, out);
}

const publicDir = path.resolve(process.cwd(), 'public');
const sourcePath = path.join(publicDir, 'assets', 'aistudio', 'favicon_0_f18c4a3b.png');
const src = parsePNG(fs.readFileSync(sourcePath));

fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), renderFromSourceEmblem(src, 192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), renderFromSourceEmblem(src, 512, false));
fs.writeFileSync(
  path.join(publicDir, 'pwa-maskable-512x512.png'),
  renderFromSourceEmblem(src, 512, true),
);
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), renderFromSourceEmblem(src, 180, true));

console.log('Generated Huduma Hub PWA icons in public/');
