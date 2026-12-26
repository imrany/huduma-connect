import React, {useId} from 'react';

export type DoodleBackdropVariant = 'chat' | 'app';

/**
 * Seamless Kenyan-themed doodle, scribble, and heritage vector wallpaper
 * featuring organically scattered icons with reduced spacing / gaps.
 */
export const ChatDoodleBackdrop: React.FC<{
  className?: string;
  variant?: DoodleBackdropVariant;
}> = ({className = '', variant = 'chat'}) => {
  const reactId = useId();
  const patternId = `huduma-kenya-doodle-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const svgOpacityClass =
    variant === 'app'
      ? 'opacity-[0.048] dark:opacity-[0.042]'
      : 'opacity-[0.072] dark:opacity-[0.065]';
  const positionClass = className.includes('fixed') ? '' : 'absolute';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none ${positionClass} inset-0 z-0 overflow-hidden select-none transform-gpu [contain:strict] print:hidden ${className}`}
    >
      <svg
        className={`h-full w-full ${svgOpacityClass}`}
        style={{color: 'var(--foreground)'}}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id={patternId}
            width="580"
            height="580"
            patternUnits="userSpaceOnUse"
            patternTransform="scale(0.65)"
          >
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Organic Randomized Doodle Placement */}

              {/* Kenyan Flag 1 */}
              <g transform="translate(38 32) rotate(-14)">
                <path d="M3 32V3" />
                <circle cx="3" cy="2" r="1.2" fill="currentColor" stroke="none" />
                <path d="M3 4c8-2.5 16 2.5 24 0v20c-8 2.5-16-2.5-24 0z" />
                <path d="M3 9.5c8-2.5 16 2.5 24 0M3 17.5c8-2.5 16 2.5 24 0" />
                <path d="M10 19L17 9M17 19L10 9" />
              </g>

              {/* Hand-drawn scribble loop A */}
              <path d="M130 55c9-14 20 8 11 15-7 6 4-16 18-9 9 4-3 20 9 16 6-2 10-10 14-8" />

              {/* Tea Plant Shoot 1 */}
              <g transform="translate(230 22) rotate(22)">
                <path d="M13 27c0-8 1-14 0-22" />
                <path d="M13 6c-2-4 2-5 3.5-1.2.7 2-1 4-3.5 1.2z" />
                <path d="M13 15c-6-1-10-5-10-9 5 0 9 3 10 9z" />
                <path d="M5 8l7 5M13 19c6-1 10-5 10-9-5 0-9 3-10 9z" />
                <path d="M21 12l-7 5" />
              </g>

              {/* Simba Head */}
              <g transform="translate(330 35) rotate(-8)">
                <circle cx="15" cy="15" r="7.5" />
                <circle cx="12.5" cy="13.5" r="1" fill="currentColor" stroke="none" />
                <circle cx="17.5" cy="13.5" r="1" fill="currentColor" stroke="none" />
                <path d="M13.5 17.5h3l-1.5 1.8-1.5-1.8z" />
              </g>

              {/* Dhow Sailboat */}
              <g transform="translate(425 25) rotate(16)">
                <path d="M14 2v18" />
                <path d="M14 3l12 15H14z" />
                <path d="M3 21h22l-3 5H6l-3-5z" />
              </g>

              {/* Giraffe Head */}
              <g transform="translate(510 65) rotate(-22)">
                <path d="M8 30l3-15-3-3 2-2 2-4" />
                <circle cx="11.5" cy="4.5" r="0.9" fill="currentColor" stroke="none" />
                <circle cx="15" cy="4.5" r="0.9" fill="currentColor" stroke="none" />
              </g>

              {/* Elephant Tusks */}
              <g transform="translate(85 115) rotate(12)">
                <path d="M12 22C4 20 1 11 3 2c2 8 6 13 13 15z" />
                <path d="M22 22c8-2 11-11 9-20-2 8-6 13-13 15z" />
              </g>

              {/* Matatu / Safari Van */}
              <g transform="translate(185 102) rotate(-18)">
                <rect x="3" y="5" width="22" height="14" rx="2" />
                <circle cx="7" cy="19" r="2.5" />
                <circle cx="21" cy="19" r="2.5" />
              </g>

              {/* Mount Kenya Peaks */}
              <g transform="translate(285 110) rotate(7)">
                <path d="M2 24L12 7l4 6 5-10 13 21z" />
              </g>

              {/* Speech Bubble */}
              <g transform="translate(385 98) rotate(-12)">
                <path d="M3 4a4 4 0 0 1 4-4h18a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-10l-4 4v-4H7a4 4 0 0 1-4-4V4z" />
                <circle cx="11" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="16" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="21" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
              </g>

              {/* Coffee Cherries */}
              <g transform="translate(480 122) rotate(25)">
                <path d="M3 22C8 14 15 8 23 4" />
                <circle cx="15" cy="14" r="3.2" />
                <circle cx="21" cy="10" r="3" />
              </g>

              {/* Acacia Tree */}
              <g transform="translate(22 180) rotate(15)">
                <path d="M2 10c3-5 25-5 28 0-4 1.5-24 1.5-28 0z" />
                <path d="M16 10v14M12 24h8" />
              </g>

              {/* National ID Outline */}
              <g transform="translate(120 185) rotate(-9)">
                <rect x="0" y="0" width="30" height="19" rx="3" />
                <rect x="4" y="4" width="7" height="9" rx="1" />
                <path d="M14 6h12M14 10h12M14 14h7" />
              </g>

              {/* Ngoma Drum */}
              <g transform="translate(215 170) rotate(18)">
                <ellipse cx="11" cy="4" rx="9" ry="3.2" />
                <path d="M2 4l3 18c1 2 11 2 12 0l3-18" />
              </g>

              {/* Chai Mug */}
              <g transform="translate(320 182) rotate(-16)">
                <path d="M2 10h13v7a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5v-7z" />
                <path d="M15 12h2.5a2 2 0 0 1 0 4H15" />
              </g>

              {/* Paper Plane */}
              <g transform="translate(415 175) rotate(28)">
                <path d="M2 11L24 2l-7 22-4-8-9-3z" />
              </g>

              {/* Kiondo Basket */}
              <g transform="translate(500 190) rotate(-11)">
                <path d="M7 10c0-5 11-5 11 0" />
                <path d="M4 10h17l-2 14H6z" />
              </g>

              {/* KICC Tower */}
              <g transform="translate(58 255) rotate(-19)">
                <rect x="7" y="8" width="8" height="18" rx="1" />
                <path d="M4 26h14" />
              </g>

              {/* Flamingo */}
              <g transform="translate(158 265) rotate(14)">
                <path d="M12 6c2-2 5-1.5 5.5 1.2s-1.5 3.5-3.5 3c-2-.4-3.2 2.5-.8 5.2 3.2 3.5-1.5 6.5-5.5 5.8-3-.6-4-4-1.8-6s4-4.8 2.8-7.5C8.8 6.5 10 4.5 12 6z" />
              </g>

              {/* Voice Note Capsule */}
              <g transform="translate(255 248) rotate(-8)">
                <rect x="0" y="0" width="38" height="16" rx="8" />
                <path d="M8 5v6M12 3v10M16 6v4M20 2v12M24 5v6M28 6v4M32 7h2" />
              </g>

              {/* Maasai Shield */}
              <g transform="translate(360 255) rotate(22)">
                <path d="M3 24L21 2M21 24L3 2" />
                <path d="M12 3c4.5 1.8 6 6.8 6 10s-1.5 8.2-6 10c-4.5-1.8-6-6.8-6-10s1.5-8.2 6-10z" />
              </g>

              {/* Music Note */}
              <g transform="translate(455 272) rotate(-15)">
                <path d="M8 18V5l10-2v13" />
                <circle cx="5.5" cy="18" r="2.5" />
                <circle cx="15.5" cy="16" r="2.5" />
              </g>

              {/* Rhino */}
              <g transform="translate(28 340) rotate(11)">
                <path d="M5 18v-4c0-4 4-7 10-7h5c3 0 5 1.5 6 4l3-4 2 2-2 3h-3v3H5z" />
              </g>

              {/* Beaded Collar Arcs */}
              <g transform="translate(128 335) rotate(-24)">
                <path d="M3 8a10 10 0 0 0 20 0" />
                <path d="M6 8a7 7 0 0 0 14 0" />
              </g>

              {/* Zebra Head */}
              <g transform="translate(228 342) rotate(19)">
                <path d="M8 24l1-12-1-4 3 2 2-3 1 3 5 5-1 3-4-1-1 7z" />
              </g>

              {/* Palm Tree */}
              <g transform="translate(328 328) rotate(-7)">
                <path d="M12 26c1.5-6 1.5-11 0-17" />
                <path d="M12 9C8 6 3 7 1 11M12 9c-3-4-7-5-9-2M12 9c4-4 8-4 10-1M12 9c4-2 8 1 9 4" />
              </g>

              {/* Double Chat Bubbles */}
              <g transform="translate(428 338) rotate(16)">
                <path d="M2 5a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7l-4 3v-3H5a3 3 0 0 1-3-3V5z" />
              </g>

              {/* Location Pin */}
              <g transform="translate(515 325) rotate(-18)">
                <path d="M10 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z" />
                <circle cx="10" cy="10" r="2.5" />
              </g>

              {/* Calabash gourd */}
              <g transform="translate(75 422) rotate(-13)">
                <path d="M9 2h3l-1 4c2 1 3 3 2 4-1 1-1 2 1 4 2 2 2 7-1 9-2 1-6 1-8 0-3-2-3-7-1-9 1-1 1-2 0-4-1-1 0-3 2-4l-1-4z" />
              </g>

              {/* Fish */}
              <g transform="translate(178 428) rotate(24)">
                <path d="M3 11c4-5 12-5 16 0-4 5-12 5-16 0z" />
                <path d="M19 11l4-3v6l-4-3z" />
              </g>

              {/* Crescent Moon & Star */}
              <g transform="translate(278 412) rotate(-19)">
                <path d="M13 3a9 9 0 1 0 8 12 8 8 0 0 1-8-12z" />
              </g>

              {/* Calendar icon */}
              <g transform="translate(375 428) rotate(14)">
                <rect x="0" y="2" width="20" height="18" rx="3" />
                <path d="M5 0v4M15 0v4M0 8h20" />
              </g>

              {/* Kitenge Star / Sun */}
              <g transform="translate(475 415) rotate(-22)">
                <path d="M11 2l2.5 6.5L20 11l-6.5 2.5L11 20l-2.5-6.5L2 11l6.5-2.5z" />
              </g>

              {/* Heart Outline 2 */}
              <path d="M98 502c2-3 5-3 7 0s1 4-4 7C97 505 96 504 98 502z" transform="rotate(15 98 502)" />

              {/* Thumbs Up icon */}
              <g transform="translate(205 498) rotate(-10)">
                <path d="M3 13h4v9H3zM8 13l3-7a2 2 0 0 1 3 0c1 1 1 3 0 5h5a2 2 0 0 1 2 2l-2 9H8z" />
              </g>

              {/* Smile Emoji Outline */}
              <g transform="translate(320 500) rotate(18)">
                <circle cx="10" cy="10" r="9" />
                <circle cx="7" cy="8" r="1" fill="currentColor" stroke="none" />
                <circle cx="13" cy="8" r="1" fill="currentColor" stroke="none" />
                <path d="M7 12c1.5 1.5 4.5 1.5 6 0" />
              </g>

              {/* Camera Icon */}
              <g transform="translate(425 492) rotate(-16)">
                <rect x="2" y="6" width="20" height="13" rx="2.5" />
                <circle cx="12" cy="12.5" r="3.5" />
                <path d="M7 6l1.5-2.5h7L17 6" />
              </g>


              {/* Scattered Organic Sparkle Dots */}
              <circle cx="102" cy="80" r="1.3" fill="currentColor" stroke="none" />
              <circle cx="370" cy="74" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="245" cy="152" r="1.2" fill="currentColor" stroke="none" />
              <circle cx="465" cy="158" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="75" cy="238" r="1.3" fill="currentColor" stroke="none" />
              <circle cx="318" cy="230" r="1.2" fill="currentColor" stroke="none" />
              <circle cx="190" cy="302" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="418" cy="308" r="1.3" fill="currentColor" stroke="none" />
              <circle cx="110" cy="388" r="1.2" fill="currentColor" stroke="none" />
              <circle cx="342" cy="385" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="518" cy="380" r="1.3" fill="currentColor" stroke="none" />
              <circle cx="152" cy="462" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="388" cy="468" r="1.2" fill="currentColor" stroke="none" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
};
