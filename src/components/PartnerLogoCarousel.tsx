import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ChevronLeft, ChevronRight, Handshake} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {api, type PublicPartnerCard} from '../lib/api.ts';
import {FAST_TRANSITION, sectionReveal} from '../lib/motion.ts';
import {MediaImage} from './MediaPlaceholder.tsx';

function tierLabel(tier: PublicPartnerCard['tier']): string {
  if (tier === 'platinum') return 'Platinum';
  if (tier === 'gold') return 'Gold';
  if (tier === 'silver') return 'Silver';
  return 'Partner';
}

export const PartnerLogoCarousel: React.FC<{
  centerName: string;
  canManage?: boolean;
}> = ({centerName, canManage = false}) => {
  const prefersReducedMotion = useReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [failedLogos, setFailedLogos] = useState<Record<number, boolean>>({});
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const {data} = useQuery({
    queryKey: ['public-partners'],
    queryFn: () => api.getPublicPartners(),
    staleTime: 60_000,
    retry: 1,
  });

  const partners = data?.partners || [];

  const updateScrollBounds = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollBounds();
    window.addEventListener('resize', updateScrollBounds);
    return () => window.removeEventListener('resize', updateScrollBounds);
  }, [partners.length, updateScrollBounds]);

  // Gently advance the carousel when there are more partner logos than fit in view.
  useEffect(() => {
    if (prefersReducedMotion || paused || partners.length <= 2) return;
    const timer = window.setInterval(() => {
      const el = trackRef.current;
      if (!el) return;
      if (el.scrollWidth <= el.clientWidth + 8) return;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      if (atEnd) {
        el.scrollTo({left: 0, behavior: 'smooth'});
      } else {
        el.scrollBy({left: 240, behavior: 'smooth'});
      }
    }, 3800);
    return () => window.clearInterval(timer);
  }, [partners.length, paused, prefersReducedMotion]);

  if (partners.length === 0) {
    if (!canManage) return null;
    return (
      <motion.section
        {...sectionReveal}
        aria-label="Huduma partners and sponsors"
        className="border-b border-neutral-200 py-8 dark:border-neutral-800"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 px-5 py-4 dark:border-neutral-700 dark:bg-neutral-900/50">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white text-emerald-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-emerald-400">
              <Handshake className="h-4.5 w-4.5" aria-hidden />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-black dark:text-white">
                Supported by partners &amp; sponsors
              </h2>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                Add local sponsors to display their logo carousel here and support directory placements, events, and waiting-area campaigns.
              </p>
            </div>
          </div>
          <Link
            to="/admin/sponsors"
            className="shrink-0 whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black"
          >
            Manage sponsors &rarr;
          </Link>
        </div>
      </motion.section>
    );
  }

  const showArrows = canScrollLeft || canScrollRight || partners.length > 4;

  const scrollTrack = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(220, Math.floor(el.clientWidth * 0.65));
    el.scrollBy({left: dir * distance, behavior: 'smooth'});
  };

  return (
    <motion.section
      {...sectionReveal}
      aria-labelledby="huduma-partners-heading"
      className="border-b border-neutral-200 py-9 dark:border-neutral-800"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <Handshake className="h-3.5 w-3.5" aria-hidden />
            <span>Community &amp; funding partners</span>
          </div>
          <h2
            id="huduma-partners-heading"
            className="mt-1 font-display text-lg font-bold tracking-tight text-black sm:text-xl dark:text-white"
            style={{textWrap: 'balance'}}
          >
            Partners supporting {centerName}
          </h2>
          <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
            Select a partner logo to visit their page and view offers available under Huduma.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canManage && (
            <Link
              to="/admin/sponsors"
              className="mr-1 whitespace-nowrap text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
            >
              Manage partners
            </Link>
          )}
          {showArrows && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Scroll partners left"
                disabled={!canScrollLeft}
                onClick={() => scrollTrack(-1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-700 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:pointer-events-none disabled:opacity-35 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Scroll partners right"
                disabled={!canScrollRight}
                onClick={() => scrollTrack(1)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-700 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:pointer-events-none disabled:opacity-35 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10"
              >
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>

      <div
        ref={trackRef}
        onScroll={updateScrollBounds}
        className="mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto pt-1 pb-2 [scrollbar-width:thin]"
      >
        {partners.map((partner) => {
          const logoBroken = Boolean(failedLogos[partner.id]);
          const accent = partner.accentColor || '#059669';
          return (
            <motion.div
              key={partner.id}
              whileHover={prefersReducedMotion ? undefined : {y: -2}}
              transition={FAST_TRANSITION}
              className="shrink-0 snap-start"
            >
              <Link
                to="/partners/$slug"
                params={{slug: partner.slug}}
                aria-label={`Visit ${partner.name} partner page`}
                className="group relative flex min-w-[196px] max-w-[230px] items-center gap-3 overflow-hidden rounded-xl border border-neutral-200 bg-white px-3.5 py-3 transition hover:border-neutral-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-600 dark:hover:shadow-black/30"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-0.5 opacity-80 transition-opacity group-hover:opacity-100"
                  style={{backgroundColor: accent}}
                />
                {partner.logoUrl && !logoBroken ? (
                  <MediaImage
                    src={partner.logoUrl}
                    alt={partner.name}
                    referrerPolicy="no-referrer"
                    wrapperClassName="h-11 w-11 shrink-0 rounded-lg border border-neutral-200 bg-white p-1 dark:border-neutral-800 dark:bg-neutral-950"
                    placeholderContent={<Handshake className="h-4 w-4 opacity-40" aria-hidden />}
                    onError={() => setFailedLogos((prev) => ({...prev, [partner.id]: true}))}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-200 font-display text-sm font-bold text-white dark:border-neutral-800"
                    style={{backgroundColor: accent}}
                  >
                    {partner.name.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-black group-hover:underline dark:text-white">
                    {partner.name}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                    {tierLabel(partner.tier)} · {partner.category}
                  </div>
                </div>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </motion.section>
  );
};

