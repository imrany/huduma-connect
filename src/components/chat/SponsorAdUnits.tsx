import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {CalendarDays, Clock, ExternalLink, Handshake, MapPin, Tag, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {api, type ServedSponsorAd} from '../../lib/api.ts';
import {MediaImage} from '../MediaPlaceholder.tsx';
import {Button, buttonVariants} from '../ui/button.tsx';

function isSafeHref(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function detectClientDevice(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  return window.innerWidth < 768 ? 'mobile' : 'desktop';
}

function ContextBadgeIcon({tag}: {tag?: ServedSponsorAd['contextTag']}) {
  if (tag === 'holiday' || tag === 'event') return <CalendarDays className="h-3 w-3" aria-hidden />;
  if (tag === 'moment' || tag === 'custom') return <Tag className="h-3 w-3" aria-hidden />;
  if (tag === 'audience') return <MapPin className="h-3 w-3" aria-hidden />;
  return <Clock className="h-3 w-3" aria-hidden />;
}

function useTrackImpression(ad: ServedSponsorAd | null | undefined) {
  const trackedRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    if (!ad) return;
    if (trackedRef.current.has(ad.campaignId)) return;
    trackedRef.current.add(ad.campaignId);
    void api.recordAdImpression(ad.campaignId).catch(() => {
      // Ignore non-critical tracking errors
    });
  }, [ad?.campaignId]);
}

function useAdClickHandler(navigate: ReturnType<typeof useNavigate>) {
  return async (ad: ServedSponsorAd) => {
    let target = ad.targetUrl || ad.partnerPageUrl;
    try {
      const res = await api.recordAdClick(ad.campaignId);
      if (isSafeHref(res.targetUrl)) {
        target = res.targetUrl;
      }
    } catch {
      // Fall back to pre-resolved safe URL
    }
    if (!isSafeHref(target)) {
      void navigate({to: '/partners/$slug', params: {slug: ad.sponsorSlug}});
      return;
    }
    if (target.startsWith('/')) {
      void navigate({href: target});
      return;
    }
    window.open(target, '_blank', 'noopener,noreferrer');
  };
}

/**
 * Slim context-aware sponsored banner shown beneath the chatroom header.
 * Reacts to Nairobi time-of-day, Kenyan public holidays, moments, audience, and live events.
 */
