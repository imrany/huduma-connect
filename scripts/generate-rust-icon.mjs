import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const rootDir = process.cwd();
const svgPath = path.join(rootDir, 'public', 'icon.svg');
const outDir = path.join(rootDir, 'rust', 'assets');
const pngOutPath = path.join(outDir, 'huduma-hub.png');
const icoOutPath = path.join(outDir, 'huduma-hub.ico');

fs.mkdirSync(outDir, {recursive: true});
const svgBuf = fs.readFileSync(svgPath);

function encodeBmpFrame(size, rgba) {
  const headerSize = 40;
  const xorSize = size * size * 4;
  const andRowStride = Math.ceil(size / 32) * 4;
  const andSize = andRowStride * size;
  const buf = Buffer.alloc(headerSize + xorSize + andSize);

  // BITMAPINFOHEADER
  buf.writeUInt32LE(headerSize, 0);
  buf.writeInt32LE(size, 4);
  buf.writeInt32LE(size * 2, 8);
  buf.writeUInt16LE(1, 12); // planes
  buf.writeUInt16LE(32, 14); // bitCount
  buf.writeUInt32LE(0, 16); // BI_RGB
  buf.writeUInt32LE(xorSize + andSize, 20);

  // Bottom-up BGRA XOR pixels
  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const srcIdx = (srcY * size + x) * 4;
      const dstIdx = headerSize + (y * size + x) * 4;
      buf[dstIdx] = rgba[srcIdx + 2]; // B
      buf[dstIdx + 1] = rgba[srcIdx + 1]; // G
      buf[dstIdx + 2] = rgba[srcIdx]; // R
      buf[dstIdx + 3] = rgba[srcIdx + 3]; // A
    }
  }

  // Bottom-up 1bpp AND mask (1 = transparent)
  const andBase = headerSize + xorSize;
  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const alpha = rgba[(srcY * size + x) * 4 + 3];
      if (alpha < 128) {
        const byteIdx = andBase + y * andRowStride + (x >> 3);
        buf[byteIdx] |= 0x80 >> (x & 7);
      }
    }
  }

  return buf;
}

function buildIco(entries) {
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const totalSize = headerSize + entries.reduce((sum, e) => sum + e.data.length, 0);
  const out = Buffer.alloc(totalSize);

  // ICONDIR
  out.writeUInt16LE(0, 0);
  out.writeUInt16LE(1, 2);
  out.writeUInt16LE(count, 4);

  let offset = headerSize;
  for (let i = 0; i < count; i++) {
    const {size, data} = entries[i];
    const dirIdx = 6 + i * 16;
    out[dirIdx] = size >= 256 ? 0 : size;
    out[dirIdx + 1] = size >= 256 ? 0 : size;
    out[dirIdx + 2] = 0;
    out[dirIdx + 3] = 0;
    out.writeUInt16LE(1, dirIdx + 4);
    out.writeUInt16LE(32, dirIdx + 6);
    out.writeUInt32LE(data.length, dirIdx + 8);
    out.writeUInt32LE(offset, dirIdx + 12);
    data.copy(out, offset);
    offset += data.length;
  }

  return out;
}

await sharp(svgBuf, {density: 384})
  .resize(256, 256)
  .png({compressionLevel: 9})
  .toFile(pngOutPath);

const sizes = [16, 32, 48, 64, 128, 256];
const frames = [];
for (const size of sizes) {
  const raw = await sharp(svgBuf, {density: 384})
    .resize(size, size)
    .ensureAlpha()
    .raw()
    .toBuffer();
  frames.push({size, data: encodeBmpFrame(size, raw)});
}

fs.writeFileSync(icoOutPath, buildIco(frames));
console.log(`Generated ${path.relative(rootDir, pngOutPath)} and ${path.relative(rootDir, icoOutPath)}`);
