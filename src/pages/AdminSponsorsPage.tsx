import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  Clock,
  ExternalLink,
  Handshake,
  ImagePlus,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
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
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type AdAudienceSegment,
  type AdDateMode,
  type AdDaypart,
  type AdEventMode,
  type AdPlacement,
  type AdminAdPreviewResponse,
  type SponsorAdCampaignRecord,
  type SponsorCategory,
  type SponsorRecord,
  type SponsorTier,
} from '../lib/api.ts';
import {hasAdminRight} from '../lib/permissions.ts';

type TabKey = 'partners' | 'campaigns' | 'simulator';

const SPONSOR_CATEGORIES: SponsorCategory[] = [
  'Restaurant & Food',
  'Banking & Finance',
  'Telecom',
  'Health & Pharmacy',
  'Transport & Mobility',
  'Education',
  'Retail',
  'Civic Partner',
  'Other',
];

const SPONSOR_TIERS: Array<{value: SponsorTier; label: string; hint: string}> = [
  {value: 'platinum', label: 'Platinum', hint: 'Highest priority (+30)'},
  {value: 'gold', label: 'Gold', hint: 'Strong boost (+20)'},
  {value: 'silver', label: 'Silver', hint: 'Standard boost (+10)'},
  {value: 'community', label: 'Community', hint: 'Baseline partner'},
];

const DAYPART_OPTIONS: Array<{value: AdDaypart; label: string; hours: string}> = [
  {value: 'all_day', label: 'All day', hours: '00:00–23:59'},
  {value: 'breakfast', label: 'Breakfast / Morning', hours: '05:30–10:30'},
  {value: 'lunch', label: 'Lunch', hours: '11:30–15:00'},
  {value: 'afternoon', label: 'Afternoon', hours: '15:00–17:30'},
  {value: 'evening', label: 'Evening', hours: '17:30–21:30'},
  {value: 'night', label: 'Night / Late', hours: '21:30–05:30'},
  {value: 'custom', label: 'Custom window', hours: 'Set HH:MM–HH:MM'},
];

const WEEKDAYS: Array<{value: number; short: string; label: string}> = [
  {value: 0, short: 'Sun', label: 'Sunday'},
  {value: 1, short: 'Mon', label: 'Monday'},
  {value: 2, short: 'Tue', label: 'Tuesday'},
  {value: 3, short: 'Wed', label: 'Wednesday'},
  {value: 4, short: 'Thu', label: 'Thursday'},
  {value: 5, short: 'Fri', label: 'Friday'},
  {value: 6, short: 'Sat', label: 'Saturday'},
];

const EMPTY_SPONSOR_FORM = {
  name: '',
  slug: '',
  tagline: '',
  description: '',
  category: 'Restaurant & Food' as SponsorCategory,
  tier: 'gold' as SponsorTier,
  websiteUrl: '',
  contactPhone: '',
  contactEmail: '',
  location: '',
  county: '',
  accentColor: '#059669',
  sortOrder: '0',
  showOnCentrePage: true,
  isActive: true,
  removeLogo: false,
  removeBannerImage: false,
};

const DATE_MODE_OPTIONS: Array<{value: AdDateMode; label: string; hint: string}> = [
  {value: 'any', label: 'Any date', hint: 'Normal schedule'},
  {value: 'weekdays_only', label: 'Working weekdays only', hint: 'Skips weekends & holidays'},
  {value: 'weekends_only', label: 'Weekends only', hint: 'Sat & Sun'},
  {value: 'holidays_only', label: 'Kenyan public holidays only', hint: 'Optional holiday selection'},
  {value: 'non_holidays_only', label: 'Pause on public holidays', hint: 'Normal days only'},
  {value: 'specific_dates', label: 'Specific dates only', hint: 'Exact YYYY-MM-DD list'},
];

const EVENT_MODE_OPTIONS: Array<{value: AdEventMode; label: string}> = [
  {value: 'any', label: 'Any day (auto-boost if event partner)'},
  {value: 'during_event', label: 'Only during a centre event today'},
  {value: 'event_partner_only', label: 'Only when sponsor backs an event'},
  {value: 'specific_events', label: 'Only for selected events'},
];

const ROOM_TYPE_OPTIONS: Array<{value: 'general' | 'department' | 'custom'; label: string}> = [
  {value: 'general', label: 'General lobby'},
  {value: 'department', label: 'Departments'},
  {value: 'custom', label: 'Custom rooms'},
];

const EMPTY_CAMPAIGN_FORM = {
  sponsorId: '',
  title: '',
  headline: '',
  body: '',
  ctaLabel: 'Learn more',
  targetUrl: '',
  placement: 'both' as AdPlacement,
  daypart: 'lunch' as AdDaypart,
  startTime: '11:30',
  endTime: '15:00',
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6] as number[],
  targetChannelSlugs: [] as string[],
  priority: '60',
  startDate: '',
  endDate: '',
  dateMode: 'any' as AdDateMode,
  targetHolidayKeys: [] as string[],
  targetMoments: [] as string[],
  includeHolidayEve: false,
  specificDatesText: '',
  targetAudiences: [] as AdAudienceSegment[],
  targetCountiesText: '',
  targetRoomTypes: [] as Array<'general' | 'department' | 'custom'>,
  targetEventMode: 'any' as AdEventMode,
  targetEventIds: [] as number[],
  targetEventCategories: [] as string[],
  boostWhenEventPartner: true,
  rotationWeight: '1',
  dailyImpressionCap: '',
  contextNote: '',
  isActive: true,
  removeImage: false,
};

