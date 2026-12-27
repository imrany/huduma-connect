import {useQuery} from '@tanstack/react-query';
import {Link, Navigate, useNavigate, useSearch} from '@tanstack/react-router';
import {ArrowLeft, CalendarDays, ChevronRight, Images, Plus, Search, X} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {SponsorMiniAvatar} from '../components/events/EventSponsorsPicker.tsx';
import {Button} from '../components/ui/button.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {
  formatEventTimeWindow,
  getEventCalendarParts,
  getEventScheduleState,
  todayIsoDate,
} from '../lib/events.ts';
import {SPRING_SNAPPY} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {useDocumentSeo} from '../lib/seo.ts';

type EventFilterTab = 'upcoming' | 'going' | 'past' | 'all';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const CentreEventsPage: React.FC = () => {
  const navigate = useNavigate();
  const search = useSearch({from: '/events'});
  const {user, isAuthLoading, isOnline} = useHuduma();
  const prefersReducedMotion = useReducedMotion();

  const initialEventId = search.event ?? null;
  const returnToSlug = search.returnTo || null;

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
  });

  const centreName = bootstrap?.branding?.centerName || 'Huduma Hub';

  const backNav = useGoBack(
    returnToSlug ? `/channels/${returnToSlug}` : '/channels/general',
    returnToSlug ? (returnToSlug === 'general' ? '#general' : returnToSlug) : 'Chat',
    {
      isAuthenticated: Boolean(user),
      centreName,
    },
  );

  useEffect(() => {
    if (!isAuthLoading && !user) {
      void navigate({to: '/login'});
    }
  }, [isAuthLoading, user, navigate]);

  const {
    data: eventsData,
    isLoading: loadingEvents,
    isError: eventsError,
    refetch: refetchEvents,
  } = useQuery({
    queryKey: ['events', user?.id ?? 'anon'],
    enabled: Boolean(user && isOnline && !initialEventId),
    queryFn: () => api.getEvents(),
  });

  const events = eventsData?.events || [];

  const [activeTab, setActiveTab] = useState<EventFilterTab>('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const todayStr = todayIsoDate();

  const upcomingEvents = useMemo(
    () => events.filter((ev) => !ev.isCancelled && ev.eventDate >= todayStr),
    [events, todayStr],
  );
  const myGoingEvents = useMemo(
    () => events.filter((ev) => ev.isRsvped && !ev.isCancelled),
    [events],
  );
  const pastOrCancelledEvents = useMemo(
    () => events.filter((ev) => ev.isCancelled || ev.eventDate < todayStr),
    [events, todayStr],
  );

  useEffect(() => {
    if (upcomingEvents.length === 0 && events.length > 0 && activeTab === 'upcoming') {
      setActiveTab('all');
    }
  }, [upcomingEvents.length, events.length, activeTab]);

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

  useDocumentSeo(
    {
      title: `Centre Events & Service Clinics — ${centreName} | Huduma Hub`,
      description: `Upcoming mobile desks, outreach clinics, and citizen announcements at ${centreName}.`,
      path: '/events',
      image: bootstrap?.branding?.heroImageUrl || '/og-image.png',
      imageAlt: `${centreName} Events`,
      noindex: true,
      siteName: 'Huduma Hub',
    },
    '/events',
  );

  if (initialEventId) {
    return (
      <Navigate
        to="/events/$eventId"
        params={{eventId: String(initialEventId)}}
        search={returnToSlug ? {returnTo: returnToSlug} : {}}
        replace
      />
    );
  }

  if (isAuthLoading || !user) return null;

  const canManageEvents = hasAdminRight(user, 'canManageEvents');

  const tabItems: Array<{id: EventFilterTab; label: string; count: number}> = [
    {id: 'upcoming', label: 'Upcoming', count: upcomingEvents.length},
    {id: 'going', label: 'Going', count: myGoingEvents.length},
    {id: 'past', label: 'Past', count: pastOrCancelledEvents.length},
    {id: 'all', label: 'All', count: events.length},
  ];

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      <header className="shrink-0 border-b border-neutral-200 bg-white/85 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-950/85">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="ghost" size="sm" onClick={backNav.goBack}>
              <ArrowLeft className="h-4 w-4" />
              <span>{backNav.label}</span>
            </Button>

            {canManageEvents && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void navigate({
                    to: '/admin/events',
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Manage events</span>
              </Button>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <CalendarDays
                  className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400"
                  aria-hidden
                />
                <h1
                  className="font-display text-xl font-bold tracking-tight text-black dark:text-white sm:text-2xl"
                  style={{textWrap: 'balance'}}
                >
                  {centreName} events
                </h1>
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                <span className="font-mono tabular-nums">{upcomingEvents.length}</span> upcoming
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">{myGoingEvents.length}</span> you’re attending
              </p>
            </div>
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
                    onClick={() => setActiveTab(t.id)}
                    className={`relative flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition [@media(pointer:coarse)]:min-h-[36px] sm:flex-none ${FOCUS_RING} ${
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
                    onClick={() => setSelectedCategory(cat)}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition [@media(pointer:coarse)]:min-h-[36px] ${FOCUS_RING} ${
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

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col">
        {loadingEvents ? (
          <div className="space-y-3 px-4 py-6 sm:px-6" role="status" aria-busy="true" aria-label="Loading events">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        ) : eventsError ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <CalendarDays className="h-10 w-10 text-neutral-300 dark:text-neutral-700" aria-hidden />
            <h2 className="mt-3 font-display text-base font-bold text-black dark:text-white">
              Unable to load centre events
            </h2>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              Please check your connection and try again.
            </p>
            <Button size="sm" variant="outline" className="mt-4" onClick={() => void refetchEvents()}>
              Try again
            </Button>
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
                <Button size="sm" variant="outline" onClick={() => setActiveTab('upcoming')}>
                  View upcoming ({upcomingEvents.length})
                </Button>
              )}
              {canManageEvents && (
                <Button
                  size="sm"
                  onClick={() =>
                    void navigate({
                      to: '/admin/events/new',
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
          <div className="divide-y divide-neutral-200/80 border-b border-neutral-200/80 dark:divide-neutral-800 dark:border-neutral-800">
            {filteredEvents.map((ev) => {
              const accent = ev.accentColor || '#DC2626';
              const parts = getEventCalendarParts(ev.eventDate);
              const schedule = getEventScheduleState(ev);
              const hasCapacity = Boolean(ev.capacity && ev.capacity > 0);
              return (
                <Link
                  key={ev.id}
                  to="/events/$eventId"
                  params={{eventId: String(ev.id)}}
                  search={returnToSlug ? {returnTo: returnToSlug} : {}}
                  className={`group flex items-start gap-3.5 px-4 py-4 text-left transition hover:bg-neutral-50 sm:items-center sm:gap-4 sm:px-6 sm:py-5 dark:hover:bg-neutral-900/50 ${FOCUS_RING} ${
                    ev.isCancelled || schedule === 'past' ? 'opacity-75' : ''
                  }`}
                >
                  <div className="flex w-12 shrink-0 flex-col items-center rounded-lg border border-neutral-200 bg-neutral-50 py-1.5 text-center transition group-hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-950 dark:group-hover:border-neutral-700">
                    <span
                      className="font-mono text-[10px] font-bold tracking-wider"
                      style={{color: accent}}
                    >
                      {parts.monthShort}
                    </span>
                    <span className="font-display text-lg font-bold leading-tight text-black tabular-nums dark:text-white">
                      {parts.dayNum}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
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
                              : parts.weekday || 'Upcoming'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ev.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatEventTimeWindow(ev)}</span>
                    </div>

                    <h2
                      className={`mt-0.5 font-display text-base font-bold text-black transition group-hover:text-red-600 dark:text-white dark:group-hover:text-red-400 ${
                        ev.isCancelled ? 'line-through' : ''
                      }`}
                      style={{textWrap: 'balance'}}
                    >
                      {ev.title}
                    </h2>

                    {ev.summary && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                        {ev.summary}
                      </p>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="truncate">{ev.location || centreName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-medium tabular-nums">
                        {ev.rsvpCount}
                        {hasCapacity ? ` / ${ev.capacity} seats` : ' going'}
                      </span>
                      {ev.isRsvped && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            Going
                          </span>
                        </>
                      )}
                      {ev.galleryImages && ev.galleryImages.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Images className="h-3 w-3" aria-hidden />
                            <span>
                              {ev.galleryImages.length}{' '}
                              {ev.galleryImages.length === 1 ? 'photo' : 'photos'}
                            </span>
                          </span>
                        </>
                      )}
                    </div>

                    {ev.sponsors && ev.sponsors.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span>Supported by</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ev.sponsors.slice(0, 4).map((sp) => (
                            <span
                              key={sp.id}
                              className="inline-flex items-center gap-1 rounded border border-neutral-200/80 bg-neutral-50 py-0.5 pl-0.5 pr-1.5 text-[11px] font-medium text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                            >
                              <SponsorMiniAvatar
                                name={sp.name}
                                logoUrl={sp.logoUrl}
                                accentColor={sp.accentColor}
                                sizeClassName="h-3.5 w-3.5"
                              />
                              <span className="max-w-[110px] truncate">{sp.name}</span>
                            </span>
                          ))}
                          {ev.sponsors.length > 4 && (
                            <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                              +{ev.sponsors.length - 4} more
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <ChevronRight
                    className="mt-1 h-4 w-4 shrink-0 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-black sm:mt-0 dark:group-hover:text-white"
                    aria-hidden
                  />
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
