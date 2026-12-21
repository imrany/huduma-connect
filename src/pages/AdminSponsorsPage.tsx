import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  Clock,
  ExternalLink,
  Handshake,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  ADMIN_ROW_BTN,
  ADMIN_ROW_DANGER,
  ADMIN_ROW_NEUTRAL,
  ADMIN_TABLE_SURFACE,
  AdminEmptyState,
  AdminField,
  AdminSection,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type AdminAdPreviewResponse,
  type SponsorAdCampaignRecord,
  type SponsorRecord,
} from '../lib/api.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {
  formatDayList,
  tierBadgeClass,
  tierLabel,
  WEEKDAYS,
} from '../lib/sponsorFormConstants.ts';

type TabKey = 'partners' | 'campaigns' | 'simulator';

export const AdminSponsorsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  const canManage = hasAdminRight(user, 'canManageSettings');

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (!canManage) {
      void navigate({to: '/admin'});
    }
  }, [user, isAuthLoading, canManage, navigate]);

  const {data, isLoading, isError, isFetching, refetch} = useQuery({
    queryKey: ['admin-sponsors'],
    enabled: Boolean(user && canManage && isOnline),
    queryFn: () => api.getAdminSponsors(),
    refetchInterval: 30000,
  });

  const routeSearch = useSearch({strict: false}) as {tab?: TabKey};
  const [tab, setTab] = useState<TabKey>(() => routeSearch.tab ?? 'partners');
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    if (routeSearch.tab && routeSearch.tab !== tab) {
      setTab(routeSearch.tab);
    }
  }, [routeSearch.tab]);

  // Simulator state
  const [simDate, setSimDate] = useState('');
  const [simTime, setSimTime] = useState('12:30');
  const [simDay, setSimDay] = useState<string>('');
  const [simChannel, setSimChannel] = useState('general');
  const [simPlacement, setSimPlacement] = useState<'banner' | 'inline'>('banner');
  const [simAudience, setSimAudience] = useState<'guest' | 'citizen' | 'staff'>('citizen');
  const [simVerifiedId, setSimVerifiedId] = useState(true);
  const [simCounty, setSimCounty] = useState('');
  const [simDevice, setSimDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [simEventId, setSimEventId] = useState<string>('');
  const [simResult, setSimResult] = useState<AdminAdPreviewResponse | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  const sponsors = data?.sponsors ?? [];
  const campaigns = data?.campaigns ?? [];
  const rooms = data?.rooms ?? [];
  const eventsList = data?.events ?? [];
  const upcomingHolidays = data?.upcomingHolidays ?? [];
  const momentLabels = data?.momentLabels ?? {};
  const summary = data?.summary;
  const clock = data?.clock;

  useEffect(() => {
    if (!simDate && clock?.date) {
      setSimDate(clock.date);
    }
  }, [clock?.date, simDate]);

  const filteredSponsors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sponsors;
    return sponsors.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q) ||
        s.tier.toLowerCase().includes(q),
    );
  }, [sponsors, search]);

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return campaigns;
    return campaigns.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.headline.toLowerCase().includes(q) ||
        (c.sponsorName || '').toLowerCase().includes(q) ||
        c.daypart.toLowerCase().includes(q),
    );
  }, [campaigns, search]);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
      queryClient.invalidateQueries({queryKey: ['public-partners']}),
      queryClient.invalidateQueries({queryKey: ['chatroom-ad']}),
    ]);
  };

  const handleToggleSponsorActive = async (s: SponsorRecord) => {
    setBusyKey(`sponsor-${s.id}`);
    try {
      await api.updateAdminSponsor(s.id, {isActive: !s.isActive});
      toast.success(`${s.name} is now ${s.isActive ? 'hidden' : 'visible'}.`, {
        title: s.isActive ? 'Partner paused' : 'Partner activated',
      });
      await invalidateAll();
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to update partner.'), {
        title: 'Could not update partner',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleCampaignActive = async (c: SponsorAdCampaignRecord) => {
    setBusyKey(`camp-${c.id}`);
    try {
      await api.updateAdminAdCampaign(c.id, {isActive: !c.isActive});
      toast.success(`${c.title} is now ${c.isActive ? 'paused' : 'active'}.`, {
        title: c.isActive ? 'Campaign paused' : 'Campaign resumed',
      });
      await invalidateAll();
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to update campaign.'), {
        title: 'Could not update campaign',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const runSimulator = async (overrides?: {
    date?: string;
    time?: string;
    day?: string;
    channel?: string;
    placement?: 'banner' | 'inline';
    audience?: 'guest' | 'citizen' | 'staff';
    verifiedId?: boolean;
    county?: string;
    device?: 'desktop' | 'mobile';
    eventId?: string;
  }) => {
    setSimLoading(true);
    try {
      const chosenDate = overrides?.date ?? (simDate || clock?.date);
      const chosenDay = overrides?.day ?? simDay;
      const chosenEventId = overrides?.eventId ?? simEventId;
      const res = await api.previewAdminAds({
        date: chosenDate || undefined,
        time: overrides?.time ?? simTime,
        day: chosenDay !== '' ? Number(chosenDay) : undefined,
        channel: overrides?.channel ?? simChannel,
        placement: overrides?.placement ?? simPlacement,
        audience: overrides?.audience ?? simAudience,
        verifiedId: overrides?.verifiedId ?? simVerifiedId,
        county: overrides?.county ?? simCounty,
        device: overrides?.device ?? simDevice,
        eventId: chosenEventId ? Number(chosenEventId) : null,
      });
      setSimResult(res);
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to preview ads.'), {title: 'Simulation failed'});
    } finally {
      setSimLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'simulator' && canManage && !simResult && !simLoading) {
      void runSimulator();
    }
  }, [tab, canManage]);

  if (isAuthLoading || !user || !canManage) {
    return null;
  }

  return (
    <AdminLayout
      title="Sponsors & ads"
      description="Manage Huduma funding partners, public logo carousel profiles, and time-aware chatroom ad campaigns."
      breadcrumbs={[{label: 'Admin', to: '/admin'}, {label: 'Sponsors & ads'}]}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sponsors.length === 0}
            onClick={() => void navigate({to: '/admin/sponsors/campaigns/new'})}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New ad</span>
          </Button>
          <Link to="/admin/sponsors/new">
            <Button type="button" size="sm">
              <Handshake className="h-3.5 w-3.5" />
              <span>Add partner</span>
            </Button>
          </Link>
        </div>
      }
    >
      {/* KPI summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Active partners
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {summary?.activeSponsors ?? 0}
            <span className="ml-1 text-xs font-normal text-neutral-400">
              / {summary?.totalSponsors ?? 0}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Active campaigns
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {summary?.activeCampaigns ?? 0}
            <span className="ml-1 text-xs font-normal text-neutral-400">
              / {summary?.totalCampaigns ?? 0}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Impressions
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {(summary?.totalImpressions ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            Clicks · CTR
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {(summary?.totalClicks ?? 0).toLocaleString()}
            <span className="ml-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {summary?.ctr ?? 0}%
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            <span>Nairobi time (EAT)</span>
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-950 dark:text-emerald-100">
            {clock?.timeLabel ?? '--:--'}
          </div>
          <div className="text-[11px] font-medium text-emerald-800/85 dark:text-emerald-300/85">
            {clock?.activeDaypartLabel ?? 'Loading…'}
            {clock?.calendar?.summaryLabel ? ` · ${clock.calendar.summaryLabel}` : ''}
          </div>
        </div>
      </div>

      {/* Tabs + search */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3 dark:border-neutral-800">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist">
          {(
            [
              {key: 'partners', label: `Partners (${sponsors.length})`},
              {key: 'campaigns', label: `Ad campaigns (${campaigns.length})`},
              {key: 'simulator', label: 'Ads simulator'},
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(item.key);
                  void navigate({
                    to: '/admin/sponsors',
                    search: item.key === 'partners' ? {} : {tab: item.key},
                    replace: true,
                  });
                }}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${ADMIN_FOCUS_RING} ${
                  active
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {tab !== 'simulator' && (
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'partners' ? 'Filter partners…' : 'Filter campaigns…'}
              className="h-9 pl-8 text-xs"
            />
          </div>
        )}
      </div>

      {isError && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          Unable to load sponsors and ad campaigns right now.
        </div>
      )}

      {/* TAB 1: PARTNERS */}
      {tab === 'partners' && (
        <AdminSection
          title="Huduma partners & sponsors"
          description="Active partners appear in the logo carousel on the public centre page and get their own profile page at /partners/slug."
          className="mt-6"
        >
          {isLoading ? (
            <div className="rounded-xl border border-neutral-200 p-8 text-center text-sm text-neutral-500 dark:border-neutral-800">
              Loading partners…
            </div>
          ) : filteredSponsors.length === 0 ? (
            <AdminEmptyState>
              <Handshake className="mx-auto mb-2 h-7 w-7 text-neutral-400" aria-hidden />
              <div className="font-semibold text-neutral-800 dark:text-neutral-200">
                {search ? 'No partners match your filter' : 'No sponsors added yet'}
              </div>
              <p className="mx-auto mt-1 max-w-md text-xs text-neutral-500 dark:text-neutral-400">
                {search
                  ? 'Try clearing your search term.'
                  : 'Add local restaurants, banks, clinics, or civic sponsors supporting Huduma to feature them on the centre page and run time-aware chatroom ads.'}
              </p>
              {!search && (
                <div className="mt-4">
                  <Link to="/admin/sponsors/new">
                    <Button type="button" size="sm">
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add your first partner</span>
                    </Button>
                  </Link>
                </div>
              )}
            </AdminEmptyState>
          ) : (
            <div className={ADMIN_TABLE_SURFACE}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-neutral-200 bg-neutral-50/80 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300">
                    <tr>
                      <th className="px-4 py-3">Partner</th>
                      <th className="px-4 py-3">Tier</th>
                      <th className="px-4 py-3">Visibility</th>
                      <th className="px-4 py-3 text-right">Ads</th>
                      <th className="px-4 py-3 text-right">Performance</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {filteredSponsors.map((s) => (
                      <tr key={s.id} className="hover:bg-neutral-50/60 dark:hover:bg-neutral-900/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {s.logoUrl ? (
                              <img
                                src={s.logoUrl}
                                alt=""
                                className="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 bg-white object-contain p-1 dark:border-neutral-700"
                              />
                            ) : (
                              <div
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                                style={{backgroundColor: s.accentColor || '#059669'}}
                              >
                                {s.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate font-semibold text-black dark:text-white">
                                  {s.name}
                                </span>
                                <Link
                                  to="/partners/$slug"
                                  params={{slug: s.slug}}
                                  className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                                  title="View public partner page"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </Link>
                              </div>
                              <div className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                                {s.category}
                                {s.location ? ` · ${s.location}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${tierBadgeClass(s.tier)}`}
                          >
                            {tierLabel(s.tier)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-0.5 text-xs">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                s.isActive
                                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
                              }`}
                            >
                              {s.isActive ? 'Active' : 'Paused'}
                            </span>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                              {s.showOnCentrePage ? 'Shown in carousel' : 'Hidden from carousel'}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {s.activeCampaignCount ?? 0} / {s.campaignCount ?? 0}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-300">
                          <div>{(s.impressions ?? 0).toLocaleString()} views</div>
                          <div className="text-[11px] text-neutral-500">
                            {(s.clicks ?? 0).toLocaleString()} clicks
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              to="/admin/sponsors/campaigns/new"
                              search={{sponsorId: s.id}}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_NEUTRAL}`}
                              title="Create ad campaign for this partner"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Ad</span>
                            </Link>
                            <Link
                              to="/admin/sponsors/$sponsorId/edit"
                              params={{sponsorId: String(s.id)}}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_NEUTRAL}`}
                              title="Edit partner"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Link>
                            <button
                              type="button"
                              disabled={busyKey === `sponsor-${s.id}`}
                              onClick={() => void handleToggleSponsorActive(s)}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_NEUTRAL}`}
                              title={s.isActive ? 'Pause partner' : 'Activate partner'}
                            >
                              {s.isActive ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <Link
                              to="/admin/sponsors/$sponsorId/delete"
                              params={{sponsorId: String(s.id)}}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_DANGER}`}
                              title="Delete partner"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </AdminSection>
      )}

      {/* TAB 2: AD CAMPAIGNS */}
      {tab === 'campaigns' && (
        <AdminSection
          title="Context-aware ad campaigns"
          description="Target Nairobi time windows, Kenyan public holidays, payday & tax moments, audience segments, counties, devices, live centre events, and daily caps."
          className="mt-6"
        >
          {isLoading ? (
            <div className="rounded-xl border border-neutral-200 p-8 text-center text-sm text-neutral-500 dark:border-neutral-800">
              Loading campaigns…
            </div>
          ) : filteredCampaigns.length === 0 ? (
            <AdminEmptyState>
              <Megaphone className="mx-auto mb-2 h-7 w-7 text-neutral-400" aria-hidden />
              <div className="font-semibold text-neutral-800 dark:text-neutral-200">
                {search ? 'No campaigns match your filter' : 'No ad campaigns yet'}
              </div>
              <p className="mx-auto mt-1 max-w-md text-xs text-neutral-500 dark:text-neutral-400">
                {sponsors.length === 0
                  ? 'Add a partner first, then create time-aware ads (for example, a restaurant lunch deal running 11:30–15:00 EAT).'
                  : 'Create your first campaign to run sponsored banners and inline cards across Huduma chatrooms.'}
              </p>
              <div className="mt-4">
                {sponsors.length > 0 ? (
                  <Link to="/admin/sponsors/campaigns/new">
                    <Button type="button" size="sm">
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create ad campaign</span>
                    </Button>
                  </Link>
                ) : (
                  <Link to="/admin/sponsors/new">
                    <Button type="button" size="sm">
                      <Handshake className="h-3.5 w-3.5" />
                      <span>Add partner first</span>
                    </Button>
                  </Link>
                )}
              </div>
            </AdminEmptyState>
          ) : (
            <div className={ADMIN_TABLE_SURFACE}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-neutral-200 bg-neutral-50/80 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300">
                    <tr>
                      <th className="px-4 py-3">Campaign</th>
                      <th className="px-4 py-3">Schedule (EAT)</th>
                      <th className="px-4 py-3">Placement & rooms</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Stats</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {filteredCampaigns.map((c) => (
                      <tr key={c.id} className="hover:bg-neutral-50/60 dark:hover:bg-neutral-900/40">
                        <td className="px-4 py-3">
                          <div className="min-w-0 max-w-xs">
                            <div className="truncate font-semibold text-black dark:text-white">
                              {c.title}
                            </div>
                            <div className="truncate text-xs text-neutral-600 dark:text-neutral-300">
                              {c.headline}
                            </div>
                            <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                              {c.sponsorName} · Priority {c.priority}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-semibold text-black dark:text-white">
                            {c.contextNote || c.windowBadge}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {c.windowLabel} · {formatDayList(c.daysOfWeek)}
                          </div>
                          <div className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                            {[
                              c.dateMode === 'holidays_only'
                                ? c.targetHolidayKeys.length > 0
                                  ? `Holidays (${c.targetHolidayKeys.length})`
                                  : 'Public holidays'
                                : c.dateMode === 'weekends_only'
                                  ? 'Weekends only'
                                  : c.dateMode === 'weekdays_only'
                                    ? 'Working weekdays'
                                    : c.dateMode === 'non_holidays_only'
                                      ? 'Skips holidays'
                                      : c.dateMode === 'specific_dates'
                                        ? `${c.specificDates.length} date(s)`
                                        : '',
                              c.targetMoments.length > 0
                                ? c.targetMoments.map((m) => momentLabels[m]?.shortLabel || m).slice(0, 2).join(', ')
                                : '',
                              c.targetEventMode === 'during_event'
                                ? 'Live event'
                                : c.targetEventMode === 'event_partner_only'
                                  ? 'Event partner'
                                  : c.targetEventMode === 'specific_events'
                                    ? `${c.targetEventIds.length} event(s)`
                                    : '',
                              c.dailyImpressionCap
                                ? `Cap ${c.todayImpressions ?? 0}/${c.dailyImpressionCap}`
                                : '',
                              c.rotationWeight > 1 ? `Weight ${c.rotationWeight}×` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="capitalize font-medium text-neutral-800 dark:text-neutral-200">
                            {c.placement === 'both' ? 'Banner & Inline' : c.placement}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {c.targetChannelSlugs.length === 0
                              ? 'All chatrooms'
                              : c.targetChannelSlugs.map((s) => `#${s}`).join(', ')}
                          </div>
                          {(c.targetAudiences.length > 0 || c.targetCounties.length > 0) && (
                            <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                              {[
                                c.targetAudiences.join(', '),
                                c.targetCounties.join(', '),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {c.isLiveNow ? (
                            <span className="inline-flex items-center rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              Live now
                            </span>
                          ) : c.isActive ? (
                            <span className="inline-flex rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              Scheduled
                            </span>
                          ) : (
                            <span className="inline-flex rounded-md bg-neutral-200 px-2 py-0.5 text-[11px] font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                              Paused
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <div>{c.impressions.toLocaleString()} views</div>
                          <div className="text-[11px] text-neutral-500">
                            {c.clicks.toLocaleString()} clicks · {c.ctr}%
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              to="/admin/sponsors/campaigns/$campaignId/edit"
                              params={{campaignId: String(c.id)}}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_NEUTRAL}`}
                              title="Edit campaign"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Link>
                            <button
                              type="button"
                              disabled={busyKey === `camp-${c.id}`}
                              onClick={() => void handleToggleCampaignActive(c)}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_NEUTRAL}`}
                              title={c.isActive ? 'Pause campaign' : 'Activate campaign'}
                            >
                              {c.isActive ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <Link
                              to="/admin/sponsors/campaigns/$campaignId/delete"
                              params={{campaignId: String(c.id)}}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_DANGER}`}
                              title="Delete campaign"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </AdminSection>
      )}

      {/* TAB 3: SIMULATOR */}
      {tab === 'simulator' && (
        <AdminSection
          title="Context-aware ads simulator"
          description="Test which sponsor ad wins for any date, Kenyan public holiday, Nairobi time, audience segment, county, device, chatroom, or live centre event."
          className="mt-6"
        >
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <AdminField label="Date (EAT)">
                <Input
                  id="sim-date"
                  type="date"
                  value={simDate}
                  onChange={(e) => {
                    setSimDate(e.target.value);
                    setSimDay('');
                  }}
                />
              </AdminField>
              <AdminField label="Time (EAT)">
                <Input
                  id="sim-time"
                  type="time"
                  value={simTime}
                  onChange={(e) => setSimTime(e.target.value)}
                />
              </AdminField>
              <AdminField label="Chatroom">
                <Select
                  id="sim-channel"
                  value={simChannel}
                  onChange={(e) => setSimChannel(e.target.value)}
                  className={ADMIN_FIELD}
                >
                  {rooms.length === 0 && <option value="general">#general</option>}
                  {rooms.map((r) => (
                    <option key={r.id} value={r.slug}>
                      {r.isGeneral ? '#general' : r.name}
                    </option>
                  ))}
                </Select>
              </AdminField>
              <AdminField label="Placement">
                <Select
                  id="sim-placement"
                  value={simPlacement}
                  onChange={(e) => setSimPlacement(e.target.value as 'banner' | 'inline')}
                  className={ADMIN_FIELD}
                >
                  <option value="banner">Chatroom banner</option>
                  <option value="inline">Inline card</option>
                </Select>
              </AdminField>
              <AdminField label="Audience">
                <Select
                  id="sim-audience"
                  value={simAudience}
                  onChange={(e) =>
                    setSimAudience(e.target.value as 'guest' | 'citizen' | 'staff')
                  }
                  className={ADMIN_FIELD}
                >
                  <option value="guest">Guest (signed out)</option>
                  <option value="citizen">Citizen (signed in)</option>
                  <option value="staff">Staff / Manager</option>
                </Select>
              </AdminField>
              <AdminField label="County / location hint">
                <Input
                  id="sim-county"
                  value={simCounty}
                  onChange={(e) => setSimCounty(e.target.value)}
                  placeholder="e.g. Nairobi, Mombasa"
                />
              </AdminField>
              <AdminField label="Device">
                <Select
                  id="sim-device"
                  value={simDevice}
                  onChange={(e) => setSimDevice(e.target.value as 'desktop' | 'mobile')}
                  className={ADMIN_FIELD}
                >
                  <option value="desktop">Desktop / laptop</option>
                  <option value="mobile">Mobile</option>
                </Select>
              </AdminField>
              <AdminField label="Simulate live event today">
                <Select
                  id="sim-event"
                  value={simEventId}
                  onChange={(e) => setSimEventId(e.target.value)}
                  className={ADMIN_FIELD}
                >
                  <option value="">Use actual calendar events</option>
                  {eventsList.map((ev) => (
                    <option key={ev.id} value={String(ev.id)}>
                      {ev.title} ({ev.eventDate})
                    </option>
                  ))}
                </Select>
              </AdminField>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    disabled={simAudience === 'guest'}
                    checked={simAudience === 'guest' ? false : simVerifiedId}
                    onChange={(e) => setSimVerifiedId(e.target.checked)}
                  />
                  <span>National ID verified</span>
                </label>
                <Select
                  aria-label="Optional weekday override"
                  value={simDay}
                  onChange={(e) => setSimDay(e.target.value)}
                  className="h-8 w-auto min-w-[185px] rounded-md px-2.5 py-1 text-[11px] text-neutral-700 dark:text-neutral-200"
                >
                  <option value="">Auto weekday from date</option>
                  {WEEKDAYS.map((w) => (
                    <option key={w.value} value={String(w.value)}>
                      Force {w.label}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={simLoading}
                onClick={() => void runSimulator()}
              >
                <Play className="h-3.5 w-3.5" aria-hidden />
                <span>{simLoading ? 'Testing…' : 'Run preview'}</span>
              </Button>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-neutral-100 pt-3 dark:border-neutral-800">
              {[
                {label: 'Breakfast 08:00', time: '08:00'},
                {label: 'Lunch 12:30', time: '12:30'},
                {label: 'Evening 19:00', time: '19:00'},
                {label: 'Madaraka Day', date: `${(clock?.date || '2026').slice(0, 4)}-06-01`, time: '11:00'},
                {label: 'Mashujaa Day', date: `${(clock?.date || '2026').slice(0, 4)}-10-20`, time: '11:00'},
                {label: 'Jamhuri Day', date: `${(clock?.date || '2026').slice(0, 4)}-12-12`, time: '12:00'},
                {label: 'Payday (28th)', date: `${(clock?.date || '2026-06').slice(0, 7)}-28`, time: '12:30'},
                {label: 'Tax Season', date: `${(clock?.date || '2026').slice(0, 4)}-06-15`, time: '10:00'},
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    const nextDate = preset.date ?? simDate;
                    setSimTime(preset.time);
                    if (preset.date) {
                      setSimDate(preset.date);
                      setSimDay('');
                    }
                    void runSimulator({
                      date: nextDate,
                      time: preset.time,
                      day: preset.date ? '' : simDay,
                    });
                  }}
                  className="rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {upcomingHolidays.length > 0 && (
            <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-900/50">
              <div className="mb-1.5 font-semibold text-neutral-700 dark:text-neutral-200">
                Upcoming Kenyan public holidays (click to simulate)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {upcomingHolidays.slice(0, 6).map((h) => (
                  <button
                    key={`${h.key}-${h.date}`}
                    type="button"
                    onClick={() => {
                      setSimDate(h.date);
                      setSimDay('');
                      void runSimulator({date: h.date, day: ''});
                    }}
                    className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-[11px] text-neutral-700 transition hover:border-emerald-500 hover:text-emerald-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
                  >
                    <strong className="font-semibold">{h.shortLabel}</strong> · {h.date}
                    {typeof h.daysUntil === 'number' ? ` (${h.daysUntil}d)` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          {simResult && (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/25">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <span>
                    Selected winner · {simResult.clock.date} {simResult.clock.timeLabel} EAT (
                    {simResult.clock.activeDaypartLabel})
                  </span>
                  {simResult.clock.calendar?.summaryLabel && (
                    <span>{simResult.clock.calendar.summaryLabel}</span>
                  )}
                </div>
                {simResult.clock.calendar?.momentLabels &&
                  simResult.clock.calendar.momentLabels.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {simResult.clock.calendar.momentLabels.map((lbl) => (
                        <span
                          key={lbl}
                          className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200"
                        >
                          {lbl}
                        </span>
                      ))}
                      {simResult.activeEvents?.slice(0, 2).map((ev) => (
                        <span
                          key={ev.id}
                          className="rounded bg-amber-100/90 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                        >
                          Event: {ev.title}
                        </span>
                      ))}
                    </div>
                  )}
                {simResult.winner ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {simResult.winner.sponsorLogoUrl ? (
                        <img
                          src={simResult.winner.sponsorLogoUrl}
                          alt=""
                          className="h-10 w-10 rounded-lg border border-neutral-200 bg-white object-contain p-1"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-700 text-xs font-bold text-white">
                          {simResult.winner.sponsorName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold text-black dark:text-white">
                          {simResult.winner.headline}
                        </div>
                        <div className="text-xs text-neutral-600 dark:text-neutral-300">
                          {simResult.winner.sponsorName} ·{' '}
                          {simResult.winner.contextBadge || simResult.winner.windowBadge} (
                          {simResult.winner.windowLabel})
                        </div>
                      </div>
                    </div>
                    <div className="font-mono text-sm font-bold text-emerald-800 dark:text-emerald-300">
                      Score {simResult.winner.score}
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
                    No eligible ad matches this exact date, time, audience, event, placement, and
                    chatroom.
                  </p>
                )}
              </div>

              <div className={ADMIN_TABLE_SURFACE}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-neutral-200 bg-neutral-50/80 text-xs font-semibold text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300">
                      <tr>
                        <th className="px-4 py-2.5">Campaign</th>
                        <th className="px-4 py-2.5">Window</th>
                        <th className="px-4 py-2.5">Eligible</th>
                        <th className="px-4 py-2.5">Score / Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {simResult.candidates.map((cand) => (
                        <tr key={cand.campaignId}>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-black dark:text-white">
                              {cand.title}
                            </div>
                            <div className="text-neutral-500">{cand.sponsorName}</div>
                          </td>
                          <td className="px-4 py-2.5 text-neutral-600 dark:text-neutral-300">
                            {cand.windowBadge} · {cand.windowLabel}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                cand.eligible
                                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                              }`}
                            >
                              {cand.eligible ? 'Eligible' : 'Skipped'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-neutral-600 dark:text-neutral-300">
                            {cand.eligible ? (
                              <span>
                                <strong className="font-mono text-black dark:text-white">
                                  {cand.score}
                                </strong>
                                {cand.reasons.length > 0 ? ` — ${cand.reasons.join(', ')}` : ''}
                              </span>
                            ) : (
                              cand.reason || 'Not eligible'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </AdminSection>
      )}
    </AdminLayout>
  );
};
