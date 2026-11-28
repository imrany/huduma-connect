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

function encodePNG(width, height, getPixel) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = getPixel(x, y, width, height);
      const idx = rowStart + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawHudumaIcon(x, y, size, maskable = false) {
  const nx = x / size;
  const ny = y / size;

  // Background #0B0F17
  let r = 11, g = 15, b = 23, a = 255;

  if (!maskable) {
    // Rounded square clipping
    const rad = 0.22;
    const dx = Math.max(rad - nx, 0, nx - (1 - rad));
    const dy = Math.max(rad - ny, 0, ny - (1 - rad));
    if (dx * dx + dy * dy > rad * rad) {
      return [0, 0, 0, 0];
    }
  }

  // Scale icon inside safe zone for maskable
  const scale = maskable ? 0.68 : 0.82;
  const sx = (nx - 0.5) / scale + 0.5;
  const sy = (ny - 0.5) / scale + 0.5;

  // Shield outline / fill
  if (sx >= 0.16 && sx <= 0.84 && sy >= 0.12 && sy <= 0.88) {
    const cx = Math.abs(sx - 0.5);
    const topY = 0.12 + cx * 0.36;
    const botY = sy <= 0.55 ? 1 : 0.55 + Math.sqrt(Math.max(0, 1 - Math.pow(cx / 0.34, 2))) * 0.33;
    if (sy >= topY && sy <= botY) {
      r = 19; g = 27; b = 43;
      // Emerald border
      const isTopBorder = sy - topY < 0.045;
      const isSideBorder = cx > 0.295 && sy <= 0.56;
      const isBotBorder = sy > 0.55 && botY - sy < 0.048;
      if (isTopBorder || isSideBorder || isBotBorder) {
        r = 16; g = 185; b = 129;
      }
    }
  }

  // Chat bubble inside shield
  const inBubbleRect = sx >= 0.31 && sx <= 0.69 && sy >= 0.31 && sy <= 0.61;
  const bRad = 0.08;
  let inBubble = false;
  if (inBubbleRect) {
    const bdx = Math.max(0.31 + bRad - sx, 0, sx - (0.69 - bRad));
    const bdy = Math.max(0.31 + bRad - sy, 0, sy - (0.61 - bRad));
    if (bdx * bdx + bdy * bdy <= bRad * bRad) {
      inBubble = true;
    }
  }
  // Chat tail
  if (sx >= 0.34 && sx <= 0.45 && sy >= 0.59 && sy <= 0.69) {
    const t = (sy - 0.59) / 0.10;
    if (sx >= 0.34 && sx <= 0.45 - t * 0.09) {
      inBubble = true;
    }
  }

  if (inBubble) {
    r = 16; g = 185; b = 129;
    // Three dark dots inside bubble
    const dots = [0.41, 0.50, 0.59];
    for (const dxPos of dots) {
      const dist = Math.hypot(sx - dxPos, sy - 0.46);
      if (dist < 0.028) {
        r = 11; g = 15; b = 23;
      }
    }
  }

  return [r, g, b, a];
}

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), encodePNG(192, 192, (x, y, s) => drawHudumaIcon(x, y, s, false)));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), encodePNG(512, 512, (x, y, s) => drawHudumaIcon(x, y, s, false)));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), encodePNG(512, 512, (x, y, s) => drawHudumaIcon(x, y, s, true)));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), encodePNG(180, 180, (x, y, s) => drawHudumaIcon(x, y, s, true)));

console.log('Generated PWA PNG icons in public/');
