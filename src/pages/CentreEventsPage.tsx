import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  Building2,
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  Clock,
  Compass,
  Download,
  LogIn,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api, type CentreEvent} from '../lib/api.ts';
import {
  downloadEventIcs,
  formatEventTimeWindow,
  getEventCalendarParts,
  getEventScheduleState,
  todayIsoDate,
} from '../lib/events.ts';
import {EASE_OUT_EXPO, SPRING_SNAPPY} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {resolveSeoUrl, useDocumentSeo} from '../lib/seo.ts';

type EventFilterTab = 'upcoming' | 'going' | 'past' | 'all';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const CentreEventsPage: React.FC = () => {
  const navigate = useNavigate();
  const search = useSearch({from: '/events'});
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();
  const prefersReducedMotion = useReducedMotion();

  const initialEventId = search.event ?? null;
  const returnToSlug = search.returnTo || null;

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
  });

  const centreName = bootstrap?.branding?.centerName || 'Huduma Hub';

  const fallbackHref = returnToSlug
    ? `/channels/${returnToSlug}`
    : user
      ? '/channels/general'
      : '/centre';
  const fallbackLabel = returnToSlug
    ? returnToSlug === 'general'
      ? '#general'
      : returnToSlug
    : user
      ? 'Chat'
      : centreName;

  const backNav = useGoBack(fallbackHref, fallbackLabel, {
    isAuthenticated: Boolean(user),
    centreName,
  });

  const {data: eventsData, isLoading: loadingEvents} = useQuery({
    queryKey: ['events', user?.id ?? 'anon'],
    enabled: !isAuthLoading,
    queryFn: () => api.getEvents(),
    retry: 1,
  });

  const events = eventsData?.events || [];

  const [activeTab, setActiveTab] = useState<EventFilterTab>('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedEventId, setSelectedEventId] = useState<number | null>(initialEventId);
  const [mobileDetailOpen, setMobileDetailOpen] = useState<boolean>(Boolean(initialEventId));
  const [failedCovers, setFailedCovers] = useState<Record<number, boolean>>({});
  const [rsvpBusyId, setRsvpBusyId] = useState<number | null>(null);

  const appliedInitialEventRef = useRef<number | null>(null);
  const appliedInitialTabRef = useRef(false);

  const todayStr = todayIsoDate();

  const upcomingEvents = useMemo(
    () => events.filter((ev) => !ev.isCancelled && ev.eventDate >= todayStr),
    [events, todayStr],
  );
  const myGoingEvents = useMemo(
    () => (user ? events.filter((ev) => ev.isRsvped && !ev.isCancelled) : []),
    [events, user],
  );
  const pastOrCancelledEvents = useMemo(
    () => events.filter((ev) => ev.isCancelled || ev.eventDate < todayStr),
    [events, todayStr],
  );

  // If user signs out while on the personal "Going" tab, switch cleanly to Upcoming.
  useEffect(() => {
    if (!user && activeTab === 'going') {
      setActiveTab('upcoming');
    }
  }, [user, activeTab]);

  // Apply URL ?event= or initial default tab once without snapping back on subsequent refetches or user clicks.
  useEffect(() => {
    if (events.length === 0) return;

    if (initialEventId && appliedInitialEventRef.current !== initialEventId) {
      const target = events.find((ev) => ev.id === initialEventId);
      if (target) {
        appliedInitialEventRef.current = initialEventId;
        appliedInitialTabRef.current = true;
        setSelectedEventId(target.id);
        setActiveTab(
          target.isCancelled || target.eventDate < todayStr ? 'past' : 'upcoming',
        );
        setMobileDetailOpen(true);
        return;
      }
    }

    if (!appliedInitialTabRef.current) {
      appliedInitialTabRef.current = true;
      if (upcomingEvents.length > 0) {
        setSelectedEventId((cur) =>
          cur && upcomingEvents.some((e) => e.id === cur) ? cur : upcomingEvents[0].id,
        );
      } else {
        setActiveTab('all');
        setSelectedEventId((cur) =>
          cur && events.some((e) => e.id === cur) ? cur : events[0].id,
        );
      }
    }
  }, [initialEventId, events, upcomingEvents, todayStr]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      if (ev.category) set.add(ev.category);
    }
    return Array.from(set);
  }, [events]);

  const filteredEvents = useMemo(() => {
    const base =
      activeTab === 'upcoming'
        ? upcomingEvents
        : activeTab === 'going'
          ? myGoingEvents
          : activeTab === 'past'
            ? pastOrCancelledEvents
            : events;

    const q = searchQuery.trim().toLowerCase();
    return base.filter((ev) => {
      if (selectedCategory !== 'all' && ev.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.summary.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        ev.requirements.toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q)
      );
    });
  }, [
    activeTab,
    upcomingEvents,
    myGoingEvents,
    pastOrCancelledEvents,
    events,
    selectedCategory,
    searchQuery,
  ]);

  const activeEvent = useMemo(
    () =>
      filteredEvents.find((ev) => ev.id === selectedEventId) ||
      filteredEvents[0] ||
      null,
    [filteredEvents, selectedEventId],
  );

  const handleSelectEvent = useCallback(
    (ev: CentreEvent, openMobileDetail = false) => {
      appliedInitialEventRef.current = ev.id;
      setSelectedEventId(ev.id);
      if (openMobileDetail) {
        setMobileDetailOpen(true);
      }
      void navigate({
        to: '/events',
        search: (prev) => ({...prev, event: ev.id}),
        replace: true,
      });
    },
    [navigate],
  );

  const handleSelectTab = useCallback((nextTab: EventFilterTab) => {
    setActiveTab(nextTab);
    setMobileDetailOpen(false);
  }, []);

  useDocumentSeo(
    {
      title: activeEvent
        ? `${activeEvent.title} — ${centreName} Events | Huduma Hub`
        : `Centre Events & Service Clinics — ${centreName} | Huduma Hub`,
      description: activeEvent
        ? activeEvent.summary?.trim() ||
          `${activeEvent.category} on ${activeEvent.eventDate} at ${activeEvent.location || centreName}.`
        : `Upcoming mobile desks, outreach clinics, and citizen announcements at ${centreName}.`,
      path: activeEvent ? `/events?event=${activeEvent.id}` : '/events',
      image: activeEvent?.coverImageUrl || bootstrap?.branding?.heroImageUrl || '/og-image.png',
      imageAlt: activeEvent ? activeEvent.title : `${centreName} Events`,
      noindex: true,
      siteName: 'Huduma Hub',
      jsonLd: activeEvent
        ? {
            '@context': 'https://schema.org',
            '@type': 'Event',
            name: activeEvent.title,
            description: activeEvent.summary || activeEvent.category,
            startDate: activeEvent.eventDate,
            location: {
              '@type': 'Place',
              name: activeEvent.location || centreName,
            },
            url: resolveSeoUrl(`/events?event=${activeEvent.id}`, '/events'),
            image: resolveSeoUrl(activeEvent.coverImageUrl || '/og-image.png', '/og-image.png'),
          }
        : null,
    },
    '/events',
  );

  const canManageEvents = user ? hasAdminRight(user, 'canManageEvents') : false;
  const canParticipateInChat = user ? hasAdminRight(user, 'canParticipateInChat') : false;
  const isReadOnlyManager = user?.role === 'manager' && !canParticipateInChat;
  const canShareToChat = Boolean(user) && !isReadOnlyManager;

  const handleToggleRsvp = async (ev: CentreEvent) => {
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (!isOnline || rsvpBusyId === ev.id) return;
    setRsvpBusyId(ev.id);
    try {
      await api.toggleEventRsvp(ev.id);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['events']}),
        queryClient.invalidateQueries({queryKey: ['admin-events']}),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update your RSVP right now.');
    } finally {
      setRsvpBusyId(null);
    }
  };

  const handleShareToChat = (ev: CentreEvent) => {
    const targetSlug = returnToSlug || ev.linkedChannelSlug || 'general';
    void navigate({
      to: '/channels/$channelId',
      params: {channelId: targetSlug},
      search: {shareEvent: ev.id},
    });
  };

  const tabItems: Array<{id: EventFilterTab; label: string; count: number}> = user
    ? [
        {id: 'upcoming', label: 'Upcoming', count: upcomingEvents.length},
        {id: 'going', label: 'Going', count: myGoingEvents.length},
        {id: 'past', label: 'Past', count: pastOrCancelledEvents.length},
        {id: 'all', label: 'All', count: events.length},
      ]
    : [
        {id: 'upcoming', label: 'Upcoming', count: upcomingEvents.length},
        {id: 'past', label: 'Past', count: pastOrCancelledEvents.length},
        {id: 'all', label: 'All', count: events.length},
      ];

  const showMobileDetail = Boolean(mobileDetailOpen && activeEvent);
  const stickyDetailOffsetClass = user ? 'md:top-6' : 'md:top-20';

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      {!user && <SiteHeader branding={bootstrap?.branding} />}

      <header className="shrink-0 border-b border-neutral-200 bg-white/90 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/90">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={backNav.goBack}
                className="shrink-0 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{backNav.label}</span>
              </Button>
            </div>

            <nav
              aria-label="Events navigation"
              className="flex flex-wrap items-center gap-1.5 sm:gap-2"
            >
              <Link
                to="/centre"
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white ${FOCUS_RING}`}
              >
                <Building2 className="h-3.5 w-3.5" aria-hidden />
                <span>Centre overview</span>
              </Link>

              {user && (
                <Link
                  to="/departments"
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white ${FOCUS_RING}`}
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden />
                  <span>Service desks</span>
                </Link>
              )}

              {canManageEvents && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void navigate({
                      to: '/admin/events',
                      search: {create: '1'},
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Manage events</span>
                </Button>
              )}
            </nav>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <CalendarDays
                  className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400"
                  aria-hidden
                />
                <h1 className="font-display text-balance text-xl font-bold tracking-tight text-black dark:text-white sm:text-2xl">
                  {centreName} events
                </h1>
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                <span className="font-mono tabular-nums">{upcomingEvents.length}</span> upcoming
                <span aria-hidden="true"> · </span>
                {user ? (
                  <>
                    <span className="font-mono tabular-nums">{myGoingEvents.length}</span>{' '}
                    you’re attending
                  </>
                ) : (
                  <>
                    <span className="font-mono tabular-nums">{events.length}</span> total scheduled
                  </>
                )}
              </p>
            </div>

            {!isOnline && (
              <div className="inline-flex items-center gap-1.5 self-start rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>Offline — showing cached schedule</span>
              </div>
            )}
          </div>

          {/* Filter bar */}
          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Filter events"
              className="inline-flex w-full items-center gap-1 overflow-x-auto rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900 sm:w-auto"
            >
              {tabItems.map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectTab(t.id)}
                    className={`relative flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition sm:flex-none ${FOCUS_RING} ${
                      active
                        ? 'text-black dark:text-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="events-page-tab"
                        transition={prefersReducedMotion ? {duration: 0} : SPRING_SNAPPY}
                        className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-800"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <span>{t.label}</span>
                      <span className="font-mono text-[11px] opacity-65 tabular-nums">{t.count}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, venue, what to bring..."
                aria-label="Search centre events"
                className="h-9 w-full rounded-lg border border-neutral-200 bg-white pl-8 pr-7 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder-neutral-500 [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear event search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {categories.length > 1 && (
            <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(['all', ...categories] as const).map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedCategory(cat);
                      setMobileDetailOpen(false);
                    }}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${FOCUS_RING} ${
                      active
                        ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-black'
                        : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white'
                    }`}
                  >
                    {cat === 'all' ? 'All categories' : cat}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col bg-white/75 dark:bg-neutral-950/75">
        {loadingEvents || isAuthLoading ? (
          <div className="grid flex-1 grid-cols-1 divide-y divide-neutral-200 dark:divide-neutral-800 md:grid-cols-12 md:divide-x md:divide-y-0">
            <div className="space-y-3 p-4 md:col-span-5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800/60"
                />
              ))}
            </div>
            <div className="hidden space-y-4 p-6 md:col-span-7 md:block">
              <div className="aspect-[16/9] animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800/60" />
              <div className="h-6 w-2/3 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800/60" />
              <div className="h-4 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800/60" />
            </div>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <CalendarDays className="h-10 w-10 text-neutral-300 dark:text-neutral-700" aria-hidden />
            <h2 className="mt-3 font-display text-base font-bold text-black dark:text-white">
              {events.length === 0
                ? 'No centre events posted yet'
                : activeTab === 'going'
                  ? 'You haven’t RSVP’d to any events yet'
                  : 'No events match this view'}
            </h2>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              {events.length === 0
                ? canManageEvents
                  ? 'Create outreach drives, town halls, or Huduma clinics from Events management.'
                  : 'When the centre announces mobile clinics or public briefings, they will appear here.'
                : searchQuery || selectedCategory !== 'all'
                  ? 'Try clearing your search or category filter.'
                  : 'Switch tabs above to inspect upcoming or past events.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {(searchQuery || selectedCategory !== 'all') && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }}
                >
                  Reset filters
                </Button>
              )}
              {activeTab !== 'upcoming' && upcomingEvents.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => handleSelectTab('upcoming')}>
                  View upcoming ({upcomingEvents.length})
                </Button>
              )}
              {canManageEvents && (
                <Button
                  size="sm"
                  onClick={() =>
                    void navigate({
                      to: '/admin/events',
                      search: {create: '1'},
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create event</span>
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 divide-y divide-neutral-200 dark:divide-neutral-800 md:grid-cols-12 md:divide-x md:divide-y-0">
            {/* Left schedule rail (hidden on mobile when inspecting a specific event detail) */}
            <div
              className={`divide-y divide-neutral-200/80 dark:divide-neutral-800/80 md:col-span-5 ${
                showMobileDetail ? 'hidden md:block' : 'block'
              }`}
            >
              {filteredEvents.map((ev) => {
                const selected = activeEvent?.id === ev.id;
                const accent = ev.accentColor || '#DC2626';
                const parts = getEventCalendarParts(ev.eventDate);
                const schedule = getEventScheduleState(ev);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => handleSelectEvent(ev, true)}
                    className={`relative flex w-full items-center gap-3.5 px-4 py-4 text-left transition sm:px-5 ${FOCUS_RING} ${
                      selected
                        ? 'bg-neutral-100/90 dark:bg-neutral-900'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                    } ${ev.isCancelled || schedule === 'past' ? 'opacity-75' : ''}`}
                  >
                    {selected && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-2 left-0 top-2 hidden w-0.5 rounded-r md:block"
                        style={{backgroundColor: accent}}
                      />
                    )}

                    <div
                      className={`flex w-11 shrink-0 flex-col items-center rounded-lg border py-1.5 text-center transition ${
                        selected
                          ? 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-950'
                          : 'border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950'
                      }`}
                    >
                      <span
                        className="font-mono text-[9px] font-bold tracking-wider"
                        style={{color: accent}}
                      >
                        {parts.monthShort}
                      </span>
                      <span className="font-display text-base font-bold leading-tight text-black tabular-nums dark:text-white">
                        {parts.dayNum}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-400">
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
                              ? 'Today'
                              : schedule === 'past'
                                ? 'Completed'
                                : parts.weekday || 'Upcoming'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate tabular-nums">{formatEventTimeWindow(ev)}</span>
                      </div>

                      <div
                        className={`mt-0.5 truncate font-display text-sm font-bold text-black dark:text-white ${
                          ev.isCancelled ? 'line-through' : ''
                        }`}
                      >
                        {ev.title}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                        <span className="truncate">{ev.location || centreName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-medium tabular-nums">
                          {ev.rsvpCount} going
                        </span>
                        {ev.isRsvped && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Going
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-neutral-400 md:hidden"
                      aria-hidden
                    />
                  </button>
                );
              })}
            </div>

            {/* Right spotlight detail stage (sticky on desktop, full-screen detail on mobile when opened) */}
            <div
              className={`bg-neutral-50/40 p-4 dark:bg-neutral-950/40 sm:p-8 md:col-span-7 md:block md:self-start md:sticky ${stickyDetailOffsetClass} ${
                showMobileDetail ? 'block' : 'hidden'
              }`}
            >
              {activeEvent && (
                <>
                  <div className="mb-4 flex items-center justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800 md:hidden">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setMobileDetailOpen(false)}
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>All events ({filteredEvents.length})</span>
                    </Button>
                    <span className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                      {getEventCalendarParts(activeEvent.eventDate).monthShort}{' '}
                      {getEventCalendarParts(activeEvent.eventDate).dayNum}
                    </span>
                  </div>

                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeEvent.id}
                      initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                      animate={{opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, y: -4}}
                      transition={{duration: 0.16, ease: EASE_OUT_EXPO}}
                      className="space-y-5"
                    >
                      {(() => {
                        const ev = activeEvent;
                        const accent = ev.accentColor || '#DC2626';
                        const parts = getEventCalendarParts(ev.eventDate);
                        const schedule = getEventScheduleState(ev);
                        const coverBroken = Boolean(failedCovers[ev.id]);
                        const hasCapacity = Boolean(ev.capacity && ev.capacity > 0);
                        const capacityPct = hasCapacity
                          ? Math.min(100, Math.round((ev.rsvpCount / (ev.capacity || 1)) * 100))
                          : 0;
                        const isFull = Boolean(
                          hasCapacity && ev.rsvpCount >= (ev.capacity || 0) && !ev.isRsvped,
                        );
                        const rsvpDisabled = Boolean(
                          user &&
                            (!isOnline ||
                              ev.isCancelled ||
                              schedule === 'past' ||
                              isFull ||
                              rsvpBusyId === ev.id),
                        );

                        return (
                          <>
                            {ev.coverImageUrl && !coverBroken ? (
                              <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900">
                                <MediaImage
                                  src={ev.coverImageUrl}
                                  alt={ev.title}
                                  referrerPolicy="no-referrer"
                                  wrapperClassName="h-full w-full"
                                  placeholderContent={
                                    <div className="flex flex-col items-center gap-1.5 text-neutral-400 dark:text-neutral-500">
                                      <CalendarDays className="h-6 w-6" />
                                      <span className="text-xs font-medium">Loading event cover…</span>
                                    </div>
                                  }
                                  onError={() =>
                                    setFailedCovers((prev) => ({...prev, [ev.id]: true}))
                                  }
                                  className="h-full w-full object-cover"
                                />
                                <div className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                                <div className="pointer-events-none absolute bottom-3 left-4 right-4 z-[3] flex items-end justify-between gap-3 text-white">
                                  <div className="text-xs font-medium text-neutral-200">
                                    {parts.fullDate}
                                  </div>
                                  <div className="font-mono text-xs font-semibold tabular-nums text-white">
                                    {formatEventTimeWindow(ev)}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div
                                className="relative overflow-hidden rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900"
                                style={{
                                  backgroundImage: `radial-gradient(circle at 100% 0%, ${accent}18, transparent 60%)`,
                                }}
                              >
                                <div
                                  aria-hidden="true"
                                  className="absolute inset-x-0 top-0 h-1"
                                  style={{backgroundColor: accent}}
                                />
                                <div className="flex items-center gap-4">
                                  <div className="flex w-14 shrink-0 flex-col items-center rounded-lg border border-neutral-200 bg-neutral-50 py-2 text-center dark:border-neutral-800 dark:bg-neutral-950">
                                    <span
                                      className="font-mono text-[10px] font-bold tracking-wider"
                                      style={{color: accent}}
                                    >
                                      {parts.monthShort}
                                    </span>
                                    <span className="font-display text-2xl font-bold leading-tight text-black tabular-nums dark:text-white">
                                      {parts.dayNum}
                                    </span>
                                  </div>
                                  <div>
                                    <div className="font-display text-sm font-bold text-black dark:text-white">
                                      {parts.fullDate}
                                    </div>
                                    <div className="mt-0.5 text-xs text-neutral-600 tabular-nums dark:text-neutral-400">
                                      {formatEventTimeWindow(ev)}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            <div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-600 dark:text-neutral-400">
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
                                <span className="capitalize">{ev.category.replace(/-/g, ' ')}</span>
                              </div>

                              <h2
                                className={`mt-1.5 font-display text-balance text-xl font-bold tracking-tight text-black dark:text-white sm:text-2xl ${
                                  ev.isCancelled ? 'line-through opacity-75' : ''
                                }`}
                              >
                                {ev.title}
                              </h2>

                              {ev.summary && (
                                <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                                  {ev.summary}
                                </p>
                              )}
                            </div>

                            <dl className="divide-y divide-neutral-200 border-y border-neutral-200 text-xs dark:divide-neutral-800 dark:border-neutral-800">
                              <div className="flex items-start gap-3 py-3">
                                <MapPin
                                  className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                                  aria-hidden
                                />
                                <div>
                                  <dt className="font-semibold text-black dark:text-white">Venue</dt>
                                  <dd className="mt-0.5 text-neutral-600 dark:text-neutral-300">
                                    {ev.location || centreName}
                                  </dd>
                                </div>
                              </div>

                              <div className="flex items-start gap-3 py-3">
                                <Clock
                                  className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                                  aria-hidden
                                />
                                <div>
                                  <dt className="font-semibold text-black dark:text-white">Schedule</dt>
                                  <dd className="mt-0.5 text-neutral-600 tabular-nums dark:text-neutral-300">
                                    {parts.fullDate} · {formatEventTimeWindow(ev)}
                                  </dd>
                                </div>
                              </div>

                              {ev.requirements && (
                                <div className="flex items-start gap-3 py-3">
                                  <ClipboardList
                                    className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                                    aria-hidden
                                  />
                                  <div>
                                    <dt className="font-semibold text-black dark:text-white">
                                      What to bring
                                    </dt>
                                    <dd className="mt-0.5 text-neutral-600 dark:text-neutral-300">
                                      {ev.requirements}
                                    </dd>
                                  </div>
                                </div>
                              )}

                              <div className="flex items-start gap-3 py-3">
                                <Users
                                  className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400"
                                  aria-hidden
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <dt className="font-semibold text-black dark:text-white">
                                      Attendance
                                    </dt>
                                    <dd className="font-mono font-semibold text-black tabular-nums dark:text-white">
                                      {ev.rsvpCount}
                                      {hasCapacity ? ` / ${ev.capacity} seats` : ' going'}
                                    </dd>
                                  </div>
                                  {hasCapacity && (
                                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                                      <div
                                        className="h-full rounded-full transition-[width] duration-200"
                                        style={{width: `${capacityPct}%`, backgroundColor: accent}}
                                      />
                                    </div>
                                  )}
                                </div>
                              </div>
                            </dl>

                            <div className="flex flex-wrap items-center gap-2.5 pt-1">
                              {!user ? (
                                !ev.isCancelled && schedule !== 'past' && !isFull && (
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    onClick={() => void navigate({to: '/login'})}
                                  >
                                    <LogIn className="h-3.5 w-3.5" />
                                    <span>Sign in to RSVP</span>
                                  </Button>
                                )
                              ) : (
                                <Button
                                  size="sm"
                                  variant={ev.isRsvped ? 'outline' : 'primary'}
                                  disabled={rsvpDisabled}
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
                                      <span>{rsvpBusyId === ev.id ? 'Updating…' : 'RSVP Going'}</span>
                                    </>
                                  )}
                                </Button>
                              )}

                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => downloadEventIcs(ev, centreName)}
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Add to calendar (.ics)</span>
                              </Button>

                              {ev.linkedChannelSlug && ev.linkedChannelName && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    user
                                      ? void navigate({
                                          to: '/channels/$channelId',
                                          params: {channelId: ev.linkedChannelSlug!},
                                        })
                                      : void navigate({
                                          to: '/departments/$slug',
                                          params: {slug: ev.linkedChannelSlug!},
                                        })
                                  }
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  <span>
                                    {user
                                      ? `Open ${ev.linkedChannelName}`
                                      : `View ${ev.linkedChannelName} desk`}
                                  </span>
                                </Button>
                              )}

                              {canShareToChat && !ev.isCancelled && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleShareToChat(ev)}
                                >
                                  <Share2 className="h-3.5 w-3.5" />
                                  <span>Share in chat</span>
                                </Button>
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </motion.div>
                  </AnimatePresence>
                </>
              )}
            </div>
          </div>
        )}
      </main>

      {!user && <SiteFooter branding={bootstrap?.branding} />}
    </div>
  );
};
