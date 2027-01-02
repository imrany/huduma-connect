import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const rootDir = process.cwd();
const publicDir = path.join(rootDir, 'public');
const iconSvgPath = path.join(publicDir, 'icon.svg');
const iconSvgRaw = fs.readFileSync(iconSvgPath, 'utf8');

// Extract the inner <svg> body so we can compose maskable, apple-touch, and OG cards crisply in vector space.
const innerSvgMatch = iconSvgRaw.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
const iconInnerSvg = innerSvgMatch ? innerSvgMatch[1] : '';

function buildIconTileSvg({
  size,
  scale,
  rounded,
  background = '#FFFFFF',
  border = false,
}) {
  const iconBox = size * scale;
  const offset = (size - iconBox) / 2;
  const radius = Math.round(size * 0.22);
  const strokeWidth = Math.max(2, Math.round(size * 0.015));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none">
  ${
    rounded
      ? `<rect x="${border ? strokeWidth / 2 : 0}" y="${border ? strokeWidth / 2 : 0}" width="${border ? size - strokeWidth : size}" height="${border ? size - strokeWidth : size}" rx="${radius}" fill="${background}" ${border ? `stroke="#E5E5E5" stroke-width="${strokeWidth}"` : ''} />`
      : `<rect width="${size}" height="${size}" fill="${background}" />`
  }
  <svg x="${offset}" y="${offset}" width="${iconBox}" height="${iconBox}" viewBox="0 0 120 120" fill="none">
    ${iconInnerSvg}
  </svg>
</svg>`;
}

function buildOgImageSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
  <defs>
    <linearGradient id="bg-grad" x1="0" y1="0" x2="1200" y2="630" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="100%" stop-color="#F5F5F5" />
    </linearGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#E5E5E5" stroke-width="1" opacity="0.55" />
    </pattern>
  </defs>

  <rect width="1200" height="630" fill="url(#bg-grad)" />
  <rect width="1200" height="630" fill="url(#grid)" />

  <!-- Top Kenyan civic stripe -->
  <rect x="0" y="0" width="400" height="10" fill="#171717" />
  <rect x="400" y="0" width="400" height="10" fill="#DC2626" />
  <rect x="800" y="0" width="400" height="10" fill="#15803D" />

  <!-- Main editorial card -->
  <rect x="72" y="72" width="1056" height="486" rx="32" fill="#FFFFFF" stroke="#E5E5E5" stroke-width="2" />

  <!-- Left Huduma Hub emblem badge -->
  <rect x="132" y="165" width="240" height="240" rx="52" fill="#FAFAFA" stroke="#E5E5E5" stroke-width="2" />
  <svg x="164" y="197" width="176" height="176" viewBox="0 0 120 120" fill="none">
    ${iconInnerSvg}
  </svg>

  <!-- Right typography -->
  <rect x="424" y="166" width="206" height="34" rx="17" fill="#FEF2F2" stroke="#FECACA" stroke-width="1.5" />
  <circle cx="446" cy="183" r="5" fill="#DC2626" />
  <text x="462" y="188" fill="#B91C1C" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="14" font-weight="700" letter-spacing="0.8">DIGITAL DESK HUB</text>

  <text x="424" y="268" fill="#0A0A0A" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="68" font-weight="800" letter-spacing="-1.5">
    Huduma <tspan fill="#15803D">H</tspan><tspan fill="#DC2626">ub</tspan>
  </text>

  <text x="424" y="324" fill="#404040" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="28" font-weight="600">
    Citizen Service Rooms &amp; Department Desks
  </text>

  <text x="424" y="376" fill="#737373" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="21" font-weight="400">
    Real-time citizen assistance, private department inquiry threads,
  </text>
  <text x="424" y="408" fill="#737373" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="21" font-weight="400">
    centre events, QR posters, and offline-first PWA access.
  </text>

  <!-- Bottom feature strip -->
  <line x1="132" y1="458" x2="1068" y2="458" stroke="#E5E5E5" stroke-width="1.5" />
  <circle cx="144" cy="500" r="6" fill="#15803D" />
  <text x="162" y="506" fill="#262626" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600">Private 1-to-1 Service Desks</text>

  <circle cx="484" cy="500" r="6" fill="#DC2626" />
  <text x="502" y="506" fill="#262626" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600">Live Reception &amp; Alerts</text>

  <circle cx="778" cy="500" r="6" fill="#171717" />
  <text x="796" y="506" fill="#262626" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="18" font-weight="600">Installable Offline PWA</text>
</svg>`;
}

/**
 * Encodes one or more PNG buffers into a standard multi-resolution ICO file.
 */
function encodePngIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = icon
  header.writeUInt16LE(images.length, 4);

  const dirEntries = [];
  let offset = 6 + images.length * 16;

  for (const {size, data} of images) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...images.map((i) => i.data)]);
}

async function main() {
  const pwa192Svg = buildIconTileSvg({size: 192, scale: 0.82, rounded: true, border: true});
  const pwa512Svg = buildIconTileSvg({size: 512, scale: 0.82, rounded: true, border: true});
  // Maskable icons keep critical artwork inside the central 80% safe circle (~0.64 scale = 18% margin per side).
  const maskable512Svg = buildIconTileSvg({size: 512, scale: 0.64, rounded: false, border: false});
  const apple180Svg = buildIconTileSvg({size: 180, scale: 0.74, rounded: false, border: false});

  await Promise.all([
    sharp(Buffer.from(pwa192Svg)).png().toFile(path.join(publicDir, 'pwa-192x192.png')),
    sharp(Buffer.from(pwa512Svg)).png().toFile(path.join(publicDir, 'pwa-512x512.png')),
    sharp(Buffer.from(maskable512Svg))
      .png()
      .toFile(path.join(publicDir, 'pwa-maskable-512x512.png')),
    sharp(Buffer.from(apple180Svg)).png().toFile(path.join(publicDir, 'apple-touch-icon.png')),
    sharp(Buffer.from(buildOgImageSvg())).png().toFile(path.join(publicDir, 'og-image.png')),
  ]);

  const ico32 = await sharp(Buffer.from(buildIconTileSvg({size: 32, scale: 0.9, rounded: true})))
    .png()
    .toBuffer();
  const ico48 = await sharp(Buffer.from(buildIconTileSvg({size: 48, scale: 0.88, rounded: true})))
    .png()
    .toBuffer();
  const icoBuffer = encodePngIco([
    {size: 32, data: ico32},
    {size: 48, data: ico48},
  ]);

  fs.writeFileSync(path.join(publicDir, 'favicon.ico'), icoBuffer);
  fs.writeFileSync(path.join(rootDir, 'favicon.ico'), icoBuffer);

  console.log('Generated Huduma Hub PWA icons, favicon.ico, and og-image.png using sharp.');
}

main().catch((err) => {
  console.error('Failed to generate PWA icons:', err);
  process.exit(1);
});
