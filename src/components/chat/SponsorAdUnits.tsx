import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {CalendarDays, Clock, ExternalLink, Handshake, MapPin, Tag, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {api, type ServedSponsorAd} from '../../lib/api.ts';
import {MediaImage} from '../MediaPlaceholder.tsx';
import {Button, buttonVariants} from '../ui/button.tsx';
import {Skeleton} from '../ui/skeleton.tsx';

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

function resolveAdDestination(ad: ServedSponsorAd): {href: string; isExternal: boolean} {
  const candidate = isSafeHref(ad.targetUrl) ? ad.targetUrl.trim() : ad.partnerPageUrl;
  const href = isSafeHref(candidate) ? candidate : `/partners/${encodeURIComponent(ad.sponsorSlug)}`;
  return {href, isExternal: /^https?:\/\//i.test(href)};
}

function AdActionLink({
  ad,
  className,
  style,
  children,
}: {
  ad: ServedSponsorAd;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const {href, isExternal} = resolveAdDestination(ad);
  const handleTrack = () => {
    api.recordAdClickBeacon(ad.campaignId);
  };
  if (isExternal) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleTrack}
        className={className}
        style={style}
      >
        {children}
      </a>
    );
  }
  return (
    <Link to={href} onClick={handleTrack} className={className} style={style}>
      {children}
    </Link>
  );
}

interface ActiveSlotAd {
  campaignId: number;
  sponsorId: number;
}

interface ChannelAdState {
  bannerMountedCount: number;
  bannerSettled: boolean;
  bannerAd: ActiveSlotAd | null;
  inlineAd: ActiveSlotAd | null;
  dismissedIds: number[];
  bannerDismissSeq: number;
  inlineDismissSeq: number;
  bannerCapped: boolean;
  inlineCapped: boolean;
}

const DEFAULT_CHANNEL_AD_STATE: ChannelAdState = Object.freeze({
  bannerMountedCount: 0,
  bannerSettled: false,
  bannerAd: null,
  inlineAd: null,
  dismissedIds: [],
  bannerDismissSeq: 0,
  inlineDismissSeq: 0,
  bannerCapped: false,
  inlineCapped: false,
});

const MAX_DISMISSED_IDS = 50;
// Stop loading replacement ads in a slot after 3 dismissals in the same room session.
const MAX_DISMISSALS_PER_SLOT = 3;
const channelAdStore = new Map<string, ChannelAdState>();
const channelAdListeners = new Map<string, Set<() => void>>();

function getChannelAdState(channelSlug: string): ChannelAdState {
  if (!channelSlug) return DEFAULT_CHANNEL_AD_STATE;
  return channelAdStore.get(channelSlug) ?? DEFAULT_CHANNEL_AD_STATE;
}

function updateChannelAdState(
  channelSlug: string,
  updater: (prev: ChannelAdState) => ChannelAdState,
) {
  if (!channelSlug) return;
  const prev = getChannelAdState(channelSlug);
  const next = updater(prev);
  if (next === prev) return;
  channelAdStore.set(channelSlug, next);
  const listeners = channelAdListeners.get(channelSlug);
  if (listeners) {
    listeners.forEach((listener) => listener());
  }
}