function tierBadgeClass(tier: SponsorTier): string {
  switch (tier) {
    case 'platinum':
      return 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900';
    case 'gold':
      return 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300';
    case 'silver':
      return 'bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200';
    default:
      return 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
}

function tierLabel(tier: SponsorTier): string {
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

function formatDayList(days: number[]): string {
  if (!days || days.length === 0 || days.length === 7) return 'Every day';
  const sorted = [...days].sort((a, b) => a - b);
  return sorted.map((d) => WEEKDAYS.find((w) => w.value === d)?.short ?? String(d)).join(', ');
}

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

  const [tab, setTab] = useState<TabKey>('partners');
  const [search, setSearch] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Sponsor form dialog
  const [sponsorDialogOpen, setSponsorDialogOpen] = useState(false);
  const [editingSponsor, setEditingSponsor] = useState<SponsorRecord | null>(null);
  const [sponsorForm, setSponsorForm] = useState(EMPTY_SPONSOR_FORM);
  const [sponsorLogoFile, setSponsorLogoFile] = useState<File | null>(null);
  const [sponsorBannerFile, setSponsorBannerFile] = useState<File | null>(null);
  const [sponsorFormError, setSponsorFormError] = useState<string | null>(null);
  const [deleteSponsorTarget, setDeleteSponsorTarget] = useState<SponsorRecord | null>(null);

  // Campaign form dialog
  const [campaignDialogOpen, setCampaignDialogOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<SponsorAdCampaignRecord | null>(null);
  const [campaignForm, setCampaignForm] = useState(EMPTY_CAMPAIGN_FORM);
  const [campaignImageFile, setCampaignImageFile] = useState<File | null>(null);
  const [campaignFormError, setCampaignFormError] = useState<string | null>(null);
  const [deleteCampaignTarget, setDeleteCampaignTarget] = useState<SponsorAdCampaignRecord | null>(
    null,
  );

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
  const holidayCatalog = data?.holidayCatalog ?? [];
  const upcomingHolidays = data?.upcomingHolidays ?? [];
  const momentLabels = data?.momentLabels ?? {};
  const audienceOptions = data?.audienceOptions;
  const eventCategories = data?.eventCategories ?? [];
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

  const openEditSponsor = (s: SponsorRecord) => {
    setEditingSponsor(s);
    setSponsorForm({
      name: s.name,
      slug: s.slug,
      tagline: s.tagline,
      description: s.description,
      category: s.category,
      tier: s.tier,
      websiteUrl: s.websiteUrl,
      contactPhone: s.contactPhone,
      contactEmail: s.contactEmail,
      location: s.location,
      county: s.county,
      accentColor: s.accentColor || '#059669',
      sortOrder: String(s.sortOrder ?? 0),
      showOnCentrePage: s.showOnCentrePage,
      isActive: s.isActive,
      removeLogo: false,
      removeBannerImage: false,
    });
    setSponsorLogoFile(null);
    setSponsorBannerFile(null);
    setSponsorFormError(null);
    setSponsorDialogOpen(true);
  };

  const handleSaveSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSponsor) return;
    if (!sponsorForm.name.trim()) {
      setSponsorFormError('Partner name is required.');
      return;
    }
    setSponsorFormError(null);
    setBusyKey('save-sponsor');
    try {
      const form = new FormData();
      form.append('name', sponsorForm.name.trim());
      if (sponsorForm.slug.trim()) form.append('slug', sponsorForm.slug.trim());
      form.append('tagline', sponsorForm.tagline.trim());
      form.append('description', sponsorForm.description.trim());
      form.append('category', sponsorForm.category);
      form.append('tier', sponsorForm.tier);
      form.append('websiteUrl', sponsorForm.websiteUrl.trim());
      form.append('contactPhone', sponsorForm.contactPhone.trim());
      form.append('contactEmail', sponsorForm.contactEmail.trim());
      form.append('location', sponsorForm.location.trim());
      form.append('county', sponsorForm.county.trim());
      form.append('accentColor', sponsorForm.accentColor.trim() || '#059669');
      form.append('sortOrder', String(Number(sponsorForm.sortOrder) || 0));
      form.append('showOnCentrePage', String(sponsorForm.showOnCentrePage));
      form.append('isActive', String(sponsorForm.isActive));
      if (sponsorLogoFile) form.append('logo', sponsorLogoFile);
      if (sponsorBannerFile) form.append('bannerImage', sponsorBannerFile);
      if (sponsorForm.removeLogo) form.append('removeLogo', 'true');
      if (sponsorForm.removeBannerImage) form.append('removeBannerImage', 'true');
      await api.updateAdminSponsor(editingSponsor.id, form);
      toast.success(`${sponsorForm.name.trim()} changes are live.`, {title: 'Partner updated'});
      setSponsorDialogOpen(false);
      await invalidateAll();
    } catch (err) {
      setSponsorFormError(adminErrorText(err, 'Unable to save partner.'));
    } finally {
      setBusyKey(null);
    }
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

  const handleDeleteSponsor = async () => {
    if (!deleteSponsorTarget) return;
    setBusyKey(`del-sponsor-${deleteSponsorTarget.id}`);
    try {
      await api.deleteAdminSponsor(deleteSponsorTarget.id);
      toast.success(`${deleteSponsorTarget.name} and its ads were deleted.`, {
        title: 'Partner removed',
      });
      setDeleteSponsorTarget(null);
      await invalidateAll();
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to delete partner.'), {title: 'Delete failed'});
    } finally {
      setBusyKey(null);
    }
  };

  const openCreateCampaign = (preselectedSponsorId?: number) => {
    const defaultSponsorId =
      preselectedSponsorId ?? (sponsors.length > 0 ? sponsors[0].id : undefined);
    setEditingCampaign(null);
    setCampaignForm({
      ...EMPTY_CAMPAIGN_FORM,
      sponsorId: defaultSponsorId ? String(defaultSponsorId) : '',
    });
    setCampaignImageFile(null);
    setCampaignFormError(null);
    setCampaignDialogOpen(true);
  };

  const openEditCampaign = (c: SponsorAdCampaignRecord) => {
    setEditingCampaign(c);
    setCampaignForm({
      sponsorId: String(c.sponsorId),
      title: c.title,
      headline: c.headline,
      body: c.body,
      ctaLabel: c.ctaLabel || 'Learn more',
      targetUrl: c.targetUrl,
      placement: c.placement,
      daypart: c.daypart,
      startTime: c.startTime || '11:30',
      endTime: c.endTime || '15:00',
      daysOfWeek: c.daysOfWeek.length > 0 ? c.daysOfWeek : [0, 1, 2, 3, 4, 5, 6],
      targetChannelSlugs: c.targetChannelSlugs || [],
      priority: String(c.priority ?? 50),
      startDate: c.startDate || '',
      endDate: c.endDate || '',
      dateMode: c.dateMode || 'any',
      targetHolidayKeys: c.targetHolidayKeys || [],
      targetMoments: c.targetMoments || [],
      includeHolidayEve: Boolean(c.includeHolidayEve),
      specificDatesText: (c.specificDates || []).join(', '),
      targetAudiences: c.targetAudiences || [],
      targetCountiesText: (c.targetCounties || []).join(', '),
      targetRoomTypes: c.targetRoomTypes || [],
      targetEventMode: c.targetEventMode || 'any',
      targetEventIds: c.targetEventIds || [],
      targetEventCategories: c.targetEventCategories || [],
      boostWhenEventPartner: c.boostWhenEventPartner !== false,
      rotationWeight: String(c.rotationWeight ?? 1),
      dailyImpressionCap: c.dailyImpressionCap ? String(c.dailyImpressionCap) : '',
      contextNote: c.contextNote || '',
      isActive: c.isActive,
      removeImage: false,
    });
    setCampaignImageFile(null);
    setCampaignFormError(null);
    setCampaignDialogOpen(true);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    const sponsorId = Number(campaignForm.sponsorId);
    if (!Number.isInteger(sponsorId) || sponsorId <= 0) {
      setCampaignFormError('Select a sponsor partner first.');
      return;
    }
    if (!campaignForm.title.trim() || !campaignForm.headline.trim()) {
      setCampaignFormError('Campaign title and headline are required.');
      return;
    }
    setCampaignFormError(null);
    setBusyKey('save-campaign');
    try {
      const form = new FormData();
      form.append('title', campaignForm.title.trim());
      form.append('headline', campaignForm.headline.trim());
      form.append('body', campaignForm.body.trim());
      form.append('ctaLabel', campaignForm.ctaLabel.trim() || 'Learn more');
      form.append('targetUrl', campaignForm.targetUrl.trim());
      form.append('placement', campaignForm.placement);
      form.append('daypart', campaignForm.daypart);
      if (campaignForm.daypart === 'custom') {
        form.append('startTime', campaignForm.startTime);
        form.append('endTime', campaignForm.endTime);
      }
      form.append(
        'daysOfWeek',
        JSON.stringify(
          campaignForm.daysOfWeek.length > 0 ? campaignForm.daysOfWeek : [0, 1, 2, 3, 4, 5, 6],
        ),
      );
      form.append('targetChannelSlugs', JSON.stringify(campaignForm.targetChannelSlugs));
      form.append('priority', String(Number(campaignForm.priority) || 50));
      form.append('startDate', campaignForm.startDate);
      form.append('endDate', campaignForm.endDate);
      form.append('dateMode', campaignForm.dateMode);
      form.append('targetHolidayKeys', JSON.stringify(campaignForm.targetHolidayKeys));
      form.append('targetMoments', JSON.stringify(campaignForm.targetMoments));
      form.append('includeHolidayEve', String(campaignForm.includeHolidayEve));
      form.append(
        'specificDates',
        JSON.stringify(
          campaignForm.specificDatesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      );
      form.append('targetAudiences', JSON.stringify(campaignForm.targetAudiences));
      form.append(
        'targetCounties',
        JSON.stringify(
          campaignForm.targetCountiesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      );
      form.append('targetRoomTypes', JSON.stringify(campaignForm.targetRoomTypes));
      form.append('targetEventMode', campaignForm.targetEventMode);
      form.append('targetEventIds', JSON.stringify(campaignForm.targetEventIds));
      form.append('targetEventCategories', JSON.stringify(campaignForm.targetEventCategories));
      form.append('boostWhenEventPartner', String(campaignForm.boostWhenEventPartner));
      form.append('rotationWeight', String(Number(campaignForm.rotationWeight) || 1));
      form.append('dailyImpressionCap', campaignForm.dailyImpressionCap.trim());
      form.append('contextNote', campaignForm.contextNote.trim());
      form.append('isActive', String(campaignForm.isActive));
      if (campaignImageFile) form.append('image', campaignImageFile);

      if (editingCampaign) {
        if (campaignForm.removeImage) form.append('removeImage', 'true');
        await api.updateAdminAdCampaign(editingCampaign.id, form);
        toast.success(`${campaignForm.title.trim()} saved.`, {title: 'Campaign updated'});
      } else {
        await api.createAdminAdCampaign(sponsorId, form);
        toast.success(`${campaignForm.title.trim()} is scheduled.`, {title: 'Campaign launched'});
      }
      setCampaignDialogOpen(false);
      await invalidateAll();
    } catch (err) {
      setCampaignFormError(adminErrorText(err, 'Unable to save campaign.'));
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

  const handleDeleteCampaign = async () => {
    if (!deleteCampaignTarget) return;
    setBusyKey(`del-camp-${deleteCampaignTarget.id}`);
    try {
      await api.deleteAdminAdCampaign(deleteCampaignTarget.id);
      toast.success(`${deleteCampaignTarget.title} was removed.`, {title: 'Campaign deleted'});
      setDeleteCampaignTarget(null);
      await invalidateAll();
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to delete campaign.'), {title: 'Delete failed'});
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

  const toggleWeekday = (day: number) => {
    setCampaignForm((prev) => {
      const exists = prev.daysOfWeek.includes(day);
      const next = exists
        ? prev.daysOfWeek.filter((d) => d !== day)
        : [...prev.daysOfWeek, day].sort((a, b) => a - b);
      return {...prev, daysOfWeek: next.length === 0 ? [day] : next};
    });
  };

  const toggleChannelSlug = (slug: string) => {
    setCampaignForm((prev) => {
      const exists = prev.targetChannelSlugs.includes(slug);
      return {
        ...prev,
        targetChannelSlugs: exists
          ? prev.targetChannelSlugs.filter((s) => s !== slug)
          : [...prev.targetChannelSlugs, slug],
      };
    });
  };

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
            onClick={() => openCreateCampaign()}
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
                onClick={() => setTab(item.key)}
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
                            <button
                              type="button"
                              onClick={() => openCreateCampaign(s.id)}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_NEUTRAL}`}
                              title="Create ad campaign for this partner"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Ad</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSponsor(s)}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_NEUTRAL}`}
                              title="Edit partner"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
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
                            <button
                              type="button"
                              onClick={() => setDeleteSponsorTarget(s)}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_DANGER}`}
                              title="Delete partner"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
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
                  <Button type="button" size="sm" onClick={() => openCreateCampaign()}>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Create ad campaign</span>
                  </Button>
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
                            <button
                              type="button"
                              onClick={() => openEditCampaign(c)}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_NEUTRAL}`}
                              title="Edit campaign"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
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
                            <button
                              type="button"
                              onClick={() => setDeleteCampaignTarget(c)}
                              className={`${ADMIN_ROW_BTN} ${ADMIN_ROW_DANGER}`}
                              title="Delete campaign"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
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
                <select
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
                </select>
              </AdminField>
              <AdminField label="Placement">
                <select
                  id="sim-placement"
                  value={simPlacement}
                  onChange={(e) => setSimPlacement(e.target.value as 'banner' | 'inline')}
                  className={ADMIN_FIELD}
                >
                  <option value="banner">Chatroom banner</option>
                  <option value="inline">Inline card</option>
                </select>
              </AdminField>
              <AdminField label="Audience">
                <select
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
                </select>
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
                <select
                  id="sim-device"
                  value={simDevice}
                  onChange={(e) => setSimDevice(e.target.value as 'desktop' | 'mobile')}
                  className={ADMIN_FIELD}
                >
                  <option value="desktop">Desktop / laptop</option>
                  <option value="mobile">Mobile</option>
                </select>
              </AdminField>
              <AdminField label="Simulate live event today">
                <select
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
                </select>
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
                <select
                  aria-label="Optional weekday override"
                  value={simDay}
                  onChange={(e) => setSimDay(e.target.value)}
                  className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-[11px] text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                >
                  <option value="">Auto weekday from date</option>
                  {WEEKDAYS.map((w) => (
                    <option key={w.value} value={String(w.value)}>
                      Force {w.label}
                    </option>
                  ))}
                </select>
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

      {/* SPONSOR EDIT DIALOG */}
      <Dialog
        open={sponsorDialogOpen}
        onOpenChange={setSponsorDialogOpen}
        fullScreen
      >
        <DialogHeader onClose={() => setSponsorDialogOpen(false)}>
          <DialogTitle>Edit partner</DialogTitle>
          <DialogDescription>
            Update branding, funding tier, contact info, and centre carousel visibility.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSaveSponsor(e)} className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="mx-auto w-full max-w-4xl space-y-4">
          {sponsorFormError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {sponsorFormError}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label="Partner name *">
              <Input
                id="sp-name"
                required
                value={sponsorForm.name}
                onChange={(e) => setSponsorForm((f) => ({...f, name: e.target.value}))}
                placeholder="e.g. Mama Njeri Kitchen"
              />
            </AdminField>
            <AdminField label="URL slug (optional)">
              <Input
                id="sp-slug"
                value={sponsorForm.slug}
                onChange={(e) => setSponsorForm((f) => ({...f, slug: e.target.value}))}
                placeholder="mama-njeri-kitchen"
              />
            </AdminField>
            <AdminField label="Category">
              <select
                id="sp-cat"
                value={sponsorForm.category}
                onChange={(e) =>
                  setSponsorForm((f) => ({...f, category: e.target.value as SponsorCategory}))
                }
                className={ADMIN_FIELD}
              >
                {SPONSOR_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </AdminField>
            <AdminField label="Sponsorship tier">
              <select
                id="sp-tier"
                value={sponsorForm.tier}
                onChange={(e) =>
                  setSponsorForm((f) => ({...f, tier: e.target.value as SponsorTier}))
                }
                className={ADMIN_FIELD}
              >
                {SPONSOR_TIERS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label} — {t.hint}
                  </option>
                ))}
              </select>
            </AdminField>
          </div>

          <AdminField label="Short tagline">
            <Input
              id="sp-tagline"
              value={sponsorForm.tagline}
              onChange={(e) => setSponsorForm((f) => ({...f, tagline: e.target.value}))}
              placeholder="Fresh nyama choma & lunch specials near Huduma Centre"
            />
          </AdminField>

          <AdminField label="About this partner">
            <Textarea
              id="sp-desc"
              rows={3}
              value={sponsorForm.description}
              onChange={(e) => setSponsorForm((f) => ({...f, description: e.target.value}))}
              placeholder="Share what this partner offers and how they support citizens."
            />
          </AdminField>

          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label="Website URL">
              <Input
                id="sp-web"
                value={sponsorForm.websiteUrl}
                onChange={(e) => setSponsorForm((f) => ({...f, websiteUrl: e.target.value}))}
                placeholder="https://example.co.ke"
              />
            </AdminField>
            <AdminField label="Phone">
              <Input
                id="sp-phone"
                value={sponsorForm.contactPhone}
                onChange={(e) => setSponsorForm((f) => ({...f, contactPhone: e.target.value}))}
                placeholder="+254 700 000 000"
              />
            </AdminField>
            <AdminField label="Email">
              <Input
                id="sp-email"
                type="email"
                value={sponsorForm.contactEmail}
                onChange={(e) => setSponsorForm((f) => ({...f, contactEmail: e.target.value}))}
                placeholder="hello@partner.co.ke"
              />
            </AdminField>
            <AdminField label="Location / Branch">
              <Input
                id="sp-loc"
                value={sponsorForm.location}
                onChange={(e) => setSponsorForm((f) => ({...f, location: e.target.value}))}
                placeholder="Kenyatta Ave, opposite Huduma Centre"
              />
            </AdminField>
            <AdminField label="County">
              <Input
                id="sp-county"
                value={sponsorForm.county}
                onChange={(e) => setSponsorForm((f) => ({...f, county: e.target.value}))}
                placeholder="Nairobi"
              />
            </AdminField>
            <div className="grid grid-cols-2 gap-2">
              <AdminField label="Accent color">
                <Input
                  id="sp-color"
                  type="color"
                  value={sponsorForm.accentColor}
                  onChange={(e) => setSponsorForm((f) => ({...f, accentColor: e.target.value}))}
                  className="h-9 p-1"
                />
              </AdminField>
              <AdminField label="Sort order">
                <Input
                  id="sp-order"
                  type="number"
                  min={0}
                  max={999}
                  value={sponsorForm.sortOrder}
                  onChange={(e) => setSponsorForm((f) => ({...f, sortOrder: e.target.value}))}
                />
              </AdminField>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
              <label className="flex items-center gap-2 text-xs font-semibold text-black dark:text-white">
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Partner logo</span>
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => setSponsorLogoFile(e.target.files?.[0] || null)}
                className="mt-2 block w-full text-xs text-neutral-600 file:mr-2 file:rounded-md file:border-0 file:bg-neutral-100 file:px-2.5 file:py-1 file:text-xs file:font-semibold hover:file:bg-neutral-200 dark:text-neutral-300 dark:file:bg-neutral-800"
              />
              {editingSponsor?.logoUrl && !sponsorLogoFile && (
                <label className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                  <input
                    type="checkbox"
                    checked={sponsorForm.removeLogo}
                    onChange={(e) => setSponsorForm((f) => ({...f, removeLogo: e.target.checked}))}
                  />
                  <span>Remove current logo</span>
                </label>
              )}
            </div>
            <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
              <label className="flex items-center gap-2 text-xs font-semibold text-black dark:text-white">
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Banner image (partner page)</span>
              </label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => setSponsorBannerFile(e.target.files?.[0] || null)}
                className="mt-2 block w-full text-xs text-neutral-600 file:mr-2 file:rounded-md file:border-0 file:bg-neutral-100 file:px-2.5 file:py-1 file:text-xs file:font-semibold hover:file:bg-neutral-200 dark:text-neutral-300 dark:file:bg-neutral-800"
              />
              {editingSponsor?.bannerImageUrl && !sponsorBannerFile && (
                <label className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                  <input
                    type="checkbox"
                    checked={sponsorForm.removeBannerImage}
                    onChange={(e) =>
                      setSponsorForm((f) => ({...f, removeBannerImage: e.target.checked}))
                    }
                  />
                  <span>Remove current banner</span>
                </label>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-xs">
            <label className="flex items-center gap-2 font-medium text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                checked={sponsorForm.showOnCentrePage}
                onChange={(e) =>
                  setSponsorForm((f) => ({...f, showOnCentrePage: e.target.checked}))
                }
              />
              <span>Show logo in Huduma Centre carousel</span>
            </label>
            <label className="flex items-center gap-2 font-medium text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                checked={sponsorForm.isActive}
                onChange={(e) => setSponsorForm((f) => ({...f, isActive: e.target.checked}))}
              />
              <span>Active</span>
            </label>
          </div>
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSponsorDialogOpen(false)}
              disabled={busyKey === 'save-sponsor'}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busyKey === 'save-sponsor'}>
              {busyKey === 'save-sponsor' ? 'Saving…' : 'Save partner'}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* CAMPAIGN CREATE/EDIT DIALOG */}
      <Dialog
        open={campaignDialogOpen}
        onOpenChange={setCampaignDialogOpen}
        fullScreen
      >
        <DialogHeader onClose={() => setCampaignDialogOpen(false)}>
          <DialogTitle>{editingCampaign ? 'Edit ad campaign' : 'New ad campaign'}</DialogTitle>
          <DialogDescription>
            Target a Nairobi time window so citizens see timely offers (e.g. lunch specials from
            11:30–15:00 EAT).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSaveCampaign(e)} className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="mx-auto w-full max-w-4xl space-y-4">
          {campaignFormError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {campaignFormError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label="Sponsor partner *">
              <select
                id="camp-sponsor"
                required
                disabled={Boolean(editingCampaign)}
                value={campaignForm.sponsorId}
                onChange={(e) => setCampaignForm((f) => ({...f, sponsorId: e.target.value}))}
                className={ADMIN_FIELD}
              >
                <option value="">Select partner…</option>
                {sponsors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({tierLabel(s.tier)})
                  </option>
                ))}
              </select>
            </AdminField>
            <AdminField label="Internal campaign name *">
              <Input
                id="camp-title"
                required
                value={campaignForm.title}
                onChange={(e) => setCampaignForm((f) => ({...f, title: e.target.value}))}
                placeholder="Weekday Lunch Special"
              />
            </AdminField>
          </div>

          <AdminField label="Headline shown to citizens *">
            <Input
              id="camp-headline"
              required
              value={campaignForm.headline}
              onChange={(e) => setCampaignForm((f) => ({...f, headline: e.target.value}))}
              placeholder="Hot lunch plates from KSh 250 — 2 min from Huduma!"
            />
          </AdminField>

          <AdminField label="Supporting message">
            <Textarea
              id="camp-body"
              rows={2}
              value={campaignForm.body}
              onChange={(e) => setCampaignForm((f) => ({...f, body: e.target.value}))}
              placeholder="Show your Huduma ticket for a free soda between 11:30 AM and 3:00 PM."
            />
          </AdminField>

          <div className="grid gap-3 sm:grid-cols-3">
            <AdminField label="Button label">
              <Input
                id="camp-cta"
                value={campaignForm.ctaLabel}
                onChange={(e) => setCampaignForm((f) => ({...f, ctaLabel: e.target.value}))}
                placeholder="View menu"
              />
            </AdminField>
            <AdminField label="Placement">
              <select
                id="camp-placement"
                value={campaignForm.placement}
                onChange={(e) =>
                  setCampaignForm((f) => ({...f, placement: e.target.value as AdPlacement}))
                }
                className={ADMIN_FIELD}
              >
                <option value="both">Banner & inline card</option>
                <option value="banner">Chatroom banner only</option>
                <option value="inline">Inline card only</option>
              </select>
            </AdminField>
            <AdminField label="Priority (1–100)">
              <Input
                id="camp-priority"
                type="number"
                min={1}
                max={100}
                value={campaignForm.priority}
                onChange={(e) => setCampaignForm((f) => ({...f, priority: e.target.value}))}
              />
            </AdminField>
          </div>

          <AdminField
            label="Destination URL (leave blank to open partner page)"
          >
            <Input
              id="camp-url"
              value={campaignForm.targetUrl}
              onChange={(e) => setCampaignForm((f) => ({...f, targetUrl: e.target.value}))}
              placeholder="https://example.co.ke/lunch-menu"
            />
          </AdminField>

          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label="Time window (EAT)">
              <select
                id="camp-daypart"
                value={campaignForm.daypart}
                onChange={(e) =>
                  setCampaignForm((f) => ({...f, daypart: e.target.value as AdDaypart}))
                }
                className={ADMIN_FIELD}
              >
                {DAYPART_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.hours})
                  </option>
                ))}
              </select>
            </AdminField>
            {campaignForm.daypart === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <AdminField label="Start time">
                  <Input
                    id="camp-start-time"
                    type="time"
                    value={campaignForm.startTime}
                    onChange={(e) => setCampaignForm((f) => ({...f, startTime: e.target.value}))}
                  />
                </AdminField>
                <AdminField label="End time">
                  <Input
                    id="camp-end-time"
                    type="time"
                    value={campaignForm.endTime}
                    onChange={(e) => setCampaignForm((f) => ({...f, endTime: e.target.value}))}
                  />
                </AdminField>
              </div>
            )}
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200">
              Active days
            </div>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((w) => {
                const selected = campaignForm.daysOfWeek.includes(w.value);
                return (
                  <button
                    key={w.value}
                    type="button"
                    onClick={() => toggleWeekday(w.value)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      selected
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                        : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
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
              <div className="mb-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                Target chatrooms{' '}
                <span className="font-normal text-neutral-500">
                  (none selected = show in all rooms)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {rooms.map((r) => {
                  const selected = campaignForm.targetChannelSlugs.includes(r.slug);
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

          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label="Start date (optional)">
              <Input
                id="camp-start-date"
                type="date"
                value={campaignForm.startDate}
                onChange={(e) => setCampaignForm((f) => ({...f, startDate: e.target.value}))}
              />
            </AdminField>
            <AdminField label="End date (optional)">
              <Input
                id="camp-end-date"
                type="date"
                value={campaignForm.endDate}
                onChange={(e) => setCampaignForm((f) => ({...f, endDate: e.target.value}))}
              />
            </AdminField>
          </div>

          {/* Progressive-disclosure context targeting */}
          <details className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-3 dark:border-neutral-800 dark:bg-neutral-900/40">
            <summary className="cursor-pointer select-none text-xs font-semibold text-black dark:text-white">
              Public dates, Kenyan holidays &amp; seasonal moments
            </summary>
            <div className="mt-3 space-y-3">
              <AdminField label="Date rule">
                <select
                  value={campaignForm.dateMode}
                  onChange={(e) =>
                    setCampaignForm((f) => ({...f, dateMode: e.target.value as AdDateMode}))
                  }
                  className={ADMIN_FIELD}
                >
                  {DATE_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.hint}
                    </option>
                  ))}
                </select>
              </AdminField>

              {campaignForm.dateMode === 'specific_dates' && (
                <AdminField label="Specific dates (comma-separated YYYY-MM-DD)">
                  <Input
                    value={campaignForm.specificDatesText}
                    onChange={(e) =>
                      setCampaignForm((f) => ({...f, specificDatesText: e.target.value}))
                    }
                    placeholder="2026-12-12, 2026-12-25, 2027-01-01"
                  />
                </AdminField>
              )}

              {(campaignForm.dateMode === 'holidays_only' || campaignForm.dateMode === 'any') &&
                holidayCatalog.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                      Specific Kenyan public holidays{' '}
                      <span className="font-normal text-neutral-500">
                        (leave empty for all/any)
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {holidayCatalog.map((h) => {
                        const selected = campaignForm.targetHolidayKeys.includes(h.key);
                        return (
                          <button
                            key={h.key}
                            type="button"
                            onClick={() =>
                              setCampaignForm((f) => ({
                                ...f,
                                targetHolidayKeys: selected
                                  ? f.targetHolidayKeys.filter((k) => k !== h.key)
                                  : [...f.targetHolidayKeys, h.key],
                              }))
                            }
                            className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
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
                    <label className="mt-2 inline-flex items-center gap-2 text-[11px] text-neutral-700 dark:text-neutral-300">
                      <input
                        type="checkbox"
                        checked={campaignForm.includeHolidayEve}
                        onChange={(e) =>
                          setCampaignForm((f) => ({...f, includeHolidayEve: e.target.checked}))
                        }
                      />
                      <span>Also run on holiday eve (1 day before)</span>
                    </label>
                  </div>
                )}

              {Object.keys(momentLabels).length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                    Kenyan seasonal &amp; civic moments (match any selected)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(momentLabels).map(([key, meta]) => {
                      const selected = campaignForm.targetMoments.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          title={meta.hint}
                          onClick={() =>
                            setCampaignForm((f) => ({
                              ...f,
                              targetMoments: selected
                                ? f.targetMoments.filter((k) => k !== key)
                                : [...f.targetMoments, key],
                            }))
                          }
                          className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                            selected
                              ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                              : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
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

          <details className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-3 dark:border-neutral-800 dark:bg-neutral-900/40">
            <summary className="cursor-pointer select-none text-xs font-semibold text-black dark:text-white">
              Audience, verification, county &amp; device targeting
            </summary>
            <div className="mt-3 space-y-3">
              {audienceOptions && (
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                    Audience segments{' '}
                    <span className="font-normal text-neutral-500">
                      (none selected = everyone)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.entries(audienceOptions) as Array<[AdAudienceSegment, {label: string; group: string}]>).map(
                      ([key, meta]) => {
                        const selected = campaignForm.targetAudiences.includes(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() =>
                              setCampaignForm((f) => ({
                                ...f,
                                targetAudiences: selected
                                  ? f.targetAudiences.filter((k) => k !== key)
                                  : [...f.targetAudiences, key],
                              }))
                            }
                            className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                              selected
                                ? 'bg-emerald-700 text-white'
                                : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                            }`}
                          >
                            {meta.label}
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>
              )}
              <AdminField label="Target counties / locations (comma-separated, optional)">
                <Input
                  value={campaignForm.targetCountiesText}
                  onChange={(e) =>
                    setCampaignForm((f) => ({...f, targetCountiesText: e.target.value}))
                  }
                  placeholder="e.g. Nairobi, Kiambu, Mombasa"
                />
              </AdminField>
            </div>
          </details>

          <details className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-3 dark:border-neutral-800 dark:bg-neutral-900/40">
            <summary className="cursor-pointer select-none text-xs font-semibold text-black dark:text-white">
              Centre event awareness &amp; partner boost
            </summary>
            <div className="mt-3 space-y-3">
              <AdminField label="Event rule">
                <select
                  value={campaignForm.targetEventMode}
                  onChange={(e) =>
                    setCampaignForm((f) => ({
                      ...f,
                      targetEventMode: e.target.value as AdEventMode,
                    }))
                  }
                  className={ADMIN_FIELD}
                >
                  {EVENT_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </AdminField>

              {eventCategories.length > 0 &&
                (campaignForm.targetEventMode === 'during_event' ||
                  campaignForm.targetEventMode === 'event_partner_only') && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                      Filter by event category (optional)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {eventCategories.map((cat) => {
                        const selected = campaignForm.targetEventCategories.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() =>
                              setCampaignForm((f) => ({
                                ...f,
                                targetEventCategories: selected
                                  ? f.targetEventCategories.filter((k) => k !== cat)
                                  : [...f.targetEventCategories, cat],
                              }))
                            }
                            className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                              selected
                                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                                : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              {campaignForm.targetEventMode === 'specific_events' && eventsList.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                    Select linked events
                  </div>
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-neutral-200 bg-white p-2 dark:border-neutral-700 dark:bg-neutral-900">
                    {eventsList.map((ev) => {
                      const selected = campaignForm.targetEventIds.includes(ev.id);
                      return (
                        <label
                          key={ev.id}
                          className="flex cursor-pointer items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300"
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() =>
                              setCampaignForm((f) => ({
                                ...f,
                                targetEventIds: selected
                                  ? f.targetEventIds.filter((id) => id !== ev.id)
                                  : [...f.targetEventIds, ev.id],
                              }))
                            }
                          />
                          <span className="truncate font-medium">{ev.title}</span>
                          <span className="ml-auto shrink-0 text-[10px] text-neutral-400">
                            {ev.eventDate}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-[11px] text-neutral-700 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={campaignForm.boostWhenEventPartner}
                  onChange={(e) =>
                    setCampaignForm((f) => ({...f, boostWhenEventPartner: e.target.checked}))
                  }
                />
                <span>
                  Automatically boost score when this partner sponsors an event today or this week
                </span>
              </label>
            </div>
          </details>

          <details className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-3 dark:border-neutral-800 dark:bg-neutral-900/40">
            <summary className="cursor-pointer select-none text-xs font-semibold text-black dark:text-white">
              Room types, rotation weight, daily cap &amp; custom badge
            </summary>
            <div className="mt-3 space-y-3">
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                  Target room types (none = all)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ROOM_TYPE_OPTIONS.map((rt) => {
                    const selected = campaignForm.targetRoomTypes.includes(rt.value);
                    return (
                      <button
                        key={rt.value}
                        type="button"
                        onClick={() =>
                          setCampaignForm((f) => ({
                            ...f,
                            targetRoomTypes: selected
                              ? f.targetRoomTypes.filter((k) => k !== rt.value)
                              : [...f.targetRoomTypes, rt.value],
                          }))
                        }
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                          selected
                            ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                            : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                        }`}
                      >
                        {rt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <AdminField label="Rotation weight (1–10)">
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={campaignForm.rotationWeight}
                    onChange={(e) =>
                      setCampaignForm((f) => ({...f, rotationWeight: e.target.value}))
                    }
                  />
                </AdminField>
                <AdminField label="Daily impression cap">
                  <Input
                    type="number"
                    min={1}
                    placeholder="Unlimited"
                    value={campaignForm.dailyImpressionCap}
                    onChange={(e) =>
                      setCampaignForm((f) => ({...f, dailyImpressionCap: e.target.value}))
                    }
                  />
                </AdminField>
                <AdminField label="Custom badge (optional)">
                  <Input
                    maxLength={40}
                    placeholder="e.g. Jamhuri Offer"
                    value={campaignForm.contextNote}
                    onChange={(e) =>
                      setCampaignForm((f) => ({...f, contextNote: e.target.value}))
                    }
                  />
                </AdminField>
              </div>
            </div>
          </details>

          <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
            <label className="flex items-center gap-2 text-xs font-semibold text-black dark:text-white">
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Optional promotional image</span>
            </label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => setCampaignImageFile(e.target.files?.[0] || null)}
              className="mt-2 block w-full text-xs text-neutral-600 file:mr-2 file:rounded-md file:border-0 file:bg-neutral-100 file:px-2.5 file:py-1 file:text-xs file:font-semibold hover:file:bg-neutral-200 dark:text-neutral-300 dark:file:bg-neutral-800"
            />
            {editingCampaign?.imageUrl && !campaignImageFile && (
              <label className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                <input
                  type="checkbox"
                  checked={campaignForm.removeImage}
                  onChange={(e) =>
                    setCampaignForm((f) => ({...f, removeImage: e.target.checked}))
                  }
                />
                <span>Remove current image</span>
              </label>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
            <input
              type="checkbox"
              checked={campaignForm.isActive}
              onChange={(e) => setCampaignForm((f) => ({...f, isActive: e.target.checked}))}
            />
            <span>Campaign active</span>
          </label>
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCampaignDialogOpen(false)}
              disabled={busyKey === 'save-campaign'}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busyKey === 'save-campaign'}>
              {busyKey === 'save-campaign'
                ? 'Saving…'
                : editingCampaign
                  ? 'Save campaign'
                  : 'Launch campaign'}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* DELETE SPONSOR CONFIRM */}
      <Dialog
        open={Boolean(deleteSponsorTarget)}
        onOpenChange={(open) => !open && setDeleteSponsorTarget(null)}
        fullScreen
      >
        <DialogHeader onClose={() => setDeleteSponsorTarget(null)}>
          <DialogTitle>Remove partner?</DialogTitle>
          <DialogDescription>
            Confirm permanent removal of this partner and its associated campaigns.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex items-center justify-center">
          <div className="w-full max-w-md space-y-2 text-center">
            <p className="font-display text-lg font-bold text-black dark:text-white">
              Remove {deleteSponsorTarget?.name}?
            </p>
            <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
              This permanently deletes <strong>{deleteSponsorTarget?.name}</strong> and all of its
              ad campaigns and analytics.
            </p>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setDeleteSponsorTarget(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={Boolean(deleteSponsorTarget && busyKey === `del-sponsor-${deleteSponsorTarget.id}`)}
            onClick={() => void handleDeleteSponsor()}
          >
            Remove partner
          </Button>
        </DialogFooter>
      </Dialog>

      {/* DELETE CAMPAIGN CONFIRM */}
      <Dialog
        open={Boolean(deleteCampaignTarget)}
        onOpenChange={(open) => !open && setDeleteCampaignTarget(null)}
        fullScreen
      >
        <DialogHeader onClose={() => setDeleteCampaignTarget(null)}>
          <DialogTitle>Delete campaign?</DialogTitle>
          <DialogDescription>
            Confirm permanent removal of this ad campaign and its analytics.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex items-center justify-center">
          <div className="w-full max-w-md space-y-2 text-center">
            <p className="font-display text-lg font-bold text-black dark:text-white">
              Delete {deleteCampaignTarget?.title}?
            </p>
            <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
              This permanently deletes <strong>{deleteCampaignTarget?.title}</strong> and its stats.
            </p>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setDeleteCampaignTarget(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={Boolean(deleteCampaignTarget && busyKey === `del-camp-${deleteCampaignTarget.id}`)}
            onClick={() => void handleDeleteCampaign()}
          >
            Delete campaign
          </Button>
        </DialogFooter>
      </Dialog>
    </AdminLayout>
  );
};
