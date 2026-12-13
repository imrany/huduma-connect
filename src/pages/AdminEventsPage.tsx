import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  IdCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  UserX,
  X,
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
  ADMIN_ROW_SOLID_DANGER,
  ADMIN_TABLE_SURFACE,
  AdminContextMenu,
  AdminEmptyState,
  AdminField,
  AdminSection,
  adminErrorText,
  type AdminMenuEntry,
} from '../components/AdminUiPrimitives.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {UserAvatar} from '../components/ui/avatar.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogBody,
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
  type EventRsvpAttendee,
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
  const search = useSearch({from: '/admin/events'});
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

  const data = overviewQuery.data;
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const isBusy = (key: string) => busyKeys.has(key);

  const eventFormRef = useRef<HTMLFormElement | null>(null);
  const eventTitleInputRef = useRef<HTMLInputElement | null>(null);
  const handledCreateSearchRef = useRef(false);
  const [showEventForm, setShowEventForm] = useState(false);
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
  const [eventFormError, setEventFormError] = useState<string | null>(null);
  const [eventMenu, setEventMenu] = useState<{
    event: CentreEvent;
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);
  const [deleteConfirmEvent, setDeleteConfirmEvent] = useState<CentreEvent | null>(null);

  const [rsvpModalEvent, setRsvpModalEvent] = useState<CentreEvent | null>(null);
  const [rsvpSearch, setRsvpSearch] = useState('');
  const [rsvpSegment, setRsvpSegment] = useState<'all' | 'verified' | 'citizens' | 'staff'>('all');
  const [selectedRsvpUserIds, setSelectedRsvpUserIds] = useState<number[]>([]);
  const [showInvitePanel, setShowInvitePanel] = useState(false);
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteUserId, setInviteUserId] = useState<string>('');
  const [inviteNotify, setInviteNotify] = useState(true);
  const [revokeDraft, setRevokeDraft] = useState<{
    mode: 'single' | 'bulk';
    attendee?: EventRsvpAttendee;
    userIds: number[];
    reason: string;
    notifyUsers: boolean;
  } | null>(null);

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

  const rsvpsQuery = useQuery({
    queryKey: ['admin-event-rsvps', rsvpModalEvent?.id ?? null],
    enabled: Boolean(rsvpModalEvent && user && hasMonitorAccess && isOnline),
    queryFn: () => api.getAdminEventRsvps(rsvpModalEvent!.id),
    refetchInterval: 15000,
  });

  const activeModalEvent = rsvpsQuery.data?.event || rsvpModalEvent;
  const rsvpAttendees = rsvpsQuery.data?.rsvps || [];

  const allAdminEvents = adminEventsQuery.data?.events || [];
  const customChatrooms = data?.customChatrooms || [];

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
    setEventFormError(null);
  };

  const focusEventForm = () => {
    window.setTimeout(() => {
      eventFormRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      eventTitleInputRef.current?.focus({preventScroll: true});
    }, 60);
  };

  const openCreateEvent = () => {
    resetEventForm();
    setShowEventForm(true);
    focusEventForm();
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
    setEventFormError(null);
    setShowEventForm(true);
    focusEventForm();
  };

  useEffect(() => {
    if (isAuthLoading || !canManageEvents || search.create !== '1') return;
    if (handledCreateSearchRef.current) return;
    handledCreateSearchRef.current = true;
    openCreateEvent();
    void navigate({to: '/admin/events', search: {}, replace: true});
  }, [isAuthLoading, canManageEvents, search.create, navigate]);

  useEffect(() => {
    if (!showEventForm || editingEvent) return;
    const defaultLocation = data?.branding?.centerLocation || data?.branding?.centerName || '';
    if (!defaultLocation) return;
    setEventForm((prev) => (prev.location.trim() ? prev : {...prev, location: defaultLocation}));
  }, [showEventForm, editingEvent, data?.branding?.centerLocation, data?.branding?.centerName]);

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageEvents) return;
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
    if (eventCoverFile) form.append('coverImage', eventCoverFile);

    if (editingEvent) {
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
        setShowEventForm(false);
        resetEventForm();
      }
    } else {
      form.append('announceInGeneral', String(eventForm.announceInGeneral));
      const ok = await runAction(
        'create-event',
        async () => {
          await api.createEvent(form);
          await refreshAll();
          return 'Event created.';
        },
        'Failed to create event',
      );
      if (ok) {
        setShowEventForm(false);
        resetEventForm();
      }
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
          setShowEventForm(false);
          resetEventForm();
        }
        if (rsvpModalEvent?.id === ev.id) {
          setRsvpModalEvent(null);
        }
        await refreshAll();
        return 'Event deleted.';
      },
      'Failed to delete event',
    );

  const openRsvpModal = (ev: CentreEvent) => {
    setRsvpModalEvent(ev);
    setRsvpSearch('');
    setRsvpSegment('all');
    setSelectedRsvpUserIds([]);
    setShowInvitePanel(false);
    setInviteSearch('');
    setInviteUserId('');
    setInviteNotify(true);
    setRevokeDraft(null);
  };

  const refreshRsvpQueries = async (eventId: number) => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-event-rsvps', eventId]}),
      queryClient.invalidateQueries({queryKey: ['admin-event-rsvps']}),
      refreshAll(),
    ]);
  };

  const filteredRsvpAttendees = useMemo(() => {
    const q = rsvpSearch.trim().toLowerCase();
    return rsvpAttendees.filter((a) => {
      if (rsvpSegment === 'verified' && a.nationalIdStatus !== 'verified') return false;
      if (rsvpSegment === 'citizens' && a.role !== 'citizen') return false;
      if (rsvpSegment === 'staff' && a.role === 'citizen') return false;
      if (!q) return true;
      return [
        a.name,
        a.email,
        a.phone,
        a.nationalId,
        a.location,
        a.departmentName || '',
        a.departmentShortCode || '',
        a.role,
      ].some((v) => v.toLowerCase().includes(q));
    });
  }, [rsvpAttendees, rsvpSearch, rsvpSegment]);

  const invitableUsers = useMemo(() => {
    if (!showInvitePanel) return [];
    const existingIds = new Set(rsvpAttendees.map((a) => a.userId));
    const q = inviteSearch.trim().toLowerCase();
    return (data?.users || [])
      .filter((u) => !u.isBlocked && !existingIds.has(u.id))
      .filter((u) => {
        if (!q) return true;
        return [u.name, u.email, u.phone || '', u.nationalId || '', u.location || ''].some((v) =>
          v.toLowerCase().includes(q),
        );
      })
      .slice(0, 60);
  }, [showInvitePanel, data?.users, rsvpAttendees, inviteSearch]);

  const handleAddEventInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageEvents || !activeModalEvent) return;
    const parsedId = Number(inviteUserId);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      toast.error('Select a person to invite.');
      return;
    }
    const ok = await runAction(
      `rsvp-invite-${activeModalEvent.id}`,
      async () => {
        await api.addAdminEventRsvp(activeModalEvent.id, {
          userId: parsedId,
          notifyUser: inviteNotify,
        });
        await refreshRsvpQueries(activeModalEvent.id);
        return 'Attendee added to event list.';
      },
      'Failed to add attendee',
    );
    if (ok) {
      setInviteUserId('');
      setInviteSearch('');
      setShowInvitePanel(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!canManageEvents || !activeModalEvent || !revokeDraft) return;
    const reason = revokeDraft.reason.trim();
    if (revokeDraft.mode === 'single' && revokeDraft.attendee) {
      const target = revokeDraft.attendee;
      const ok = await runAction(
        `rsvp-revoke-${target.userId}`,
        async () => {
          await api.revokeAdminEventRsvp(activeModalEvent.id, target.userId, {
            reason: reason || undefined,
            notifyUser: revokeDraft.notifyUsers,
          });
          await refreshRsvpQueries(activeModalEvent.id);
          return `Revoked RSVP for ${target.name}.`;
        },
        'Failed to revoke invite',
      );
      if (ok) {
        setSelectedRsvpUserIds((prev) => prev.filter((id) => id !== target.userId));
        setRevokeDraft(null);
      }
      return;
    }

    if (revokeDraft.mode === 'bulk' && revokeDraft.userIds.length > 0) {
      const idsToRevoke = revokeDraft.userIds;
      const ok = await runAction(
        `rsvp-bulk-revoke-${activeModalEvent.id}`,
        async () => {
          const res = await api.bulkRevokeAdminEventRsvps(activeModalEvent.id, {
            userIds: idsToRevoke,
            reason: reason || undefined,
            notifyUsers: revokeDraft.notifyUsers,
          });
          await refreshRsvpQueries(activeModalEvent.id);
          return `Revoked ${res.revokedCount} invite${res.revokedCount === 1 ? '' : 's'}.`;
        },
        'Failed to revoke selected invites',
      );
      if (ok) {
        setSelectedRsvpUserIds([]);
        setRevokeDraft(null);
      }
    }
  };

  const exportRsvpsCsv = () => {
    if (!activeModalEvent || filteredRsvpAttendees.length === 0) return;
    const sanitizeCsvCell = (val: unknown): string => {
      const raw = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Name',
      'Email',
      'Phone',
      'National ID',
      'ID Kind',
      'ID Verification',
      'Role',
      'Department',
      'Location',
      'Account Status',
      'RSVP Timestamp',
    ];
    const rows = filteredRsvpAttendees.map((a) => [
      a.name,
      a.email,
      a.phone,
      a.nationalId,
      a.nationalIdKind || '',
      a.nationalIdStatus,
      a.role,
      a.departmentName || '',
      a.location,
      a.isBlocked ? 'Blocked' : a.isLocked ? 'Locked' : 'Active',
      a.rsvpedAt,
    ]);
    const csv = [headers, ...rows]
      .map((cols) => cols.map(sanitizeCsvCell).join(','))
      .join('\r\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSlug = activeModalEvent.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    a.download = `${safeSlug || 'event'}-rsvps.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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
              <button
                type="button"
                aria-expanded={showEventForm}
                onClick={() => {
                  if (showEventForm) {
                    setShowEventForm(false);
                    resetEventForm();
                  } else {
                    openCreateEvent();
                  }
                }}
                className={
                  showEventForm
                    ? ADMIN_ROW_NEUTRAL
                    : `${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`
                }
              >
                {showEventForm ? (
                  <X className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>{showEventForm ? 'Close composer' : 'Create event'}</span>
              </button>
            )
          }
        >
          {canManageEvents && showEventForm && (
            <form
              ref={eventFormRef}
              onSubmit={(e) => void handleSaveEvent(e)}
              className="border-b border-neutral-200 py-6 dark:border-neutral-800"
            >
              <div className="grid items-start gap-8 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  <div>
                    <h3 className="font-display text-lg font-bold text-black dark:text-white">
                      {editingEvent
                        ? `Edit event: ${editingEvent.title}`
                        : 'New Huduma Centre event'}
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
                      hint="Separate multiple items with commas or short phrases."
                      className="sm:col-span-2"
                    >
                      <Input
                        placeholder="Original National ID, KRA PIN certificate, birth certificate copy"
                        value={eventForm.requirements}
                        onChange={(e) =>
                          setEventForm((p) => ({...p, requirements: e.target.value}))
                        }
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
                    {!editingEvent &&
                      eventForm.isPublished &&
                      customChatrooms.some((r) => r.isGeneral && !r.isBlocked) && (
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                          <input
                            type="checkbox"
                            checked={eventForm.announceInGeneral}
                            onChange={(e) =>
                              setEventForm((p) => ({
                                ...p,
                                announceInGeneral: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                          />
                          <span>Also announce in #general lobby</span>
                        </label>
                      )}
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
                      onClick={() => {
                        setShowEventForm(false);
                        resetEventForm();
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={
                        isBusy('create-event') ||
                        Boolean(editingEvent && isBusy(`event-${editingEvent.id}`)) ||
                        !isOnline
                      }
                    >
                      {editingEvent ? 'Save changes' : 'Create event'}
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
            <AdminEmptyState>Loading events…</AdminEmptyState>
          ) : filteredAdminEvents.length === 0 ? (
            <AdminEmptyState>
              {allAdminEvents.length === 0 ? (
                <div className="space-y-3">
                  <p>No centre events scheduled yet.</p>
                  {canManageEvents && !showEventForm && (
                    <button
                      type="button"
                      onClick={openCreateEvent}
                      className={ADMIN_ROW_NEUTRAL}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create event</span>
                    </button>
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
                        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                          <button
                            type="button"
                            onClick={() => openRsvpModal(ev)}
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
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openRsvpModal(ev)}
                        className={ADMIN_ROW_NEUTRAL}
                      >
                        <Users className="h-3.5 w-3.5" aria-hidden />
                        <span>RSVPs</span>
                      </button>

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
            onSelect: () => openRsvpModal(ev),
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

      {/* Event RSVPs & Invites management dialog */}
      <Dialog
        open={Boolean(rsvpModalEvent)}
        onOpenChange={(open) => {
          if (!open) {
            setRsvpModalEvent(null);
            setRevokeDraft(null);
            setShowInvitePanel(false);
          }
        }}
        maxWidthClassName="max-w-3xl"
      >
        {activeModalEvent && (() => {
          const cal = getEventCalendarParts(activeModalEvent.eventDate);
          const timeLabel = formatEventTimeWindow(activeModalEvent);
          const isFull =
            typeof activeModalEvent.capacity === 'number' &&
            activeModalEvent.capacity > 0 &&
            rsvpAttendees.length >= activeModalEvent.capacity;
          const visibleIds = filteredRsvpAttendees.map((a) => a.userId);
          const allVisibleSelected =
            visibleIds.length > 0 &&
            visibleIds.every((id) => selectedRsvpUserIds.includes(id));

          return (
            <>
              <DialogHeader onClose={() => setRsvpModalEvent(null)}>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{activeModalEvent.title}</span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-neutral-500 dark:text-neutral-400">
                    {rsvpAttendees.length}
                    {activeModalEvent.capacity ? ` / ${activeModalEvent.capacity}` : ''} attending
                  </span>
                </DialogTitle>
                <DialogDescription>
                  {[
                    cal.fullDate,
                    timeLabel,
                    activeModalEvent.location,
                    activeModalEvent.isCancelled ? 'Cancelled event' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </DialogDescription>
              </DialogHeader>

              <DialogBody className="space-y-4">
                {/* Search, filter & action controls */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                    <Input
                      type="search"
                      value={rsvpSearch}
                      onChange={(e) => setRsvpSearch(e.target.value)}
                      placeholder="Search name, email, phone, ID or location"
                      className="w-full py-1.5 pl-8 pr-3 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      role="group"
                      aria-label="Filter attendees"
                      className="inline-flex items-center gap-0.5 rounded-lg bg-neutral-100 p-0.5 dark:bg-neutral-800"
                    >
                      {(
                        [
                          {id: 'all', label: 'All'},
                          {id: 'verified', label: 'Verified ID'},
                          {id: 'citizens', label: 'Citizens'},
                          {id: 'staff', label: 'Staff'},
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRsvpSegment(tab.id)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${ADMIN_FOCUS_RING} ${
                            rsvpSegment === tab.id
                              ? 'bg-white text-black shadow-2xs dark:bg-neutral-900 dark:text-white'
                              : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={exportRsvpsCsv}
                      disabled={filteredRsvpAttendees.length === 0}
                      className={ADMIN_ROW_NEUTRAL}
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />
                      <span>Export CSV</span>
                    </button>

                    {canManageEvents && !activeModalEvent.isCancelled && (
                      <button
                        type="button"
                        onClick={() => setShowInvitePanel((v) => !v)}
                        disabled={isFull || !isOnline}
                        title={isFull ? 'Event has reached capacity' : undefined}
                        className={
                          showInvitePanel
                            ? ADMIN_ROW_NEUTRAL
                            : `${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`
                        }
                      >
                        {showInvitePanel ? (
                          <X className="h-3.5 w-3.5" aria-hidden />
                        ) : (
                          <UserPlus className="h-3.5 w-3.5" aria-hidden />
                        )}
                        <span>{showInvitePanel ? 'Close invite' : 'Invite person'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Invite / add existing user panel */}
                {canManageEvents && showInvitePanel && !activeModalEvent.isCancelled && (
                  <form
                    onSubmit={(e) => void handleAddEventInvite(e)}
                    className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-950/60"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-black dark:text-white">
                        Directly invite or add an existing user
                      </span>
                      <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        Blocked accounts and current attendees are excluded.
                      </span>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <Input
                        type="search"
                        value={inviteSearch}
                        onChange={(e) => setInviteSearch(e.target.value)}
                        placeholder="Filter people by name, email or ID"
                        className="px-3 py-1.5 text-xs"
                      />
                      <Select
                        value={inviteUserId}
                        onChange={(e) => setInviteUserId(e.target.value)}
                        className="px-3 py-1.5 text-xs"
                      >
                        <option value="">
                          {invitableUsers.length === 0
                            ? 'No eligible users found'
                            : `Select person (${invitableUsers.length})`}
                        </option>
                        {invitableUsers.map((u) => (
                          <option key={u.id} value={String(u.id)}>
                            {u.name} · {u.email}
                            {u.role !== 'citizen' ? ` (${u.role})` : ''}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                        <input
                          type="checkbox"
                          checked={inviteNotify}
                          onChange={(e) => setInviteNotify(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-neutral-300 accent-red-600"
                        />
                        <span>Send push & email invitation notice</span>
                      </label>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={
                          !inviteUserId ||
                          isBusy(`rsvp-invite-${activeModalEvent.id}`) ||
                          !isOnline
                        }
                      >
                        <UserPlus className="h-3.5 w-3.5" aria-hidden />
                        <span>Add invite</span>
                      </Button>
                    </div>
                  </form>
                )}

                {/* Bulk selection bar */}
                {canManageEvents && filteredRsvpAttendees.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-y border-neutral-200/80 py-2 text-xs dark:border-neutral-800">
                    <div className="flex items-center gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-neutral-700 dark:text-neutral-300">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedRsvpUserIds((prev) =>
                                Array.from(new Set([...prev, ...visibleIds])),
                              );
                            } else {
                              setSelectedRsvpUserIds((prev) =>
                                prev.filter((id) => !visibleIds.includes(id)),
                              );
                            }
                          }}
                          className="h-3.5 w-3.5 rounded border-neutral-300 accent-red-600"
                        />
                        <span>Select all visible ({filteredRsvpAttendees.length})</span>
                      </label>
                      {selectedRsvpUserIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedRsvpUserIds([])}
                          className="font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                        >
                          Clear ({selectedRsvpUserIds.length})
                        </button>
                      )}
                    </div>

                    {selectedRsvpUserIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setRevokeDraft({
                            mode: 'bulk',
                            userIds: selectedRsvpUserIds,
                            reason: '',
                            notifyUsers: true,
                          })
                        }
                        className={ADMIN_ROW_DANGER}
                      >
                        <UserX className="h-3.5 w-3.5" aria-hidden />
                        <span>Revoke selected ({selectedRsvpUserIds.length})</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Confirm revoke bar (single or bulk) */}
                {canManageEvents && revokeDraft && (
                  <div
                    role="region"
                    aria-label="Confirm invite revocation"
                    className="space-y-3 rounded-xl border border-red-200 bg-red-50/70 p-3.5 dark:border-red-900/70 dark:bg-red-950/30"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-red-900 dark:text-red-200">
                          {revokeDraft.mode === 'single' && revokeDraft.attendee
                            ? `Revoke invite for ${revokeDraft.attendee.name}?`
                            : `Revoke ${revokeDraft.userIds.length} selected event invites?`}
                        </div>
                        <p className="mt-0.5 text-[11px] text-red-800/80 dark:text-red-300/80">
                          {revokeDraft.mode === 'single' && revokeDraft.attendee
                            ? `${revokeDraft.attendee.email} will be removed from the attendee list.`
                            : 'These attendees will be removed from the event roster.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRevokeDraft(null)}
                        aria-label="Cancel revocation"
                        className="rounded p-1 text-red-700 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/40"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <Input
                      value={revokeDraft.reason}
                      maxLength={300}
                      onChange={(e) =>
                        setRevokeDraft((prev) =>
                          prev ? {...prev, reason: e.target.value} : null,
                        )
                      }
                      placeholder="Optional reason (recorded in audit log and notification)"
                      className="bg-white px-3 py-1.5 text-xs dark:bg-neutral-900"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-red-900 dark:text-red-200">
                        <input
                          type="checkbox"
                          checked={revokeDraft.notifyUsers}
                          onChange={(e) =>
                            setRevokeDraft((prev) =>
                              prev ? {...prev, notifyUsers: e.target.checked} : null,
                            )
                          }
                          className="h-3.5 w-3.5 rounded border-red-300 accent-red-600"
                        />
                        <span>Notify affected attendee(s) via push & email</span>
                      </label>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setRevokeDraft(null)}
                          className={ADMIN_ROW_NEUTRAL}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmRevoke()}
                          disabled={
                            !isOnline ||
                            isBusy(`rsvp-bulk-revoke-${activeModalEvent.id}`) ||
                            Boolean(
                              revokeDraft.attendee &&
                                isBusy(`rsvp-revoke-${revokeDraft.attendee.userId}`),
                            )
                          }
                          className={ADMIN_ROW_SOLID_DANGER}
                        >
                          <UserX className="h-3.5 w-3.5" aria-hidden />
                          <span>Confirm revoke</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Attendee list */}
                {rsvpsQuery.isLoading ? (
                  <AdminEmptyState>Loading RSVP attendee details…</AdminEmptyState>
                ) : rsvpsQuery.isError ? (
                  <AdminEmptyState>
                    <div className="space-y-2.5">
                      <p>Could not load attendee details for this event.</p>
                      <button
                        type="button"
                        onClick={() => void rsvpsQuery.refetch()}
                        className={ADMIN_ROW_NEUTRAL}
                      >
                        Retry
                      </button>
                    </div>
                  </AdminEmptyState>
                ) : filteredRsvpAttendees.length === 0 ? (
                  <AdminEmptyState>
                    {rsvpAttendees.length === 0
                      ? 'No citizens or staff have RSVPed to this event yet.'
                      : 'No attendees match your search or filter.'}
                  </AdminEmptyState>
                ) : (
                  <ul className="divide-y divide-neutral-200/70 border-y border-neutral-200/70 dark:divide-neutral-800/70 dark:border-neutral-800/70">
                    {filteredRsvpAttendees.map((att) => {
                      const isSelected = selectedRsvpUserIds.includes(att.userId);
                      const revokingThis = isBusy(`rsvp-revoke-${att.userId}`);
                      const rsvpDate = new Date(att.rsvpedAt);
                      const rsvpTimeFormatted = Number.isNaN(rsvpDate.getTime())
                        ? att.rsvpedAt
                        : rsvpDate.toLocaleString(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          });

                      return (
                        <li
                          key={att.rsvpId}
                          className={`flex flex-col gap-3 py-3.5 sm:flex-row sm:items-start sm:justify-between ${
                            isSelected ? 'bg-red-50/40 dark:bg-red-950/15' : ''
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            {canManageEvents && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                aria-label={`Select ${att.name}`}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedRsvpUserIds((prev) =>
                                      prev.includes(att.userId) ? prev : [...prev, att.userId],
                                    );
                                  } else {
                                    setSelectedRsvpUserIds((prev) =>
                                      prev.filter((id) => id !== att.userId),
                                    );
                                  }
                                }}
                                className="mt-2 h-3.5 w-3.5 shrink-0 rounded border-neutral-300 accent-red-600"
                              />
                            )}
                            <UserAvatar
                              name={att.name}
                              color={att.avatarColor}
                              src={att.avatarUrl}
                              size="sm"
                              className="mt-0.5 shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                <span className="text-sm font-bold text-black dark:text-white">
                                  {att.name}
                                </span>
                                <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                                  {att.role === 'department' && att.departmentShortCode
                                    ? `Officer · ${att.departmentShortCode}`
                                    : att.role === 'admin'
                                      ? 'Primary admin'
                                      : att.role === 'manager'
                                        ? 'Manager'
                                        : 'Citizen'}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                    att.nationalIdStatus === 'verified'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : att.nationalIdStatus === 'pending_review'
                                        ? 'text-amber-700 dark:text-amber-300'
                                        : att.nationalIdStatus === 'rejected'
                                          ? 'text-red-600 dark:text-red-400'
                                          : 'text-neutral-500 dark:text-neutral-400'
                                  }`}
                                >
                                  {att.nationalIdStatus === 'verified' ? (
                                    <CheckCircle2 className="h-3 w-3" aria-hidden />
                                  ) : (
                                    <Clock className="h-3 w-3" aria-hidden />
                                  )}
                                  <span>
                                    {att.nationalIdStatus === 'verified'
                                      ? 'Verified ID'
                                      : att.nationalIdStatus === 'pending_review'
                                        ? 'ID pending'
                                        : att.nationalIdStatus === 'rejected'
                                          ? 'ID rejected'
                                          : 'ID unverified'}
                                  </span>
                                </span>
                                {(att.isBlocked || att.isLocked) && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                                    <ShieldAlert className="h-3 w-3" aria-hidden />
                                    <span>{att.isBlocked ? 'Blocked' : 'Locked'}</span>
                                  </span>
                                )}
                              </div>

                              <div className="grid gap-x-4 gap-y-1 text-xs text-neutral-600 sm:grid-cols-2 dark:text-neutral-400">
                                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                                  <Mail className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                                  <span className="truncate">{att.email}</span>
                                </span>
                                <span className="inline-flex min-w-0 items-center gap-1.5 font-mono tabular-nums">
                                  <Phone className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                                  <span>{att.phone || 'No phone on file'}</span>
                                </span>
                                <span className="inline-flex min-w-0 items-center gap-1.5 font-mono tabular-nums">
                                  <IdCard className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                                  <span>
                                    {att.nationalId
                                      ? `${att.nationalId}${att.nationalIdKind ? ` (${att.nationalIdKind})` : ''}`
                                      : 'No ID number'}
                                  </span>
                                </span>
                                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                                  <MapPin className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                                  <span className="truncate">
                                    {att.location || 'Location not set'}
                                  </span>
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                                <span className="font-mono tabular-nums">
                                  RSVPed {rsvpTimeFormatted}
                                </span>
                                <span>
                                  {att.hasFaceReference
                                    ? 'Face biometric enrolled'
                                    : 'No face biometric'}
                                </span>
                                {att.departmentName && <span>Dept: {att.departmentName}</span>}
                              </div>
                            </div>
                          </div>

                          {canManageEvents && (
                            <div className="flex shrink-0 items-center justify-end sm:pt-0.5">
                              <button
                                type="button"
                                disabled={revokingThis || !isOnline}
                                onClick={() =>
                                  setRevokeDraft({
                                    mode: 'single',
                                    attendee: att,
                                    userIds: [att.userId],
                                    reason: '',
                                    notifyUsers: true,
                                  })
                                }
                                className={ADMIN_ROW_DANGER}
                              >
                                <UserX className="h-3.5 w-3.5" aria-hidden />
                                <span>{revokingThis ? 'Revoking…' : 'Revoke'}</span>
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </DialogBody>

              <DialogFooter className="justify-between">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {isReadOnlyManager
                    ? 'Read-only view · Revoking or adding invites requires events management permission.'
                    : 'Revoked invites are logged in the compliance audit log.'}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRsvpModalEvent(null)}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          );
        })()}
      </Dialog>
    </AdminLayout>
  );
};
