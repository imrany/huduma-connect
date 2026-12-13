import React, {useId} from 'react';

export type DoodleBackdropVariant = 'chat' | 'app';

/**
 * Seamless Kenyan-themed doodle, scribble, and civic-heritage vector wallpaper
 * featuring Maasai shields & spears, tea plants, ivory tusks, lions, Mount Kenya,
 * acacia trees, drums, and hand-drawn chat scribbles (light & dark adaptive).
 */
export const ChatDoodleBackdrop: React.FC<{
  className?: string;
  variant?: DoodleBackdropVariant;
}> = ({className = '', variant = 'chat'}) => {
  const reactId = useId();
  const patternId = `huduma-kenya-doodle-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const toneClass =
    variant === 'app'
      ? 'text-neutral-900/[0.085] dark:text-white/[0.075]'
      : 'text-neutral-900/[0.085] dark:text-white/[0.075]';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-0 overflow-hidden select-none print:hidden ${toneClass} ${className}`}
    >
      <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern
            id={patternId}
            width="420"
            height="420"
            patternUnits="userSpaceOnUse"
            patternTransform="scale(0.56)"
          >
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Kenyan Maasai shield & crossed spears (as on Kenyan flag) */}
              <g transform="translate(22 18) rotate(-10)">
                <path d="M4 34L30 2M30 34L4 2" />
                <path d="M27 2l3 0 0 3M7 2L4 2l0 3" />
                <path d="M17 4c6.5 2.5 9 9.5 9 14s-2.5 11.5-9 14c-6.5-2.5-9-9.5-9-14s2.5-11.5 9-14z" />
                <path d="M17 4v28" />
                <ellipse cx="17" cy="11.5" rx="3" ry="3.2" />
                <ellipse cx="17" cy="24.5" rx="3" ry="3.2" />
              </g>

              {/* Hand-drawn spring loop scribble */}
              <path d="M88 30c8-12 20 8 10 16-8 6 4-18 18-10 10 6-2 22 10 18 7-2 10-12 16-10" />

              {/* Kenyan tea plant shoot (two leaves & a bud) */}
              <g transform="translate(172 18) rotate(12)">
                <path d="M16 32c0-9 1-17 0-26" />
                <path d="M16 7c-2.5-4.5 2.5-6 4-1.5 0.8 2.2-1.2 4.5-4 1.5z" />
                <path d="M16 17c-7-1-12-6-12-11 6 0 11 4 12 11z" />
                <path d="M7 9l8 6" />
                <path d="M16 22c7-1 13-6 13-11-6 0-12 4-13 11z" />
                <path d="M26 14l-9 6" />
                <path d="M15 27c-5-0.5-9-3.5-9-7 4.5 0 8 2.5 9 7z" />
              </g>

              {/* Ink wave scribble & droplets */}
              <g transform="translate(240 24)">
                <path d="M2 14c8-10 16 10 24 0s16 8 24-2" />
                <path d="M14 26c0 4-3 7-3 7s-3-3-3-7a3 3 0 0 1 6 0z" />
                <circle cx="38" cy="25" r="1.9" fill="currentColor" stroke="none" />
                <circle cx="46" cy="21" r="1.4" fill="currentColor" stroke="none" />
              </g>

              {/* Kenyan Lion head (Simba) */}
              <g transform="translate(314 18) rotate(-8)">
                <path d="M18 3l4 3 4-2 2 5 5 2-2 5 3 4-4 4 1 5-5 2-4 4-4-2-4 2-4-4-5-2 1-5-4-4 3-4-2-5 5-2 2-5 4 2 4-3z" />
                <circle cx="18" cy="19" r="8.5" />
                <circle cx="14.8" cy="17.2" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="21.2" cy="17.2" r="1.2" fill="currentColor" stroke="none" />
                <path d="M16.2 21.2h3.6l-1.8 2.2-1.8-2.2z" />
                <path d="M15 25c1.5 1.2 4.5 1.2 6 0" />
              </g>

              {/* Micro starburst top-right */}
              <g transform="translate(380 28)">
                <path d="M8 0v5M8 11v5M0 8h5M11 8h5M2.5 2.5l2.8 2.8M10.7 10.7l2.8 2.8M13.5 2.5l-2.8 2.8M5.3 10.7l-2.8 2.8" />
              </g>

              {/* Vertical loop-de-loop scribble */}
              <path d="M30 88c-12 10 10 20 0 32-8 10 14 16 6 28-6 8-18 2-12-8" />

              {/* Paired Elephant Tusks (Ivory heritage motif) */}
              <g transform="translate(86 90) rotate(5)">
                <path d="M14 26C5 23 1 13 4 2c2 9 7 15 15 18z" />
                <path d="M26 26c9-3 13-13 10-24-2 9-7 15-15 18z" />
                <path d="M15 22h10" />
                <path d="M7 11l2 2M33 11l-2 2" />
              </g>

              {/* Speech bubble with dots */}
              <g transform="translate(164 90) rotate(-6)">
                <path d="M4 5a5 5 0 0 1 5-5h22a5 5 0 0 1 5 5v11a5 5 0 0 1-5 5H15l-6 5v-5H9a5 5 0 0 1-5-5V5z" />
                <circle cx="14" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
                <circle cx="20" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
                <circle cx="26" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
              </g>

              {/* Mount Kenya twin peaks (Batian & Nelion) */}
              <g transform="translate(234 86) rotate(-3)">
                <path d="M2 28L15 8l5 7 7-12 16 25z" />
                <path d="M11 14l4 2.5 3.5-2" />
                <path d="M23 12l4 2.5 4.5-2" />
                <path d="M7 22h28" />
              </g>

              {/* Spiral swirl scribble */}
              <path d="M312 104c5-6 14 0 10 8-4 8-16 4-15-6 1-12 18-16 26-6 7 9 2 24-10 26" />

              {/* Kenyan highland coffee cherry branch */}
              <g transform="translate(370 88) rotate(14)">
                <path d="M4 26C10 17 18 10 28 5" />
                <path d="M11 17c-5-2-8-6-7-10 4 1 7 5 7 10z" />
                <circle cx="19" cy="18" r="4" />
                <circle cx="26" cy="13" r="3.6" />
                <path d="M18 14l-1-3M25 9.5l-1-3" />
              </g>

              {/* Flat-top Kenyan Savanna Acacia tree */}
              <g transform="translate(22 164) rotate(-4)">
                <path d="M3 12c4-6 30-6 34 0-5 2-29 2-34 0z" />
                <path d="M8 13l11 6M31 13l-10 6" />
                <path d="M19 14c1 6 0 11-1 17" />
                <path d="M21 15c0 5 1 10 2 16" />
                <path d="M12 31h16" />
              </g>

              {/* Kenyan National ID / HUDUMA card outline */}
              <g transform="translate(94 162) rotate(7)">
                <rect x="0" y="0" width="38" height="24" rx="4" />
                <rect x="5" y="5" width="9" height="11" rx="1.5" />
                <path d="M18 8h14M18 13h14M18 18h9" />
              </g>

              {/* Maasai beadwork zigzag scribble */}
              <path d="M162 172l9-10 4 15 10-11 5 14 10-9" />

              {/* Traditional Kenyan Ngoma drum */}
              <g transform="translate(238 158) rotate(-9)">
                <ellipse cx="14" cy="5" rx="11" ry="4" />
                <path d="M3 5l4 23c1 2.2 13 2.2 14 0l4-23" />
                <path d="M5 10l4 13 5-13 5 13 4-13" />
                <path d="M8 27h12" />
              </g>

              {/* Kenyan coffee mug with rising steam */}
              <g transform="translate(302 158) rotate(8)">
                <path d="M3 12h18v9a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7v-9z" />
                <path d="M21 14h3.5a3 3 0 0 1 0 6H21" />
                <path d="M8 7c-2-2 2-4 0-6M14 7c-2-2 2-4 0-6" />
              </g>

              {/* Paper plane send */}
              <g transform="translate(366 164) rotate(-14)">
                <path d="M2 13L28 2 19 28l-5-10-12-5z" />
                <path d="M28 2L14 18" />
              </g>

              {/* KICC Nairobi Civic Tower */}
              <g transform="translate(26 226) rotate(-5)">
                <path d="M14 2v5" />
                <path d="M6 12l8-5 8 5z" />
                <rect x="9" y="12" width="10" height="22" rx="1.5" />
                <path d="M9 17h10M9 22h10M9 27h10" />
                <path d="M4 34h20" />
              </g>

              {/* Lake Nakuru / Rift Valley Flamingo */}
              <g transform="translate(88 228) rotate(6)">
                <path d="M16 8c2.5-3 6.5-2 7 1.5.4 2.5-1.8 4.5-4.5 4-2.5-.5-4.2 3-1 6.5 4.2 4.5-2 8.5-7 7.5-4.2-.8-5.5-5-2.5-7.5 3-2.5 5.2-6 3.5-9.5-1.2-2.5 2-4.8 4.5-2.5z" />
                <path d="M23 9.5l3 2" />
                <path d="M12 27.5v9M15 27l4 4-3 3" />
              </g>

              {/* Double reply chat bubbles */}
              <g transform="translate(150 232) rotate(-7)">
                <path d="M2 6a4 4 0 0 1 4-4h15a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-9l-5 4v-4H6a4 4 0 0 1-4-4V6z" />
                <path d="M17 18h11a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-2v4l-4.5-4H17a4 4 0 0 1-4-4v-2" />
              </g>

              {/* Organic Rift wave scribble & dribble drops */}
              <g transform="translate(220 238)">
                <path d="M0 8c7-9 14 9 21 0s14 9 21 0 14 8 21-1" />
                <circle cx="14" cy="20" r="1.9" fill="currentColor" stroke="none" />
                <circle cx="48" cy="-4" r="1.7" fill="currentColor" stroke="none" />
              </g>

              {/* Detailed Kenyan tea leaf doodle */}
              <g transform="translate(302 228) rotate(-14)">
                <path d="M15 2C8 8 6 16 7 25c8 1 16-2 20-11 2-5-2-10-12-12z" />
                <path d="M15 2c-2 8-4 16-8 23M12 10l4 3M11 16l6 2M10 21l5 1" />
              </g>

              {/* Equatorial sun rays */}
              <g transform="translate(366 232)">
                <circle cx="14" cy="14" r="5.5" />
                <path d="M14 2v3.5M14 22.5V26M2 14h3.5M22.5 14H26M5.5 5.5l2.5 2.5M20 20l2.5 2.5M22.5 5.5L20 8M8 20l-2.5 2.5" />
              </g>

              {/* Maasai beaded collar concentric arcs */}
              <g transform="translate(24 298) rotate(8)">
                <path d="M4 12a13 13 0 0 0 26 0" />
                <path d="M8 12a9 9 0 0 0 18 0" />
                <circle cx="8" cy="22" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="17" cy="25" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="26" cy="22" r="1.4" fill="currentColor" stroke="none" />
              </g>

              {/* Lion paw print + curved swoosh */}
              <g transform="translate(94 296) rotate(-10)">
                <path d="M10 19c0-4 3-6 6-6s6 2 6 6c0 3-2.5 5-6 5s-6-2-6-5z" />
                <ellipse cx="7" cy="10" rx="2.2" ry="3" />
                <ellipse cx="13" cy="6.5" rx="2.2" ry="3" />
                <ellipse cx="19.5" cy="6.5" rx="2.2" ry="3" />
                <ellipse cx="25" cy="10" rx="2.2" ry="3" />
              </g>

              {/* Coastal Coconut Palm / Baobab tree */}
              <g transform="translate(166 292) rotate(5)">
                <path d="M16 34c2-8 2-15 0-23" />
                <path d="M16 11C10 7 4 9 2 14M16 11c-4-5-10-6-13-3M16 11c5-5 11-5 14-1M16 11c6-2 11 1 13 6M16 11c0-6-3-9-6-10" />
                <circle cx="13" cy="14" r="1.7" fill="currentColor" stroke="none" />
                <circle cx="18.5" cy="14.5" r="1.7" fill="currentColor" stroke="none" />
              </g>

              {/* Mini Maasai Shield & Spears emblem */}
              <g transform="translate(238 294) rotate(12)">
                <path d="M2 24L22 4M22 24L2 4" />
                <path d="M12 5c4.5 2 6.5 6.5 6.5 9s-2 7-6.5 9c-4.5-2-6.5-6.5-6.5-9s2-7 6.5-9z" />
                <path d="M12 5v18" />
              </g>

              {/* Kenya location pin & trail */}
              <g transform="translate(302 296) rotate(-7)">
                <path d="M12 27s8.5-8.8 8.5-15a8.5 8.5 0 0 0-17 0c0 6.2 8.5 15 8.5 15z" />
                <circle cx="12" cy="12" r="3" />
              </g>

              {/* Double check read receipt */}
              <g transform="translate(364 304) rotate(8)">
                <path d="M2 12l5 5L19 5" />
                <path d="M10 14l4 4L26 6" />
              </g>

              {/* Single curved Elephant Ivory Tusk + scribble */}
              <g transform="translate(26 364) rotate(-8)">
                <path d="M4 24c12-1 22-8 26-22-3 10-12 15-24 14z" />
                <path d="M6 17v6M11 18v5" />
              </g>

              {/* Flowing horizontal loop scribble */}
              <path d="M98 378c6-11 15 9 23 0s15 9 22 0 11 5 16-2" />

              {/* Traditional Kenyan Calabash / Kibuyu gourd */}
              <g transform="translate(178 358) rotate(10)">
                <path d="M11 2h4l-1 5c3 1 4 4 3 6-1 2-1 3 1 5 3 3 3 9-1 12-3 2-8 2-11 0-4-3-4-9-1-12 2-2 2-3 1-5-1-2 0-5 3-6l-1-5z" />
                <path d="M7 22c3 1.5 7 1.5 10 0" />
              </g>

              {/* Calendar event card */}
              <g transform="translate(238 362) rotate(-6)">
                <rect x="0" y="3" width="26" height="23" rx="4" />
                <path d="M7 0v6M19 0v6M0 10h26" />
                <path d="M7 16h4M15 16h4M7 21h8" />
              </g>

              {/* Trio of highland tea leaves */}
              <g transform="translate(302 362) rotate(9)">
                <path d="M15 26V10" />
                <path d="M15 12c-5-2-8-6-7-10 4 1 7 5 7 10z" />
                <path d="M15 15c6-1 10-5 10-9-5 0-9 4-10 9z" />
                <path d="M15 21c-6-1-9-4-9-8 4 0 8 3 9 8z" />
              </g>

              {/* Subtle scattered micro-dots & scribbles filling negative space */}
              <circle cx="146" cy="54" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="68" cy="144" r="1.9" fill="currentColor" stroke="none" />
              <circle cx="290" cy="138" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="394" cy="216" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="140" cy="342" r="1.9" fill="currentColor" stroke="none" />
              <path d="M368 370l6 6m0-6l-6 6" />
              <circle cx="386" cy="386" r="2.2" />
              <path d="M62 346c4-5 9 4 13-1" />
              <circle cx="282" cy="346" r="2.2" />
              <circle cx="212" cy="58" r="2.1" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
};
