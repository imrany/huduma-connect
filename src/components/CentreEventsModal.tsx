import {
  CalendarCheck2,
  CalendarDays,
  Check,
  ClipboardList,
  Clock,
  Download,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Users,
  X,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import type {CentreEvent, UserRole} from '../lib/api.ts';
import {
  downloadEventIcs,
  formatEventTimeWindow,
  getEventCalendarParts,
  getEventScheduleState,
  todayIsoDate,
} from '../lib/events.ts';
import {EASE_OUT_EXPO, SPRING_SNAPPY} from '../lib/motion.ts';
import {MediaImage} from './MediaPlaceholder.tsx';
import {Button} from './ui/button.tsx';

type EventFilterTab = 'upcoming' | 'going' | 'past' | 'all';

interface CentreEventsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  events: CentreEvent[];
  loading?: boolean;
  initialEventId?: number | null;
  centreName: string;
  userRole: UserRole;
  canManageEvents?: boolean;
  isOnline: boolean;
  rsvpBusyId: number | null;
  canShareToChat: boolean;
  onToggleRsvp: (event: CentreEvent) => void;
  onOpenChannel: (slug: string) => void;
  onShareToChat?: (event: CentreEvent) => void;
  onOpenAdminEvents?: (create?: boolean) => void;
}

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';

