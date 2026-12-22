import React, {useId} from 'react';

export type DoodleBackdropVariant = 'chat' | 'app';

/**
 * Seamless Kenyan-themed doodle, scribble, and heritage vector wallpaper
 * featuring the Kenyan flag, Maasai shields & spears, tea shoots, ivory tusks,
 * wildlife, coastal dhows, Mount Kenya, KICC, chai & mandazi, and chat motifs.
 *
 * Strokes inherit `--foreground` so the pattern naturally adapts to every
 * light/dark surface palette (Classic, Paper, Civic Sage, Cool Slate, Warm Sand).
 */
export const ChatDoodleBackdrop: React.FC<{
  className?: string;
  variant?: DoodleBackdropVariant;
}> = ({className = '', variant = 'chat'}) => {
  const reactId = useId();
  const patternId = `huduma-kenya-doodle-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const svgOpacityClass =
    variant === 'app'
      ? 'opacity-[0.045] dark:opacity-[0.04]'
      : 'opacity-[0.068] dark:opacity-[0.06]';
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
            width="520"
            height="520"
            patternUnits="userSpaceOnUse"
            patternTransform="scale(0.72)"
          >
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Row 1 */}
              {/* Waving Kenyan Flag with horizontal stripes & center Maasai shield + spears */}
              <g transform="translate(22 20) rotate(-6)">
                <path d="M3 36V3" />
                <circle cx="3" cy="2" r="1.4" fill="currentColor" stroke="none" />
                <path d="M3 4c9-3 18 3 27 0v22c-9 3-18-3-27 0z" />
                <path d="M3 10.5c9-3 18 3 27 0M3 19.5c9-3 18 3 27 0" />
                <path d="M11 21L22 9M22 21L11 9" />
                <path d="M16.5 8.5c3.5 1.3 5 4.2 5 6.5s-1.5 5.2-5 6.5c-3.5-1.3-5-4.2-5-6.5s1.5-5.2 5-6.5z" />
                <path d="M16.5 8.5v13" />
              </g>

              {/* Hand-drawn spring loop scribble */}
              <path d="M104 34c8-11 16 7 8 13-6 5 4-14 15-8 8 4-2 18 8 14 5-2 8-9 12-7" />

              {/* Kenyan tea plant shoot (two leaves & a bud) */}
              <g transform="translate(184 18) rotate(10)">
                <path d="M15 31c0-9 1-16 0-25" />
                <path d="M15 7c-2.5-4.5 2.5-6 4-1.5.8 2.2-1.2 4.5-4 1.5z" />
                <path d="M15 17c-7-1-12-6-12-11 6 0 11 4 12 11z" />
                <path d="M6 9l8 6" />
                <path d="M15 22c7-1 12-6 12-11-6 0-11 4-12 11z" />
                <path d="M24 14l-8 6" />
              </g>

              {/* Simba (Kenyan Lion Head) */}
              <g transform="translate(262 18) rotate(-7)">
                <path d="M18 3l4 3 4-2 2 5 5 2-2 5 3 4-4 4 1 5-5 2-4 4-4-2-4 2-4-4-5-2 1-5-4-4 3-4-2-5 5-2 2-5 4 2 4-3z" />
                <circle cx="18" cy="19" r="8.5" />
                <circle cx="14.8" cy="17.2" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="21.2" cy="17.2" r="1.2" fill="currentColor" stroke="none" />
                <path d="M16.2 21.2h3.6l-1.8 2.2-1.8-2.2zM15 25c1.5 1.2 4.5 1.2 6 0" />
              </g>

              {/* Swahili Coast Dhow sailboat */}
              <g transform="translate(346 20) rotate(5)">
                <path d="M16 2v21" />
                <path d="M16 3L30 20H16z" />
                <path d="M13 8L5 20h8z" />
                <path d="M3 24h28l-4 6H7l-4-6z" />
                <path d="M1 33c5-2 9 2 14 0s10 2 16 0" />
              </g>

              {/* Savanna Giraffe Head & Neck */}
              <g transform="translate(432 16) rotate(-7)">
                <path d="M10 35l4-18-4-3 3-3 3-5M18 35l1-17 7-3 1-4-5-3-2-3" />
                <circle cx="15" cy="5.5" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="19.5" cy="5.5" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="19" cy="12" r="1.1" fill="currentColor" stroke="none" />
                <path d="M13 24l3 1M12 30l3.5 1" />
              </g>

              {/* Row 2 (staggered) */}
              {/* Paired Elephant Tusks (Ivory heritage motif) */}
              <g transform="translate(56 98) rotate(5)">
                <path d="M14 26C5 23 1 13 4 2c2 9 7 15 15 18z" />
                <path d="M26 26c9-3 13-13 10-24-2 9-7 15-15 18z" />
                <path d="M15 22h10M7 11l2 2M33 11l-2 2" />
              </g>

              {/* Kenyan Safari Van / Matatu */}
              <g transform="translate(142 100) rotate(-4)">
                <path d="M6 7h20v4H6z" />
                <path d="M4 11h26l5 6v8h-4M3 25H1V14a3 3 0 0 1 3-3" />
                <path d="M10 25h15" />
                <circle cx="7.5" cy="25.5" r="3" />
                <circle cx="28" cy="25.5" r="3" />
                <rect x="6" y="14" width="6" height="4" rx="0.8" />
                <rect x="15" y="14" width="6" height="4" rx="0.8" />
                <path d="M24 14h5l3 4h-8z" />
              </g>

              {/* Mount Kenya twin peaks (Batian & Nelion) */}
              <g transform="translate(226 96) rotate(-3)">
                <path d="M2 28L15 8l5 7 7-12 16 25z" />
                <path d="M11 14l4 2.5 3.5-2M23 12l4 2.5 4.5-2M7 22h28" />
              </g>

              {/* Speech bubble with dots */}
              <g transform="translate(310 100) rotate(7)">
                <path d="M4 5a5 5 0 0 1 5-5h22a5 5 0 0 1 5 5v11a5 5 0 0 1-5 5H15l-6 5v-5H9a5 5 0 0 1-5-5V5z" />
                <circle cx="14" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
                <circle cx="20" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
                <circle cx="26" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
              </g>

              {/* Kenyan highland coffee cherry branch */}
              <g transform="translate(390 98) rotate(12)">
                <path d="M4 26C10 17 18 10 28 5" />
                <path d="M11 17c-5-2-8-6-7-10 4 1 7 5 7 10z" />
                <circle cx="19" cy="18" r="4" />
                <circle cx="26" cy="13" r="3.6" />
                <path d="M18 14l-1-3M25 9.5l-1-3" />
              </g>

              {/* Spiral swirl scribble */}
              <path d="M466 112c4-5 12 0 8 7-3 7-14 3-13-5 1-10 16-14 23-5 6 8 1 21-9 23" />

              {/* Row 3 */}
              {/* Flat-top Kenyan Savanna Acacia tree */}
              <g transform="translate(22 180) rotate(-4)">
                <path d="M3 12c4-6 30-6 34 0-5 2-29 2-34 0z" />
                <path d="M8 13l11 6M31 13l-10 6M19 14c1 6 0 11-1 17M21 15c0 5 1 10 2 16M12 31h16" />
              </g>

              {/* Kenyan National ID card outline */}
              <g transform="translate(102 182) rotate(6)">
                <rect x="0" y="0" width="38" height="24" rx="4" />
                <rect x="5" y="5" width="9" height="11" rx="1.5" />
                <path d="M18 8h14M18 13h14M18 18h9" />
              </g>

              {/* Traditional Kenyan Ngoma drum */}
              <g transform="translate(186 178) rotate(-8)">
                <ellipse cx="14" cy="5" rx="11" ry="4" />
                <path d="M3 5l4 23c1 2.2 13 2.2 14 0l4-23" />
                <path d="M5 10l4 13 5-13 5 13 4-13M8 27h12" />
              </g>

              {/* Steaming Kenyan Chai Mug + Mandazi */}
              <g transform="translate(262 178) rotate(7)">
                <path d="M2 12h16v8a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6v-8z" />
                <path d="M18 14h3a2.6 2.6 0 0 1 0 5h-3" />
                <path d="M6 7c-2-2 2-4 0-6M12 7c-2-2 2-4 0-6" />
                <path d="M25 26l6-11 7 11z" />
              </g>

              {/* Paper plane send */}
              <g transform="translate(346 182) rotate(-14)">
                <path d="M2 13L28 2 19 28l-5-10-12-5z" />
                <path d="M28 2L14 18" />
              </g>

              {/* Kenyan Kiondo woven sisal basket */}
              <g transform="translate(430 178) rotate(8)">
                <path d="M9 12c0-6 14-6 14 0" />
                <path d="M5 12h22l-3 18H8z" />
                <path d="M7 18h18M8 24h16M12 12l2 18M20 12l-2 18" />
              </g>

              {/* Row 4 (staggered) */}
              {/* KICC Nairobi Civic Tower */}
              <g transform="translate(56 260) rotate(-5)">
                <path d="M14 2v5" />
                <path d="M6 12l8-5 8 5z" />
                <rect x="9" y="12" width="10" height="22" rx="1.5" />
                <path d="M9 17h10M9 22h10M9 27h10M4 34h20" />
              </g>

              {/* Rift Valley Flamingo */}
              <g transform="translate(132 258) rotate(6)">
                <path d="M16 8c2.5-3 6.5-2 7 1.5.4 2.5-1.8 4.5-4.5 4-2.5-.5-4.2 3-1 6.5 4.2 4.5-2 8.5-7 7.5-4.2-.8-5.5-5-2.5-7.5 3-2.5 5.2-6 3.5-9.5-1.2-2.5 2-4.8 4.5-2.5z" />
                <path d="M23 9.5l3 2M12 27.5v9M15 27l4 4-3 3" />
              </g>

              {/* Voice note waveform capsule */}
              <g transform="translate(206 266) rotate(-4)">
                <rect x="0" y="0" width="48" height="20" rx="10" />
                <path d="M10 7v6M15 4v12M20 8v4M25 3.5v13M30 6.5v7M35 8v4M40 10h2" />
              </g>

              {/* Maasai Shield & Crossed Spears */}
              <g transform="translate(302 258) rotate(9)">
                <path d="M3 32L27 2M27 32L3 2" />
                <path d="M15 3.5c5.8 2.2 8 8.5 8 12.5s-2.2 10.3-8 12.5c-5.8-2.2-8-8.5-8-12.5s2.2-10.3 8-12.5z" />
                <path d="M15 3.5v25" />
                <ellipse cx="15" cy="10.5" rx="2.6" ry="2.8" />
                <ellipse cx="15" cy="21.5" rx="2.6" ry="2.8" />
              </g>

              {/* Nyatiti / Benga Music Notes */}
              <g transform="translate(384 262) rotate(-8)">
                <path d="M10 22V6l14-3v16" />
                <circle cx="7" cy="23" r="3" />
                <circle cx="21" cy="20" r="3" />
                <path d="M10 11l14-3M28 5v9" />
                <circle cx="26" cy="15" r="2.2" />
              </g>

              {/* Kenyan Black Rhino */}
              <g transform="translate(454 262) rotate(-5)">
                <path d="M6 25v-6c0-6 5-10 13-10h7c4 0 7 2 9 5l4-5 1 6 3 2-3 4h-4v4h-4v-3H13v3H9v-3H6z" />
                <circle cx="32" cy="14" r="1.1" fill="currentColor" stroke="none" />
              </g>

              {/* Row 5 */}
              {/* Maasai beaded collar concentric arcs */}
              <g transform="translate(22 344) rotate(7)">
                <path d="M4 11a13 13 0 0 0 26 0" />
                <path d="M8 11a9 9 0 0 0 18 0" />
                <circle cx="8" cy="21" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="17" cy="24" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="26" cy="21" r="1.4" fill="currentColor" stroke="none" />
              </g>

              {/* Striped Kenyan Zebra Head */}
              <g transform="translate(102 342) rotate(-8)">
                <path d="M10 31l2-15-2-6 4 3 3-4 2 4 7 6-2 4-5-1-2 9z" />
                <path d="M13 15l5-2M12 20l5-2M11 25l6-2" />
                <circle cx="20" cy="14" r="1.1" fill="currentColor" stroke="none" />
              </g>

              {/* Coastal Coconut Palm tree */}
              <g transform="translate(182 340) rotate(4)">
                <path d="M16 34c2-8 2-15 0-23" />
                <path d="M16 11C10 7 4 9 2 14M16 11c-4-5-10-6-13-3M16 11c5-5 11-5 14-1M16 11c6-2 11 1 13 6M16 11c0-6-3-9-6-10" />
                <circle cx="13" cy="14" r="1.7" fill="currentColor" stroke="none" />
                <circle cx="18.5" cy="14.5" r="1.7" fill="currentColor" stroke="none" />
              </g>

              {/* Double reply chat bubbles */}
              <g transform="translate(262 342) rotate(-7)">
                <path d="M2 6a4 4 0 0 1 4-4h15a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-9l-5 4v-4H6a4 4 0 0 1-4-4V6z" />
                <path d="M17 18h11a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-2v4l-4.5-4H17a4 4 0 0 1-4-4v-2" />
              </g>

              {/* Location pin */}
              <g transform="translate(348 344) rotate(9)">
                <path d="M12 27s8.5-8.8 8.5-15a8.5 8.5 0 0 0-17 0c0 6.2 8.5 15 8.5 15z" />
                <circle cx="12" cy="12" r="3" />
              </g>

              {/* Giant Baobab tree */}
              <g transform="translate(426 340) rotate(-4)">
                <path d="M14 34c2-6 2-12 0-16l-6-4M24 34c-2-6-2-12 0-16l6-4" />
                <path d="M17 17l-2-5M21 17l2-5" />
                <path d="M6 12c-3-4 2-9 7-7 2-4 10-4 12 0 5-2 10 3 7 7" />
                <path d="M10 34h18" />
              </g>

              {/* Row 6 (staggered) */}
              {/* Traditional Kenyan Calabash / Kibuyu gourd */}
              <g transform="translate(56 426) rotate(10)">
                <path d="M11 2h4l-1 5c3 1 4 4 3 6-1 2-1 3 1 5 3 3 3 9-1 12-3 2-8 2-11 0-4-3-4-9-1-12 2-2 2-3 1-5-1-2 0-5 3-6l-1-5z" />
                <path d="M7 22c3 1.5 7 1.5 10 0" />
              </g>

              {/* Jumping Lake Victoria / Naivasha Fish & Ripples */}
              <g transform="translate(132 428) rotate(-5)">
                <path d="M4 15c6-7 16-7 22 0-6 7-16 7-22 0z" />
                <path d="M26 15l6-5v10l-6-5z" />
                <circle cx="10" cy="14" r="1.1" fill="currentColor" stroke="none" />
                <path d="M6 25c5-2 9 2 14 0s8 2 12 0" />
              </g>

              {/* Flowing horizontal loop scribble */}
              <path d="M214 446c7-11 15 9 23 0s15 9 22 0 11 5 16-2" />

              {/* Swahili Coast Crescent Moon & Star */}
              <g transform="translate(304 428) rotate(-10)">
                <path d="M16 4a11 11 0 1 0 10 15A9 9 0 0 1 16 4z" />
                <path d="M22 7l1.2 2.5 2.8.4-2 1.9.5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-1.9 2.8-.4z" />
              </g>

              {/* Calendar event card */}
              <g transform="translate(384 428) rotate(-6)">
                <rect x="0" y="3" width="26" height="23" rx="4" />
                <path d="M7 0v6M19 0v6M0 10h26M7 16h4M15 16h4M7 21h8" />
              </g>

              {/* Kitenge Star / Geometric Sun */}
              <g transform="translate(460 428) rotate(15)">
                <path d="M14 2l3.5 8.5L26 14l-8.5 3.5L14 26l-3.5-8.5L2 14l8.5-3.5z" />
                <circle cx="14" cy="14" r="3" />
              </g>

              {/* Restraint-balanced negative-space sparks */}
              <circle cx="164" cy="70" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="332" cy="76" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="88" cy="154" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="294" cy="156" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="448" cy="236" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="168" cy="316" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="364" cy="318" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="250" cy="404" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="96" cy="488" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="430" cy="488" r="1.5" fill="currentColor" stroke="none" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
};
