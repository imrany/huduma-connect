import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  Ban,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Images,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_ACCENT_SWATCHES,
  ADMIN_EVENT_CATEGORIES,
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  ADMIN_ROW_BTN,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  ADMIN_TABLE_SURFACE,
  AdminContextMenu,
  AdminEmptyState,
  AdminField,
  AdminSection,
  adminErrorText,
  type AdminMenuEntry,
} from '../components/AdminUiPrimitives.tsx';
import {SkeletonTable} from '../components/ui/skeleton.tsx';
import {EventGalleryManager} from '../components/events/EventGalleryManager.tsx';
import {
  EventSponsorsPicker,
  SponsorMiniAvatar,
} from '../components/events/EventSponsorsPicker.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {RequirementsAutocompleteInput} from '../components/RequirementsAutocompleteInput.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type CentreEvent,
  type EventCategory,
  type EventGalleryImage,
} from '../lib/api.ts';
import {
  downloadEventIcs,
  formatEventTimeWindow,
  getEventCalendarParts,
  getEventScheduleState,
  todayIsoDate,
} from '../lib/events.ts';
import {hasAdminRight} from '../lib/permissions.ts';

export const AdminEventsPage: React.FC = () => {
  const navigate = useNavigate();
  const search = useSearch({from: '/admin-shell/admin/events'});
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  const canManageEvents = hasAdminRight(user, 'canManageEvents');
  const isReadOnlyManager = user?.role === 'manager' && !canManageEvents;
  const hasMonitorAccess = user?.role === 'admin' || user?.role === 'manager';

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role !== 'admin' && user.role !== 'manager') {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, isAuthLoading, navigate]);

  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(user && hasMonitorAccess && isOnline),
    queryFn: () => api.getAdminOverview(),
    refetchInterval: 30000,
  });

  const adminEventsQuery = useQuery({
    queryKey: ['admin-events'],
    enabled: Boolean(user && hasMonitorAccess && isOnline),
    queryFn: () => api.getAdminEvents(),
    refetchInterval: 15000,
  });

  const canManageSponsors = hasAdminRight(user, 'canManageSettings');

  const sponsorOptionsQuery = useQuery({
    queryKey: ['event-sponsor-options'],
    enabled: Boolean(user && canManageEvents && isOnline),
    queryFn: () => api.getEventSponsorOptions(),
    staleTime: 60_000,
  });

  const data = overviewQuery.data;
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const isBusy = (key: string) => busyKeys.has(key);

  const eventFormRef = useRef<HTMLFormElement | null>(null);
  const eventTitleInputRef = useRef<HTMLInputElement | null>(null);
  const [editingEvent, setEditingEvent] = useState<CentreEvent | null>(null);
  const [eventFilter, setEventFilter] = useState<'all' | 'upcoming' | 'past' | 'cancelled'>('all');
  const [eventSearch, setEventSearch] = useState('');
  const [eventForm, setEventForm] = useState({
    title: '',
    summary: '',
    category: 'Service Clinic' as EventCategory,
    location: '',
    eventDate: todayIsoDate(),
    startTime: '09:00',
    endTime: '15:00',
    isAllDay: false,
    requirements: '',
    accentColor: '#DC2626',
    capacity: '',
    linkedChannelId: '',
    isPublished: true,
    announceInGeneral: false,
  });
  const [eventCoverFile, setEventCoverFile] = useState<File | null>(null);
  const [eventCoverPreview, setEventCoverPreview] = useState<string | null>(null);
  const [eventRemoveCover, setEventRemoveCover] = useState(false);
  const [editingGallery, setEditingGallery] = useState<EventGalleryImage[]>([]);
  const [selectedSponsorIds, setSelectedSponsorIds] = useState<number[]>([]);
  const [eventFormError, setEventFormError] = useState<string | null>(null);
  const [eventMenu, setEventMenu] = useState<{
    event: CentreEvent;
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);
  const [deleteConfirmEvent, setDeleteConfirmEvent] = useState<CentreEvent | null>(null);

  useEffect(() => {
    if (!eventCoverFile) {
      setEventCoverPreview(null);
      return;
    }
    const url = URL.createObjectURL(eventCoverFile);
    setEventCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [eventCoverFile]);

  const refreshAll = async () => {
    await Promise.all([
      adminEventsQuery.refetch(),
      overviewQuery.refetch(),
      queryClient.invalidateQueries({queryKey: ['events']}),
      queryClient.invalidateQueries({queryKey: ['admin-events']}),
    ]);
  };

  const runAction = async (
    key: string,
    task: () => Promise<string>,
    fallback: string,
  ) => {
    setBusyKeys((prev) => new Set(prev).add(key));
    try {
      const msg = await task();
      if (msg) toast.success(msg);
      return true;
    } catch (err) {
      toast.error(adminErrorText(err, fallback));
      return false;
    } finally {
      setBusyKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const sponsorOptions = sponsorOptionsQuery.data?.sponsors || [];
  const selectedSponsors = useMemo(() => {
    const byId = new Map(sponsorOptions.map((sp) => [sp.id, sp]));
    return selectedSponsorIds
      .map((id) => byId.get(id))
      .filter((sp): sp is (typeof sponsorOptions)[number] => Boolean(sp));
  }, [sponsorOptions, selectedSponsorIds]);

  const allAdminEvents = adminEventsQuery.data?.events || [];
  const customChatrooms = data?.customChatrooms || [];
  const consumedEditIdRef = useRef<number | null>(null);

  const eventCounts = useMemo(() => {
    let upcoming = 0;
    let today = 0;
    let cancelled = 0;
    let rsvps = 0;
    for (const ev of allAdminEvents) {
      rsvps += ev.rsvpCount;
      const state = getEventScheduleState(ev);
      if (state === 'cancelled') cancelled += 1;
      else if (state === 'today') {
        today += 1;
        upcoming += 1;
      } else if (state === 'upcoming') {
        upcoming += 1;
      }
    }
    return {upcoming, today, cancelled, rsvps};
  }, [allAdminEvents]);

  const filteredAdminEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return allAdminEvents.filter((ev) => {
      const state = getEventScheduleState(ev);
      if (eventFilter === 'upcoming' && state !== 'upcoming' && state !== 'today') return false;
      if (eventFilter === 'past' && state !== 'past') return false;
      if (eventFilter === 'cancelled' && state !== 'cancelled') return false;
      if (!q) return true;
      return [ev.title, ev.summary, ev.category, ev.location, ev.requirements].some((v) =>
        v?.toLowerCase().includes(q),
      );
    });
  }, [allAdminEvents, eventFilter, eventSearch]);

  const linkableChannels = useMemo(
    () => [
      ...(data?.departments || []).filter((d) => d.isApproved !== false && !d.isBlocked),
      ...customChatrooms.filter((r) => !r.isBlocked),
    ],
    [data?.departments, customChatrooms],
  );

  const resetEventForm = () => {
    setEditingEvent(null);
    setEventForm({
      title: '',
      summary: '',
      category: 'Service Clinic',
      location: data?.branding?.centerLocation || data?.branding?.centerName || '',
      eventDate: todayIsoDate(),
      startTime: '09:00',
      endTime: '15:00',
      isAllDay: false,
      requirements: '',
      accentColor: '#DC2626',
      capacity: '',
      linkedChannelId: '',
      isPublished: true,
      announceInGeneral: false,
    });
    setEventCoverFile(null);
    setEventRemoveCover(false);
    setEditingGallery([]);
    setSelectedSponsorIds([]);
    setEventFormError(null);
  };

  const focusEventForm = () => {
    window.setTimeout(() => {
      eventFormRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      eventTitleInputRef.current?.focus({preventScroll: true});
    }, 60);
  };

  const openEditEvent = (ev: CentreEvent) => {
    setEditingEvent(ev);
    setEventForm({
      title: ev.title,
      summary: ev.summary,
      category: ev.category,
      location: ev.location,
      eventDate: ev.eventDate,
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '15:00',
      isAllDay: ev.isAllDay,
      requirements: ev.requirements || '',
      accentColor: ev.accentColor || '#DC2626',
      capacity: ev.capacity ? String(ev.capacity) : '',
      linkedChannelId: ev.linkedChannelId ? String(ev.linkedChannelId) : '',
      isPublished: ev.isPublished,
      announceInGeneral: false,
    });
    setEventCoverFile(null);
    setEventRemoveCover(false);
    setEditingGallery(ev.galleryImages || []);
    setSelectedSponsorIds((ev.sponsors || []).map((sp) => sp.id));
    setEventFormError(null);
    focusEventForm();
  };

  useEffect(() => {
    const editId = search.edit;
    if (!editId || !canManageEvents || consumedEditIdRef.current === editId) return;
    if (!adminEventsQuery.isFetched && allAdminEvents.length === 0) return;

    const target = allAdminEvents.find((item) => item.id === editId);
    consumedEditIdRef.current = editId;
    if (target) {
      openEditEvent(target);
    } else if (adminEventsQuery.isFetched) {
      toast.warning('That event could not be found.');
    }
    void navigate({to: '/admin/events', search: {}, replace: true});
  }, [search.edit, canManageEvents, allAdminEvents, adminEventsQuery.isFetched, navigate, toast]);

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageEvents || !editingEvent) return;
    setEventFormError(null);

    if (!eventForm.title.trim()) {
      setEventFormError('Event title is required.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventForm.eventDate)) {
      setEventFormError('Select a valid event date.');
      return;
    }
    if (eventForm.capacity.trim()) {
      const cap = Number(eventForm.capacity.trim());
      if (!Number.isInteger(cap) || cap < 1) {
        setEventFormError('Capacity must be a positive whole number.');
        return;
      }
    }

    const form = new FormData();
    form.append('title', eventForm.title.trim());
    form.append('summary', eventForm.summary.trim());
    form.append('category', eventForm.category);
    form.append('location', eventForm.location.trim());
    form.append('eventDate', eventForm.eventDate);
    form.append('isAllDay', String(eventForm.isAllDay));
    if (!eventForm.isAllDay) {
      form.append('startTime', eventForm.startTime);
      form.append('endTime', eventForm.endTime);
    }
    form.append('requirements', eventForm.requirements.trim());
    form.append('accentColor', eventForm.accentColor);
    form.append('capacity', eventForm.capacity.trim());
    form.append('linkedChannelId', eventForm.linkedChannelId);
    form.append('isPublished', String(eventForm.isPublished));
    form.append('sponsorIds', JSON.stringify(selectedSponsorIds));
    if (eventCoverFile) form.append('coverImage', eventCoverFile);
    if (eventRemoveCover && !eventCoverFile) form.append('removeCoverImage', 'true');

    const ok = await runAction(
      `event-${editingEvent.id}`,
      async () => {
        await api.updateEvent(editingEvent.id, form);
        await refreshAll();
        return 'Event updated.';
      },
      'Failed to update event',
    );
    if (ok) {
      resetEventForm();
    }
  };

  const handleToggleEventCancelled = (ev: CentreEvent) =>
    runAction(
      `event-${ev.id}`,
      async () => {
        await api.updateEvent(ev.id, {isCancelled: !ev.isCancelled});
        await refreshAll();
        return ev.isCancelled ? 'Event restored.' : 'Event cancelled.';
      },
      'Failed to update event status',
    );

  const handleToggleEventPublished = (ev: CentreEvent) =>
    runAction(
      `event-${ev.id}`,
      async () => {
        await api.updateEvent(ev.id, {isPublished: !ev.isPublished});
        await refreshAll();
        return ev.isPublished ? 'Event moved to draft.' : 'Event published.';
      },
      'Failed to update event visibility',
    );

  const handleDeleteEvent = (ev: CentreEvent) =>
    runAction(
      `event-${ev.id}`,
      async () => {
        await api.deleteEvent(ev.id);
        if (editingEvent?.id === ev.id) {
          resetEventForm();
        }
        await refreshAll();
        return 'Event deleted.';
      },
      'Failed to delete event',
    );

  const openRsvpPage = (ev: CentreEvent) => {
    void navigate({
      to: '/admin/events/$eventId/rsvps',
      params: {eventId: String(ev.id)},
    });
  };

  if (isAuthLoading || !user || !hasMonitorAccess) return null;

  return (
    <AdminLayout
      title="Huduma Centre events"
      description={`${data?.branding?.centerName || 'Huduma Centre'} · Outreach clinics, town halls & service notices`}
      breadcrumbs={[{label: 'Operations'}, {label: 'Events'}]}
      onRefresh={() => void refreshAll()}
      isRefreshing={adminEventsQuery.isFetching}
      updatedAt={adminEventsQuery.dataUpdatedAt}
      isError={adminEventsQuery.isError}
      errorText="Could not load centre events."
      onRetry={() => void adminEventsQuery.refetch()}
      managerReadOnlyNote={
        isReadOnlyManager
          ? 'You can inspect scheduled events and download calendar files. Creating or modifying events requires an administrator or events management right.'
          : undefined
      }
    >
      <dl className={`grid grid-cols-2 sm:grid-cols-4 ${ADMIN_TABLE_SURFACE}`}>
        {[
          {label: 'Upcoming', value: eventCounts.upcoming},
          {label: 'Today', value: eventCounts.today},
          {label: 'Total RSVPs', value: eventCounts.rsvps},
          {label: 'Cancelled', value: eventCounts.cancelled},
        ].map((item, idx) => (
          <div
            key={item.label}
            className={`border-neutral-200/60 px-3 py-4 dark:border-neutral-800/60 ${
              idx % 2 === 1 ? 'border-l sm:border-l-0' : ''
            } ${idx > 0 ? 'sm:border-l' : ''} ${idx >= 2 ? 'border-t sm:border-t-0' : ''}`}
          >
            <dt className="text-xs text-neutral-500 dark:text-neutral-400">{item.label}</dt>
            <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
              {item.value.toLocaleString()}
            </dd>
          </div>
        ))}
      </dl>

        <AdminSection
          title="Scheduled events"
          description="Create outreach clinics, town halls, mobile desks, and service notices displayed on the centre page and workspace."
          actions={
            canManageEvents && (
              <Link
                to="/admin/events/new"
                className={`${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create event</span>
              </Link>
            )
          }
        >
          {canManageEvents && editingEvent && (
            <form
              ref={eventFormRef}
              onSubmit={(e) => void handleSaveEvent(e)}
              className="border-b border-neutral-200 py-6 dark:border-neutral-800"
            >
              <div className="grid items-start gap-8 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  <div>
                    <h3 className="font-display text-lg font-bold text-black dark:text-white">
                      {`Edit event: ${editingEvent.title}`}
                    </h3>
                    <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                      Preview how citizens will see this event live on the right as you type.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <AdminField label="Event title *" className="sm:col-span-2">
                      <Input
                        ref={eventTitleInputRef}
                        required
                        placeholder="e.g. Saturday Huduma Mashinani Passport & ID Clinic"
                        value={eventForm.title}
                        onChange={(e) => setEventForm((p) => ({...p, title: e.target.value}))}
                        className={ADMIN_FIELD}
                      />
                    </AdminField>

                    <AdminField label="Category">
                      <Select
                        value={eventForm.category}
                        onChange={(e) =>
                          setEventForm((p) => ({
                            ...p,
                            category: e.target.value as EventCategory,
                          }))
                        }
                        className={ADMIN_FIELD}
                      >
                        {ADMIN_EVENT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </Select>
                    </AdminField>

                    <AdminField label="Event date *">
                      <Input
                        type="date"
                        required
                        value={eventForm.eventDate}
                        onChange={(e) =>
                          setEventForm((p) => ({...p, eventDate: e.target.value}))
                        }
                        className={ADMIN_FIELD}
                      />
                    </AdminField>

                    <div className="sm:col-span-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        <input
                          type="checkbox"
                          checked={eventForm.isAllDay}
                          onChange={(e) =>
                            setEventForm((p) => ({...p, isAllDay: e.target.checked}))
                          }
                          className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                        />
                        <span>All-day event (no fixed start/end time)</span>
                      </label>
                    </div>

                    {!eventForm.isAllDay && (
                      <>
                        <AdminField label="Start time">
                          <Input
                            type="time"
                            value={eventForm.startTime}
                            onChange={(e) =>
                              setEventForm((p) => ({...p, startTime: e.target.value}))
                            }
                            className={ADMIN_FIELD}
                          />
                        </AdminField>
                        <AdminField label="End time">
                          <Input
                            type="time"
                            value={eventForm.endTime}
                            onChange={(e) =>
                              setEventForm((p) => ({...p, endTime: e.target.value}))
                            }
                            className={ADMIN_FIELD}
                          />
                        </AdminField>
                      </>
                    )}

                    <AdminField label="Venue / location" className="sm:col-span-2">
                      <Input
                        placeholder={
                          data?.branding?.centerLocation || 'Main Huduma Centre Courtyard'
                        }
                        value={eventForm.location}
                        onChange={(e) =>
                          setEventForm((p) => ({...p, location: e.target.value}))
                        }
                        className={ADMIN_FIELD}
                      />
                    </AdminField>

                    <AdminField label="Linked service room (optional)">
                      <Select
                        value={eventForm.linkedChannelId}
                        onChange={(e) =>
                          setEventForm((p) => ({...p, linkedChannelId: e.target.value}))
                        }
                        className={ADMIN_FIELD}
                      >
                        <option value="">None</option>
                        {linkableChannels.map((ch) => (
                          <option key={ch.id} value={String(ch.id)}>
                            {ch.isGeneral ? '#general' : `${ch.name} (${ch.shortCode})`}
                          </option>
                        ))}
                      </Select>
                    </AdminField>

                    <AdminField label="Attendance capacity (optional)">
                      <Input
                        type="number"
                        min={1}
                        max={50000}
                        placeholder="Unlimited"
                        value={eventForm.capacity}
                        onChange={(e) =>
                          setEventForm((p) => ({...p, capacity: e.target.value}))
                        }
                        className={ADMIN_FIELD}
                      />
                    </AdminField>

                    <AdminField label="Event description / details" className="sm:col-span-2">
                      <Textarea
                        rows={3}
                        placeholder="Explain what services or briefings will happen during this event."
                        value={eventForm.summary}
                        onChange={(e) =>
                          setEventForm((p) => ({...p, summary: e.target.value}))
                        }
                        className={ADMIN_FIELD}
                      />
                    </AdminField>

                    <AdminField
                      label="What citizens should bring (optional)"
                      hint="Auto-predicts requirements as you type (press Tab ⇥ to autocomplete), or separate with commas."
                      className="sm:col-span-2"
                    >
                      <RequirementsAutocompleteInput
                        placeholder="e.g. Original National ID, KRA PIN certificate, birth certificate copy"
                        value={eventForm.requirements}
                        onChange={(val) =>
                          setEventForm((p) => ({...p, requirements: val}))
                        }
                        category={eventForm.category}
                        className={ADMIN_FIELD}
                      />
                    </AdminField>

                    <div className="sm:col-span-2">
                      <span className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Accent color
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {ADMIN_ACCENT_SWATCHES.map((swatch) => (
                          <button
                            key={swatch}
                            type="button"
                            onClick={() =>
                              setEventForm((p) => ({...p, accentColor: swatch}))
                            }
                            aria-label={`Select accent color ${swatch}`}
                            style={{backgroundColor: swatch}}
                            className={`h-7 w-7 rounded-md transition ${
                              eventForm.accentColor.toLowerCase() === swatch.toLowerCase()
                                ? 'ring-2 ring-black ring-offset-2 dark:ring-white dark:ring-offset-neutral-950'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="Custom event accent color"
                          value={eventForm.accentColor}
                          onChange={(e) =>
                            setEventForm((p) => ({...p, accentColor: e.target.value}))
                          }
                          className="h-7 w-10 cursor-pointer rounded border border-neutral-300 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </div>
                    </div>

                    <ImagePickerDropzone
                      className="sm:col-span-2"
                      label="Cover photo or poster banner (optional)"
                      file={eventCoverFile}
                      previewUrl={
                        eventCoverPreview ||
                        (!eventRemoveCover ? editingEvent?.coverImageUrl || null : null)
                      }
                      previewAlt="Event cover preview"
                      emptyTitle="Upload event cover image (optional)"
                      emptyDescription="Drag & drop, paste, or browse (PNG, JPG, WEBP under 5 MB)."
                      filledDescription="Click, paste, or drop a new image to replace."
                      onSelectFile={(f) => {
                        setEventCoverFile(f);
                        setEventRemoveCover(false);
                      }}
                      onRemove={() => {
                        setEventCoverFile(null);
                        if (editingEvent?.coverImageUrl) setEventRemoveCover(true);
                      }}
                      onError={(msg) => setEventFormError(msg)}
                    />

                    {editingEvent && (
                      <EventGalleryManager
                        eventId={editingEvent.id}
                        existingImages={editingGallery}
                        onExistingChange={(next) => {
                          setEditingGallery(next);
                          setEditingEvent((prev) =>
                            prev ? {...prev, galleryImages: next} : prev,
                          );
                          void queryClient.invalidateQueries({queryKey: ['admin-events']});
                          void queryClient.invalidateQueries({queryKey: ['events']});
                        }}
                        disabled={isBusy(`event-${editingEvent.id}`) || !isOnline}
                        onError={(msg) => setEventFormError(msg)}
                      />
                    )}

                    <EventSponsorsPicker
                      className="sm:col-span-2"
                      options={sponsorOptions}
                      selectedIds={selectedSponsorIds}
                      onChange={setSelectedSponsorIds}
                      loading={sponsorOptionsQuery.isLoading}
                      disabled={isBusy(`event-${editingEvent.id}`) || !isOnline}
                      canManageSponsors={canManageSponsors}
                    />
                  </div>

                  <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                      <input
                        type="checkbox"
                        checked={eventForm.isPublished}
                        onChange={(e) =>
                          setEventForm((p) => ({...p, isPublished: e.target.checked}))
                        }
                        className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                      />
                      <span>Published on Huduma Centre page</span>
                    </label>
                  </div>

                  {eventFormError && (
                    <div
                      role="alert"
                      className="rounded-lg bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
                    >
                      {eventFormError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetEventForm}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={isBusy(`event-${editingEvent.id}`) || !isOnline}
                    >
                      Save changes
                    </Button>
                  </div>
                </div>

                {/* Live citizen preview */}
                <div className="lg:col-span-5">
                  <div className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                    Citizen preview
                  </div>
                  {(() => {
                    const cal = getEventCalendarParts(eventForm.eventDate);
                    const previewCover =
                      eventCoverPreview ||
                      (!eventRemoveCover ? editingEvent?.coverImageUrl || null : null);
                    const timeLabel = formatEventTimeWindow({
                      isAllDay: eventForm.isAllDay,
                      startTime: eventForm.startTime,
                      endTime: eventForm.endTime,
                    });
                    return (
                      <article className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                        <div
                          className="h-1 w-full"
                          style={{backgroundColor: eventForm.accentColor}}
                        />
                        {previewCover && (
                          <MediaImage
                            src={previewCover}
                            alt=""
                            wrapperClassName="aspect-[16/9] w-full border-b border-neutral-200 dark:border-neutral-800"
                            className="h-full w-full object-cover"
                          />
                        )}
                        <div className="p-5">
                          <div className="flex items-start gap-4">
                            <div className="flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-center dark:border-neutral-700 dark:bg-neutral-800">
                              <span
                                className="font-mono text-[10px] font-bold tracking-wider"
                                style={{color: eventForm.accentColor}}
                              >
                                {cal.monthShort}
                              </span>
                              <span className="font-display text-lg font-bold leading-none text-black tabular-nums dark:text-white">
                                {cal.dayNum}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                                <span style={{color: eventForm.accentColor}}>
                                  {eventForm.category}
                                </span>
                                {' · '}
                                <span className="tabular-nums">{timeLabel}</span>
                                {!eventForm.isPublished ? ' · Draft' : ''}
                              </div>
                              <h4
                                className="mt-1 font-display text-base font-bold text-black dark:text-white"
                                style={{textWrap: 'balance'}}
                              >
                                {eventForm.title.trim() || 'Untitled centre event'}
                              </h4>
                              {(eventForm.location.trim() || data?.branding?.centerLocation) && (
                                <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                  <span>
                                    {eventForm.location.trim() || data?.branding?.centerLocation}
                                  </span>
                                </p>
                              )}
                            </div>
                          </div>
                          {eventForm.summary.trim() && (
                            <p className="mt-3 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                              {eventForm.summary.trim()}
                            </p>
                          )}
                          {eventForm.requirements.trim() && (
                            <p className="mt-2.5 text-xs text-neutral-600 dark:text-neutral-400">
                              <span className="font-semibold text-black dark:text-white">
                                Bring:
                              </span>{' '}
                              {eventForm.requirements.trim()}
                            </p>
                          )}
                          {selectedSponsors.length > 0 && (
                            <div className="mt-3 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                              <div className="mb-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                                Supported by
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {selectedSponsors.map((sp) => (
                                  <span
                                    key={sp.id}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-neutral-50 py-0.5 pl-1 pr-2 text-[11px] font-medium text-neutral-800 dark:border-neutral-700 dark:bg-neutral-800/80 dark:text-neutral-200"
                                  >
                                    <SponsorMiniAvatar
                                      name={sp.name}
                                      logoUrl={sp.logoUrl}
                                      accentColor={sp.accentColor}
                                      sizeClassName="h-4 w-4"
                                    />
                                    <span className="max-w-[120px] truncate">{sp.name}</span>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          <div className="mt-4 flex items-center justify-between border-t border-neutral-200 pt-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                            <span className="font-mono tabular-nums">
                              0 attending
                              {eventForm.capacity.trim()
                                ? ` / ${eventForm.capacity.trim()} seats`
                                : ''}
                            </span>
                            <span className="font-semibold text-black dark:text-white">
                              Going · .ics
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })()}
                </div>
              </div>
            </form>
          )}

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 py-3 dark:border-neutral-800">
            <div
              role="group"
              aria-label="Filter events"
              className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"
            >
              {(
                [
                  {id: 'all', label: 'All'},
                  {id: 'upcoming', label: 'Upcoming'},
                  {id: 'past', label: 'Past'},
                  {id: 'cancelled', label: 'Cancelled'},
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEventFilter(opt.id)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${ADMIN_FOCUS_RING} ${
                    eventFilter === opt.id
                      ? 'bg-white text-black shadow-2xs dark:bg-neutral-800 dark:text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <Input
                type="search"
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="Search events or venues"
                className="w-full py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          {adminEventsQuery.isLoading ? (
            <SkeletonTable rows={5} columns={4} label="Loading events" />
          ) : filteredAdminEvents.length === 0 ? (
            <AdminEmptyState>
              {allAdminEvents.length === 0 ? (
                <div className="space-y-3">
                  <p>No centre events scheduled yet.</p>
                  {canManageEvents && (
                    <Link
                      to="/admin/events/new"
                      className={`${ADMIN_ROW_NEUTRAL} inline-flex`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create event</span>
                    </Link>
                  )}
                </div>
              ) : (
                'No events match your current filter.'
              )}
            </AdminEmptyState>
          ) : (
            <ul className={`divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}>
              {filteredAdminEvents.map((ev) => {
                const cal = getEventCalendarParts(ev.eventDate);
                const schedState = getEventScheduleState(ev);
                const timeLabel = formatEventTimeWindow(ev);
                const menuOpen = eventMenu?.event.id === ev.id;
                return (
                  <li
                    key={ev.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setEventMenu({
                        event: ev,
                        x: e.clientX,
                        y: e.clientY,
                        viaButton: false,
                      });
                    }}
                    className={`flex items-start justify-between gap-4 px-2 py-4 transition sm:px-3 ${
                      menuOpen
                        ? 'bg-white/65 dark:bg-neutral-900/75'
                        : 'hover:bg-white/45 dark:hover:bg-neutral-900/45'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <div className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-center dark:border-neutral-800 dark:bg-neutral-900">
                        <span
                          className="font-mono text-[10px] font-bold"
                          style={{color: ev.accentColor || '#DC2626'}}
                        >
                          {cal.monthShort}
                        </span>
                        <span className="font-display text-base font-bold leading-none tabular-nums text-black dark:text-white">
                          {cal.dayNum}
                        </span>
                      </div>
                      {ev.coverImageUrl && (
                        <MediaImage
                          src={ev.coverImageUrl}
                          alt=""
                          wrapperClassName="hidden h-12 w-20 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800 sm:block"
                          className="h-full w-full object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span
                            className={`text-sm font-bold ${
                              ev.isCancelled
                                ? 'text-neutral-500 line-through dark:text-neutral-400'
                                : 'text-black dark:text-white'
                            }`}
                          >
                            {ev.title}
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              schedState === 'cancelled'
                                ? 'text-red-600 dark:text-red-400'
                                : !ev.isPublished
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : schedState === 'today'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : schedState === 'past'
                                      ? 'text-neutral-500 dark:text-neutral-400'
                                      : 'text-sky-700 dark:text-sky-400'
                            }`}
                          >
                            {schedState === 'cancelled'
                              ? 'Cancelled'
                              : !ev.isPublished
                                ? 'Draft'
                                : schedState === 'today'
                                  ? 'Today'
                                  : schedState === 'past'
                                    ? 'Completed'
                                    : 'Upcoming'}
                          </span>
                        </div>
                        <div className="text-xs text-neutral-600 dark:text-neutral-400">
                          {[ev.category, cal.fullDate, timeLabel, ev.location]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {ev.summary && (
                          <p className="line-clamp-2 text-xs text-neutral-500 dark:text-neutral-400">
                            {ev.summary}
                          </p>
                        )}
                        {ev.sponsors && ev.sponsors.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              Partners:
                            </span>
                            {ev.sponsors.map((sp) => (
                              <span
                                key={sp.id}
                                className="inline-flex items-center gap-1 rounded border border-neutral-200/80 bg-neutral-50 py-0.5 pl-1 pr-1.5 text-[11px] font-medium text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                              >
                                <SponsorMiniAvatar
                                  name={sp.name}
                                  logoUrl={sp.logoUrl}
                                  accentColor={sp.accentColor}
                                  sizeClassName="h-3.5 w-3.5"
                                />
                                <span className="max-w-[120px] truncate">{sp.name}</span>
                                {!sp.isActive && (
                                  <span className="text-[10px] text-amber-600 dark:text-amber-400">
                                    (paused)
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                          <button
                            type="button"
                            onClick={() => openRsvpPage(ev)}
                            className={`inline-flex items-center gap-1 font-mono font-semibold text-neutral-800 underline-offset-2 hover:text-red-600 hover:underline dark:text-neutral-200 dark:hover:text-red-400 ${ADMIN_FOCUS_RING}`}
                          >
                            <Users className="h-3.5 w-3.5" aria-hidden />
                            <span>
                              {ev.rsvpCount} {ev.rsvpCount === 1 ? 'RSVP' : 'RSVPs'}
                              {ev.capacity ? ` / ${ev.capacity} max` : ''}
                            </span>
                          </button>
                          {ev.linkedChannelName && (
                            <span className="font-sans">Linked: {ev.linkedChannelName}</span>
                          )}
                          {ev.galleryImages && ev.galleryImages.length > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Images className="h-3.5 w-3.5" aria-hidden />
                              <span>
                                {ev.galleryImages.length}{' '}
                                {ev.galleryImages.length === 1 ? 'photo' : 'photos'}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Link
                        to="/admin/events/$eventId/rsvps"
                        params={{eventId: String(ev.id)}}
                        className={ADMIN_ROW_NEUTRAL}
                      >
                        <Users className="h-3.5 w-3.5" aria-hidden />
                        <span>RSVPs</span>
                      </Link>

                      <button
                        type="button"
                        data-event-menu-trigger={ev.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (menuOpen && eventMenu.viaButton) {
                            setEventMenu(null);
                            return;
                          }
                          const rect = e.currentTarget.getBoundingClientRect();
                          setEventMenu({
                            event: ev,
                            x: rect.right - 224,
                            y: rect.bottom + 6,
                            viaButton: true,
                          });
                        }}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        aria-label={`Actions for ${ev.title}`}
                        title="Actions (or right-click row)"
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${ADMIN_FOCUS_RING} ${
                          menuOpen
                            ? 'border-neutral-400 bg-neutral-200 text-black dark:border-neutral-600 dark:bg-neutral-800 dark:text-white'
                            : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400 hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:border-neutral-500 dark:hover:text-white'
                        }`}
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform duration-150 ${
                            menuOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </AdminSection>

      {/* Event row context menu (right-click or chevron-down) */}
      {eventMenu && (() => {
        const ev = eventMenu.event;
        const busy = isBusy(`event-${ev.id}`);
        const items: AdminMenuEntry[] = [
          {id: 'hdr-event', heading: ev.title},
          {
            id: 'manage-rsvps',
            label: `View & manage RSVPs (${ev.rsvpCount})`,
            icon: <Users />,
            onSelect: () => openRsvpPage(ev),
          },
          {
            id: 'download-ics',
            label: 'Download .ics',
            icon: <Download />,
            onSelect: () => downloadEventIcs(ev, data?.branding?.centerName),
          },
        ];

        if (canManageEvents) {
          items.push(
            {
              id: 'edit-event',
              label: 'Edit event',
              icon: <Pencil />,
              onSelect: () => openEditEvent(ev),
            },
            {
              id: 'toggle-publish',
              label: ev.isPublished ? 'Unpublish' : 'Publish',
              icon: ev.isPublished ? <EyeOff /> : <Eye />,
              disabled: busy || !isOnline,
              onSelect: () => void handleToggleEventPublished(ev),
            },
            {
              id: 'toggle-cancel',
              label: ev.isCancelled ? 'Restore event' : 'Cancel event',
              icon: ev.isCancelled ? <RotateCcw /> : <Ban />,
              disabled: busy || !isOnline,
              onSelect: () => void handleToggleEventCancelled(ev),
            },
            {id: 'sep-danger', separator: true},
            {
              id: 'delete-event',
              label: 'Delete event',
              icon: <Trash2 />,
              danger: true,
              disabled: busy || !isOnline,
              onSelect: () => setDeleteConfirmEvent(ev),
            },
          );
        }

        return (
          <AdminContextMenu
            x={eventMenu.x}
            y={eventMenu.y}
            widthClassName="w-56"
            triggerSelector="[data-event-menu-trigger]"
            ariaLabel={`Actions for ${ev.title}`}
            items={items}
            onClose={() => setEventMenu(null)}
          />
        );
      })()}

      {/* Delete event confirmation */}
      <Dialog
        open={Boolean(deleteConfirmEvent)}
        onOpenChange={(open) => {
          if (!open) setDeleteConfirmEvent(null);
        }}
        maxWidthClassName="max-w-md"
      >
        {deleteConfirmEvent && (
          <>
            <DialogHeader onClose={() => setDeleteConfirmEvent(null)}>
              <DialogTitle>Delete {deleteConfirmEvent.title}?</DialogTitle>
              <DialogDescription>
                This permanently removes the event and all citizen RSVPs for it. This cannot be
                undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeleteConfirmEvent(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                className="bg-red-600 text-white hover:bg-red-700"
                disabled={isBusy(`event-${deleteConfirmEvent.id}`) || !isOnline}
                onClick={() => {
                  const target = deleteConfirmEvent;
                  setDeleteConfirmEvent(null);
                  void handleDeleteEvent(target);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete event</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </AdminLayout>
  );
};
