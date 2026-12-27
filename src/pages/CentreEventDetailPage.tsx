import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Download,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Share2,
  Users,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {AdminContextMenu, type AdminMenuEntry} from '../components/AdminUiPrimitives.tsx';
import {EventGallerySection} from '../components/events/EventGallerySection.tsx';
import {SponsorMiniAvatar} from '../components/events/EventSponsorsPicker.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {SaveItemButton} from '../components/SavedItemsStrip.tsx';
import {Button} from '../components/ui/button.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, type CentreEvent} from '../lib/api.ts';
import {
  downloadEventIcs,
  formatEventTimeWindow,
  getEventCalendarParts,
  getEventScheduleState,
} from '../lib/events.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {
  buildEventDetailSeoMeta,
  hasMatchingServerEventSeo,
  useDocumentSeo,
} from '../lib/seo.ts';

export const CentreEventDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const {eventId} = useParams({from: '/events/$eventId'});
  const search = useSearch({from: '/events/$eventId'});
  const queryClient = useQueryClient();
  const {user, isOnline} = useHuduma();
  const toast = useToast();

  const numericEventId = Number(eventId);
  const returnToSlug = search.returnTo || null;

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
  });

  const centreName = bootstrap?.branding?.centerName || 'Huduma Hub';

  const backNav = useGoBack(
    returnToSlug ? `/channels/${returnToSlug}` : '/events',
    returnToSlug ? (returnToSlug === 'general' ? '#general' : returnToSlug) : 'Centre Events',
    {
      isAuthenticated: Boolean(user),
      centreName,
    },
  );

  const {data: eventsData, isLoading: loadingEvents} = useQuery({
    queryKey: ['events', user?.id ?? 'anon'],
    enabled: Boolean(isOnline),
    queryFn: () => api.getEvents(),
  });

  const events = eventsData?.events || [];
  const ev = useMemo(
    () =>
      Number.isFinite(numericEventId) && numericEventId > 0
        ? events.find((item) => item.id === numericEventId) || null
        : null,
    [events, numericEventId],
  );

  const [coverBroken, setCoverBroken] = useState(false);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [menuPos, setMenuPos] = useState<{x: number; y: number} | null>(null);

  useEffect(() => {
    setCoverBroken(false);
  }, [numericEventId]);

  const seoStartDate = useMemo(() => {
    if (!ev) return '';
    const time = (ev.startTime || '').trim();
    if (!ev.isAllDay && /^\d{2}:\d{2}(:\d{2})?$/.test(time)) {
      return `${ev.eventDate}T${time.length === 5 ? `${time}:00` : time}+03:00`;
    }
    return ev.eventDate;
  }, [ev]);

  const preserveSsrEventSeo = Boolean(
    loadingEvents && !ev && hasMatchingServerEventSeo(eventId),
  );

  const eventSeoMeta = useMemo(
    () =>
      preserveSsrEventSeo
        ? null
        : buildEventDetailSeoMeta({
            ev,
            eventId,
            centreName,
            branding: bootstrap?.branding,
            isLoading: loadingEvents,
          }),
    [preserveSsrEventSeo, ev, eventId, centreName, bootstrap?.branding, loadingEvents],
  );

  useDocumentSeo(eventSeoMeta, `/events/${eventId}`);

  const canManageEvents = Boolean(user && hasAdminRight(user, 'canManageEvents'));
  const canParticipateInChat = Boolean(user && hasAdminRight(user, 'canParticipateInChat'));
  const isReadOnlyManager = Boolean(user && user.role === 'manager' && !canParticipateInChat);
  const canShareToChat = Boolean(user && !isReadOnlyManager);

  const handleToggleRsvp = async (target: CentreEvent) => {
    if (!user) {
      toast.info('Sign in to RSVP to this event.');
      void navigate({to: '/login'});
      return;
    }
    if (!isOnline || rsvpBusy) return;
    setRsvpBusy(true);
    try {
      const res = await api.toggleEventRsvp(target.id);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['events']}),
        queryClient.invalidateQueries({queryKey: ['admin-events']}),
      ]);
      if (res.isRsvped) {
        toast.success('RSVP confirmed. You’ll receive a push reminder 3 hours before it starts.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update your RSVP right now.');
    } finally {
      setRsvpBusy(false);
    }
  };

  const handleShareToChat = (target: CentreEvent) => {
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    const targetSlug = returnToSlug || target.linkedChannelSlug || 'general';
    void navigate({
      to: '/channels/$channelId',
      params: {channelId: targetSlug},
      search: {shareEvent: target.id},
    });
  };

  const accentColor = ev?.accentColor || '#DC2626';
  const schedule = ev ? getEventScheduleState(ev) : null;
  const hasCapacity = Boolean(ev?.capacity && ev.capacity > 0);
  const capacityPct = ev && hasCapacity
    ? Math.min(100, Math.round((ev.rsvpCount / (ev.capacity || 1)) * 100))
    : 0;
  const isFull = Boolean(
    ev && hasCapacity && ev.rsvpCount >= (ev.capacity || 0) && !ev.isRsvped,
  );
  const rsvpDisabled =
    !ev || !isOnline || ev.isCancelled || schedule === 'past' || isFull || rsvpBusy;

  const menuEntries = useMemo<AdminMenuEntry[]>(() => {
    if (!ev) return [];
    const entries: AdminMenuEntry[] = [];
    if (backNav.targetHref !== '/events') {
      entries.push({
        id: 'all-events',
        label: 'All events',
        icon: <CalendarDays />,
        onSelect: () =>
          void navigate({
            to: '/events',
            search: returnToSlug ? {returnTo: returnToSlug} : {},
          }),
      });
    }
    if (canManageEvents) {
      entries.push(
        {
          id: 'edit-event',
          label: 'Edit event',
          icon: <Pencil />,
          onSelect: () =>
            void navigate({
              to: '/admin/events',
              search: {edit: ev.id},
            }),
        },
        {
          id: 'manage-rsvps',
          label: 'Manage RSVPs',
          icon: <Users />,
          onSelect: () =>
            void navigate({
              to: '/admin/events/$eventId/rsvps',
              params: {eventId: String(ev.id)},
            }),
        },
      );
    }
    if (user && ev.linkedChannelSlug && ev.linkedChannelName) {
      entries.push({
        id: 'open-room',
        label: `Open ${ev.linkedChannelName}`,
        icon: <MessageSquare />,
        onSelect: () =>
          void navigate({
            to: '/channels/$channelId',
            params: {channelId: ev.linkedChannelSlug!},
          }),
      });
    }
    if (canShareToChat && !ev.isCancelled) {
      entries.push({
        id: 'share-chat',
        label: 'Share in chat',
        icon: <Share2 />,
        onSelect: () => handleShareToChat(ev),
      });
    }
    entries.push(
      {id: 'sep-ics', separator: true},
      {
        id: 'download-ics',
        label: 'Add to calendar (.ics)',
        icon: <Download />,
        onSelect: () => downloadEventIcs(ev, centreName),
      },
    );
    return entries;
  }, [ev, user, backNav.targetHref, canManageEvents, canShareToChat, centreName, navigate, returnToSlug]);

  const openActionMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (menuPos) {
      setMenuPos(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuPos({x: rect.right - 180, y: rect.bottom + 4});
  };

  const bgGradient = useMemo(() => {
    const clean = accentColor.replace('#', '').trim();
    let r = 220;
    let g = 38;
    let b = 38;
    if (clean.length === 6) {
      r = parseInt(clean.slice(0, 2), 16) || 220;
      g = parseInt(clean.slice(2, 4), 16) || 38;
      b = parseInt(clean.slice(4, 6), 16) || 38;
    } else if (clean.length === 3) {
      r = parseInt(clean[0] + clean[0], 16) || 220;
      g = parseInt(clean[1] + clean[1], 16) || 38;
      b = parseInt(clean[2] + clean[2], 16) || 38;
    }
    return `radial-gradient(ellipse 75% 55% at 100% 0%, rgba(${r}, ${g}, ${b}, 0.22) 0%, rgba(${r}, ${g}, ${b}, 0.06) 45%, transparent 75%)`;
  }, [accentColor]);

  return (
    <div
      className="relative flex min-h-screen flex-col text-black dark:text-neutral-100"
      style={{
        backgroundImage: bgGradient,
      }}
    >
      <div className="mx-auto w-full max-w-4xl px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={backNav.goBack}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>

          <div className="flex items-center gap-2">
            {ev && (
              <Button
                size="sm"
                variant={ev.isRsvped ? 'outline' : 'primary'}
                disabled={rsvpDisabled}
                style={
                  !ev.isRsvped && !rsvpDisabled
                    ? {backgroundColor: accentColor, borderColor: accentColor}
                    : undefined
                }
                onClick={() => void handleToggleRsvp(ev)}
              >
                {ev.isRsvped ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Going</span>
                  </>
                ) : isFull ? (
                  <span>Event full</span>
                ) : (
                  <>
                    <CalendarCheck2 className="h-3.5 w-3.5" />
                    <span>RSVP Going</span>
                  </>
                )}
              </Button>
            )}

            {ev && menuEntries.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  data-event-action-trigger
                  onClick={openActionMenu}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(menuPos)}
                  aria-label="Event actions"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-800 shadow-2xs transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[40px] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black"
                >
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="hidden sm:inline">Actions</span>
                  <ChevronDown
                    aria-hidden
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${menuPos ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {loadingEvents ? (
          <div className="space-y-5">
            <div className="aspect-[16/9] animate-pulse rounded-xl bg-neutral-100 sm:aspect-[2.2/1] dark:bg-neutral-800/60" />
            <div className="h-7 w-2/3 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800/60" />
            <div className="h-4 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800/60" />
            <div className="h-24 w-full animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800/60" />
          </div>
        ) : !ev ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white p-10 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <CalendarDays className="h-10 w-10 text-neutral-300 dark:text-neutral-700" aria-hidden />
            <h1 className="mt-3 font-display text-lg font-bold text-black dark:text-white">
              Event not found
            </h1>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              This centre event may have been removed, unpublished, or the link is out of date.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                size="sm"
                onClick={() =>
                  void navigate({
                    to: '/events',
                    search: returnToSlug ? {returnTo: returnToSlug} : {},
                  })
                }
              >
                View all events
              </Button>
            </div>
          </div>
        ) : (
          (() => {
            const accent = ev.accentColor || '#DC2626';
            const parts = getEventCalendarParts(ev.eventDate);

            return (
              <article className="space-y-6 sm:space-y-8">
                {ev.coverImageUrl && !coverBroken && (
                  <div className="aspect-[16/9] w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 sm:aspect-[2.2/1] dark:border-neutral-800 dark:bg-neutral-900">
                    <MediaImage
                      src={ev.coverImageUrl}
                      alt={ev.title}
                      referrerPolicy="no-referrer"
                      wrapperClassName="h-full w-full"
                      placeholderContent={
                        <div className="relative flex h-full w-full items-center justify-center">
                          <Skeleton className="h-full w-full rounded-none" />
                          <CalendarDays className="pointer-events-none absolute h-7 w-7 text-neutral-400/70 dark:text-neutral-600/70" aria-hidden />
                          <span className="sr-only">Loading event cover</span>
                        </div>
                      }
                      onError={() => setCoverBroken(true)}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                <div className="flex items-start gap-4 sm:gap-5">
                  <div className="flex w-14 shrink-0 flex-col items-center rounded-lg border border-neutral-200 bg-neutral-50 py-2 text-center dark:border-neutral-800 dark:bg-neutral-900">
                    <span
                      className="font-mono text-[10px] font-bold tracking-wide"
                      style={{color: accent}}
                    >
                      {parts.monthShort}
                    </span>
                    <span className="font-display text-2xl font-bold leading-tight text-black tabular-nums dark:text-white">
                      {parts.dayNum}
                    </span>
                    {parts.weekday && (
                      <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                        {parts.weekday}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            schedule === 'cancelled'
                              ? '#DC2626'
                              : schedule === 'today'
                                ? accent
                                : undefined,
                        }}
                      >
                        {schedule === 'cancelled'
                          ? 'Cancelled'
                          : schedule === 'today'
                            ? 'Happening today'
                            : schedule === 'past'
                              ? 'Completed'
                              : 'Upcoming'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ev.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatEventTimeWindow(ev)}</span>
                    </div>

                    <h1
                      className={`mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl ${
                        ev.isCancelled ? 'line-through opacity-75' : ''
                      }`}
                      style={{textWrap: 'balance'}}
                    >
                      {ev.title}
                    </h1>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    size="sm"
                    variant={ev.isRsvped ? 'outline' : 'primary'}
                    disabled={rsvpDisabled}
                    style={
                      !ev.isRsvped && !rsvpDisabled
                        ? {backgroundColor: accent, borderColor: accent}
                        : undefined
                    }
                    onClick={() => void handleToggleRsvp(ev)}
                  >
                    {ev.isRsvped ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Going</span>
                      </>
                    ) : isFull ? (
                      <span>Event full</span>
                    ) : (
                      <>
                        <CalendarCheck2 className="h-3.5 w-3.5" />
                        <span>RSVP Going</span>
                      </>
                    )}
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => downloadEventIcs(ev, centreName)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Add to calendar (.ics)</span>
                  </Button>

                  <SaveItemButton
                    kind="event"
                    id={ev.id}
                    title={ev.title}
                    subtitle={`${parts.monthShort} ${parts.dayNum} · ${ev.category}`}
                    href={`/events/${ev.id}`}
                    accentColor={accent}
                  />

                  {ev.linkedChannelSlug && ev.linkedChannelName && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!user) {
                          toast.info('Sign in to open this channel.');
                          void navigate({to: '/login'});
                          return;
                        }
                        void navigate({
                          to: '/channels/$channelId',
                          params: {channelId: ev.linkedChannelSlug!},
                        });
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Open #{ev.linkedChannelName}</span>
                    </Button>
                  )}

                  {canShareToChat && !ev.isCancelled && (
                    <Button size="sm" variant="ghost" onClick={() => handleShareToChat(ev)}>
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Share in chat</span>
                    </Button>
                  )}
                </div>

                {ev.summary && (
                  <div>
                    <h2 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                      About this event
                    </h2>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
                      {ev.summary}
                    </p>
                  </div>
                )}

                <dl className="divide-y divide-neutral-200 border-y border-neutral-200 text-xs dark:divide-neutral-800 dark:border-neutral-800">
                  <div className="flex items-start gap-3 py-3.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                    <div className="min-w-0">
                      <dt className="font-semibold text-black dark:text-white">Venue</dt>
                      <dd className="mt-0.5 text-neutral-600 dark:text-neutral-300">
                        {ev.location || centreName}
                      </dd>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 py-3.5">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                    <div className="min-w-0">
                      <dt className="font-semibold text-black dark:text-white">Schedule</dt>
                      <dd className="mt-0.5 text-neutral-600 tabular-nums dark:text-neutral-300">
                        <time dateTime={seoStartDate}>
                          {parts.fullDate} · {formatEventTimeWindow(ev)}
                        </time>
                      </dd>
                    </div>
                  </div>

                  {ev.requirements && (
                    <div className="flex items-start gap-3 py-3.5">
                      <ClipboardList
                        className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <dt className="font-semibold text-black dark:text-white">
                          What citizens should bring
                        </dt>
                        <dd className="mt-1.5">
                          <ul className="space-y-1.5 text-xs text-neutral-700 dark:text-neutral-300">
                            {ev.requirements
                              .split(',')
                              .map((item) => item.trim())
                              .filter(Boolean)
                              .map((item, idx) => (
                                <li key={idx} className="flex items-start gap-2">
                                  <Check
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    style={{color: accent}}
                                    aria-hidden
                                  />
                                  <span>{item}</span>
                                </li>
                              ))}
                          </ul>
                        </dd>
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-3 py-3.5">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <dt className="font-semibold text-black dark:text-white">Attendance</dt>
                        <dd className="font-mono font-semibold text-black tabular-nums dark:text-white">
                          {ev.rsvpCount}
                          {hasCapacity ? ` / ${ev.capacity} seats` : ' going'}
                        </dd>
                      </div>
                      {hasCapacity && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                          <div
                            className="h-full rounded-full transition-[width] duration-200"
                            style={{width: `${capacityPct}%`, backgroundColor: accent}}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </dl>

                {ev.sponsors && ev.sponsors.length > 0 && (
                  <section aria-labelledby="event-partners-heading" className="space-y-3">
                    <h2
                      id="event-partners-heading"
                      className="text-xs font-semibold text-neutral-500 dark:text-neutral-400"
                    >
                      Event partners &amp; sponsors
                    </h2>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {ev.sponsors.map((sp) => (
                        <Link
                          key={sp.id}
                          to="/partners/$slug"
                          params={{slug: sp.slug}}
                          className="group flex min-w-0 items-center gap-3 rounded-xl border border-neutral-200 bg-white px-3.5 py-3 transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/70 dark:hover:border-neutral-600"
                        >
                          <SponsorMiniAvatar
                            name={sp.name}
                            logoUrl={sp.logoUrl}
                            accentColor={sp.accentColor}
                            sizeClassName="h-10 w-10"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-black transition group-hover:text-emerald-700 dark:text-white dark:group-hover:text-emerald-400">
                              {sp.name}
                            </div>
                            <div className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                              {sp.tier === 'platinum'
                                ? 'Platinum partner'
                                : sp.tier === 'gold'
                                  ? 'Gold partner'
                                  : sp.tier === 'silver'
                                    ? 'Silver partner'
                                    : sp.category}
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </section>
                )}

                {ev.galleryImages && ev.galleryImages.length > 0 && (
                  <EventGallerySection
                    images={ev.galleryImages}
                    eventTitle={ev.title}
                    accentColor={accent}
                  />
                )}

                {ev.linkedChannelSlug && ev.linkedChannelName && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3.5 dark:border-neutral-800 dark:bg-neutral-900/60">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        <MessageSquare className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-black dark:text-white">
                          Event discussion: #{ev.linkedChannelName}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Ask questions or receive real-time updates about this event.
                        </div>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!user) {
                          toast.info('Sign in to join the event discussion.');
                          void navigate({to: '/login'});
                          return;
                        }
                        void navigate({
                          to: '/channels/$channelId',
                          params: {channelId: ev.linkedChannelSlug!},
                        });
                      }}
                    >
                      <span>Join conversation</span>
                    </Button>
                  </div>
                )}
              </article>
            );
          })()
        )}
      </main>

      {menuPos && (
        <AdminContextMenu
          x={menuPos.x}
          y={menuPos.y}
          ariaLabel="Event actions menu"
          items={menuEntries}
          triggerSelector="[data-event-action-trigger]"
          onClose={() => setMenuPos(null)}
        />
      )}
    </div>
  );
};
