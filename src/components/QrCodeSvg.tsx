import QRCode from 'qrcode';
import React, {useMemo} from 'react';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  fgColor?: string;
  bgColor?: string;
  ariaLabel?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 280,
  className = '',
  fgColor = '#0A0A0A',
  bgColor = '#FFFFFF',
  ariaLabel = 'Scannable QR code',
}) => {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value || 'https://hudumaconnect.local', {
        errorCorrectionLevel: 'H',
      });
      const count = qr.modules.size;
      const cells: Array<{x: number; y: number}> = [];
      for (let y = 0; y < count; y++) {
        for (let x = 0; x < count; x++) {
          if (qr.modules.get(y, x)) {
            cells.push({x, y});
          }
        }
      }
      return {count, cells};
    } catch {
      return {count: 21, cells: []};
    }
  }, [value]);

  const quietZone = 2;
  const viewSize = matrix.count + quietZone * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label={ariaLabel}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={viewSize} height={viewSize} fill={bgColor} />
      {matrix.cells.map((cell) => (
        <rect
          key={`${cell.x}-${cell.y}`}
          x={cell.x + quietZone}
          y={cell.y + quietZone}
          width={1}
          height={1}
          fill={fgColor}
        />
      ))}
    </svg>
  );
};
