import {Building2} from 'lucide-react';
import React from 'react';
import {cn} from '../lib/utils.ts';
import {MediaImage} from './MediaPlaceholder.tsx';

interface HudumaLogoMarkProps {
  className?: string;
  variant?: 'default' | 'monochrome';
}

/**
 * 4-color chat-bubble adaptation of the Huduma Hub ascending favicon emblem:
 * Charcoal (#171717 / #262626), Civic Green (#15803D), Civic Red (#DC2626), and White (#FFFFFF).
 * Use `variant="monochrome"` for a gray background with white stroke and fill only.
 */
export const HudumaLogoMark: React.FC<HudumaLogoMarkProps> = ({
  className = 'h-7 w-7',
  variant = 'default',
}) => {
  if (variant === 'monochrome') {
    return (
      <svg
        viewBox="-44 -42 208 208"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect
          x="-44"
          y="-42"
          width="208"
          height="208"
          fill="#949494"
          className="fill-[#949494] dark:fill-neutral-700"
        />
        <path
          d="M24 12H96C104.837 12 112 19.1634 112 28V82C112 90.8366 104.837 98 96 98H42L20 112V98C13.3726 98 8 92.6274 8 86V28C8 19.1634 15.1634 12 24 12Z"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <g transform="translate(20, 19) scale(0.67)" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="0.5">
          <circle cx="64" cy="11.5" r="7.5" fill="#FFFFFF" />
          <path
            d="M44 21.5C55 24 66 26.5 74.5 27.5C63.5 35 61 58 76.5 92.5C64 89 51 83.5 41 75.5C33.5 60 35 37.5 44 21.5Z"
            fill="#FFFFFF"
          />
          <circle cx="81.5" cy="30.5" r="6.2" fill="#FFFFFF" />
          <path
            d="M62.5 39C71.5 41 79.5 43.5 85.5 44.5C75 51.5 71 71 78.5 92.5C71.5 89.5 65 85.5 59.5 80.5C56 66 57.5 50.5 62.5 39Z"
            fill="#FFFFFF"
          />
          <circle cx="97" cy="48.5" r="5.5" fill="#FFFFFF" />
          <path
            d="M72.5 57.5C82.5 57 94.5 59 104 63.5C102.5 76 96.5 86.5 86 93.5C79.5 93 74.5 91.5 71.5 89C70 77.5 70.5 66.5 72.5 57.5Z"
            fill="#FFFFFF"
          />
          <path
            d="M17.5 67.5C34 86.5 64 97.5 91 84.5C94.5 82.8 97.5 80.5 100 78C92.5 91 74 102.5 52 99.5C33.5 97 21 86 14 73.5L17.5 67.5Z"
            fill="#FFFFFF"
          />
          <path
            d="M14 75C29.5 94 61 104.5 89.5 92C94 90 97.5 87 100.5 84C92 98 71.5 108.5 48.5 105C30 102 18 92 12 80.5L14 75Z"
            fill="#FFFFFF"
          />
          <path
            d="M19.5 84.5C34.5 101 64 109.5 90.5 97C94.5 95 97.5 92.5 100 90C90.5 104.5 69.5 113.5 46.5 110C30 107.5 20 98.5 16 89.5L19.5 84.5Z"
            fill="#FFFFFF"
          />
        </g>
      </svg>
    );
  }

  return (
  <svg
    viewBox="0 0 120 120"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Chat speech bubble frame in Charcoal, White fill, Green & Red corner accents */}
    <path
      d="M24 12H96C104.837 12 112 19.1634 112 28V82C112 90.8366 104.837 98 96 98H42L20 112V98C13.3726 98 8 92.6274 8 86V28C8 19.1634 15.1634 12 24 12Z"
      fill="#FFFFFF"
      stroke="#171717"
      strokeWidth="5"
      strokeLinejoin="round"
    />
    {/* Dual civic accent rim inside chat bubble */}
    <path
      d="M24 17.5H72"
      stroke="#15803D"
      strokeWidth="3.5"
      strokeLinecap="round"
    />
    <path
      d="M78 17.5H96C101.799 17.5 106.5 22.201 106.5 28V42"
      stroke="#DC2626"
      strokeWidth="3.5"
      strokeLinecap="round"
    />

    {/* Scaled favicon ascending figures centered inside the chat bubble */}
    <g transform="translate(20, 19) scale(0.67)">
      {/* Charcoal (left/tallest) figure + dot */}
      <circle cx="64" cy="11.5" r="7.5" fill="#262626" />
      <path
        d="M44 21.5C55 24 66 26.5 74.5 27.5C63.5 35 61 58 76.5 92.5C64 89 51 83.5 41 75.5C33.5 60 35 37.5 44 21.5Z"
        fill="#262626"
      />

      {/* Green (middle) figure + dot */}
      <circle cx="81.5" cy="30.5" r="6.2" fill="#15803D" />
      <path
        d="M62.5 39C71.5 41 79.5 43.5 85.5 44.5C75 51.5 71 71 78.5 92.5C71.5 89.5 65 85.5 59.5 80.5C56 66 57.5 50.5 62.5 39Z"
        fill="#15803D"
      />

      {/* Red (right) wing figure + dot */}
      <circle cx="97" cy="48.5" r="5.5" fill="#DC2626" />
      <path
        d="M72.5 57.5C82.5 57 94.5 59 104 63.5C102.5 76 96.5 86.5 86 93.5C79.5 93 74.5 91.5 71.5 89C70 77.5 70.5 66.5 72.5 57.5Z"
        fill="#DC2626"
      />

      {/* Tri-color crescent base arcs */}
      <path
        d="M17.5 67.5C34 86.5 64 97.5 91 84.5C94.5 82.8 97.5 80.5 100 78C92.5 91 74 102.5 52 99.5C33.5 97 21 86 14 73.5L17.5 67.5Z"
        fill="#DC2626"
      />
      <path
        d="M14 75C29.5 94 61 104.5 89.5 92C94 90 97.5 87 100.5 84C92 98 71.5 108.5 48.5 105C30 102 18 92 12 80.5L14 75Z"
        fill="#15803D"
      />
      <path
        d="M19.5 84.5C34.5 101 64 109.5 90.5 97C94.5 95 97.5 92.5 100 90C90.5 104.5 69.5 113.5 46.5 110C30 107.5 20 98.5 16 89.5L19.5 84.5Z"
        fill="#262626"
      />
    </g>
  </svg>
  );
};

