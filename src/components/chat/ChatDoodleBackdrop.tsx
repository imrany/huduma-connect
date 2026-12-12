import React, {useId} from 'react';

export type DoodleBackdropVariant = 'chat' | 'app';

/**
 * Seamless WhatsApp-inspired doodle, scribble, and civic-desk vector wallpaper
 * for the live chat canvas and general app background (light & dark mode adaptive).
 */
export const ChatDoodleBackdrop: React.FC<{
  className?: string;
  variant?: DoodleBackdropVariant;
}> = ({className = '', variant = 'chat'}) => {
  const reactId = useId();
  const patternId = `huduma-doodle-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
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
            width="360"
            height="360"
            patternUnits="userSpaceOnUse"
            patternTransform="scale(0.55)"
          >
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Speech bubble with dots */}
              <g transform="translate(22 24) rotate(-10)">
                <path d="M4 6a6 6 0 0 1 6-6h20a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H15l-7 6v-6H10a6 6 0 0 1-6-6V6z" />
                <circle cx="14" cy="12" r="1.6" fill="currentColor" stroke="none" />
                <circle cx="20" cy="12" r="1.6" fill="currentColor" stroke="none" />
                <circle cx="26" cy="12" r="1.6" fill="currentColor" stroke="none" />
              </g>

              {/* Hand-drawn spring loop scribble */}
              <path d="M88 26c8-12 20 8 10 16-8 6 4-18 18-10 10 6-2 22 10 18 7-2 10-12 16-10" />

              {/* Document sheet with folded corner */}
              <g transform="translate(174 18) rotate(8)">
                <path d="M4 2h14l6 6v20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" />
                <path d="M18 2v6h6" />
                <path d="M7 14h12M7 19h12M7 24h8" />
              </g>

              {/* Ink dribble trail & droplets */}
              <g transform="translate(234 22)">
                <path d="M2 14c8-10 16 10 24 0s16 8 24-2" />
                <path d="M14 26c0 4-3 7-3 7s-3-3-3-7a3 3 0 0 1 6 0z" />
                <circle cx="38" cy="25" r="1.9" fill="currentColor" stroke="none" />
                <circle cx="46" cy="21" r="1.4" fill="currentColor" stroke="none" />
              </g>

              {/* Paper plane send */}
              <g transform="translate(306 24) rotate(-14)">
                <path d="M2 13L28 2 19 28l-5-10-12-5z" />
                <path d="M28 2L14 18" />
              </g>

              {/* Flowing vertical loop-de-loop scribble */}
              <path d="M36 96c-12 10 10 20 0 32-8 10 14 16 6 28-6 8-18 2-12-8" />

              {/* Voice note waveform capsule */}
              <g transform="translate(92 88) rotate(5)">
                <rect x="0" y="0" width="54" height="22" rx="11" />
                <path d="M11 8v6M17 5v12M23 9v4M29 4v14M35 7v8M41 9v4M46 11h2" />
              </g>

              {/* Verified civic shield */}
              <g transform="translate(184 86) rotate(-7)">
                <path d="M14 2l12 4.5v8.5c0 8.5-5.2 15.2-12 18-6.8-2.8-12-9.5-12-18V6.5L14 2z" />
                <path d="M9.5 16.5l3.5 3.5 6.5-7" />
              </g>

              {/* Spiral swirl scribble */}
              <path d="M262 102c5-6 14 0 10 8-4 8-16 4-15-6 1-12 18-16 26-6 7 9 2 24-10 26" />

              {/* Paperclip */}
              <g transform="translate(320 96) rotate(24)">
                <path d="M16 7v15a6 6 0 0 1-12 0V6a4 4 0 0 1 8 0v14a2 2 0 0 1-4 0V8" />
              </g>

              {/* Smiley doodle */}
              <g transform="translate(24 182) rotate(-12)">
                <circle cx="14" cy="14" r="13" />
                <circle cx="9.5" cy="11" r="1.6" fill="currentColor" stroke="none" />
                <circle cx="18.5" cy="11" r="1.6" fill="currentColor" stroke="none" />
                <path d="M9 17.5c1.5 2.5 8.5 2.5 10 0" />
              </g>

              {/* National ID card outline */}
              <g transform="translate(96 156) rotate(6)">
                <rect x="0" y="0" width="38" height="24" rx="4" />
                <rect x="5" y="5" width="9" height="11" rx="1.5" />
                <path d="M18 8h14M18 13h14M18 18h9" />
              </g>

              {/* Zigzag doodle scribble */}
              <path d="M174 164l10-10 4 15 11-11 5 14 10-9" />

              {/* Coffee cup with steam */}
              <g transform="translate(242 156) rotate(-7)">
                <path d="M3 12h18v9a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7v-9z" />
                <path d="M21 14h3.5a3 3 0 0 1 0 6H21" />
                <path d="M8 7c-2-2 2-4 0-6M14 7c-2-2 2-4 0-6" />
              </g>

              {/* Double check read receipt */}
              <g transform="translate(306 176) rotate(9)">
                <path d="M2 12l5 5L19 5" />
                <path d="M10 14l4 4L26 6" />
              </g>

              {/* Sparkle starburst & scatter dots */}
              <g transform="translate(56 234)">
                <path d="M10 1v6M10 13v6M1 10h6M13 10h6M4 4l3 3M13 13l3 3M16 4l-3 3M7 13l-3 3" />
                <circle cx="-12" cy="18" r="1.8" fill="currentColor" stroke="none" />
                <circle cx="24" cy="-4" r="1.8" fill="currentColor" stroke="none" />
              </g>

              {/* Double reply chat bubbles */}
              <g transform="translate(122 220) rotate(-8)">
                <path d="M2 6a4 4 0 0 1 4-4h15a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-9l-5 4v-4H6a4 4 0 0 1-4-4V6z" />
                <path d="M17 18h11a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-2v4l-4.5-4H17a4 4 0 0 1-4-4v-2" />
              </g>

              {/* Organic wave scribble & dribble drops */}
              <g transform="translate(204 224)">
                <path d="M0 8c7-9 14 9 21 0s14 9 21 0 14 8 21-1" />
                <circle cx="14" cy="20" r="1.9" fill="currentColor" stroke="none" />
                <circle cx="48" cy="-4" r="1.7" fill="currentColor" stroke="none" />
              </g>

              {/* Calendar event card */}
              <g transform="translate(298 228) rotate(-6)">
                <rect x="0" y="3" width="26" height="24" rx="4" />
                <path d="M7 0v6M19 0v6M0 10h26" />
                <path d="M7 16h4M15 16h4M7 21h8" />
              </g>

              {/* Location pin */}
              <g transform="translate(22 294) rotate(10)">
                <path d="M12 28s9-9.2 9-16A9 9 0 0 0 3 12c0 6.8 9 16 9 16z" />
                <circle cx="12" cy="12" r="3.2" />
              </g>

              {/* Loose curved ink swoosh & teardrop */}
              <g transform="translate(82 292)">
                <path d="M2 16c12-16 22 14 34-2 6-8 14 4 20-2" />
                <path d="M46 22c0 3.5-2.5 6-2.5 6S41 25.5 41 22a2.5 2.5 0 0 1 5 0z" />
              </g>

              {/* Microphone doodle */}
              <g transform="translate(172 288) rotate(-11)">
                <rect x="6" y="1" width="10" height="16" rx="5" />
                <path d="M2 11a9 9 0 0 0 18 0M11 20v6M7 26h8" />
              </g>

              {/* Notification bell */}
              <g transform="translate(236 288) rotate(12)">
                <path d="M12 3a7 7 0 0 0-7 7c0 6-2.5 8-2.5 8h19S19 16 19 10a7 7 0 0 0-7-7z" />
                <path d="M9.5 21a2.8 2.8 0 0 0 5 0" />
              </g>

              {/* QR corner frame */}
              <g transform="translate(302 294) rotate(-5)">
                <path d="M0 7V2a2 2 0 0 1 2-2h5M19 0h5a2 2 0 0 1 2 2v5M26 19v5a2 2 0 0 1-2 2h-5M7 26H2a2 2 0 0 1-2-2v-5" />
                <rect x="6" y="6" width="5" height="5" rx="0.8" />
                <rect x="15" y="6" width="5" height="5" rx="0.8" />
                <rect x="6" y="15" width="5" height="5" rx="0.8" />
                <path d="M15 15h5v5h-3" />
              </g>

              {/* Subtle scattered micro-dots & scribbles filling negative space */}
              <circle cx="152" cy="52" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="72" cy="140" r="1.9" fill="currentColor" stroke="none" />
              <circle cx="338" cy="204" r="1.8" fill="currentColor" stroke="none" />
              <circle cx="144" cy="336" r="1.9" fill="currentColor" stroke="none" />
              <path d="M148 118l4 4m0-4l-4 4" />
              <path d="M280 154l4 4m0-4l-4 4" />
              <path d="M64 334c4-5 9 4 13-1" />
              <circle cx="282" cy="340" r="2.4" />
              <circle cx="196" cy="58" r="2.2" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
};