export const CentreEventsModal: React.FC<CentreEventsModalProps> = ({
  open,
  onOpenChange,
  events,
  loading = false,
  initialEventId = null,
  centreName,
  userRole,
  canManageEvents = userRole === 'admin',
  isOnline,
  rsvpBusyId,
  canShareToChat,
  onToggleRsvp,
  onOpenChannel,
  onShareToChat,
  onOpenAdminEvents,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<EventFilterTab>('upcoming');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedEventId, setSelectedEventId] = useState<number | null>(initialEventId);
  const [failedCovers, setFailedCovers] = useState<Record<number, boolean>>({});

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

  // Sync tab & focus whenever modal opens or caller highlights a specific event.
  useEffect(() => {
    if (!open) return;
    if (initialEventId) {
      const target = events.find((ev) => ev.id === initialEventId);
      if (target) {
        setSelectedEventId(target.id);
        if (target.isCancelled || target.eventDate < todayStr) {
          setActiveTab('past');
        } else {
          setActiveTab('upcoming');
        }
        return;
      }
    }
    if (upcomingEvents.length > 0) {
      setActiveTab('upcoming');
      setSelectedEventId((cur) =>
        cur && upcomingEvents.some((e) => e.id === cur) ? cur : upcomingEvents[0].id,
      );
    } else if (events.length > 0) {
      setActiveTab('all');
      setSelectedEventId((cur) => (cur && events.some((e) => e.id === cur) ? cur : events[0].id));
    }
  }, [open, initialEventId, events, upcomingEvents, todayStr]);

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

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const tabItems: Array<{id: EventFilterTab; label: string; count: number}> = [
    {id: 'upcoming', label: 'Upcoming', count: upcomingEvents.length},
    {id: 'going', label: 'Going', count: myGoingEvents.length},
    {id: 'past', label: 'Past', count: pastOrCancelledEvents.length},
    {id: 'all', label: 'All', count: events.length},
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={prefersReducedMotion ? false : {opacity: 0}}
          animate={{opacity: 1}}
          exit={prefersReducedMotion ? undefined : {opacity: 0}}
          transition={{duration: 0.16}}
          onClick={() => onOpenChange(false)}
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={`${centreName} events`}
            initial={prefersReducedMotion ? false : {x: '100%'}}
            animate={{x: 0}}
            exit={prefersReducedMotion ? undefined : {x: '100%'}}
            transition={{duration: 0.22, ease: EASE_OUT_EXPO}}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-[840px] flex-col border-l border-neutral-200 bg-white text-black shadow-2xl dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
          >
            {/* Top workspace header */}
            <div className="shrink-0 border-b border-neutral-200 px-5 py-4 dark:border-neutral-800 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
              <h2
                className="font-display text-lg font-bold tracking-tight text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                {centreName} events
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
              <span className="font-mono tabular-nums">{upcomingEvents.length}</span> upcoming
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">{myGoingEvents.length}</span> you’re attending
            </p>
          </div>

          <div className="flex items-center gap-2">
            {canManageEvents && onOpenAdminEvents && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  onOpenAdminEvents(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Manage events</span>
              </Button>
            )}
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close events hub"
              className={`rounded-lg p-1.5 text-neutral-500 transition hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter bar: segmented view tabs + search + optional categories */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Filter events"
            className="inline-flex w-full items-center gap-1 overflow-x-auto rounded-lg bg-neutral-100 p-1 dark:bg-neutral-950 sm:w-auto"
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
                  className={`relative flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition sm:flex-none ${FOCUS_RING} ${
                    active
                      ? 'text-black dark:text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="chat-events-tab"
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

          <div className="relative w-full sm:w-64">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, venue, bring..."
              aria-label="Search centre events"
              className="h-8 w-full rounded-lg border border-neutral-200 bg-white pl-8 pr-7 text-xs text-black placeholder-neutral-400 focus:border-red-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder-neutral-500 [&::-webkit-search-cancel-button]:hidden"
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

      {/* Main Master-Detail Content Area */}
      {loading ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-neutral-200 dark:divide-neutral-800 md:grid-cols-12 md:divide-x md:divide-y-0">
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
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <CalendarDays className="h-9 w-9 text-neutral-300 dark:text-neutral-700" aria-hidden />
          <h3 className="mt-3 font-display text-base font-bold text-black dark:text-white">
            {events.length === 0
              ? 'No centre events posted yet'
              : activeTab === 'going'
                ? 'You haven’t RSVP’d to any events yet'
                : 'No events match this view'}
          </h3>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            {events.length === 0
              ? canManageEvents
                ? 'Create outreach drives, town halls, or Huduma clinics from the Admin console.'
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
            {canManageEvents && onOpenAdminEvents && (
              <Button
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onOpenAdminEvents(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create event</span>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-neutral-200 overflow-hidden dark:divide-neutral-800 md:grid-cols-12 md:divide-x md:divide-y-0">
          {/* Left schedule rail */}
          <div className="max-h-56 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/70 md:col-span-5 md:max-h-none">
            {filteredEvents.map((ev) => {
              const selected = activeEvent?.id === ev.id;
              const accent = ev.accentColor || '#DC2626';
              const parts = getEventCalendarParts(ev.eventDate);
              const schedule = getEventScheduleState(ev);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedEventId(ev.id)}
                  className={`flex w-full items-start gap-3.5 px-4 py-3.5 text-left transition ${FOCUS_RING} ${
                    selected
                      ? 'bg-neutral-100/90 dark:bg-neutral-800/80'
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/60'
                  } ${ev.isCancelled || schedule === 'past' ? 'opacity-75' : ''}`}
                >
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
                    <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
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
                      <span className="truncate">{formatEventTimeWindow(ev)}</span>
                    </div>

                    <div
                      className={`mt-0.5 truncate font-display text-sm font-bold text-black dark:text-white ${
                        ev.isCancelled ? 'line-through' : ''
                      }`}
                    >
                      {ev.title}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-500 dark:text-neutral-400">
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
                </button>
              );
            })}
          </div>

          {/* Right spotlight detail stage */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-neutral-50/40 p-5 dark:bg-neutral-950/40 md:col-span-7 sm:p-6">
            {activeEvent && (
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
                    const rsvpDisabled =
                      !isOnline ||
                      ev.isCancelled ||
                      schedule === 'past' ||
                      isFull ||
                      rsvpBusyId === ev.id;

                    return (
                      <>
                        {/* Hero visual / Architectural banner */}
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

                        {/* Title + Unboxed metadata */}
                        <div>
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

                          <h3
                            className={`mt-1.5 font-display text-xl font-bold tracking-tight text-black dark:text-white sm:text-2xl ${
                              ev.isCancelled ? 'line-through opacity-75' : ''
                            }`}
                            style={{textWrap: 'balance'}}
                          >
                            {ev.title}
                          </h3>

                          {ev.summary && (
                            <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                              {ev.summary}
                            </p>
                          )}
                        </div>

                        {/* Structured facts */}
                        <dl className="divide-y divide-neutral-200 border-y border-neutral-200 text-xs dark:divide-neutral-800 dark:border-neutral-800">
                          <div className="flex items-start gap-3 py-3">
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
                            <div>
                              <dt className="font-semibold text-black dark:text-white">Venue</dt>
                              <dd className="mt-0.5 text-neutral-600 dark:text-neutral-300">
                                {ev.location || centreName}
                              </dd>
                            </div>
                          </div>

                          <div className="flex items-start gap-3 py-3">
                            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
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
                            <Users className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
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

                        {/* Action bar */}
                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <Button
                            size="sm"
                            variant={ev.isRsvped ? 'outline' : 'primary'}
                            disabled={rsvpDisabled}
                            style={
                              !ev.isRsvped && !rsvpDisabled
                                ? {backgroundColor: accent, borderColor: accent}
                                : undefined
                            }
                            onClick={() => onToggleRsvp(ev)}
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

                          {ev.linkedChannelSlug && ev.linkedChannelName && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                onOpenChange(false);
                                onOpenChannel(ev.linkedChannelSlug!);
                              }}
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              <span>Open {ev.linkedChannelName}</span>
                            </Button>
                          )}

                          {canShareToChat && onShareToChat && !ev.isCancelled && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => onShareToChat(ev)}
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
            )}
          </div>
        </div>
      )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