export const HudumaWordmark: React.FC<{className?: string}> = ({className}) => (
  <span className={cn('font-display font-bold tracking-tight whitespace-nowrap', className)}>
    <span className="text-[#171717] dark:text-white">Huduma </span>
    <span className="text-[#15803D] dark:text-emerald-400">H</span>
    <span className="text-[#DC2626] dark:text-red-400">ub</span>
  </span>
);

interface HudumaLogoProps {
  logoUrl?: string | null;
  alt?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  framed?: boolean;
  className?: string;
}

const CONTAINER_SIZES = {
  xs: 'h-7 w-7 rounded-lg',
  sm: 'h-8 w-8 rounded-lg',
  md: 'h-10 w-10 rounded-xl',
  lg: 'h-14 w-14 rounded-2xl',
  xl: 'h-20 w-20 rounded-2xl sm:h-24 sm:w-24',
};

const MARK_PADDING = {
  xs: 'p-0.5',
  sm: 'p-0.5',
  md: 'p-1',
  lg: 'p-1.5',
  xl: 'p-2',
};

const CENTRE_ICON_SIZES = {
  xs: 'h-3.5 w-3.5',
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-7 w-7',
  xl: 'h-10 w-10',
};

export const HudumaLogo: React.FC<HudumaLogoProps> = ({
  logoUrl,
  alt = 'Huduma Hub',
  size = 'sm',
  framed = false,
  className,
}) => {
  const markFallback = (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center bg-white dark:bg-neutral-900',
        framed && 'border border-neutral-200 shadow-2xs dark:border-neutral-700',
        CONTAINER_SIZES[size],
        MARK_PADDING[size],
        className,
      )}
    >
      <HudumaLogoMark className="h-full w-full" />
    </div>
  );

  if (logoUrl) {
    return (
      <MediaImage
        src={logoUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        wrapperClassName={cn(
          'shrink-0 border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900',
          CONTAINER_SIZES[size],
          className,
        )}
        placeholderContent={<HudumaLogoMark className="h-3/4 w-3/4 opacity-50" />}
        fallback={markFallback}
        className="h-full w-full bg-white object-contain p-0.5 dark:bg-neutral-950"
      />
    );
  }

  return markFallback;
};

interface CentreLogoProps extends HudumaLogoProps {
  centerName?: string;
}

/**
 * Logo specifically for the active Huduma Centre (used on the #general room icon and Centre page),
 * distinct from the Huduma Hub platform logo. Uses the uploaded centre logo when set, or a
 * civic Huduma Centre building crest otherwise.
 */
export const CentreLogo: React.FC<CentreLogoProps> = ({
  logoUrl,
  centerName,
  alt,
  size = 'md',
  framed = false,
  className,
}) => {
  const label = alt || centerName || 'Huduma Centre';
  const crestFallback = (
    <div
      aria-label={label}
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden bg-emerald-700 text-white',
        framed && 'border border-emerald-800/60 shadow-2xs',
        CONTAINER_SIZES[size],
        className,
      )}
    >
      <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-red-600" />
      <Building2 className={CENTRE_ICON_SIZES[size]} aria-hidden />
    </div>
  );

  if (logoUrl) {
    return (
      <MediaImage
        src={logoUrl}
        alt={label}
        referrerPolicy="no-referrer"
        wrapperClassName={cn(
          'shrink-0 border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900',
          CONTAINER_SIZES[size],
          className,
        )}
        placeholderContent={<Building2 className={cn(CENTRE_ICON_SIZES[size], 'opacity-45')} />}
        fallback={crestFallback}
        className="h-full w-full bg-white object-contain p-0.5 dark:bg-neutral-950"
      />
    );
  }

  return crestFallback;
};