export const ChatroomSponsorBanner: React.FC<{
  channelSlug: string;
}> = ({channelSlug}) => {
  const navigate = useNavigate();
  const [dismissedIds, setDismissedIds] = useState<number[]>([]);
  const handleClick = useAdClickHandler(navigate);
  const device = useMemo(() => detectClientDevice(), []);

  const {data} = useQuery({
    queryKey: ['chatroom-ad', channelSlug, 'banner', device],
    queryFn: () =>
      api.serveChatroomAd({
        channel: channelSlug,
        placement: 'banner',
        device,
      }),
    enabled: Boolean(channelSlug),
    // Refresh periodically so lunch/holiday/event ads swap automatically.
    staleTime: 1000 * 60 * 5,
    refetchInterval: 1000 * 60 * 5,
    retry: 0,
  });

  const ad = data?.ad && !dismissedIds.includes(data.ad.campaignId) ? data.ad : null;
  useTrackImpression(ad);

  if (!ad) return null;
  const accent = ad.accentColor || '#059669';
  const showBadge =
    Boolean(ad.contextBadge) &&
    (ad.contextTag !== 'general' || ad.daypart !== 'all_day');

  return (
    <div
      role="complementary"
      aria-label={`Sponsored partner message from ${ad.sponsorName}`}
      className="relative z-10 border-b border-neutral-200/90 bg-neutral-50/95 backdrop-blur-xs dark:border-neutral-800 dark:bg-neutral-900/95"
    >
      <div
        aria-hidden="true"
        className="h-0.5 w-full"
        style={{backgroundColor: accent}}
      />
      <div className="flex items-center gap-2.5 px-3 py-1.5 sm:px-4">
        <Link
          to="/partners/$slug"
          params={{slug: ad.sponsorSlug}}
          aria-label={`View ${ad.sponsorName} partner page`}
          className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
        >
          {ad.sponsorLogoUrl ? (
            <img
              src={ad.sponsorLogoUrl}
              alt=""
              className="h-7 w-7 rounded-md border border-neutral-200 bg-white object-contain p-0.5 dark:border-neutral-700"
            />
          ) : (
            <div
              className="flex h-7 w-7 items-center justify-center rounded-md text-[10px] font-bold text-white"
              style={{backgroundColor: accent}}
            >
              {ad.sponsorName.slice(0, 2).toUpperCase()}
            </div>
          )}
        </Link>

        <button
          type="button"
          onClick={() => void handleClick(ad)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded text-left transition hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
        >
          <span className="hidden shrink-0 text-[11px] font-semibold text-neutral-500 sm:inline dark:text-neutral-400">
            Sponsored
          </span>
          <span className="hidden text-neutral-300 sm:inline dark:text-neutral-700" aria-hidden="true">
            ·
          </span>
          <span className="truncate text-xs font-semibold text-black dark:text-white">
            {ad.headline}
          </span>
          {ad.body && (
            <span className="hidden min-w-0 truncate text-xs text-neutral-600 md:inline dark:text-neutral-400">
              — {ad.body}
            </span>
          )}
          {showBadge && (
            <span className="hidden shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 lg:inline-flex dark:text-emerald-400">
              <ContextBadgeIcon tag={ad.contextTag} />
              <span>{ad.contextBadge || ad.windowBadge}</span>
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleClick(ad)}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[36px]"
            style={{backgroundColor: accent}}
          >
            <span>{ad.ctaLabel || 'View'}</span>
            {ad.targetUrl.startsWith('http') && <ExternalLink className="h-2.5 w-2.5" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={() => setDismissedIds((prev) => [...prev, ad.campaignId])}
            aria-label="Hide partner banner"
            title="Dismiss"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-400 transition hover:bg-neutral-200/70 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
};

function formatSponsorCategoryLabel(category?: string | null): string {
  if (!category) return 'Partner offer';
  const cleaned = category.replace(/_/g, ' ').trim();
  if (!cleaned) return 'Partner offer';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Tasteful inline sponsored card displayed sparingly inside public chatrooms,
 * styled directly after the chatroom event card UI.
 */
export const ChatroomSponsoredCard: React.FC<{
  channelSlug: string;
}> = ({channelSlug}) => {
  const navigate = useNavigate();
  const [dismissedIds, setDismissedIds] = useState<number[]>([]);
  const handleClick = useAdClickHandler(navigate);
  const device = useMemo(() => detectClientDevice(), []);

  const {data} = useQuery({
    queryKey: ['chatroom-ad', channelSlug, 'inline', device],
    queryFn: () =>
      api.serveChatroomAd({
        channel: channelSlug,
        placement: 'inline',
        device,
      }),
    enabled: Boolean(channelSlug),
    staleTime: 1000 * 60 * 5,
    refetchInterval: 1000 * 60 * 5,
    retry: 0,
  });

  const ad = data?.ad && !dismissedIds.includes(data.ad.campaignId) ? data.ad : null;
  useTrackImpression(ad);

  if (!ad) return null;
  const accent = ad.accentColor || '#059669';
  const showBadge =
    Boolean(ad.contextBadge) &&
    (ad.contextTag !== 'general' || ad.daypart !== 'all_day');
  const sponsorInitials = ad.sponsorName.slice(0, 2).toUpperCase();
  const safeImageUrl = ad.imageUrl && isSafeHref(ad.imageUrl) ? ad.imageUrl : null;
  const categoryLabel = formatSponsorCategoryLabel(ad.sponsorCategory);

  return (
    <div
      role="complementary"
      aria-label={`Sponsored card from ${ad.sponsorName}`}
      className="mt-3.5 flex gap-4 px-4 py-0.5"
    >
      {/* Left avatar rail matching chatroom messages */}
      <div className="w-10 shrink-0">
        <Link
          to="/partners/$slug"
          params={{slug: ad.sponsorSlug}}
          aria-label={`Visit ${ad.sponsorName} partner page`}
          className="block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
        >
          {ad.sponsorLogoUrl ? (
            <MediaImage
              src={ad.sponsorLogoUrl}
              alt={ad.sponsorName}
              referrerPolicy="no-referrer"
              wrapperClassName="mt-0.5 h-9 w-9 rounded-xl border border-neutral-200 dark:border-neutral-700"
              placeholderContent={
                <span className="text-[10px] font-bold">{sponsorInitials}</span>
              }
              fallback={
                <div
                  style={{backgroundColor: accent}}
                  className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl text-[11px] font-bold text-white"
                >
                  {sponsorInitials}
                </div>
              }
              className="h-full w-full bg-white object-contain p-0.5 dark:bg-neutral-950"
            />
          ) : (
            <div
              style={{backgroundColor: accent}}
              className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl text-[11px] font-bold text-white"
            >
              {sponsorInitials}
            </div>
          )}
        </Link>
      </div>

      {/* Message body column containing event-style card */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <Link
            to="/partners/$slug"
            params={{slug: ad.sponsorSlug}}
            className="text-sm font-bold text-black hover:underline dark:text-white"
          >
            {ad.sponsorName}
          </Link>
          <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
            Sponsored
          </span>
        </div>

        <div className="mt-1.5 max-w-md overflow-hidden rounded-xl border border-neutral-200 bg-white/95 shadow-xs dark:border-neutral-800 dark:bg-neutral-900/95">
          <div aria-hidden="true" className="h-0.5 w-full" style={{backgroundColor: accent}} />

          {/* Campaign text & details sit cleanly above the optional cover image */}
          <div className="p-3.5">
            <div className="flex items-start gap-3">
              <Link
                to="/partners/$slug"
                params={{slug: ad.sponsorSlug}}
                aria-label={`View ${ad.sponsorName}`}
                className="flex h-11 w-11 shrink-0 flex-col items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-white text-center dark:border-neutral-800 dark:bg-neutral-950"
              >
                {ad.sponsorLogoUrl ? (
                  <img
                    src={ad.sponsorLogoUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <>
                    <span className="font-mono text-[8px] font-bold" style={{color: accent}}>
                      AD
                    </span>
                    <span className="font-display text-sm font-bold leading-tight text-black tabular-nums dark:text-white">
                      {sponsorInitials}
                    </span>
                  </>
                )}
              </Link>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span className="font-semibold" style={{color: accent}}>
                    Sponsored
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{ad.sponsorName}</span>
                  {showBadge && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <ContextBadgeIcon tag={ad.contextTag} />
                        <span>
                          {ad.contextBadge || ad.windowBadge}
                          {ad.eventTitle && ad.contextTag === 'event' ? ` · ${ad.eventTitle}` : ''}
                          {ad.contextTag === 'daypart' ? ` (${ad.windowLabel})` : ''}
                        </span>
                      </span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleClick(ad)}
                  className="mt-0.5 block text-left font-display text-sm font-bold text-black hover:underline dark:text-white"
                >
                  {ad.headline}
                </button>

                <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>{categoryLabel}</span>
                  {ad.windowLabel && ad.daypart !== 'all_day' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-black tabular-nums dark:text-white">
                        {ad.windowLabel}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {ad.body && (
              <p className="mt-2.5 line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                {ad.body}
              </p>
            )}
          </div>

          {safeImageUrl && (
            <button
              type="button"
              onClick={() => void handleClick(ad)}
              className="block h-36 w-full overflow-hidden border-y border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <MediaImage
                src={safeImageUrl}
                alt={ad.headline}
                referrerPolicy="no-referrer"
                wrapperClassName="h-full w-full"
                placeholderContent={
                  <div className="flex flex-col items-center gap-1 text-neutral-400 dark:text-neutral-500">
                    <Handshake className="h-5 w-5" />
                    <span className="text-[11px] font-medium">Loading campaign image…</span>
                  </div>
                }
                className="h-full w-full object-cover transition duration-200 hover:scale-[1.02]"
              />
            </button>
          )}

          <div className="flex flex-wrap items-center gap-1.5 px-3.5 py-2.5">
            <Button
              size="sm"
              variant="primary"
              style={{backgroundColor: accent, borderColor: accent}}
              onClick={() => void handleClick(ad)}
            >
              <span>{ad.ctaLabel || 'Learn more'}</span>
              {ad.targetUrl.startsWith('http') && <ExternalLink className="h-3.5 w-3.5" aria-hidden />}
            </Button>
            <Link
              to="/partners/$slug"
              params={{slug: ad.sponsorSlug}}
              className={buttonVariants({variant: 'outline', size: 'sm'})}
            >
              <span>Partner page</span>
            </Link>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDismissedIds((prev) => [...prev, ad.campaignId])}
            >
              <span>Dismiss</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
