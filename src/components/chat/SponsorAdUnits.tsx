import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {CalendarDays, Clock, ExternalLink, Handshake, MapPin, Tag, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {api, type ServedSponsorAd} from '../../lib/api.ts';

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

/**
 * Tasteful inline sponsored card displayed sparingly inside public chatrooms.
 */
export const ChatroomSponsoredCard: React.FC<{
  channelSlug: string;
}> = ({channelSlug}) => {
  const navigate = useNavigate();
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

  const ad = data?.ad ?? null;
  useTrackImpression(ad);

  if (!ad) return null;
  const accent = ad.accentColor || '#059669';
  const showBadge =
    Boolean(ad.contextBadge) &&
    (ad.contextTag !== 'general' || ad.daypart !== 'all_day');

  return (
    <div
      role="complementary"
      aria-label={`Sponsored card from ${ad.sponsorName}`}
      className="mx-auto my-3 w-full max-w-2xl overflow-hidden rounded-xl border border-neutral-200/90 bg-white/95 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900/90"
    >
      <div className="h-0.5 w-full" style={{backgroundColor: accent}} />
      <div className="flex flex-wrap items-start gap-3 p-3 sm:flex-nowrap sm:items-center">
        <Link
          to="/partners/$slug"
          params={{slug: ad.sponsorSlug}}
          className="shrink-0"
          aria-label={`Visit ${ad.sponsorName} partner page`}
        >
          {ad.sponsorLogoUrl ? (
            <img
              src={ad.sponsorLogoUrl}
              alt=""
              className="h-10 w-10 rounded-lg border border-neutral-200 bg-white object-contain p-1 dark:border-neutral-700"
            />
          ) : (
            <div
              className="flex h-10 w-10 items-center justify-center rounded-lg text-xs font-bold text-white"
              style={{backgroundColor: accent}}
            >
              {ad.sponsorName.slice(0, 2).toUpperCase()}
            </div>
          )}
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Handshake className="h-3 w-3" aria-hidden />
              <span>Sponsored · {ad.sponsorName}</span>
            </span>
            {showBadge && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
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
          <div className="mt-0.5 text-sm font-semibold text-black dark:text-white">
            {ad.headline}
          </div>
          {ad.body && (
            <p className="mt-0.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              {ad.body}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void handleClick(ad)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
            style={{backgroundColor: accent}}
          >
            <span>{ad.ctaLabel || 'Learn more'}</span>
            {ad.targetUrl.startsWith('http') && <ExternalLink className="h-3 w-3" aria-hidden />}
          </button>
          <Link
            to="/partners/$slug"
            params={{slug: ad.sponsorSlug}}
            className="hidden whitespace-nowrap text-[11px] font-medium text-neutral-500 hover:text-black hover:underline sm:inline dark:text-neutral-400 dark:hover:text-white"
          >
            Partner page
          </Link>
        </div>
      </div>
    </div>
  );
};
