import {Building2} from 'lucide-react';
import {motion} from 'motion/react';
import React from 'react';
import {FAST_TRANSITION} from '../lib/motion.ts';
import type {PosterRenderData} from '../lib/posterCanvas.ts';
import {CentreLogo} from './HudumaLogo.tsx';
import {MediaImage} from './MediaPlaceholder.tsx';
import {QrCodeSvg} from './QrCodeSvg.tsx';

interface PosterPreviewCardProps {
  data: PosterRenderData;
  showContactFooter?: boolean;
}

export const PosterPreviewCard: React.FC<PosterPreviewCardProps> = ({
  data,
  showContactFooter = true,
}) => {
  const accent = data.accentColor || '#DC2626';

  return (
    <motion.article
      key={`${data.mode}-${data.title}`}
      initial={{opacity: 0, scale: 0.985}}
      animate={{opacity: 1, scale: 1}}
      transition={FAST_TRANSITION}
      className="poster-print-sheet mx-auto flex w-full max-w-[680px] flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-white text-black shadow-xs print:max-w-none print:transform-none print:rounded-none print:border-0 print:opacity-100 print:shadow-none"
      style={{aspectRatio: '1600 / 2260'}}
    >
      <div>
        {/* Top Civic Red Accent Stripe */}
        <div className="h-3.5 w-full" style={{backgroundColor: accent}} />

        <div className="p-8 sm:p-11">
          {/* Header: Official Logo + Title */}
          <div className="flex items-start gap-5">
            {data.logoUrl ? (
              <MediaImage
                src={data.logoUrl}
                alt={data.title}
                referrerPolicy="no-referrer"
                wrapperClassName="h-20 w-20 shrink-0 rounded-2xl border border-neutral-200 sm:h-24 sm:w-24"
                placeholderContent={<Building2 className="h-8 w-8 opacity-45" />}
                fallback={
                  data.mode === 'centre' ? (
                    <CentreLogo centerName={data.title} alt={data.title} size="xl" framed />
                  ) : (
                    <div
                      style={{backgroundColor: accent}}
                      className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-white sm:h-24 sm:w-24"
                    >
                      <Building2 className="h-10 w-10" />
                    </div>
                  )
                }
                className="h-full w-full bg-white object-contain p-1.5 dark:bg-neutral-950"
              />
            ) : data.mode === 'centre' ? (
              <CentreLogo centerName={data.title} alt={data.title} size="xl" framed />
            ) : (
              <div
                style={{backgroundColor: accent}}
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-white sm:h-24 sm:w-24"
              >
                <Building2 className="h-10 w-10" />
              </div>
            )}

            <div className="min-w-0 flex-1 pt-0.5">
              <div
                className="font-mono text-xs font-bold tracking-wider uppercase"
                style={{color: accent}}
              >
                {data.kicker}
              </div>
              <h2
                className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-black sm:text-3xl"
                style={{textWrap: 'balance'}}
              >
                {data.title}
              </h2>
              {data.subtitle && (
                <p className="mt-1 text-xs font-medium text-neutral-600 sm:text-sm">
                  {data.subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Hairline Divider */}
          <div className="my-6 border-t border-neutral-200" />

          {/* Placement Callout & Brief Info */}
          <div>
            <h3
              className="font-display text-xl font-bold tracking-tight text-black sm:text-2xl"
              style={{textWrap: 'balance'}}
            >
              {data.placementLabel}
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-neutral-700 sm:text-base">
              {data.briefInfo}
            </p>
          </div>

          {/* Focal Large QR Code */}
          <div className="mt-8 flex flex-col items-center">
            <div className="relative rounded-2xl border border-neutral-200 bg-white p-5 sm:p-7">
              {/* Minimal Red Registration Corners */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 h-6 w-6 rounded-tl-2xl border-t-4 border-l-4"
                style={{borderColor: accent}}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 right-0 h-6 w-6 rounded-tr-2xl border-t-4 border-r-4"
                style={{borderColor: accent}}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 h-6 w-6 rounded-bl-2xl border-b-4 border-l-4"
                style={{borderColor: accent}}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-0 h-6 w-6 rounded-br-2xl border-r-4 border-b-4"
                style={{borderColor: accent}}
              />

              <QrCodeSvg
                value={data.scanTargetUrl}
                size={280}
                className="h-56 w-56 sm:h-72 sm:w-72"
                ariaLabel={`QR code for ${data.title}`}
              />
            </div>

            <div className="mt-6 text-center">
              <div
                className="font-mono text-xs font-bold tracking-wider uppercase"
                style={{color: accent}}
              >
                Scan With Your Phone Camera
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-semibold text-black sm:text-sm">
                <span>01. Open Camera</span>
                <span className="text-neutral-300" aria-hidden="true">
                  ·
                </span>
                <span>02. Scan QR Code</span>
                <span className="text-neutral-300" aria-hidden="true">
                  ·
                </span>
                <span>03. {data.scanStepThree}</span>
              </div>
              <div className="mt-2 max-w-md break-all font-mono text-[11px] text-neutral-500">
                {data.scanTargetUrl}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Strip */}
      {showContactFooter && (
        <footer className="border-t border-neutral-200 bg-neutral-50 px-8 py-4 sm:px-11">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
            <span className="font-medium text-neutral-800">{data.footerLeft}</span>
            <span>{data.footerRight}</span>
          </div>
        </footer>
      )}
    </motion.article>
  );
};
