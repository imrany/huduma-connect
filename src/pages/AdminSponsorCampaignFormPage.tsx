import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams, useSearch} from '@tanstack/react-router';
import {Megaphone, Save, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_ROW_NEUTRAL,
  AdminField,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {useAdminGuard} from '../lib/adminHelpers.ts';
import {
  api,
  type AdAudienceSegment,
  type AdDateMode,
  type AdDaypart,
  type AdEventMode,
  type AdPlacement,
} from '../lib/api.ts';
import {
  DATE_MODE_OPTIONS,
  DAYPART_OPTIONS,
  EMPTY_CAMPAIGN_FORM,
  EVENT_MODE_OPTIONS,
  ROOM_TYPE_OPTIONS,
  tierLabel,
  WEEKDAYS,
} from '../lib/sponsorFormConstants.ts';

export const AdminSponsorCampaignFormPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const {ready, isOnline} = useAdminGuard('canManageSettings');

  const {campaignId: rawCampaignId} = useParams({strict: false}) as {campaignId?: string};
  const search = useSearch({strict: false}) as {sponsorId?: number};
  const isEditing = Boolean(rawCampaignId);
  const campaignId = rawCampaignId ? Number(rawCampaignId) : NaN;
  const validCampaignId = !isEditing || (Number.isInteger(campaignId) && campaignId > 0);

  const {data, isLoading, isError} = useQuery({
    queryKey: ['admin-sponsors'],
    enabled: Boolean(ready && isOnline && validCampaignId),
    queryFn: () => api.getAdminSponsors(),
  });

  const sponsors = data?.sponsors ?? [];
  const campaigns = data?.campaigns ?? [];
  const rooms = data?.rooms ?? [];
  const eventsList = data?.events ?? [];
  const holidayCatalog = data?.holidayCatalog ?? [];
  const momentLabels = data?.momentLabels ?? {};
  const audienceOptions = data?.audienceOptions;
  const eventCategories = data?.eventCategories ?? [];

  const editingCampaign = isEditing ? (campaigns.find((c) => c.id === campaignId) ?? null) : null;

  const [form, setForm] = useState(EMPTY_CAMPAIGN_FORM);
  const [initializedKey, setInitializedKey] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    if (isEditing) {
      if (!editingCampaign) return;
      const key = `edit-${editingCampaign.id}`;
      if (initializedKey === key) return;
      setForm({
        sponsorId: String(editingCampaign.sponsorId),
        title: editingCampaign.title,
        headline: editingCampaign.headline,
        body: editingCampaign.body,
        ctaLabel: editingCampaign.ctaLabel || 'Learn more',
        targetUrl: editingCampaign.targetUrl,
        placement: editingCampaign.placement,
        daypart: editingCampaign.daypart,
        startTime: editingCampaign.startTime || '11:30',
        endTime: editingCampaign.endTime || '15:00',
        daysOfWeek:
          editingCampaign.daysOfWeek.length > 0
            ? editingCampaign.daysOfWeek
            : [0, 1, 2, 3, 4, 5, 6],
        targetChannelSlugs: editingCampaign.targetChannelSlugs || [],
        priority: String(editingCampaign.priority ?? 50),
        startDate: editingCampaign.startDate || '',
        endDate: editingCampaign.endDate || '',
        dateMode: editingCampaign.dateMode || 'any',
        targetHolidayKeys: editingCampaign.targetHolidayKeys || [],
        targetMoments: editingCampaign.targetMoments || [],
        includeHolidayEve: Boolean(editingCampaign.includeHolidayEve),
        specificDatesText: (editingCampaign.specificDates || []).join(', '),
        targetAudiences: editingCampaign.targetAudiences || [],
        targetCountiesText: (editingCampaign.targetCounties || []).join(', '),
        targetRoomTypes: editingCampaign.targetRoomTypes || [],
        targetEventMode: editingCampaign.targetEventMode || 'any',
        targetEventIds: editingCampaign.targetEventIds || [],
        targetEventCategories: editingCampaign.targetEventCategories || [],
        boostWhenEventPartner: editingCampaign.boostWhenEventPartner !== false,
        rotationWeight: String(editingCampaign.rotationWeight ?? 1),
        dailyImpressionCap: editingCampaign.dailyImpressionCap
          ? String(editingCampaign.dailyImpressionCap)
          : '',
        contextNote: editingCampaign.contextNote || '',
        isActive: editingCampaign.isActive,
        removeImage: false,
      });
      setImageFile(null);
      setFormError(null);
      setInitializedKey(key);
    } else {
      const requestedSponsorId =
        typeof search.sponsorId === 'number' &&
        sponsors.some((s) => s.id === search.sponsorId)
          ? search.sponsorId
          : undefined;
      const key = `create-${requestedSponsorId ?? 'default'}`;
      if (initializedKey === key) return;
      const defaultSponsorId =
        requestedSponsorId ?? (sponsors.length > 0 ? sponsors[0].id : undefined);
      setForm({
        ...EMPTY_CAMPAIGN_FORM,
        sponsorId: defaultSponsorId ? String(defaultSponsorId) : '',
      });
      setImageFile(null);
      setFormError(null);
      setInitializedKey(key);
    }
  }, [data, isEditing, editingCampaign, search.sponsorId, sponsors, initializedKey]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  if (!ready) return null;

  const toggleWeekday = (day: number) => {
    setForm((prev) => {
      const exists = prev.daysOfWeek.includes(day);
      const next = exists
        ? prev.daysOfWeek.filter((d) => d !== day)
        : [...prev.daysOfWeek, day].sort((a, b) => a - b);
      return {...prev, daysOfWeek: next.length === 0 ? [day] : next};
    });
  };

  const toggleChannelSlug = (slug: string) => {
    setForm((prev) => {
      const exists = prev.targetChannelSlugs.includes(slug);
      return {
        ...prev,
        targetChannelSlugs: exists
          ? prev.targetChannelSlugs.filter((s) => s !== slug)
          : [...prev.targetChannelSlugs, slug],
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sponsorId = Number(form.sponsorId);
    if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
      setFormError('Select a sponsor partner first.');
      return;
    }
    if (!form.title.trim() || !form.headline.trim()) {
      setFormError('Campaign title and headline are required.');
      return;
    }
    const rawTargetUrl = form.targetUrl.trim();
    if (rawTargetUrl && !/^https?:\/\//i.test(rawTargetUrl) && !rawTargetUrl.startsWith('/')) {
      setFormError('Destination URL must start with http://, https://, or /.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append('title', form.title.trim());
      payload.append('headline', form.headline.trim());
      payload.append('body', form.body.trim());
      payload.append('ctaLabel', form.ctaLabel.trim() || 'Learn more');
      payload.append('targetUrl', rawTargetUrl);
      payload.append('placement', form.placement);
      payload.append('daypart', form.daypart);
      if (form.daypart === 'custom') {
        payload.append('startTime', form.startTime);
        payload.append('endTime', form.endTime);
      }
      payload.append(
        'daysOfWeek',
        JSON.stringify(form.daysOfWeek.length > 0 ? form.daysOfWeek : [0, 1, 2, 3, 4, 5, 6]),
      );
      payload.append('targetChannelSlugs', JSON.stringify(form.targetChannelSlugs));
      payload.append('priority', String(Number(form.priority) || 50));
      payload.append('startDate', form.startDate);
      payload.append('endDate', form.endDate);
      payload.append('dateMode', form.dateMode);
      payload.append('targetHolidayKeys', JSON.stringify(form.targetHolidayKeys));
      payload.append('targetMoments', JSON.stringify(form.targetMoments));
      payload.append('includeHolidayEve', String(form.includeHolidayEve));
      payload.append(
        'specificDates',
        JSON.stringify(
          form.specificDatesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      );
      payload.append('targetAudiences', JSON.stringify(form.targetAudiences));
      payload.append(
        'targetCounties',
        JSON.stringify(
          form.targetCountiesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      );
      payload.append('targetRoomTypes', JSON.stringify(form.targetRoomTypes));
      payload.append('targetEventMode', form.targetEventMode);
      payload.append('targetEventIds', JSON.stringify(form.targetEventIds));
      payload.append('targetEventCategories', JSON.stringify(form.targetEventCategories));
      payload.append('boostWhenEventPartner', String(form.boostWhenEventPartner));
      payload.append('rotationWeight', String(Number(form.rotationWeight) || 1));
      payload.append('dailyImpressionCap', form.dailyImpressionCap.trim());
      payload.append('contextNote', form.contextNote.trim());
      payload.append('isActive', String(form.isActive));
      if (imageFile) payload.append('image', imageFile);

      if (editingCampaign) {
        if (form.removeImage) payload.append('removeImage', 'true');
        await api.updateAdminAdCampaign(editingCampaign.id, payload);
        toast.success(`${form.title.trim()} saved.`, {title: 'Campaign updated'});
      } else {
        await api.createAdminAdCampaign(sponsorId, payload);
        toast.success(`${form.title.trim()} is scheduled.`, {title: 'Campaign launched'});
      }

      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
        queryClient.invalidateQueries({queryKey: ['public-partners']}),
        queryClient.invalidateQueries({queryKey: ['chatroom-ad']}),
      ]);
      void navigate({to: '/admin/sponsors', search: {tab: 'campaigns'}});
    } catch (err) {
      setFormError(adminErrorText(err, 'Unable to save campaign.'));
    } finally {
      setSubmitting(false);
    }
  };

  const breadcrumbs = [
    {label: 'Operations'},
    {label: 'Sponsors & ads', to: '/admin/sponsors'},
    {label: isEditing ? (editingCampaign ? `Edit ${editingCampaign.title}` : 'Edit campaign') : 'New ad campaign'},
  ];

  if (!validCampaignId || (!isLoading && isEditing && (isError || !editingCampaign))) {
    return (
      <AdminLayout
        title="Campaign not found"
        description="The requested ad campaign could not be loaded."
        breadcrumbs={breadcrumbs}
        maxWidthClassName="max-w-4xl"
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <Megaphone className="mx-auto mb-2 h-7 w-7 text-neutral-400" aria-hidden />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              {isError
                ? 'Unable to load campaign details right now.'
                : 'This ad campaign may have been removed.'}
            </p>
            <div className="mt-4">
              <Link
                to="/admin/sponsors"
                search={{tab: 'campaigns'}}
                className={ADMIN_ROW_NEUTRAL}
              >
                Back to Ad campaigns
              </Link>
            </div>
          </div>
        </div>
      </AdminLayout>
    );
  }

  if (isLoading || (isEditing && !editingCampaign)) {
    return (
      <AdminLayout
        title={isEditing ? 'Edit ad campaign' : 'New ad campaign'}
        description="Target a Nairobi time window so citizens see timely offers (e.g. lunch specials from 11:30–15:00 EAT)."
        breadcrumbs={breadcrumbs}
        maxWidthClassName="max-w-4xl"
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900">
            Loading campaign details…
          </div>
        </div>
      </AdminLayout>
    );
  }

  if (!isEditing && sponsors.length === 0) {
    return (
      <AdminLayout
        title="New ad campaign"
        description="Add a partner before launching an ad campaign."
        breadcrumbs={breadcrumbs}
        maxWidthClassName="max-w-4xl"
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <Megaphone className="mx-auto mb-2 h-7 w-7 text-neutral-400" aria-hidden />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              You need at least one sponsor partner before creating an ad campaign.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Link
                to="/admin/sponsors"
                search={{tab: 'campaigns'}}
                className={ADMIN_ROW_NEUTRAL}
              >
                Back to Sponsors &amp; ads
              </Link>
              <Link to="/admin/sponsors/new">
                <Button type="button" size="sm">
                  Add partner first
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </AdminLayout>
    );
  }

  const effectiveImagePreview =
    imagePreview ?? (form.removeImage ? null : editingCampaign?.imageUrl || null);

  return (
    <AdminLayout
      title={editingCampaign ? `Edit ${editingCampaign.title}` : 'New ad campaign'}
      description="Target a Nairobi time window so citizens see timely offers (e.g. lunch specials from 11:30–15:00 EAT)."
      breadcrumbs={breadcrumbs}
      maxWidthClassName="max-w-4xl"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5 border-t border-neutral-200 pt-6 dark:border-neutral-800"
      >
        {formError && (
          <div
            role="alert"
            className="rounded-lg bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
          >
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label="Sponsor partner *">
            <Select
              id="camp-sponsor"
              required
              disabled={Boolean(editingCampaign)}
              value={form.sponsorId}
              onChange={(e) => setForm((f) => ({...f, sponsorId: e.target.value}))}
              className={`${ADMIN_FIELD} min-w-0`}
            >
              <option value="">Select partner…</option>
              {sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({tierLabel(s.tier)})
                </option>
              ))}
            </Select>
          </AdminField>
          <AdminField label="Internal campaign name *">
            <Input
              id="camp-title"
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({...f, title: e.target.value}))}
              placeholder="Weekday Lunch Special"
              className={`${ADMIN_FIELD} min-w-0`}
            />
          </AdminField>
        </div>

        <AdminField label="Headline shown to citizens *">
          <Input
            id="camp-headline"
            required
            value={form.headline}
            onChange={(e) => setForm((f) => ({...f, headline: e.target.value}))}
            placeholder="Hot lunch plates from KSh 250 — 2 min from Huduma!"
            className={`${ADMIN_FIELD} min-w-0`}
          />
        </AdminField>

        <AdminField label="Supporting message">
          <Textarea
            id="camp-body"
            rows={2}
            value={form.body}
            onChange={(e) => setForm((f) => ({...f, body: e.target.value}))}
            placeholder="Show your Huduma ticket for a free soda between 11:30 AM and 3:00 PM."
            className={`${ADMIN_FIELD} min-w-0`}
          />
        </AdminField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <AdminField label="Button label">
            <Input
              id="camp-cta"
              value={form.ctaLabel}
              onChange={(e) => setForm((f) => ({...f, ctaLabel: e.target.value}))}
              placeholder="View menu"
              className={`${ADMIN_FIELD} min-w-0`}
            />
          </AdminField>
          <AdminField label="Placement">
            <Select
              id="camp-placement"
              value={form.placement}
              onChange={(e) =>
                setForm((f) => ({...f, placement: e.target.value as AdPlacement}))
              }
              className={`${ADMIN_FIELD} min-w-0`}
            >
              <option value="both">Banner &amp; inline card</option>
              <option value="banner">Chatroom banner only</option>
              <option value="inline">Inline card only</option>
            </Select>
          </AdminField>
          <AdminField label="Priority (1–100)">
            <Input
              id="camp-priority"
              type="number"
              min={1}
              max={100}
              value={form.priority}
              onChange={(e) => setForm((f) => ({...f, priority: e.target.value}))}
              className={`${ADMIN_FIELD} min-w-0`}
            />
          </AdminField>
        </div>

        <AdminField label="Destination URL (leave blank to open partner page)">
          <Input
            id="camp-url"
            value={form.targetUrl}
            onChange={(e) => setForm((f) => ({...f, targetUrl: e.target.value}))}
            placeholder="https://example.co.ke/lunch-menu"
            className={`${ADMIN_FIELD} min-w-0`}
          />
        </AdminField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label="Time window (EAT)">
            <Select
              id="camp-daypart"
              value={form.daypart}
              onChange={(e) =>
                setForm((f) => ({...f, daypart: e.target.value as AdDaypart}))
              }
              className={`${ADMIN_FIELD} min-w-0`}
            >
              {DAYPART_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} ({opt.hours})
                </option>
              ))}
            </Select>
          </AdminField>
          {form.daypart === 'custom' && (
            <div className="grid grid-cols-2 gap-3">
              <AdminField label="Start time">
                <Input
                  id="camp-start-time"
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm((f) => ({...f, startTime: e.target.value}))}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
              <AdminField label="End time">
                <Input
                  id="camp-end-time"
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm((f) => ({...f, endTime: e.target.value}))}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
            </div>
          )}
        </div>

        <div>
          <div className="mb-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
            Active days
          </div>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((w) => {
              const selected = form.daysOfWeek.includes(w.value);
              return (
                <button
                  key={w.value}
                  type="button"
                  onClick={() => toggleWeekday(w.value)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    selected
                      ? 'border border-neutral-900 bg-neutral-900 text-white hover:bg-white hover:text-neutral-900 focus-visible:bg-white focus-visible:text-neutral-900 dark:border-white dark:bg-white dark:text-neutral-900 dark:hover:bg-black dark:hover:text-white dark:focus-visible:bg-black dark:focus-visible:text-white'
                      : 'border border-neutral-200 bg-white text-neutral-600 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
                  }`}
                >
                  {w.short}
                </button>
              );
            })}
          </div>
        </div>

        {rooms.length > 0 && (
          <div>
            <div className="mb-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Target chatrooms{' '}
              <span className="font-normal text-neutral-500">
                (none selected = show in all rooms)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {rooms.map((r) => {
                const selected = form.targetChannelSlugs.includes(r.slug);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleChannelSlug(r.slug)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? 'bg-emerald-700 text-white'
                        : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                    }`}
                  >
                    <span>{r.isGeneral ? '#general' : r.name}</span>
                    {selected && <X className="h-3 w-3" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label="Start date (optional)">
            <Input
              id="camp-start-date"
              type="date"
              value={form.startDate}
              onChange={(e) => setForm((f) => ({...f, startDate: e.target.value}))}
              className={`${ADMIN_FIELD} min-w-0`}
            />
          </AdminField>
          <AdminField label="End date (optional)">
            <Input
              id="camp-end-date"
              type="date"
              value={form.endDate}
              onChange={(e) => setForm((f) => ({...f, endDate: e.target.value}))}
              className={`${ADMIN_FIELD} min-w-0`}
            />
          </AdminField>
        </div>

        <details className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
          <summary className="cursor-pointer select-none text-xs font-semibold text-black dark:text-white">
            Public dates, Kenyan holidays &amp; seasonal moments
          </summary>
          <div className="mt-4 space-y-4">
            <AdminField label="Date rule">
              <Select
                value={form.dateMode}
                onChange={(e) =>
                  setForm((f) => ({...f, dateMode: e.target.value as AdDateMode}))
                }
                className={`${ADMIN_FIELD} min-w-0`}
              >
                {DATE_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} — {opt.hint}
                  </option>
                ))}
              </Select>
            </AdminField>

            {form.dateMode === 'specific_dates' && (
              <AdminField label="Specific dates (comma-separated YYYY-MM-DD)">
                <Input
                  value={form.specificDatesText}
                  onChange={(e) =>
                    setForm((f) => ({...f, specificDatesText: e.target.value}))
                  }
                  placeholder="2026-12-12, 2026-12-25, 2027-01-01"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
            )}

            {(form.dateMode === 'holidays_only' || form.dateMode === 'any') &&
              holidayCatalog.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Specific Kenyan public holidays{' '}
                    <span className="font-normal text-neutral-500">
                      (leave empty for all/any)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {holidayCatalog.map((h) => {
                      const selected = form.targetHolidayKeys.includes(h.key);
                      return (
                        <button
                          key={h.key}
                          type="button"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              targetHolidayKeys: selected
                                ? f.targetHolidayKeys.filter((k) => k !== h.key)
                                : [...f.targetHolidayKeys, h.key],
                            }))
                          }
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                            selected
                              ? 'bg-emerald-700 text-white'
                              : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                          }`}
                        >
                          {h.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={form.includeHolidayEve}
                      onChange={(e) =>
                        setForm((f) => ({...f, includeHolidayEve: e.target.checked}))
                      }
                      className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
                    />
                    <span>Also run on holiday eve (1 day before)</span>
                  </label>
                </div>
              )}

            {Object.keys(momentLabels).length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Kenyan seasonal &amp; civic moments (match any selected)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(momentLabels).map(([key, meta]) => {
                    const selected = form.targetMoments.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        title={meta.hint}
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            targetMoments: selected
                              ? f.targetMoments.filter((k) => k !== key)
                              : [...f.targetMoments, key],
                          }))
                        }
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                          selected
                            ? 'border border-neutral-900 bg-neutral-900 text-white hover:bg-white hover:text-neutral-900 focus-visible:bg-white focus-visible:text-neutral-900 dark:border-white dark:bg-white dark:text-neutral-900 dark:hover:bg-black dark:hover:text-white dark:focus-visible:bg-black dark:focus-visible:text-white'
                            : 'border border-neutral-200 bg-white text-neutral-700 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
                        }`}
                      >
                        {meta.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </details>

        <details className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
          <summary className="cursor-pointer select-none text-xs font-semibold text-black dark:text-white">
            Audience, verification, county &amp; device targeting
          </summary>
          <div className="mt-4 space-y-4">
            {audienceOptions && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Audience segments{' '}
                  <span className="font-normal text-neutral-500">(none selected = everyone)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    Object.entries(audienceOptions) as Array<
                      [AdAudienceSegment, {label: string; group: string}]
                    >
                  ).map(([key, meta]) => {
                    const selected = form.targetAudiences.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            targetAudiences: selected
                              ? f.targetAudiences.filter((k) => k !== key)
                              : [...f.targetAudiences, key],
                          }))
                        }
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                          selected
                            ? 'bg-emerald-700 text-white'
                            : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <AdminField label="Target counties / locations (comma-separated, optional)">
              <Input
                value={form.targetCountiesText}
                onChange={(e) =>
                  setForm((f) => ({...f, targetCountiesText: e.target.value}))
                }
                placeholder="e.g. Nairobi, Kiambu, Mombasa"
                className={`${ADMIN_FIELD} min-w-0`}
              />
            </AdminField>
          </div>
        </details>

        <details className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
          <summary className="cursor-pointer select-none text-xs font-semibold text-black dark:text-white">
            Centre event awareness &amp; partner boost
          </summary>
          <div className="mt-4 space-y-4">
            <AdminField label="Event rule">
              <Select
                value={form.targetEventMode}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    targetEventMode: e.target.value as AdEventMode,
                  }))
                }
                className={`${ADMIN_FIELD} min-w-0`}
              >
                {EVENT_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </AdminField>

            {eventCategories.length > 0 &&
              (form.targetEventMode === 'during_event' ||
                form.targetEventMode === 'event_partner_only') && (
                <div>
                  <div className="mb-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Filter by event category (optional)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {eventCategories.map((cat) => {
                      const selected = form.targetEventCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() =>
                            setForm((f) => ({
                              ...f,
                              targetEventCategories: selected
                                ? f.targetEventCategories.filter((k) => k !== cat)
                                : [...f.targetEventCategories, cat],
                            }))
                          }
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                            selected
                              ? 'border border-neutral-900 bg-neutral-900 text-white hover:bg-white hover:text-neutral-900 focus-visible:bg-white focus-visible:text-neutral-900 dark:border-white dark:bg-white dark:text-neutral-900 dark:hover:bg-black dark:hover:text-white dark:focus-visible:bg-black dark:focus-visible:text-white'
                              : 'border border-neutral-200 bg-white text-neutral-700 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            {form.targetEventMode === 'specific_events' && eventsList.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Select linked events
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-md border border-neutral-200 bg-white p-2.5 dark:border-neutral-700 dark:bg-neutral-900">
                  {eventsList.map((ev) => {
                    const selected = form.targetEventIds.includes(ev.id);
                    return (
                      <label
                        key={ev.id}
                        className="flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300"
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() =>
                            setForm((f) => ({
                              ...f,
                              targetEventIds: selected
                                ? f.targetEventIds.filter((id) => id !== ev.id)
                                : [...f.targetEventIds, ev.id],
                            }))
                          }
                          className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
                        />
                        <span className="truncate font-medium">{ev.title}</span>
                        <span className="ml-auto shrink-0 font-mono text-[10px] text-neutral-400 tabular-nums">
                          {ev.eventDate}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={form.boostWhenEventPartner}
                onChange={(e) =>
                  setForm((f) => ({...f, boostWhenEventPartner: e.target.checked}))
                }
                className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
              />
              <span>
                Automatically boost score when this partner sponsors an event today or this week
              </span>
            </label>
          </div>
        </details>

        <details className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
          <summary className="cursor-pointer select-none text-xs font-semibold text-black dark:text-white">
            Room types, rotation weight, daily cap &amp; custom badge
          </summary>
          <div className="mt-4 space-y-4">
            <div>
              <div className="mb-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Target room types (none = all)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ROOM_TYPE_OPTIONS.map((rt) => {
                  const selected = form.targetRoomTypes.includes(rt.value);
                  return (
                    <button
                      key={rt.value}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          targetRoomTypes: selected
                            ? f.targetRoomTypes.filter((k) => k !== rt.value)
                            : [...f.targetRoomTypes, rt.value],
                        }))
                      }
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                        selected
                          ? 'border border-neutral-900 bg-neutral-900 text-white hover:bg-white hover:text-neutral-900 focus-visible:bg-white focus-visible:text-neutral-900 dark:border-white dark:bg-white dark:text-neutral-900 dark:hover:bg-black dark:hover:text-white dark:focus-visible:bg-black dark:focus-visible:text-white'
                          : 'border border-neutral-200 bg-white text-neutral-700 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black'
                      }`}
                    >
                      {rt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <AdminField label="Rotation weight (1–10)">
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={form.rotationWeight}
                  onChange={(e) =>
                    setForm((f) => ({...f, rotationWeight: e.target.value}))
                  }
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
              <AdminField label="Daily impression cap">
                <Input
                  type="number"
                  min={1}
                  placeholder="Unlimited"
                  value={form.dailyImpressionCap}
                  onChange={(e) =>
                    setForm((f) => ({...f, dailyImpressionCap: e.target.value}))
                  }
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
              <AdminField label="Custom badge (optional)">
                <Input
                  maxLength={40}
                  placeholder="e.g. Jamhuri Offer"
                  value={form.contextNote}
                  onChange={(e) =>
                    setForm((f) => ({...f, contextNote: e.target.value}))
                  }
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
            </div>
          </div>
        </details>

        <div className="space-y-2.5">
          <ImagePickerDropzone
            label="Optional promotional image"
            file={imageFile}
            previewUrl={effectiveImagePreview}
            previewAlt="Campaign promotional image preview"
            emptyTitle="Upload promotional image (optional)"
            emptyDescription="Drag & drop, paste, or browse (PNG, JPG, WEBP, GIF)."
            filledDescription="Click, paste, or drop a new image to replace."
            onSelectFile={(f) => {
              setImageFile(f);
              setForm((prev) => ({...prev, removeImage: false}));
            }}
            onRemove={() => {
              setImageFile(null);
              if (editingCampaign?.imageUrl) {
                setForm((prev) => ({...prev, removeImage: true}));
              }
            }}
            onError={(msg) => setFormError(msg)}
          />
          {editingCampaign?.imageUrl && !imageFile && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
              <input
                type="checkbox"
                checked={form.removeImage}
                onChange={(e) =>
                  setForm((f) => ({...f, removeImage: e.target.checked}))
                }
                className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
              />
              <span>Remove current image</span>
            </label>
          )}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({...f, isActive: e.target.checked}))}
            className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
          />
          <span>Campaign active</span>
        </label>

        <div className="flex flex-col-reverse gap-2 border-t border-neutral-200 pt-5 sm:flex-row sm:items-center sm:justify-end dark:border-neutral-800">
          <Link
            to="/admin/sponsors"
            search={{tab: 'campaigns'}}
            className={`${ADMIN_ROW_NEUTRAL} w-full justify-center sm:w-auto`}
          >
            Cancel
          </Link>
          <Button
            type="submit"
            size="sm"
            disabled={submitting || !isOnline}
            className="w-full justify-center sm:w-auto"
          >
            <Save className="h-3.5 w-3.5" />
            <span>
              {submitting ? 'Saving…' : editingCampaign ? 'Save campaign' : 'Launch campaign'}
            </span>
          </Button>
        </div>
      </form>
    </AdminLayout>
  );
};
