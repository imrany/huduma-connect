import QRCode from 'qrcode';

export interface PosterRenderData {
  mode: 'centre' | 'department';
  kicker: string;
  title: string;
  subtitle: string;
  briefInfo: string;
  placementLabel: string;
  scanTargetUrl: string;
  scanStepThree: string;
  footerLeft: string;
  footerRight: string;
  logoUrl: string | null;
  fallbackCode: string;
  accentColor?: string;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) break;
      }
      current = word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function downloadPosterPng(
  data: PosterRenderData,
  filename: string,
): Promise<void> {
  const width = 1600;
  const height = 2260;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas export');
  }

  const accent = data.accentColor || '#059669';

  // Crisp white paper surface
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top civic emerald stripe
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 28);

  // Subtle outer frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 72, width - 96, height - 120);

  const padX = 120;
  const contentW = width - padX * 2;
  let y = 168;

  // Logo + Header row
  const logoSize = 152;
  const logoImg = data.logoUrl ? await loadImage(data.logoUrl) : null;
  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, padX, y, logoSize, logoSize, 24);
    ctx.clip();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(padX, y, logoSize, logoSize);
    ctx.drawImage(logoImg, padX, y, logoSize, logoSize);
    ctx.restore();
    ctx.strokeStyle = '#E5E5E5';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, padX, y, logoSize, logoSize, 24);
    ctx.stroke();
  } else if (data.mode === 'centre') {
    ctx.save();
    drawRoundedRect(ctx, padX, y, logoSize, logoSize, 24);
    ctx.clip();
    ctx.fillStyle = '#15803D';
    ctx.fillRect(padX, y, logoSize, logoSize);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(padX, y, logoSize, 8);
    ctx.restore();
    ctx.strokeStyle = 'rgba(22, 101, 52, 0.6)';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, padX, y, logoSize, logoSize, 24);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 48px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(data.fallbackCode.slice(0, 4), padX + logoSize / 2, y + logoSize / 2 + 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  } else {
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, padX, y, logoSize, logoSize, 24);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 48px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(data.fallbackCode.slice(0, 4), padX + logoSize / 2, y + logoSize / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // Kicker & Placement next to logo
  const metaX = padX + logoSize + 44;
  const metaW = contentW - logoSize - 44;

  ctx.fillStyle = accent;
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(data.kicker.toUpperCase(), metaX, y + 48);

  ctx.fillStyle = '#0A0A0A';
  ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
  const titleLines = wrapText(ctx, data.title, metaW, 2);
  let titleY = y + 108;
  for (const line of titleLines) {
    ctx.fillText(line, metaX, titleY);
    titleY += 64;
  }

  y = Math.max(y + logoSize + 48, titleY + 24);

  // Subtitle / Location line
  if (data.subtitle) {
    ctx.fillStyle = '#525252';
    ctx.font = '600 32px "DM Sans", system-ui, sans-serif';
    const subLines = wrapText(ctx, data.subtitle, contentW, 2);
    for (const line of subLines) {
      ctx.fillText(line, padX, y);
      y += 42;
    }
    y += 16;
  }

  // Hairline divider
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(padX + contentW, y);
  ctx.stroke();
  y += 56;

  // Placement headline
  ctx.fillStyle = '#0A0A0A';
  ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
  const headlineLines = wrapText(ctx, data.placementLabel, contentW, 2);
  for (const line of headlineLines) {
    ctx.fillText(line, padX, y);
    y += 54;
  }
  y += 12;

  // Brief info paragraph
  ctx.fillStyle = '#404040';
  ctx.font = '400 32px "DM Sans", system-ui, sans-serif';
  const infoLines = wrapText(ctx, data.briefInfo, contentW, 4);
  for (const line of infoLines) {
    ctx.fillText(line, padX, y);
    y += 46;
  }

  // Centered Large QR Code Box
  const qrBoxSize = 860;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = Math.max(y + 52, 820);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  ctx.strokeRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

  // Accent corner registration brackets
  const bracket = 56;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  // Top-left
  ctx.beginPath();
  ctx.moveTo(qrBoxX, qrBoxY + bracket);
  ctx.lineTo(qrBoxX, qrBoxY);
  ctx.lineTo(qrBoxX + bracket, qrBoxY);
  ctx.stroke();
  // Top-right
  ctx.beginPath();
  ctx.moveTo(qrBoxX + qrBoxSize - bracket, qrBoxY);
  ctx.lineTo(qrBoxX + qrBoxSize, qrBoxY);
  ctx.lineTo(qrBoxX + qrBoxSize, qrBoxY + bracket);
  ctx.stroke();
  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(qrBoxX, qrBoxY + qrBoxSize - bracket);
  ctx.lineTo(qrBoxX, qrBoxY + qrBoxSize);
  ctx.lineTo(qrBoxX + bracket, qrBoxY + qrBoxSize);
  ctx.stroke();
  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(qrBoxX + qrBoxSize - bracket, qrBoxY + qrBoxSize);
  ctx.lineTo(qrBoxX + qrBoxSize, qrBoxY + qrBoxSize);
  ctx.lineTo(qrBoxX + qrBoxSize, qrBoxY + qrBoxSize - bracket);
  ctx.stroke();

  // Render crisp QR modules
  const qr = QRCode.create(data.scanTargetUrl, {errorCorrectionLevel: 'H'});
  const count = qr.modules.size;
  const qrInner = qrBoxSize - 104;
  const cellSize = qrInner / count;
  const qrOriginX = qrBoxX + 52;
  const qrOriginY = qrBoxY + 52;

  ctx.fillStyle = '#0A0A0A';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.modules.get(row, col)) {
        ctx.fillRect(
          Math.floor(qrOriginX + col * cellSize),
          Math.floor(qrOriginY + row * cellSize),
          Math.ceil(cellSize),
          Math.ceil(cellSize),
        );
      }
    }
  }

  // Scan steps below QR code
  let stepY = qrBoxY + qrBoxSize + 72;
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.fillText('SCAN WITH YOUR PHONE CAMERA TO JOIN', width / 2, stepY);

  stepY += 56;
  ctx.fillStyle = '#0A0A0A';
  ctx.font = '600 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`01. Open Camera   ·   02. Scan Code   ·   03. ${data.scanStepThree}`, width / 2, stepY);

  stepY += 50;
  ctx.fillStyle = '#525252';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  ctx.fillText(data.scanTargetUrl, width / 2, stepY);

  // Footer band
  const footerY = height - 132;
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(padX, footerY - 36);
  ctx.lineTo(padX + contentW, footerY - 36);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#404040';
  ctx.font = '500 26px "DM Sans", system-ui, sans-serif';
  ctx.fillText(data.footerLeft, padX, footerY + 12);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#737373';
  ctx.font = '500 26px "DM Sans", system-ui, sans-serif';
  ctx.fillText(data.footerRight, padX + contentW, footerY + 12);

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.click();
}
