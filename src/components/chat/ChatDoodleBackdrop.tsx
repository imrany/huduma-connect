import React, {useId} from 'react';

export type DoodleBackdropVariant = 'chat' | 'app';

/**
 * Seamless Kenyan-themed doodle, scribble, and heritage vector wallpaper
 * featuring the Kenyan flag, Maasai shields & spears, tea leaves, ivory tusks,
 * lions, wildlife, coastal dhows, Mount Kenya, and fun chat scribbles.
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
      : 'text-neutral-900/[0.09] dark:text-white/[0.08]';
  const positionClass = className.includes('fixed') ? '' : 'absolute';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none ${positionClass} inset-0 z-0 overflow-hidden select-none print:hidden ${toneClass} ${className}`}
    >
      <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern
            id={patternId}
            width="520"
            height="520"
            patternUnits="userSpaceOnUse"
            patternTransform="scale(0.54)"
          >
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Waving Kenyan Flag with horizontal stripes & center Maasai shield + spears */}
              <g transform="translate(18 16) rotate(-6)">
                <path d="M3 36V3" />
                <circle cx="3" cy="2" r="1.4" fill="currentColor" stroke="none" />
                <path d="M3 4c9-3 18 3 27 0v22c-9 3-18-3-27 0z" />
                <path d="M3 10.5c9-3 18 3 27 0M3 19.5c9-3 18 3 27 0" />
                <path d="M11 21L22 9M22 21L11 9" />
                <path d="M16.5 8.5c3.5 1.3 5 4.2 5 6.5s-1.5 5.2-5 6.5c-3.5-1.3-5-4.2-5-6.5s1.5-5.2 5-6.5z" />
                <path d="M16.5 8.5v13" />
              </g>

              {/* Hand-drawn spring loop scribble */}
              <path d="M84 26c8-12 18 8 9 15-7 5 4-16 17-9 9 5-2 20 9 16 6-2 9-11 14-9" />

              {/* Kenyan tea plant shoot (two leaves & a bud) */}
              <g transform="translate(154 14) rotate(10)">
                <path d="M15 31c0-9 1-16 0-25" />
                <path d="M15 7c-2.5-4.5 2.5-6 4-1.5.8 2.2-1.2 4.5-4 1.5z" />
                <path d="M15 17c-7-1-12-6-12-11 6 0 11 4 12 11z" />
                <path d="M6 9l8 6" />
                <path d="M15 22c7-1 12-6 12-11-6 0-11 4-12 11z" />
                <path d="M24 14l-8 6" />
              </g>

              {/* Simba (Kenyan Lion Head) */}
              <g transform="translate(216 14) rotate(-8)">
                <path d="M18 3l4 3 4-2 2 5 5 2-2 5 3 4-4 4 1 5-5 2-4 4-4-2-4 2-4-4-5-2 1-5-4-4 3-4-2-5 5-2 2-5 4 2 4-3z" />
                <circle cx="18" cy="19" r="8.5" />
                <circle cx="14.8" cy="17.2" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="21.2" cy="17.2" r="1.2" fill="currentColor" stroke="none" />
                <path d="M16.2 21.2h3.6l-1.8 2.2-1.8-2.2zM15 25c1.5 1.2 4.5 1.2 6 0" />
              </g>

              {/* Swahili Coast Dhow sailboat */}
              <g transform="translate(282 18) rotate(5)">
                <path d="M16 2v21" />
                <path d="M16 3L30 20H16z" />
                <path d="M13 8L5 20h8z" />
                <path d="M3 24h28l-4 6H7l-4-6z" />
                <path d="M1 33c5-2 9 2 14 0s10 2 16 0" />
              </g>

              {/* Organic ink wave scribble & droplets */}
              <g transform="translate(346 22)">
                <path d="M0 12c7-9 14 9 21 0s14 8 21-1" />
                <path d="M12 24c0 3.5-2.6 6.2-2.6 6.2S6.8 27.5 6.8 24a2.6 2.6 0 0 1 5.2 0z" />
                <circle cx="34" cy="24" r="1.8" fill="currentColor" stroke="none" />
              </g>

              {/* Savanna Giraffe Head & Neck */}
              <g transform="translate(414 14) rotate(-7)">
                <path d="M10 35l4-18-4-3 3-3 3-5M18 35l1-17 7-3 1-4-5-3-2-3" />
                <circle cx="15" cy="5.5" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="19.5" cy="5.5" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="19" cy="12" r="1.1" fill="currentColor" stroke="none" />
                <path d="M13 24l3 1M12 30l3.5 1" />
              </g>

              {/* Playful Shooting Star & Sparkles */}
              <g transform="translate(466 20)">
                <path d="M24 4l2.4 5 5.4.7-4 3.8 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.8 5.4-.7L24 4z" />
                <path d="M2 24l11-7M5 29l9-5" />
              </g>

              {/* Vertical loop-de-loop scribble */}
              <path d="M24 88c-11 9 9 19 0 30-7 9 13 15 5 26-5 7-16 2-11-7" />

              {/* Paired Elephant Tusks (Ivory heritage motif) */}
              <g transform="translate(76 88) rotate(5)">
                <path d="M14 26C5 23 1 13 4 2c2 9 7 15 15 18z" />
                <path d="M26 26c9-3 13-13 10-24-2 9-7 15-15 18z" />
                <path d="M15 22h10M7 11l2 2M33 11l-2 2" />
              </g>

              {/* Kenyan Safari Van / Matatu */}
              <g transform="translate(144 88) rotate(-4)">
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
              <g transform="translate(216 86) rotate(-3)">
                <path d="M2 28L15 8l5 7 7-12 16 25z" />
                <path d="M11 14l4 2.5 3.5-2M23 12l4 2.5 4.5-2M7 22h28" />
              </g>

              {/* Speech bubble with dots */}
              <g transform="translate(286 88) rotate(7)">
                <path d="M4 5a5 5 0 0 1 5-5h22a5 5 0 0 1 5 5v11a5 5 0 0 1-5 5H15l-6 5v-5H9a5 5 0 0 1-5-5V5z" />
                <circle cx="14" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
                <circle cx="20" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
                <circle cx="26" cy="10.5" r="1.5" fill="currentColor" stroke="none" />
              </g>

              {/* Kenyan highland coffee cherry branch */}
              <g transform="translate(346 86) rotate(12)">
                <path d="M4 26C10 17 18 10 28 5" />
                <path d="M11 17c-5-2-8-6-7-10 4 1 7 5 7 10z" />
                <circle cx="19" cy="18" r="4" />
                <circle cx="26" cy="13" r="3.6" />
                <path d="M18 14l-1-3M25 9.5l-1-3" />
              </g>

              {/* Kenyan Black Rhino */}
              <g transform="translate(406 88) rotate(-5)">
                <path d="M6 25v-6c0-6 5-10 13-10h7c4 0 7 2 9 5l4-5 1 6 3 2-3 4h-4v4h-4v-3H13v3H9v-3H6z" />
                <circle cx="32" cy="14" r="1.1" fill="currentColor" stroke="none" />
              </g>

              {/* Spiral swirl scribble */}
              <path d="M472 102c4-5 12 0 8 7-3 7-14 3-13-5 1-10 16-14 23-5 6 8 1 21-9 23" />

              {/* Flat-top Kenyan Savanna Acacia tree */}
              <g transform="translate(18 158) rotate(-4)">
                <path d="M3 12c4-6 30-6 34 0-5 2-29 2-34 0z" />
                <path d="M8 13l11 6M31 13l-10 6M19 14c1 6 0 11-1 17M21 15c0 5 1 10 2 16M12 31h16" />
              </g>

              {/* Kenyan National ID card outline */}
              <g transform="translate(82 160) rotate(6)">
                <rect x="0" y="0" width="38" height="24" rx="4" />
                <rect x="5" y="5" width="9" height="11" rx="1.5" />
                <path d="M18 8h14M18 13h14M18 18h9" />
              </g>

              {/* Fun Smiley Doodle */}
              <g transform="translate(148 160) rotate(-11)">
                <circle cx="14" cy="14" r="13" />
                <circle cx="9.5" cy="11" r="1.6" fill="currentColor" stroke="none" />
                <circle cx="18.5" cy="11" r="1.6" fill="currentColor" stroke="none" />
                <path d="M9 17.5c1.5 2.5 8.5 2.5 10 0" />
              </g>

              {/* Traditional Kenyan Ngoma drum */}
              <g transform="translate(206 156) rotate(-8)">
                <ellipse cx="14" cy="5" rx="11" ry="4" />
                <path d="M3 5l4 23c1 2.2 13 2.2 14 0l4-23" />
                <path d="M5 10l4 13 5-13 5 13 4-13M8 27h12" />
              </g>

              {/* Maasai beadwork zigzag scribble */}
              <path d="M266 170l8-10 4 15 9-11 5 14 9-9" />

              {/* Steaming Kenyan Chai Mug + Mandazi */}
              <g transform="translate(336 156) rotate(7)">
                <path d="M2 12h16v8a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6v-8z" />
                <path d="M18 14h3a2.6 2.6 0 0 1 0 5h-3" />
                <path d="M6 7c-2-2 2-4 0-6M12 7c-2-2 2-4 0-6" />
                <path d="M25 26l6-11 7 11z" />
              </g>

              {/* Paper plane send */}
              <g transform="translate(406 160) rotate(-14)">
                <path d="M2 13L28 2 19 28l-5-10-12-5z" />
                <path d="M28 2L14 18" />
              </g>

              {/* Kenyan Kiondo woven sisal basket */}
              <g transform="translate(464 156) rotate(8)">
                <path d="M9 12c0-6 14-6 14 0" />
                <path d="M5 12h22l-3 18H8z" />
                <path d="M7 18h18M8 24h16M12 12l2 18M20 12l-2 18" />
              </g>

              {/* KICC Nairobi Civic Tower */}
              <g transform="translate(22 222) rotate(-5)">
                <path d="M14 2v5" />
                <path d="M6 12l8-5 8 5z" />
                <rect x="9" y="12" width="10" height="22" rx="1.5" />
                <path d="M9 17h10M9 22h10M9 27h10M4 34h20" />
              </g>

              {/* Rift Valley Flamingo */}
              <g transform="translate(76 222) rotate(6)">
                <path d="M16 8c2.5-3 6.5-2 7 1.5.4 2.5-1.8 4.5-4.5 4-2.5-.5-4.2 3-1 6.5 4.2 4.5-2 8.5-7 7.5-4.2-.8-5.5-5-2.5-7.5 3-2.5 5.2-6 3.5-9.5-1.2-2.5 2-4.8 4.5-2.5z" />
                <path d="M23 9.5l3 2M12 27.5v9M15 27l4 4-3 3" />
              </g>

              {/* Voice note waveform capsule */}
              <g transform="translate(136 232) rotate(-4)">
                <rect x="0" y="0" width="48" height="20" rx="10" />
                <path d="M10 7v6M15 4v12M20 8v4M25 3.5v13M30 6.5v7M35 8v4M40 10h2" />
              </g>

              {/* Maasai Shield & Crossed Spears */}
              <g transform="translate(208 224) rotate(9)">
                <path d="M3 32L27 2M27 32L3 2" />
                <path d="M15 3.5c5.8 2.2 8 8.5 8 12.5s-2.2 10.3-8 12.5c-5.8-2.2-8-8.5-8-12.5s2.2-10.3 8-12.5z" />
                <path d="M15 3.5v25" />
                <ellipse cx="15" cy="10.5" rx="2.6" ry="2.8" />
                <ellipse cx="15" cy="21.5" rx="2.6" ry="2.8" />
              </g>

              {/* Nyatiti / Benga Music Notes */}
              <g transform="translate(272 226) rotate(-8)">
                <path d="M10 22V6l14-3v16" />
                <circle cx="7" cy="23" r="3" />
                <circle cx="21" cy="20" r="3" />
                <path d="M10 11l14-3M28 5v9" />
                <circle cx="26" cy="15" r="2.2" />
              </g>

              {/* Detailed Kenyan tea leaf doodle */}
              <g transform="translate(336 226) rotate(-14)">
                <path d="M15 2C8 8 6 16 7 25c8 1 16-2 20-11 2-5-2-10-12-12z" />
                <path d="M15 2c-2 8-4 16-8 23M12 10l4 3M11 16l6 2M10 21l5 1" />
              </g>

              {/* Equatorial sun rays */}
              <g transform="translate(396 228)">
                <circle cx="14" cy="14" r="5.5" />
                <path d="M14 2v3.5M14 22.5V26M2 14h3.5M22.5 14H26M5.5 5.5l2.5 2.5M20 20l2.5 2.5M22.5 5.5L20 8M8 20l-2.5 2.5" />
              </g>

              {/* Heart Chat Bubble */}
              <g transform="translate(454 226) rotate(10)">
                <path d="M4 5a5 5 0 0 1 5-5h16a5 5 0 0 1 5 5v11a5 5 0 0 1-5 5H13l-5 5v-5H9a5 5 0 0 1-5-5V5z" />
                <path d="M17 15.5s-5-3.2-5-6.2a2.8 2.8 0 0 1 5-1.7 2.8 2.8 0 0 1 5 1.7c0 3-5 6.2-5 6.2z" />
              </g>

              {/* Maasai beaded collar concentric arcs */}
              <g transform="translate(20 296) rotate(7)">
                <path d="M4 11a13 13 0 0 0 26 0" />
                <path d="M8 11a9 9 0 0 0 18 0" />
                <circle cx="8" cy="21" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="17" cy="24" r="1.4" fill="currentColor" stroke="none" />
                <circle cx="26" cy="21" r="1.4" fill="currentColor" stroke="none" />
              </g>

              {/* Striped Kenyan Zebra Head */}
              <g transform="translate(80 292) rotate(-8)">
                <path d="M10 31l2-15-2-6 4 3 3-4 2 4 7 6-2 4-5-1-2 9z" />
                <path d="M13 15l5-2M12 20l5-2M11 25l6-2" />
                <circle cx="20" cy="14" r="1.1" fill="currentColor" stroke="none" />
              </g>

              {/* Coastal Coconut Palm tree */}
              <g transform="translate(142 290) rotate(4)">
                <path d="M16 34c2-8 2-15 0-23" />
                <path d="M16 11C10 7 4 9 2 14M16 11c-4-5-10-6-13-3M16 11c5-5 11-5 14-1M16 11c6-2 11 1 13 6M16 11c0-6-3-9-6-10" />
                <circle cx="13" cy="14" r="1.7" fill="currentColor" stroke="none" />
                <circle cx="18.5" cy="14.5" r="1.7" fill="currentColor" stroke="none" />
              </g>

              {/* Lion paw print */}
              <g transform="translate(204 296) rotate(-11)">
                <path d="M10 19c0-4 3-6 6-6s6 2 6 6c0 3-2.5 5-6 5s-6-2-6-5z" />
                <ellipse cx="7" cy="10" rx="2.1" ry="2.8" />
                <ellipse cx="13" cy="6.5" rx="2.1" ry="2.8" />
                <ellipse cx="19.5" cy="6.5" rx="2.1" ry="2.8" />
                <ellipse cx="25" cy="10" rx="2.1" ry="2.8" />
              </g>

              {/* Camera Snapshot Doodle */}
              <g transform="translate(268 296) rotate(6)">
                <path d="M4 7h6l2-3h8l2 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" />
                <circle cx="16" cy="15" r="4.5" />
                <circle cx="24.5" cy="10.5" r="1" fill="currentColor" stroke="none" />
              </g>

              {/* Double reply chat bubbles */}
              <g transform="translate(332 292) rotate(-7)">
                <path d="M2 6a4 4 0 0 1 4-4h15a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-9l-5 4v-4H6a4 4 0 0 1-4-4V6z" />
                <path d="M17 18h11a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-2v4l-4.5-4H17a4 4 0 0 1-4-4v-2" />
              </g>

              {/* Location pin */}
              <g transform="translate(396 294) rotate(9)">
                <path d="M12 27s8.5-8.8 8.5-15a8.5 8.5 0 0 0-17 0c0 6.2 8.5 15 8.5 15z" />
                <circle cx="12" cy="12" r="3" />
              </g>

              {/* Giant Baobab tree */}
              <g transform="translate(454 292) rotate(-4)">
                <path d="M14 34c2-6 2-12 0-16l-6-4M24 34c-2-6-2-12 0-16l6-4" />
                <path d="M17 17l-2-5M21 17l2-5" />
                <path d="M6 12c-3-4 2-9 7-7 2-4 10-4 12 0 5-2 10 3 7 7" />
                <path d="M10 34h18" />
              </g>

              {/* Single curved Elephant Ivory Tusk */}
              <g transform="translate(18 366) rotate(-8)">
                <path d="M4 24c12-1 22-8 26-22-3 10-12 15-24 14z" />
                <path d="M6 17v6M11 18v5" />
              </g>

              {/* Flowing Rift wave scribble & drops */}
              <g transform="translate(78 370)">
                <path d="M0 10c7-9 14 9 21 0s14 8 21-1" />
                <circle cx="12" cy="22" r="1.8" fill="currentColor" stroke="none" />
                <circle cx="38" cy="-2" r="1.6" fill="currentColor" stroke="none" />
              </g>

              {/* Traditional Kenyan Calabash / Kibuyu gourd */}
              <g transform="translate(150 360) rotate(10)">
                <path d="M11 2h4l-1 5c3 1 4 4 3 6-1 2-1 3 1 5 3 3 3 9-1 12-3 2-8 2-11 0-4-3-4-9-1-12 2-2 2-3 1-5-1-2 0-5 3-6l-1-5z" />
                <path d="M7 22c3 1.5 7 1.5 10 0" />
              </g>

              {/* Kenyan Maize Cob (Mahindi) */}
              <g transform="translate(208 362) rotate(-12)">
                <path d="M11 3c4 0 6 5 6 12s-2 11-6 11-6-4-6-11 2-12 6-12z" />
                <path d="M7 9h8M6 14h10M7 19h8M11 3v23" />
                <path d="M5 19c-2 5 2 10 6 11 4-1 8-6 6-11" />
              </g>

              {/* Announcement Megaphone */}
              <g transform="translate(264 366) rotate(-8)">
                <path d="M4 13l18-7v16L4 15z" />
                <path d="M8 16l2 7h3l-1-6M25 11l3-2M26 14h4M25 17l3 2" />
              </g>

              {/* Trio of Kenyan Highland Tea Leaves */}
              <g transform="translate(326 364) rotate(10)">
                <path d="M15 26V10" />
                <path d="M15 12c-5-2-8-6-7-10 4 1 7 5 7 10z" />
                <path d="M15 15c6-1 10-5 10-9-5 0-9 4-10 9z" />
                <path d="M15 21c-6-1-9-4-9-8 4 0 8 3 9 8z" />
              </g>

              {/* Kitenge Star / Geometric Sun */}
              <g transform="translate(392 364) rotate(15)">
                <path d="M14 2l3.5 8.5L26 14l-8.5 3.5L14 26l-3.5-8.5L2 14l8.5-3.5z" />
                <circle cx="14" cy="14" r="3" />
              </g>

              {/* Double check read receipt */}
              <g transform="translate(454 368) rotate(7)">
                <path d="M2 12l5 5L19 5" />
                <path d="M10 14l4 4L26 6" />
              </g>

              {/* Jumping Lake Victoria / Naivasha Fish & Ripples */}
              <g transform="translate(20 436) rotate(-5)">
                <path d="M4 15c6-7 16-7 22 0-6 7-16 7-22 0z" />
                <path d="M26 15l6-5v10l-6-5z" />
                <circle cx="10" cy="14" r="1.1" fill="currentColor" stroke="none" />
                <path d="M6 25c5-2 9 2 14 0s8 2 12 0" />
              </g>

              {/* Fun Thumbs Up Doodle */}
              <g transform="translate(86 436) rotate(8)">
                <path d="M7 13v13H3V13z" />
                <path d="M7 14l4-9a2.5 2.5 0 0 1 4.5 1.5V12h6.5a2 2 0 0 1 2 2.4l-1.5 8.6a2 2 0 0 1-2 1.7H7" />
              </g>

              {/* Swahili Coast Crescent Moon & Star */}
              <g transform="translate(146 438) rotate(-10)">
                <path d="M16 4a11 11 0 1 0 10 15A9 9 0 0 1 16 4z" />
                <path d="M22 7l1.2 2.5 2.8.4-2 1.9.5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-1.9 2.8-.4z" />
              </g>

              {/* Flowing horizontal loop scribble */}
              <path d="M206 452c7-11 15 9 23 0s15 9 22 0 11 5 16-2" />

              {/* Paperclip */}
              <g transform="translate(278 434) rotate(24)">
                <path d="M14 6v14a5.5 5.5 0 0 1-11 0V5.5a3.5 3.5 0 0 1 7 0V19a1.8 1.8 0 0 1-3.6 0V7" />
              </g>

              {/* Calendar event card */}
              <g transform="translate(330 436) rotate(-6)">
                <rect x="0" y="3" width="26" height="23" rx="4" />
                <path d="M7 0v6M19 0v6M0 10h26M7 16h4M15 16h4M7 21h8" />
              </g>

              {/* Fun Lightning Bolt Spark */}
              <g transform="translate(392 436) rotate(11)">
                <path d="M14 2L4 15h8l-2 11 12-14h-8z" />
              </g>

              {/* Waving Kenyan Flag Pin */}
              <g transform="translate(454 436) rotate(-9)">
                <path d="M3 28V3" />
                <path d="M3 4h24v16H3z" />
                <path d="M3 9h24M3 15h24" />
                <path d="M11 17l8-10M19 17l-8-10" />
                <ellipse cx="15" cy="12" rx="2.8" ry="4.5" />
              </g>

              {/* Micro-dots, crosses & tiny swirls in negative spaces */}
              <circle cx="138" cy="54" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="62" cy="136" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="268" cy="138" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="390" cy="144" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="130" cy="212" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="318" cy="210" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="444" cy="210" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="62" cy="348" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="192" cy="348" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="384" cy="348" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="136" cy="494" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="316" cy="494" r="1.8" fill="currentColor" stroke="none" />
              <path d="M196 58l4 4m0-4l-4 4M326 62l4 4m0-4l-4 4M448 64l4 4m0-4l-4 4" />
              <path d="M60 282l4 4m0-4l-4 4M254 282l4 4m0-4l-4 4M440 280l4 4m0-4l-4 4" />
              <path d="M62 414c4-5 9 4 13-1M246 414c4-5 9 4 13-1M432 414c4-5 9 4 13-1" />
              <circle cx="258" cy="494" r="2.2" />
              <circle cx="496" cy="284" r="2.1" />
              <circle cx="496" cy="492" r="2.1" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
};
