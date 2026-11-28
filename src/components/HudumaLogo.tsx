import React from 'react';
import {cn} from '../lib/utils.ts';

interface HudumaLogoMarkProps {
  className?: string;
}

/**
 * Vector adaptation of the signature Huduma tri-color ascending emblem
 * (charcoal, civic green, and civic red curved figures over a crescent base).
 */
export const HudumaLogoMark: React.FC<HudumaLogoMarkProps> = ({className = 'h-7 w-7'}) => (
  <svg
    viewBox="0 0 120 120"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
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
  </svg>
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
  sm: 'p-1',
  md: 'p-1.5',
  lg: 'p-2',
  xl: 'p-3',
};

export const HudumaLogo: React.FC<HudumaLogoProps> = ({
  logoUrl,
  alt = 'Huduma Hub',
  size = 'sm',
  framed = true,
  className,
}) => {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        className={cn(
          'shrink-0 border border-neutral-200 bg-white object-cover',
          CONTAINER_SIZES[size],
          className,
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center bg-white',
        framed && 'border border-neutral-200 shadow-2xs',
        CONTAINER_SIZES[size],
        MARK_PADDING[size],
        className,
      )}
    >
      <HudumaLogoMark className="h-full w-full" />
    </div>
  );
};
