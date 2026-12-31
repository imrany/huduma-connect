import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useSearch} from '@tanstack/react-router';
import {
  ExternalLink,
  Handshake,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_FIELD,
  ADMIN_FOCUS_RING,
  ADMIN_ROW_BTN,
  ADMIN_ROW_NEUTRAL,
  ADMIN_TABLE_HEAD,
  ADMIN_TABLE_SURFACE,
  AdminContextMenu,
  AdminEmptyState,
  AdminField,
  AdminMenuChevronTrigger,
  AdminSection,
  adminErrorText,
  type AdminMenuEntry,
} from '../components/AdminUiPrimitives.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {Skeleton, SkeletonTable} from '../components/ui/skeleton.tsx';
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
  tierLabel,
  WEEKDAYS,
} from '../lib/sponsorFormConstants.ts';

type TabKey = 'partners' | 'campaigns' | 'simulator';

const TH = 'px-4 py-3 text-xs font-semibold text-neutral-600 dark:text-neutral-400';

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

  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} = useQuery({
    queryKey: ['admin-sponsors'],
    enabled: Boolean(user && canManage && isOnline),
    queryFn: () => api.getAdminSponsors(),
    refetchInterval: 30000,
  });

  const routeSearch = useSearch({strict: false}) as {tab?: TabKey};
  const [tab, setTab] = useState<TabKey>(() => routeSearch.tab ?? 'partners');
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const [sponsorMenu, setSponsorMenu] = useState<{
    sponsor: SponsorRecord;
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);
  const [campaignMenu, setCampaignMenu] = useState<{
    campaign: SponsorAdCampaignRecord;
    x: number;
    y: number;
    viaButton: boolean;
  } | null>(null);

  useEffect(() => {
    if (routeSearch.tab && routeSearch.tab !== tab) {
      setTab(routeSearch.tab);
    }
  }, [routeSearch.tab, tab]);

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
      queryClient.invalidateQueries({queryKey: ['event-sponsor-options']}),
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
      title="Sponsors & partners"
      description="Manage Huduma funding partners, public logo carousel profiles, and directory, event, and waiting-area sponsorships."
      breadcrumbs={[{label: 'Operations'}, {label: 'Sponsors & partners'}]}
      onRefresh={() => void refetch()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      errorText="Unable to load sponsors and ad campaigns right now."
      onRetry={() => void refetch()}
    >
      {/* Flat KPI summary strip matching overall admin design */}
      <dl className={`grid grid-cols-2 lg:grid-cols-5 ${ADMIN_TABLE_SURFACE}`}>
        <div className="border-neutral-200/60 px-3 py-4 dark:border-neutral-800/60">
          <dt className="text-xs text-neutral-500 dark:text-neutral-400">Active partners</dt>
          <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {summary?.activeSponsors ?? 0}
            <span className="ml-1 text-xs font-normal text-neutral-400">
              / {summary?.totalSponsors ?? 0}
            </span>
          </dd>
        </div>

        <div className="border-l border-neutral-200/60 px-3 py-4 dark:border-neutral-800/60">
          <dt className="text-xs text-neutral-500 dark:text-neutral-400">Active campaigns</dt>
          <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {summary?.activeCampaigns ?? 0}
            <span className="ml-1 text-xs font-normal text-neutral-400">
              / {summary?.totalCampaigns ?? 0}
            </span>
          </dd>
        </div>

        <div className="border-t border-neutral-200/60 px-3 py-4 lg:border-t-0 lg:border-l dark:border-neutral-800/60">
          <dt className="text-xs text-neutral-500 dark:text-neutral-400">Impressions</dt>
          <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {(summary?.totalImpressions ?? 0).toLocaleString()}
          </dd>
        </div>

        <div className="border-t border-l border-neutral-200/60 px-3 py-4 lg:border-t-0 dark:border-neutral-800/60">
          <dt className="text-xs text-neutral-500 dark:text-neutral-400">Clicks · CTR</dt>
          <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {(summary?.totalClicks ?? 0).toLocaleString()}
            <span className="ml-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {summary?.ctr ?? 0}%
            </span>
          </dd>
        </div>

        <div className="col-span-2 border-t border-neutral-200/60 px-3 py-4 lg:col-span-1 lg:border-t-0 lg:border-l dark:border-neutral-800/60">
          <dt className="text-xs text-neutral-500 dark:text-neutral-400">Nairobi time (EAT)</dt>
          <dd className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-black dark:text-white">
            {clock?.timeLabel ?? '--:--'}
          </dd>
          <div className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
            {clock?.activeDaypartLabel ? (
              <>
                {clock.activeDaypartLabel}
                {clock.calendar?.summaryLabel ? ` · ${clock.calendar.summaryLabel}` : ''}
              </>
            ) : (
              <Skeleton className="mt-1 h-3.5 w-28" aria-label="Loading active schedule" />
            )}
          </div>
        </div>
      </dl>

      {/* Workspace view switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Sponsors and ads sections"
          className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"
        >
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
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${ADMIN_FOCUS_RING} ${
                  active
                    ? 'bg-white text-black shadow-2xs dark:bg-neutral-800 dark:text-white'
                    : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: PARTNERS */}
      {tab === 'partners' && (
        <AdminSection
          title="Huduma partners & sponsors"
          description={
            data
              ? `${sponsors.length} configured · Right-click any row or click its chevron for actions`
              : 'Active partners appear in the centre carousel and receive a public profile at /partners/slug.'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {sponsors.length > 0 && (
                <Link to="/admin/sponsors/campaigns/new" className={ADMIN_ROW_NEUTRAL}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>New ad</span>
                </Link>
              )}
              <Link
                to="/admin/sponsors/new"
                className={`${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add partner</span>
              </Link>
            </div>
          }
        >
          {sponsors.length > 0 && (
            <div className="py-3">
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                <Input
                  type="search"
                  aria-label="Filter partners"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search partners by name, category, location, or tier"
                  className="w-full py-2 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          )}

          {isLoading ? (
            <SkeletonTable rows={4} columns={4} label="Loading partners" />
          ) : filteredSponsors.length === 0 ? (
            <AdminEmptyState>
              {search.trim() ? (
                <div className="space-y-2">
                  <p>No partners match your filter.</p>
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className={ADMIN_ROW_NEUTRAL}
                  >
                    Clear filter
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p>
                    No sponsors added yet. Feature local businesses and civic partners on the centre
                    directory, checklists, and outreach events.
                  </p>
                  <Link
                    to="/admin/sponsors/new"
                    className={`${ADMIN_ROW_NEUTRAL} inline-flex`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add partner</span>
                  </Link>
                </div>
              )}
            </AdminEmptyState>
          ) : (
            <div className={`overflow-x-auto ${ADMIN_TABLE_SURFACE}`}>
              <table className="w-full min-w-[740px] border-collapse text-left">
                <thead className={ADMIN_TABLE_HEAD}>
                  <tr>
                    <th className={TH}>Partner</th>
                    <th className={TH}>Tier &amp; category</th>
                    <th className={TH}>Visibility</th>
                    <th className={`${TH} text-right`}>Ads</th>
                    <th className={`${TH} text-right`}>Performance</th>
                    <th className={`${TH} text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200/60 dark:divide-neutral-800/60">
                  {filteredSponsors.map((s) => {
                    const menuOpen = sponsorMenu?.sponsor.id === s.id;
                    const logoKey = `sp-${s.id}`;
                    const showLogo = Boolean(s.logoUrl && !failedLogos[logoKey]);
                    return (
                      <tr
                        key={s.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setSponsorMenu({
                            sponsor: s,
                            x: e.clientX,
                            y: e.clientY,
                            viaButton: false,
                          });
                        }}
                        className={`transition ${
                          menuOpen
                            ? 'bg-white/65 dark:bg-neutral-900/75'
                            : 'hover:bg-white/45 dark:hover:bg-neutral-900/45'
                        }`}
                      >
                        <td className="px-4 py-3 align-middle">
                          <div className="flex items-center gap-3">
                            {showLogo ? (
                              <img
                                src={s.logoUrl || ''}
                                alt=""
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedLogos((prev) => ({...prev, [logoKey]: true}))
                                }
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
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-semibold text-black dark:text-white">
                                  {s.name}
                                </span>
                                <Link
                                  to="/partners/$slug"
                                  params={{slug: s.slug}}
                                  className="inline-flex shrink-0 items-center text-neutral-400 transition hover:text-black dark:hover:text-white"
                                  title="View public partner page"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </Link>
                              </div>
                              <div className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                                /partners/{s.slug}
                                {s.location ? ` · ${s.location}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 align-middle text-xs">
                          <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                            {tierLabel(s.tier)}
                          </div>
                          <div className="text-neutral-500 dark:text-neutral-400">
                            {s.category}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-middle text-xs">
                          <div
                            className={`font-semibold ${
                              s.isActive
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            {s.isActive ? 'Active' : 'Paused'}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {s.showOnCentrePage ? 'Shown in carousel' : 'Direct link only'}
                          </div>
                          {(s.managerCount ?? 0) > 0 && (
                            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              {s.managerCount} manager{s.managerCount === 1 ? '' : 's'}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-middle text-right font-mono text-xs tabular-nums text-neutral-700 dark:text-neutral-300">
                          {s.activeCampaignCount ?? 0} / {s.campaignCount ?? 0}
                        </td>

                        <td className="px-4 py-3 align-middle text-right font-mono text-xs tabular-nums text-neutral-700 dark:text-neutral-300">
                          <div>{(s.impressions ?? 0).toLocaleString()} views</div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {(s.clicks ?? 0).toLocaleString()} clicks
                          </div>
                        </td>

                        <td className="px-4 py-3 align-middle text-right">
                          <AdminMenuChevronTrigger
                            open={menuOpen}
                            disabled={busyKey === `sponsor-${s.id}` || !isOnline}
                            ariaLabel={`Actions for ${s.name}`}
                            onTriggerClick={(e) => {
                              e.stopPropagation();
                              if (menuOpen && sponsorMenu.viaButton) {
                                setSponsorMenu(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              setSponsorMenu({
                                sponsor: s,
                                x: rect.right - 240,
                                y: rect.bottom + 6,
                                viaButton: true,
                              });
                            }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AdminSection>
      )}

      {/* TAB 2: AD CAMPAIGNS */}
      {tab === 'campaigns' && (
        <AdminSection
          title="Context-aware ad campaigns"
          description={
            data
              ? `${campaigns.length} campaign${campaigns.length === 1 ? '' : 's'} · Right-click any row or click its chevron for actions`
              : 'Target Nairobi time windows, Kenyan public holidays, audience segments, counties, live centre events, and daily caps.'
          }
          actions={
            sponsors.length > 0 ? (
              <Link
                to="/admin/sponsors/campaigns/new"
                className={`${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create campaign</span>
              </Link>
            ) : (
              <Link
                to="/admin/sponsors/new"
                className={`${ADMIN_ROW_BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}
              >
                <Handshake className="h-3.5 w-3.5" />
                <span>Add partner first</span>
              </Link>
            )
          }
        >
          {campaigns.length > 0 && (
            <div className="py-3">
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                <Input
                  type="search"
                  aria-label="Filter campaigns"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search campaigns by title, headline, partner, or time window"
                  className="w-full py-2 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          )}

          {isLoading ? (
            <SkeletonTable rows={4} columns={4} label="Loading campaigns" />
          ) : filteredCampaigns.length === 0 ? (
            <AdminEmptyState>
              {search.trim() ? (
                <div className="space-y-2">
                  <p>No campaigns match your filter.</p>
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className={ADMIN_ROW_NEUTRAL}
                  >
                    Clear filter
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p>
                    {sponsors.length === 0
                      ? 'Add a partner first, then launch directory, event, and waiting-area sponsorships.'
                      : 'No sponsorship campaigns yet. Create your first campaign to feature partner offers alongside directory pages and events.'}
                  </p>
                  {sponsors.length > 0 ? (
                    <Link
                      to="/admin/sponsors/campaigns/new"
                      className={`${ADMIN_ROW_NEUTRAL} inline-flex`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create campaign</span>
                    </Link>
                  ) : (
                    <Link
                      to="/admin/sponsors/new"
                      className={`${ADMIN_ROW_NEUTRAL} inline-flex`}
                    >
                      <Handshake className="h-3.5 w-3.5" />
                      <span>Add partner</span>
                    </Link>
                  )}
                </div>
              )}
            </AdminEmptyState>
          ) : (
            <div className={`overflow-x-auto ${ADMIN_TABLE_SURFACE}`}>
              <table className="w-full min-w-[780px] border-collapse text-left">
                <thead className={ADMIN_TABLE_HEAD}>
                  <tr>
                    <th className={TH}>Campaign</th>
                    <th className={TH}>Schedule (EAT)</th>
                    <th className={TH}>Placement &amp; rooms</th>
                    <th className={TH}>Status</th>
                    <th className={`${TH} text-right`}>Stats</th>
                    <th className={`${TH} text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200/60 dark:divide-neutral-800/60">
                  {filteredCampaigns.map((c) => {
                    const menuOpen = campaignMenu?.campaign.id === c.id;
                    const contextTags = [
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
                        ? c.targetMoments
                            .map((m) => momentLabels[m]?.shortLabel || m)
                            .slice(0, 2)
                            .join(', ')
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
                      .join(' · ');

                    return (
                      <tr
                        key={c.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setCampaignMenu({
                            campaign: c,
                            x: e.clientX,
                            y: e.clientY,
                            viaButton: false,
                          });
                        }}
                        className={`transition ${
                          menuOpen
                            ? 'bg-white/65 dark:bg-neutral-900/75'
                            : 'hover:bg-white/45 dark:hover:bg-neutral-900/45'
                        }`}
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="min-w-0 max-w-xs">
                            <div className="truncate text-sm font-semibold text-black dark:text-white">
                              {c.title}
                            </div>
                            <div className="truncate text-xs text-neutral-600 dark:text-neutral-300">
                              {c.headline}
                            </div>
                            <div className="mt-0.5 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                              {c.sponsorName} · Priority {c.priority}
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top text-xs">
                          <div className="font-semibold text-black dark:text-white">
                            {c.contextNote || c.windowBadge}
                          </div>
                          <div className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                            {c.windowLabel} · {formatDayList(c.daysOfWeek)}
                          </div>
                          {contextTags && (
                            <div className="mt-0.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                              {contextTags}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top text-xs">
                          <div className="font-medium capitalize text-neutral-800 dark:text-neutral-200">
                            {c.placement === 'both' ? 'Banner & Inline' : c.placement}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {c.targetChannelSlugs.length === 0
                              ? 'All service desks'
                              : c.targetChannelSlugs.map((slug) => `#${slug}`).join(', ')}
                          </div>
                          {(c.targetAudiences.length > 0 || c.targetCounties.length > 0) && (
                            <div className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                              {[c.targetAudiences.join(', '), c.targetCounties.join(', ')]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top text-xs">
                          {c.isLiveNow ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Live now
                            </span>
                          ) : c.isActive ? (
                            <span className="font-semibold text-amber-700 dark:text-amber-300">
                              Scheduled
                            </span>
                          ) : (
                            <span className="font-semibold text-neutral-500 dark:text-neutral-400">
                              Paused
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top text-right font-mono text-xs tabular-nums text-neutral-700 dark:text-neutral-300">
                          <div>{c.impressions.toLocaleString()} views</div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {c.clicks.toLocaleString()} clicks · {c.ctr}%
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top text-right">
                          <AdminMenuChevronTrigger
                            open={menuOpen}
                            disabled={busyKey === `camp-${c.id}` || !isOnline}
                            ariaLabel={`Actions for ${c.title}`}
                            onTriggerClick={(e) => {
                              e.stopPropagation();
                              if (menuOpen && campaignMenu.viaButton) {
                                setCampaignMenu(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              setCampaignMenu({
                                campaign: c,
                                x: rect.right - 240,
                                y: rect.bottom + 6,
                                viaButton: true,
                              });
                            }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AdminSection>
      )}

      {/* TAB 3: SIMULATOR */}
      {tab === 'simulator' && (
        <AdminSection
          title="Context-aware sponsorship simulator"
          description="Test which sponsor placement wins for any date, Kenyan public holiday, Nairobi time, audience segment, county, device, service desk, or live centre event."
          actions={
            <Button
              type="button"
              size="sm"
              disabled={simLoading}
              onClick={() => void runSimulator()}
            >
              <Play className="h-3.5 w-3.5" aria-hidden />
              <span>{simLoading ? 'Testing…' : 'Run preview'}</span>
            </Button>
          }
        >
          <div className="space-y-4 pt-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <AdminField label="Date (EAT)">
                <Input
                  id="sim-date"
                  type="date"
                  value={simDate}
                  onChange={(e) => {
                    setSimDate(e.target.value);
                    setSimDay('');
                  }}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
              <AdminField label="Time (EAT)">
                <Input
                  id="sim-time"
                  type="time"
                  value={simTime}
                  onChange={(e) => setSimTime(e.target.value)}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
              <AdminField label="Chatroom">
                <Select
                  id="sim-channel"
                  value={simChannel}
                  onChange={(e) => setSimChannel(e.target.value)}
                  className={`${ADMIN_FIELD} min-w-0`}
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
                  className={`${ADMIN_FIELD} min-w-0`}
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
                  className={`${ADMIN_FIELD} min-w-0`}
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
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>
              <AdminField label="Device">
                <Select
                  id="sim-device"
                  value={simDevice}
                  onChange={(e) => setSimDevice(e.target.value as 'desktop' | 'mobile')}
                  className={`${ADMIN_FIELD} min-w-0`}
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
                  className={`${ADMIN_FIELD} min-w-0`}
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

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200/70 pt-3 dark:border-neutral-800/70">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 text-neutral-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    disabled={simAudience === 'guest'}
                    checked={simAudience === 'guest' ? false : simVerifiedId}
                    onChange={(e) => setSimVerifiedId(e.target.checked)}
                    className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600"
                  />
                  <span>National ID verified</span>
                </label>
                <div className="w-52">
                  <Select
                    aria-label="Optional weekday override"
                    value={simDay}
                    onChange={(e) => setSimDay(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs"
                  >
                    <option value="">Auto weekday from date</option>
                    {WEEKDAYS.map((w) => (
                      <option key={w.value} value={String(w.value)}>
                        Force {w.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  {label: 'Breakfast 08:00', time: '08:00'},
                  {label: 'Lunch 12:30', time: '12:30'},
                  {label: 'Evening 19:00', time: '19:00'},
                  {
                    label: 'Madaraka Day',
                    date: `${(clock?.date || '2026').slice(0, 4)}-06-01`,
                    time: '11:00',
                  },
                  {
                    label: 'Mashujaa Day',
                    date: `${(clock?.date || '2026').slice(0, 4)}-10-20`,
                    time: '11:00',
                  },
                  {
                    label: 'Jamhuri Day',
                    date: `${(clock?.date || '2026').slice(0, 4)}-12-12`,
                    time: '12:00',
                  },
                  {
                    label: 'Payday (28th)',
                    date: `${(clock?.date || '2026-06').slice(0, 7)}-28`,
                    time: '12:30',
                  },
                  {
                    label: 'Tax Season',
                    date: `${(clock?.date || '2026').slice(0, 4)}-06-15`,
                    time: '10:00',
                  },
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
                    className={`rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 transition hover:border-black hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-500 ${ADMIN_FOCUS_RING}`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {upcomingHolidays.length > 0 && (
              <div className="border-t border-neutral-200/70 pt-3 text-xs dark:border-neutral-800/70">
                <div className="mb-2 font-medium text-neutral-600 dark:text-neutral-400">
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
                      className={`rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-[11px] text-neutral-700 transition hover:border-black hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-500 ${ADMIN_FOCUS_RING}`}
                    >
                      <strong className="font-semibold">{h.shortLabel}</strong> ·{' '}
                      <span className="font-mono tabular-nums">{h.date}</span>
                      {typeof h.daysUntil === 'number' ? ` (${h.daysUntil}d)` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {simResult && (
              <div className="space-y-4 pt-1">
                <div className={`px-4 py-4 ${ADMIN_TABLE_SURFACE}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      Selected winner ·{' '}
                      <span className="font-mono tabular-nums">
                        {simResult.clock.date} {simResult.clock.timeLabel} EAT
                      </span>{' '}
                      ({simResult.clock.activeDaypartLabel})
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-neutral-500 dark:text-neutral-400">
                      {simResult.clock.calendar?.summaryLabel && (
                        <span>{simResult.clock.calendar.summaryLabel}</span>
                      )}
                      {simResult.clock.calendar?.momentLabels &&
                        simResult.clock.calendar.momentLabels.length > 0 && (
                          <span>
                            · {simResult.clock.calendar.momentLabels.join(' · ')}
                          </span>
                        )}
                      {simResult.activeEvents?.slice(0, 2).map((ev) => (
                        <span key={ev.id} className="font-medium text-amber-700 dark:text-amber-300">
                          · Event: {ev.title}
                        </span>
                      ))}
                    </div>
                  </div>

                  {simResult.winner ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {simResult.winner.sponsorLogoUrl &&
                        !failedLogos[`sim-${simResult.winner.campaignId}`] ? (
                          <img
                            src={simResult.winner.sponsorLogoUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedLogos((prev) => ({
                                ...prev,
                                [`sim-${simResult.winner?.campaignId}`]: true,
                              }))
                            }
                            className="h-10 w-10 rounded-lg border border-neutral-200 bg-white object-contain p-1 dark:border-neutral-700"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-700 text-xs font-bold text-white">
                            {simResult.winner.sponsorName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="text-sm font-semibold text-black dark:text-white">
                            {simResult.winner.headline}
                          </div>
                          <div className="text-xs text-neutral-600 dark:text-neutral-400">
                            {simResult.winner.sponsorName} ·{' '}
                            {simResult.winner.contextBadge || simResult.winner.windowBadge} ·{' '}
                            <span className="font-mono tabular-nums">
                              {simResult.winner.windowLabel}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                        Score {simResult.winner.score}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-neutral-600 dark:text-neutral-400">
                      No eligible placement matches this exact date, time, audience, event, and
                      service desk.
                    </p>
                  )}
                </div>

                <div className={`overflow-x-auto ${ADMIN_TABLE_SURFACE}`}>
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead className={ADMIN_TABLE_HEAD}>
                      <tr>
                        <th className={TH}>Campaign</th>
                        <th className={TH}>Window</th>
                        <th className={TH}>Eligible</th>
                        <th className={TH}>Score / Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200/60 dark:divide-neutral-800/60">
                      {simResult.candidates.map((cand) => (
                        <tr
                          key={cand.campaignId}
                          className="transition hover:bg-white/45 dark:hover:bg-neutral-900/45"
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-black dark:text-white">
                              {cand.title}
                            </div>
                            <div className="text-neutral-500 dark:text-neutral-400">
                              {cand.sponsorName}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-neutral-600 tabular-nums dark:text-neutral-300">
                            {cand.windowBadge} · {cand.windowLabel}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-semibold ${
                                cand.eligible
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-neutral-500 dark:text-neutral-400'
                              }`}
                            >
                              {cand.eligible ? 'Eligible' : 'Skipped'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300">
                            {cand.eligible ? (
                              <span>
                                <strong className="font-mono text-black tabular-nums dark:text-white">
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
            )}
          </div>
        </AdminSection>
      )}

      {/* Partner row context menu */}
      {sponsorMenu &&
        (() => {
          const s = sponsorMenu.sponsor;
          const busy = busyKey === `sponsor-${s.id}` || !isOnline;
          const items: AdminMenuEntry[] = [
            {id: 'hdr-sp', heading: s.name},
            {
              id: 'sp-public',
              label: 'View public page',
              icon: <ExternalLink />,
              onSelect: () => void navigate({to: '/partners/$slug', params: {slug: s.slug}}),
            },
            {
              id: 'sp-new-ad',
              label: 'Create ad campaign',
              icon: <Plus />,
              onSelect: () =>
                void navigate({
                  to: '/admin/sponsors/campaigns/new',
                  search: {sponsorId: s.id},
                }),
            },
            {id: 'sep-manage', separator: true},
            {
              id: 'sp-edit',
              label: 'Edit partner',
              icon: <Pencil />,
              onSelect: () =>
                void navigate({
                  to: '/admin/sponsors/$sponsorId/edit',
                  params: {sponsorId: String(s.id)},
                }),
            },
            {
              id: 'sp-toggle',
              label: s.isActive ? 'Pause partner' : 'Activate partner',
              icon: s.isActive ? <Pause /> : <Play />,
              disabled: busy,
              onSelect: () => void handleToggleSponsorActive(s),
            },
            {id: 'sep-danger', separator: true},
            {
              id: 'sp-delete',
              label: 'Remove partner…',
              icon: <Trash2 />,
              danger: true,
              disabled: busy,
              onSelect: () =>
                void navigate({
                  to: '/admin/sponsors/$sponsorId/delete',
                  params: {sponsorId: String(s.id)},
                }),
            },
          ];

          return (
            <AdminContextMenu
              x={sponsorMenu.x}
              y={sponsorMenu.y}
              ariaLabel={`Actions for ${s.name}`}
              items={items}
              onClose={() => setSponsorMenu(null)}
            />
          );
        })()}

      {/* Campaign row context menu */}
      {campaignMenu &&
        (() => {
          const c = campaignMenu.campaign;
          const busy = busyKey === `camp-${c.id}` || !isOnline;
          const items: AdminMenuEntry[] = [
            {id: 'hdr-camp', heading: c.title},
            {
              id: 'camp-edit',
              label: 'Edit campaign',
              icon: <Pencil />,
              onSelect: () =>
                void navigate({
                  to: '/admin/sponsors/campaigns/$campaignId/edit',
                  params: {campaignId: String(c.id)},
                }),
            },
            {
              id: 'camp-toggle',
              label: c.isActive ? 'Pause campaign' : 'Resume campaign',
              icon: c.isActive ? <Pause /> : <Play />,
              disabled: busy,
              onSelect: () => void handleToggleCampaignActive(c),
            },
            {id: 'sep-danger', separator: true},
            {
              id: 'camp-delete',
              label: 'Delete campaign…',
              icon: <Trash2 />,
              danger: true,
              disabled: busy,
              onSelect: () =>
                void navigate({
                  to: '/admin/sponsors/campaigns/$campaignId/delete',
                  params: {campaignId: String(c.id)},
                }),
            },
          ];

          return (
            <AdminContextMenu
              x={campaignMenu.x}
              y={campaignMenu.y}
              ariaLabel={`Actions for ${c.title}`}
              items={items}
              onClose={() => setCampaignMenu(null)}
            />
          );
        })()}
    </AdminLayout>
  );
};
