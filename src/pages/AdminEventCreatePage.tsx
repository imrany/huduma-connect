import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {MapPin, Plus} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_ACCENT_SWATCHES,
  ADMIN_EVENT_CATEGORIES,
  ADMIN_FIELD,
  ADMIN_ROW_NEUTRAL,
  AdminField,
} from '../components/AdminUiPrimitives.tsx';
import {
  EventGalleryManager,
  type QueuedGalleryItem,
} from '../components/events/EventGalleryManager.tsx';
import {
  EventSponsorsPicker,
  SponsorMiniAvatar,
} from '../components/events/EventSponsorsPicker.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {RequirementsAutocompleteInput} from '../components/RequirementsAutocompleteInput.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {
  useAdminActions,
  useAdminGuard,
  useAdminOverviewQuery,
  useAdminRefresh,
} from '../lib/adminHelpers.ts';
import {api, type EventCategory} from '../lib/api.ts';
import {
  formatEventTimeWindow,
  getEventCalendarParts,
  todayIsoDate,
} from '../lib/events.ts';
import {hasAdminRight} from '../lib/permissions.ts';

export const AdminEventCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();
  const {ready, isOnline} = useAdminGuard('canManageEvents');
  const {data} = useAdminOverviewQuery(ready);
  const refreshAll = useAdminRefresh();
  const {isBusy, runAction} = useAdminActions();
  const canManageSponsors = hasAdminRight(user, 'canManageSettings');

  const sponsorOptionsQuery = useQuery({
    queryKey: ['event-sponsor-options'],
    enabled: Boolean(ready && isOnline),
    queryFn: () => api.getEventSponsorOptions(),
    staleTime: 60_000,
  });

  const titleInputRef = useRef<HTMLInputElement | null>(null);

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
  const [queuedGallery, setQueuedGallery] = useState<QueuedGalleryItem[]>([]);
  const queuedGalleryRef = useRef<QueuedGalleryItem[]>([]);
  const [selectedSponsorIds, setSelectedSponsorIds] = useState<number[]>([]);
  const [eventFormError, setEventFormError] = useState<string | null>(null);

  useEffect(() => {
    queuedGalleryRef.current = queuedGallery;
  }, [queuedGallery]);

  useEffect(() => {
    return () => {
      queuedGalleryRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (!eventCoverFile) {
      setEventCoverPreview(null);
      return;
    }
    const url = URL.createObjectURL(eventCoverFile);
    setEventCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [eventCoverFile]);

  useEffect(() => {
    const defaultLocation = data?.branding?.centerLocation || data?.branding?.centerName || '';
    if (!defaultLocation) return;
    setEventForm((prev) => (prev.location.trim() ? prev : {...prev, location: defaultLocation}));
  }, [data?.branding?.centerLocation, data?.branding?.centerName]);

  useEffect(() => {
    if (!ready) return;
    window.setTimeout(() => {
      titleInputRef.current?.focus({preventScroll: true});
    }, 60);
  }, [ready]);

  const sponsorOptions = sponsorOptionsQuery.data?.sponsors || [];
  const selectedSponsors = useMemo(() => {
    const byId = new Map(sponsorOptions.map((sp) => [sp.id, sp]));
    return selectedSponsorIds
      .map((id) => byId.get(id))
      .filter((sp): sp is (typeof sponsorOptions)[number] => Boolean(sp));
  }, [sponsorOptions, selectedSponsorIds]);

  const customChatrooms = data?.customChatrooms || [];
  const linkableChannels = useMemo(
    () => [
      ...(data?.departments || []).filter((d) => d.isApproved !== false && !d.isBlocked),
      ...customChatrooms.filter((r) => !r.isBlocked),
    ],
    [data?.departments, customChatrooms],
  );

  if (!ready) return null;

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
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
    form.append('announceInGeneral', String(eventForm.announceInGeneral));
    form.append('sponsorIds', JSON.stringify(selectedSponsorIds));
    if (eventCoverFile) form.append('coverImage', eventCoverFile);

    const ok = await runAction(
      'create-event',
      async () => {
        const created = await api.createEvent(form);
        if (queuedGallery.length > 0 && created.event?.id) {
          for (let i = 0; i < queuedGallery.length; i += 10) {
            const batch = queuedGallery.slice(i, i + 10);
            const gForm = new FormData();
            batch.forEach((item) => gForm.append('images', item.file));
            gForm.append(
              'captions',
              JSON.stringify(batch.map((item) => item.caption.trim())),
            );
            await api.uploadEventGalleryImages(created.event.id, gForm);
          }
          queuedGallery.forEach((item) => URL.revokeObjectURL(item.previewUrl));
          setQueuedGallery([]);
        }
        await refreshAll();
        return queuedGallery.length > 0
          ? `Event created with ${queuedGallery.length} gallery ${queuedGallery.length === 1 ? 'photo' : 'photos'}.`
          : 'Event created.';
      },
      'Failed to create event',
    );
    if (ok) {
      void navigate({to: '/admin/events'});
    }
  };

  const cal = getEventCalendarParts(eventForm.eventDate);
  const timeLabel = formatEventTimeWindow({
    isAllDay: eventForm.isAllDay,
    startTime: eventForm.startTime,
    endTime: eventForm.endTime,
  });

  return (
    <AdminLayout
      title="Create event"
      description="Schedule outreach clinics, town halls, mobile desks, and service notices displayed on the centre page and workspace."
      breadcrumbs={[
        {label: 'Operations'},
        {label: 'Events', to: '/admin/events'},
        {label: 'Create event'},
      ]}
    >
      <form
        onSubmit={(e) => void handleCreateEvent(e)}
        className="border-t border-neutral-200 pt-6 dark:border-neutral-800"
      >
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label="Event title *" className="sm:col-span-2">
                <Input
                  ref={titleInputRef}
                  required
                  placeholder="e.g. Saturday Huduma Mashinani Passport & ID Clinic"
                  value={eventForm.title}
                  onChange={(e) => setEventForm((p) => ({...p, title: e.target.value}))}
                  className={`${ADMIN_FIELD} min-w-0`}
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
                  className={`${ADMIN_FIELD} min-w-0`}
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
                  onChange={(e) => setEventForm((p) => ({...p, eventDate: e.target.value}))}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <div className="sm:col-span-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={eventForm.isAllDay}
                    onChange={(e) => setEventForm((p) => ({...p, isAllDay: e.target.checked}))}
                    className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600"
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
                      onChange={(e) => setEventForm((p) => ({...p, startTime: e.target.value}))}
                      className={`${ADMIN_FIELD} min-w-0`}
                    />
                  </AdminField>
                  <AdminField label="End time">
                    <Input
                      type="time"
                      value={eventForm.endTime}
                      onChange={(e) => setEventForm((p) => ({...p, endTime: e.target.value}))}
                      className={`${ADMIN_FIELD} min-w-0`}
                    />
                  </AdminField>
                </>
              )}

              <AdminField label="Venue / location" className="sm:col-span-2">
                <Input
                  placeholder={data?.branding?.centerLocation || 'Main Huduma Centre Courtyard'}
                  value={eventForm.location}
                  onChange={(e) => setEventForm((p) => ({...p, location: e.target.value}))}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Linked service room (optional)">
                <Select
                  value={eventForm.linkedChannelId}
                  onChange={(e) =>
                    setEventForm((p) => ({...p, linkedChannelId: e.target.value}))
                  }
                  className={`${ADMIN_FIELD} min-w-0`}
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
                  onChange={(e) => setEventForm((p) => ({...p, capacity: e.target.value}))}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Event description / details" className="sm:col-span-2">
                <Textarea
                  rows={3}
                  placeholder="Explain what services or briefings will happen during this event."
                  value={eventForm.summary}
                  onChange={(e) => setEventForm((p) => ({...p, summary: e.target.value}))}
                  className={`${ADMIN_FIELD} min-w-0`}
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
                  onChange={(val) => setEventForm((p) => ({...p, requirements: val}))}
                  category={eventForm.category}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <div className="min-w-0 sm:col-span-2">
                <span className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Accent color
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {ADMIN_ACCENT_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setEventForm((p) => ({...p, accentColor: swatch}))}
                      aria-label={`Select accent color ${swatch}`}
                      style={{backgroundColor: swatch}}
                      className={`h-8 w-8 rounded-md transition sm:h-7 sm:w-7 ${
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
                    onChange={(e) => setEventForm((p) => ({...p, accentColor: e.target.value}))}
                    className="h-8 w-11 cursor-pointer rounded border border-neutral-300 bg-white p-0.5 sm:h-7 sm:w-10 dark:border-neutral-700 dark:bg-neutral-900"
                  />
                </div>
              </div>

              <ImagePickerDropzone
                className="min-w-0 sm:col-span-2"
                label="Cover photo or poster banner (optional)"
                file={eventCoverFile}
                previewUrl={eventCoverPreview}
                previewAlt="Event cover preview"
                emptyTitle="Upload event cover image (optional)"
                emptyDescription="Drag & drop, paste, or browse (PNG, JPG, WEBP under 5 MB)."
                filledDescription="Click, paste, or drop a new image to replace."
                onSelectFile={(f) => setEventCoverFile(f)}
                onRemove={() => setEventCoverFile(null)}
                onError={(msg) => setEventFormError(msg)}
              />

              <EventGalleryManager
                queuedItems={queuedGallery}
                onQueuedChange={setQueuedGallery}
                disabled={isBusy('create-event') || !isOnline}
                onError={(msg) => setEventFormError(msg)}
              />

              <EventSponsorsPicker
                className="sm:col-span-2"
                options={sponsorOptions}
                selectedIds={selectedSponsorIds}
                onChange={setSelectedSponsorIds}
                loading={sponsorOptionsQuery.isLoading}
                disabled={isBusy('create-event') || !isOnline}
                canManageSponsors={canManageSponsors}
              />
            </div>

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap sm:gap-x-6">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                <input
                  type="checkbox"
                  checked={eventForm.isPublished}
                  onChange={(e) => setEventForm((p) => ({...p, isPublished: e.target.checked}))}
                  className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600"
                />
                <span>Published on Huduma Centre page</span>
              </label>
              {eventForm.isPublished &&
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
                      className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600"
                    />
                    <span>Also announce in #general lobby</span>
                  </label>
                )}
            </div>
          </div>

          {/* Live citizen preview */}
          <div className="min-w-0 lg:col-span-5 lg:row-span-2 lg:sticky lg:top-6">
            <div className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Citizen preview
            </div>
            <article className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
              <div className="h-1 w-full" style={{backgroundColor: eventForm.accentColor}} />
              {eventCoverPreview && (
                <MediaImage
                  src={eventCoverPreview}
                  alt=""
                  wrapperClassName="aspect-[16/9] w-full border-b border-neutral-200 dark:border-neutral-800"
                  className="h-full w-full object-cover"
                />
              )}
              <div className="p-4 sm:p-5">
                <div className="flex items-start gap-3 sm:gap-4">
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
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      <span style={{color: eventForm.accentColor}}>{eventForm.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{timeLabel}</span>
                      {!eventForm.isPublished && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Draft</span>
                        </>
                      )}
                    </div>
                    <h4
                      className="mt-1 break-words font-display text-base font-bold text-black dark:text-white"
                      style={{textWrap: 'balance'}}
                    >
                      {eventForm.title.trim() || 'Untitled centre event'}
                    </h4>
                    {(eventForm.location.trim() || data?.branding?.centerLocation) && (
                      <p className="mt-1 flex items-start gap-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 break-words">
                          {eventForm.location.trim() || data?.branding?.centerLocation}
                        </span>
                      </p>
                    )}
                  </div>
                </div>
                {eventForm.summary.trim() && (
                  <p className="mt-3 break-words whitespace-pre-wrap text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                    {eventForm.summary.trim()}
                  </p>
                )}
                {eventForm.requirements.trim() && (
                  <p className="mt-2.5 break-words text-xs text-neutral-600 dark:text-neutral-400">
                    <span className="font-semibold text-black dark:text-white">Bring:</span>{' '}
                    {eventForm.requirements.trim()}
                  </p>
                )}
                {selectedSponsors.length > 0 && (
                  <div className="mt-3 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                    <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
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
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-3 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                  <span className="font-mono tabular-nums">
                    0 attending
                    {eventForm.capacity.trim() ? ` / ${eventForm.capacity.trim()} seats` : ''}
                    {queuedGallery.length > 0
                      ? ` · ${queuedGallery.length} ${queuedGallery.length === 1 ? 'photo' : 'photos'}`
                      : ''}
                  </span>
                  <span className="font-semibold text-black dark:text-white">Going · .ics</span>
                </div>
              </div>
            </article>
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-7">
            {eventFormError && (
              <div
                role="alert"
                className="rounded-lg bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
              >
                {eventFormError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-neutral-200 pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end dark:border-neutral-800">
              <Link
                to="/admin/events"
                className={`${ADMIN_ROW_NEUTRAL} w-full justify-center sm:w-auto`}
              >
                Cancel
              </Link>
              <Button
                type="submit"
                size="sm"
                disabled={isBusy('create-event') || !isOnline}
                className="w-full justify-center sm:w-auto"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isBusy('create-event') ? 'Creating…' : 'Create event'}</span>
              </Button>
            </div>
          </div>
        </div>
      </form>
    </AdminLayout>
  );
};