function subscribeChannelAdState(channelSlug: string, listener: () => void): () => void {
  if (!channelSlug) return () => {};
  let listeners = channelAdListeners.get(channelSlug);
  if (!listeners) {
    listeners = new Set();
    channelAdListeners.set(channelSlug, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners?.delete(listener);
    if (listeners && listeners.size === 0) {
      channelAdListeners.delete(channelSlug);
    }
  };
}

function useChannelAdState(channelSlug: string): ChannelAdState {
  return useSyncExternalStore(
    (onStoreChange) => subscribeChannelAdState(channelSlug, onStoreChange),
    () => getChannelAdState(channelSlug),
    () => DEFAULT_CHANNEL_AD_STATE,
  );
}

function registerBannerMount(channelSlug: string): () => void {
  if (!channelSlug) return () => {};
  updateChannelAdState(channelSlug, (prev) => ({
    ...prev,
    bannerMountedCount: prev.bannerMountedCount + 1,
  }));
  return () => {
    updateChannelAdState(channelSlug, (prev) => ({
      ...prev,
      bannerMountedCount: Math.max(0, prev.bannerMountedCount - 1),
    }));
  };
}

function setSlotAdResult(
  channelSlug: string,
  placement: 'banner' | 'inline',
  ad: ActiveSlotAd | null,
  markBannerSettled = false,
) {
  updateChannelAdState(channelSlug, (prev) => {
    const current = placement === 'banner' ? prev.bannerAd : prev.inlineAd;
    const sameAd =
      current?.campaignId === ad?.campaignId && current?.sponsorId === ad?.sponsorId;
    const nextSettled = markBannerSettled ? true : prev.bannerSettled;
    if (sameAd && nextSettled === prev.bannerSettled) return prev;
    return placement === 'banner'
      ? {...prev, bannerAd: ad, bannerSettled: nextSettled}
      : {...prev, inlineAd: ad};
  });
}

function dismissSlotAd(
  channelSlug: string,
  placement: 'banner' | 'inline',
  campaignId: number,
) {
  updateChannelAdState(channelSlug, (prev) => {
    const dismissedIds = prev.dismissedIds.includes(campaignId)
      ? prev.dismissedIds
      : [...prev.dismissedIds, campaignId].slice(-MAX_DISMISSED_IDS);
    if (placement === 'banner') {
      const nextSeq = prev.bannerDismissSeq + 1;
      return {
        ...prev,
        dismissedIds,
        bannerAd: null,
        bannerSettled: true,
        bannerDismissSeq: nextSeq,
        bannerCapped: nextSeq >= MAX_DISMISSALS_PER_SLOT,
      };
    }
    const nextSeq = prev.inlineDismissSeq + 1;
    return {
      ...prev,
      dismissedIds,
      inlineAd: null,
      inlineDismissSeq: nextSeq,
      inlineCapped: nextSeq >= MAX_DISMISSALS_PER_SLOT,
    };
  });
}

function buildAdExclusions(
  channelSlug: string,
  otherPlacement: 'banner' | 'inline',
): {excludeIds: number[]; excludeSponsorIds: number[]} {
  const state = getChannelAdState(channelSlug);
  const otherAd = otherPlacement === 'banner' ? state.bannerAd : state.inlineAd;
  const excludeIds = new Set<number>(state.dismissedIds);
  const excludeSponsorIds = new Set<number>();
  if (otherAd) {
    excludeIds.add(otherAd.campaignId);
    excludeSponsorIds.add(otherAd.sponsorId);
  }
  return {
    excludeIds: Array.from(excludeIds),
    excludeSponsorIds: Array.from(excludeSponsorIds),
  };
}

/**
 * Slim context-aware sponsored banner shown beneath the chatroom header.
 * Reacts to Nairobi time-of-day, Kenyan public holidays, moments, audience, and live events.
 */
export const ChatroomSponsorBanner: React.FC<{
  channelSlug: string;
}> = ({channelSlug}) => {
  const device = useMemo(() => detectClientDevice(), []);
  const channelState = useChannelAdState(channelSlug);

  useEffect(() => registerBannerMount(channelSlug), [channelSlug]);

  const {data, isFetched} = useQuery({
    queryKey: ['chatroom-ad', channelSlug, 'banner', device, channelState.bannerDismissSeq],
    queryFn: () => {
      const {excludeIds, excludeSponsorIds} = buildAdExclusions(channelSlug, 'inline');
      return api.serveChatroomAd({
        channel: channelSlug,
        placement: 'banner',
        device,
        excludeIds,
        excludeSponsorIds,
        strict: true,
      });
    },
    enabled: Boolean(channelSlug) && !channelState.bannerCapped,
    // Refresh periodically so lunch/holiday/event ads swap automatically.
    staleTime: 1000 * 60 * 5,
    refetchInterval: channelState.bannerCapped ? false : 1000 * 60 * 5,
    retry: 0,
  });

  const ad =
    !channelState.bannerCapped &&
    data?.ad &&
    !channelState.dismissedIds.includes(data.ad.campaignId)
      ? data.ad
      : null;

  useEffect(() => {
    if (!channelSlug || !isFetched) return;
    setSlotAdResult(
      channelSlug,
      'banner',
      ad ? {campaignId: ad.campaignId, sponsorId: ad.sponsorId} : null,
      true,
    );
  }, [channelSlug, isFetched, ad?.campaignId, ad?.sponsorId]);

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

        <AdActionLink
          ad={ad}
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
        </AdActionLink>

        <div className="flex shrink-0 items-center gap-1.5">
          <AdActionLink
            ad={ad}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[36px]"
            style={{backgroundColor: accent}}
          >
            <span>{ad.ctaLabel || 'View'}</span>
            {resolveAdDestination(ad).isExternal && <ExternalLink className="h-2.5 w-2.5" aria-hidden />}
          </AdActionLink>
          <button
            type="button"
            onClick={() => dismissSlotAd(channelSlug, 'banner', ad.campaignId)}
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
  const device = useMemo(() => detectClientDevice(), []);
  const channelState = useChannelAdState(channelSlug);
  const [standaloneReady, setStandaloneReady] = useState(false);

  // Give a sibling banner a brief moment to mount and settle before fetching inline
  // so both slots deduplicate cleanly on initial channel load.
  useEffect(() => {
    setStandaloneReady(false);
    const timer = window.setTimeout(() => setStandaloneReady(true), 250);
    return () => window.clearTimeout(timer);
  }, [channelSlug]);

  const readyToFetch =
    Boolean(channelSlug) &&
    !channelState.inlineCapped &&
    (channelState.bannerSettled ||
      (channelState.bannerMountedCount === 0 && standaloneReady));

  const {data, isFetched} = useQuery({
    queryKey: ['chatroom-ad', channelSlug, 'inline', device, channelState.inlineDismissSeq],
    queryFn: () => {
      const {excludeIds, excludeSponsorIds} = buildAdExclusions(channelSlug, 'banner');
      return api.serveChatroomAd({
        channel: channelSlug,
        placement: 'inline',
        device,
        excludeIds,
        excludeSponsorIds,
        strict: true,
      });
    },
    enabled: readyToFetch,
    staleTime: 1000 * 60 * 5,
    refetchInterval: channelState.inlineCapped ? false : 1000 * 60 * 5,
    retry: 0,
  });

  const ad =
    !channelState.inlineCapped &&
    data?.ad &&
    !channelState.dismissedIds.includes(data.ad.campaignId)
      ? data.ad
      : null;

  useEffect(() => {
    if (!channelSlug || !isFetched) return;
    setSlotAdResult(
      channelSlug,
      'inline',
      ad ? {campaignId: ad.campaignId, sponsorId: ad.sponsorId} : null,
    );
  }, [channelSlug, isFetched, ad?.campaignId, ad?.sponsorId]);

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

                <AdActionLink
                  ad={ad}
                  className="mt-0.5 block text-left font-display text-sm font-bold text-black hover:underline dark:text-white"
                >
                  {ad.headline}
                </AdActionLink>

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
            <AdActionLink
              ad={ad}
              className="block h-36 w-full overflow-hidden border-y border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <MediaImage
                src={safeImageUrl}
                alt={ad.headline}
                referrerPolicy="no-referrer"
                wrapperClassName="h-full w-full"
                placeholderContent={
                  <div className="relative flex h-full w-full items-center justify-center">
                    <Skeleton className="h-full w-full rounded-none" />
                    <Handshake className="pointer-events-none absolute h-5 w-5 text-neutral-400/70 dark:text-neutral-600/70" aria-hidden />
                    <span className="sr-only">Loading campaign image</span>
                  </div>
                }
                className="h-full w-full object-cover transition duration-200 hover:scale-[1.02]"
              />
            </AdActionLink>
          )}

          <div className="flex flex-wrap items-center gap-1.5 px-3.5 py-2.5">
            <AdActionLink
              ad={ad}
              className={buttonVariants({variant: 'primary', size: 'sm'})}
              style={{backgroundColor: accent, borderColor: accent}}
            >
              <span>{ad.ctaLabel || 'Learn more'}</span>
              {resolveAdDestination(ad).isExternal && <ExternalLink className="h-3.5 w-3.5" aria-hidden />}
            </AdActionLink>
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
              onClick={() => dismissSlotAd(channelSlug, 'inline', ad.campaignId)}
            >
              <span>Dismiss</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
