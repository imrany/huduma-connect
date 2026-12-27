import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  BarChart3,
  ExternalLink,
  Eye,
  Handshake,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {ADMIN_ACCENT_SWATCHES, ADMIN_FIELD, AdminField, adminErrorText} from '../components/AdminUiPrimitives.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type AdDaypart,
  type AdPlacement,
  type PartnerPortalSponsor,
  type SponsorAdCampaignRecord,
  type SponsorCategory,
} from '../lib/api.ts';
import {useDocumentSeo} from '../lib/seo.ts';
import {
  DAYPART_OPTIONS,
  SPONSOR_CATEGORIES,
  WEEKDAYS,
  tierBadgeClass,
  tierLabel,
} from '../lib/sponsorFormConstants.ts';

type PortalTab = 'campaigns' | 'profile';

interface CampaignDraft {
  id: number | null;
  title: string;
  headline: string;
  body: string;
  ctaLabel: string;
  targetUrl: string;
  placement: AdPlacement;
  daypart: AdDaypart;
  startTime: string;
  endTime: string;
  daysOfWeek: number[];
  startDate: string;
  endDate: string;
  contextNote: string;
  isActive: boolean;
  existingImageUrl: string | null;
  removeImage: boolean;
}

const EMPTY_CAMPAIGN_DRAFT: CampaignDraft = {
  id: null,
  title: '',
  headline: '',
  body: '',
  ctaLabel: 'Learn more',
  targetUrl: '',
  placement: 'both',
  daypart: 'all_day',
  startTime: '11:30',
  endTime: '15:00',
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
  startDate: '',
  endDate: '',
  contextNote: '',
  isActive: true,
  existingImageUrl: null,
  removeImage: false,
};

function campaignToDraft(c: SponsorAdCampaignRecord): CampaignDraft {
  return {
    id: c.id,
    title: c.title,
    headline: c.headline,
    body: c.body,
    ctaLabel: c.ctaLabel || 'Learn more',
    targetUrl: c.targetUrl || '',
    placement: c.placement,
    daypart: c.daypart,
    startTime: c.startTime || '11:30',
    endTime: c.endTime || '15:00',
    daysOfWeek: Array.isArray(c.daysOfWeek) && c.daysOfWeek.length > 0 ? c.daysOfWeek : [0, 1, 2, 3, 4, 5, 6],
    startDate: c.startDate || '',
    endDate: c.endDate || '',
    contextNote: c.contextNote || '',
    isActive: Boolean(c.isActive),
    existingImageUrl: c.imageUrl || null,
    removeImage: false,
  };
}

interface ProfileDraft {
  name: string;
  category: SponsorCategory;
  tagline: string;
  description: string;
  websiteUrl: string;
  contactPhone: string;
  contactEmail: string;
  location: string;
  county: string;
  accentColor: string;
  removeLogo: boolean;
  removeBannerImage: boolean;
}

function sponsorToProfileDraft(s: PartnerPortalSponsor): ProfileDraft {
  return {
    name: s.name,
    category: s.category,
    tagline: s.tagline || '',
    description: s.description || '',
    websiteUrl: s.websiteUrl || '',
    contactPhone: s.contactPhone || '',
    contactEmail: s.contactEmail || '',
    location: s.location || '',
    county: s.county || '',
    accentColor: s.accentColor || '#059669',
    removeLogo: false,
    removeBannerImage: false,
  };
}

function formatDaypartSummary(c: SponsorAdCampaignRecord): string {
  if (c.daypart === 'custom') {
    return `${c.startTime || '09:00'}–${c.endTime || '17:00'} EAT`;
  }
  return DAYPART_OPTIONS.find((d) => d.value === c.daypart)?.label || 'All day';
}

export const PartnerPortalPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const {user, isAuthLoading, isOnline} = useHuduma();

  const [selectedSponsorId, setSelectedSponsorId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<PortalTab>('campaigns');

  const [profileDraft, setProfileDraft] = useState<ProfileDraft | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [campaignDialogOpen, setCampaignDialogOpen] = useState(false);
  const [campaignDraft, setCampaignDraft] = useState<CampaignDraft>(EMPTY_CAMPAIGN_DRAFT);
  const [campaignImageFile, setCampaignImageFile] = useState<File | null>(null);
  const [campaignImagePreview, setCampaignImagePreview] = useState<string | null>(null);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [campaignError, setCampaignError] = useState<string | null>(null);

  const [togglingCampaignId, setTogglingCampaignId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SponsorAdCampaignRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useDocumentSeo(
    {
      title: 'Partner Portal — Huduma Hub',
      description: 'Manage your Huduma partnership profile and ad campaigns.',
      path: '/partner',
    },
    '/partner',
  );

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const {data, isLoading, isError, refetch} = useQuery({
    queryKey: ['partner-portal-me', user?.id],
    enabled: Boolean(user && isOnline),
    queryFn: () => api.getMyPartnerOverview(),
  });

  const sponsors = data?.sponsors ?? [];
  const activeSponsor = useMemo(() => {
    if (sponsors.length === 0) return null;
    if (selectedSponsorId) {
      const found = sponsors.find((s) => s.id === selectedSponsorId);
      if (found) return found;
    }
    return sponsors[0];
  }, [sponsors, selectedSponsorId]);

  useEffect(() => {
    if (activeSponsor) {
      setProfileDraft(sponsorToProfileDraft(activeSponsor));
      setLogoFile(null);
      setBannerFile(null);
    } else {
      setProfileDraft(null);
    }
  }, [activeSponsor?.id, activeSponsor?.updatedAt]);

  useEffect(() => {
    if (!logoFile) {
      setLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  useEffect(() => {
    if (!bannerFile) {
      setBannerPreview(null);
      return;
    }
    const url = URL.createObjectURL(bannerFile);
    setBannerPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [bannerFile]);

  useEffect(() => {
    if (!campaignImageFile) {
      setCampaignImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(campaignImageFile);
    setCampaignImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [campaignImageFile]);

  const invalidatePortal = async (slug?: string) => {
    await queryClient.invalidateQueries({queryKey: ['partner-portal-me']});
    if (slug) {
      await queryClient.invalidateQueries({queryKey: ['public-partner', slug]});
    }
    await queryClient.invalidateQueries({queryKey: ['public-centre-partners']});
  };

  const openCreateCampaign = () => {
    setCampaignDraft({...EMPTY_CAMPAIGN_DRAFT});
    setCampaignImageFile(null);
    setCampaignError(null);
    setCampaignDialogOpen(true);
  };

  const openEditCampaign = (c: SponsorAdCampaignRecord) => {
    setCampaignDraft(campaignToDraft(c));
    setCampaignImageFile(null);
    setCampaignError(null);
    setCampaignDialogOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSponsor || !profileDraft) return;
    if (!profileDraft.name.trim()) {
      toast.error('Partner name is required.');
      return;
    }

    setSavingProfile(true);
    try {
      const form = new FormData();
      form.append('name', profileDraft.name.trim());
      form.append('category', profileDraft.category);
      form.append('tagline', profileDraft.tagline.trim());
      form.append('description', profileDraft.description.trim());
      form.append('websiteUrl', profileDraft.websiteUrl.trim());
      form.append('contactPhone', profileDraft.contactPhone.trim());
      form.append('contactEmail', profileDraft.contactEmail.trim());
      form.append('location', profileDraft.location.trim());
      form.append('county', profileDraft.county.trim());
      form.append('accentColor', profileDraft.accentColor);
      if (profileDraft.removeLogo) form.append('removeLogo', 'true');
      if (profileDraft.removeBannerImage) form.append('removeBannerImage', 'true');
      if (logoFile) form.append('logo', logoFile);
      if (bannerFile) form.append('bannerImage', bannerFile);

      await api.updatePartnerSponsor(activeSponsor.id, form);
      await invalidatePortal(activeSponsor.slug);
      setLogoFile(null);
      setBannerFile(null);
      toast.success('Partnership profile updated.');
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to update partnership profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSponsor) return;
    setCampaignError(null);

    if (!campaignDraft.title.trim() || !campaignDraft.headline.trim()) {
      setCampaignError('Campaign title and headline are required.');
      return;
    }

    setSavingCampaign(true);
    try {
      const form = new FormData();
      form.append('title', campaignDraft.title.trim());
      form.append('headline', campaignDraft.headline.trim());
      form.append('body', campaignDraft.body.trim());
      form.append('ctaLabel', campaignDraft.ctaLabel.trim() || 'Learn more');
      form.append('targetUrl', campaignDraft.targetUrl.trim());
      form.append('placement', campaignDraft.placement);
      form.append('daypart', campaignDraft.daypart);
      if (campaignDraft.daypart === 'custom') {
        form.append('startTime', campaignDraft.startTime);
        form.append('endTime', campaignDraft.endTime);
      }
      form.append(
        'daysOfWeek',
        JSON.stringify(
          campaignDraft.daysOfWeek.length > 0 ? campaignDraft.daysOfWeek : [0, 1, 2, 3, 4, 5, 6],
        ),
      );
      form.append('startDate', campaignDraft.startDate);
      form.append('endDate', campaignDraft.endDate);
      form.append('contextNote', campaignDraft.contextNote.trim());
      form.append('isActive', String(campaignDraft.isActive));
      if (campaignDraft.removeImage) form.append('removeImage', 'true');
      if (campaignImageFile) form.append('image', campaignImageFile);

      if (campaignDraft.id) {
        await api.updatePartnerCampaign(campaignDraft.id, form);
        toast.success('Campaign updated.');
      } else {
        await api.createPartnerCampaign(activeSponsor.id, form);
        toast.success('Campaign created.');
      }
      setCampaignDialogOpen(false);
      await invalidatePortal(activeSponsor.slug);
    } catch (err) {
      setCampaignError(adminErrorText(err, 'Unable to save campaign right now.'));
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleToggleCampaign = async (c: SponsorAdCampaignRecord) => {
    if (!activeSponsor) return;
    setTogglingCampaignId(c.id);
    try {
      await api.updatePartnerCampaign(c.id, {isActive: !c.isActive});
      await invalidatePortal(activeSponsor.slug);
      toast.success(c.isActive ? `Paused "${c.title}".` : `Resumed "${c.title}".`);
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to update campaign status.'));
    } finally {
      setTogglingCampaignId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !activeSponsor) return;
    setDeleting(true);
    try {
      await api.deletePartnerCampaign(deleteTarget.id);
      setDeleteTarget(null);
      await invalidatePortal(activeSponsor.slug);
      toast.success(`Deleted "${deleteTarget.title}".`);
    } catch (err) {
      toast.error(adminErrorText(err, 'Unable to delete campaign right now.'));
    } finally {
      setDeleting(false);
    }
  };

  const toggleDay = (day: number) => {
    setCampaignDraft((prev) => {
      const exists = prev.daysOfWeek.includes(day);
      const next = exists ? prev.daysOfWeek.filter((d) => d !== day) : [...prev.daysOfWeek, day].sort();
      return {...prev, daysOfWeek: next};
    });
  };

  const branding = bootstrap?.branding;
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader
        branding={branding}
        activeTab="none"
        isFirstRunSetup={isFirstRunSetup}
        floating
        hideNav
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-20 pb-14 sm:px-6 lg:pt-24">
        {isAuthLoading || (user && isLoading) ? (
          <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading partner portal">
            <Skeleton className="h-10 w-64 rounded-lg" />
            <div className="grid gap-4 sm:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-24 rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-64 rounded-xl" />
          </div>
        ) : !user ? (
          <div className="mx-auto max-w-md rounded-2xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <Handshake className="h-6 w-6" aria-hidden />
            </div>
            <h1 className="mt-4 font-display text-xl font-bold text-black dark:text-white">
              Partner Portal
            </h1>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
              Sign in with the account assigned to your partnership to manage your profile and ad campaigns.
            </p>
            <Button
              type="button"
              className="mt-5 w-full justify-center"
              onClick={() => void navigate({to: '/login'})}
            >
              Sign in
            </Button>
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-red-200 bg-red-50/70 p-6 text-center dark:border-red-900/60 dark:bg-red-950/30">
            <p className="text-sm font-medium text-red-700 dark:text-red-300">
              Unable to load your partnership portal right now.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => void refetch()}
            >
              Try again
            </Button>
          </div>
        ) : !activeSponsor ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
              <Handshake className="h-6 w-6" aria-hidden />
            </div>
            <h1 className="mt-4 font-display text-xl font-bold text-black dark:text-white">
              No partnerships assigned
            </h1>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
              Your account doesn&apos;t have partner manager access yet. Ask a Centre administrator or manager to assign you to your partnership.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {data?.canManageAllSponsors && (
                <Link
                  to="/admin/sponsors"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-black px-4 text-xs font-semibold text-white transition hover:bg-neutral-800 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
                >
                  Open admin sponsors
                </Link>
              )}
              <Link
                to="/centre"
                className="inline-flex h-9 items-center rounded-lg border border-neutral-200 px-4 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Back to centre
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex items-start gap-3.5">
                {activeSponsor.logoUrl ? (
                  <img
                    src={activeSponsor.logoUrl}
                    alt={activeSponsor.name}
                    className="h-14 w-14 shrink-0 rounded-xl border border-neutral-200 bg-white object-contain p-1.5 dark:border-neutral-800"
                  />
                ) : (
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white"
                    style={{backgroundColor: activeSponsor.accentColor || '#059669'}}
                  >
                    {activeSponsor.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      Partner Portal
                    </span>
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ${tierBadgeClass(activeSponsor.tier)}`}
                    >
                      {tierLabel(activeSponsor.tier)} partner
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        activeSponsor.isActive
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {activeSponsor.isActive ? 'Active' : 'Paused by admin'}
                    </span>
                  </div>
                  <h1 className="mt-1 truncate font-display text-2xl font-bold text-black dark:text-white sm:text-3xl">
                    {activeSponsor.name}
                  </h1>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sponsors.length > 1 && (
                  <Select
                    aria-label="Switch partnership"
                    value={activeSponsor.id}
                    onChange={(e) => setSelectedSponsorId(Number(e.target.value))}
                    className={`${ADMIN_FIELD} w-auto min-w-[180px]`}
                  >
                    {sponsors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                )}
                <Link
                  to="/partners/$slug"
                  params={{slug: activeSponsor.slug}}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-800 transition hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-500"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  <span>Public page</span>
                </Link>
              </div>
            </div>

            {/* Stats */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden />
                  <span>Campaigns</span>
                </div>
                <div className="mt-1.5 font-display text-2xl font-bold text-black tabular-nums dark:text-white">
                  {activeSponsor.activeCampaignCount}{' '}
                  <span className="text-sm font-medium text-neutral-400">
                    / {activeSponsor.campaignCount} active
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                  <span>Impressions</span>
                </div>
                <div className="mt-1.5 font-display text-2xl font-bold text-black tabular-nums dark:text-white">
                  {activeSponsor.impressions.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <MousePointerClick className="h-3.5 w-3.5" aria-hidden />
                  <span>Clicks &amp; CTR</span>
                </div>
                <div className="mt-1.5 font-display text-2xl font-bold text-black tabular-nums dark:text-white">
                  {activeSponsor.clicks.toLocaleString()}{' '}
                  <span className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                    {activeSponsor.ctr}% CTR
                  </span>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="flex gap-5" role="tablist" aria-label="Partner portal sections">
                {(['campaigns', 'profile'] as const).map((tab) => {
                  const selected = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveTab(tab)}
                      className={`relative pb-3 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                        selected
                          ? 'text-black dark:text-white'
                          : 'text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                      }`}
                    >
                      {tab === 'campaigns' ? 'Ad campaigns' : 'Partnership profile'}
                      {selected && (
                        <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-red-600" />
                      )}
                    </button>
                  );
                })}
              </div>
              {activeTab === 'campaigns' && (
                <Button type="button" size="sm" className="mb-2" onClick={openCreateCampaign}>
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  <span>New campaign</span>
                </Button>
              )}
            </div>

            {/* Campaigns Tab */}
            {activeTab === 'campaigns' && (
              <div className="space-y-3">
                {activeSponsor.campaigns.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-neutral-300 bg-white px-6 py-12 text-center dark:border-neutral-800 dark:bg-neutral-900">
                    <h2 className="font-display text-base font-bold text-black dark:text-white">
                      No campaigns yet
                    </h2>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                      Create your first banner or inline sponsored card for {activeSponsor.name}.
                    </p>
                    <Button type="button" size="sm" className="mt-4" onClick={openCreateCampaign}>
                      <Plus className="h-3.5 w-3.5" aria-hidden />
                      <span>Create campaign</span>
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-3">
                    {activeSponsor.campaigns.map((c) => {
                      const ctr =
                        c.impressions > 0 ? Math.round((c.clicks / c.impressions) * 1000) / 10 : 0;
                      return (
                        <article
                          key={c.id}
                          className="flex flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800 dark:bg-neutral-900"
                        >
                          <div className="flex min-w-0 items-start gap-3.5">
                            {c.imageUrl ? (
                              <img
                                src={c.imageUrl}
                                alt=""
                                className="h-14 w-20 shrink-0 rounded-lg border border-neutral-200 object-cover dark:border-neutral-800"
                              />
                            ) : (
                              <div
                                className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold uppercase tracking-wider text-white"
                                style={{backgroundColor: activeSponsor.accentColor || '#059669'}}
                              >
                                {c.placement}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="truncate font-display text-sm font-bold text-black dark:text-white">
                                  {c.title}
                                </h3>
                                <span
                                  className={`text-[11px] font-semibold ${
                                    c.isLiveNow
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : c.isActive
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-neutral-500 dark:text-neutral-400'
                                  }`}
                                >
                                  {c.isLiveNow ? 'Live now' : c.isActive ? 'Scheduled' : 'Paused'}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-xs text-neutral-700 dark:text-neutral-300">
                                {c.headline}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                                <span className="capitalize">{c.placement} placement</span>
                                <span>{formatDaypartSummary(c)}</span>
                                <span>{c.impressions.toLocaleString()} views</span>
                                <span>{c.clicks.toLocaleString()} clicks ({ctr}%)</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={togglingCampaignId === c.id || !isOnline}
                              onClick={() => void handleToggleCampaign(c)}
                            >
                              {c.isActive ? (
                                <>
                                  <Pause className="h-3.5 w-3.5" aria-hidden />
                                  <span>Pause</span>
                                </>
                              ) : (
                                <>
                                  <Play className="h-3.5 w-3.5" aria-hidden />
                                  <span>Resume</span>
                                </>
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditCampaign(c)}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                              <span>Edit</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeleteTarget(c)}
                              aria-label={`Delete campaign ${c.title}`}
                              className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Profile Tab */}
            {activeTab === 'profile' && profileDraft && (
              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <AdminField label="Partnership name">
                    <Input
                      required
                      value={profileDraft.name}
                      onChange={(e) => setProfileDraft((f) => (f ? {...f, name: e.target.value} : f))}
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Category">
                    <Select
                      value={profileDraft.category}
                      onChange={(e) =>
                        setProfileDraft((f) =>
                          f ? {...f, category: e.target.value as SponsorCategory} : f,
                        )
                      }
                      className={ADMIN_FIELD}
                    >
                      {SPONSOR_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                  </AdminField>
                  <AdminField label="Short tagline" className="sm:col-span-2">
                    <Input
                      value={profileDraft.tagline}
                      onChange={(e) =>
                        setProfileDraft((f) => (f ? {...f, tagline: e.target.value} : f))
                      }
                      placeholder="Brief one-line introduction shown on your partner page"
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="About this partner" className="sm:col-span-2">
                    <Textarea
                      rows={4}
                      value={profileDraft.description}
                      onChange={(e) =>
                        setProfileDraft((f) => (f ? {...f, description: e.target.value} : f))
                      }
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Website URL">
                    <Input
                      value={profileDraft.websiteUrl}
                      onChange={(e) =>
                        setProfileDraft((f) => (f ? {...f, websiteUrl: e.target.value} : f))
                      }
                      placeholder="https://example.co.ke"
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Phone">
                    <Input
                      value={profileDraft.contactPhone}
                      onChange={(e) =>
                        setProfileDraft((f) => (f ? {...f, contactPhone: e.target.value} : f))
                      }
                      placeholder="+254 700 000 000"
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Contact email">
                    <Input
                      type="email"
                      value={profileDraft.contactEmail}
                      onChange={(e) =>
                        setProfileDraft((f) => (f ? {...f, contactEmail: e.target.value} : f))
                      }
                      placeholder="hello@partner.co.ke"
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="County">
                    <Input
                      value={profileDraft.county}
                      onChange={(e) =>
                        setProfileDraft((f) => (f ? {...f, county: e.target.value} : f))
                      }
                      placeholder="Nairobi"
                      className={ADMIN_FIELD}
                    />
                  </AdminField>
                  <AdminField label="Branch / location" className="sm:col-span-2">
                    <Input
                      value={profileDraft.location}
                      onChange={(e) =>
                        setProfileDraft((f) => (f ? {...f, location: e.target.value} : f))
                      }
                      placeholder="Street, building, or landmark"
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
                            setProfileDraft((f) => (f ? {...f, accentColor: swatch} : f))
                          }
                          aria-label={`Select accent color ${swatch}`}
                          style={{backgroundColor: swatch}}
                          className={`h-7 w-7 rounded-md transition ${
                            profileDraft.accentColor.toLowerCase() === swatch.toLowerCase()
                              ? 'ring-2 ring-black ring-offset-2 dark:ring-white dark:ring-offset-neutral-900'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom accent color"
                        value={profileDraft.accentColor}
                        onChange={(e) =>
                          setProfileDraft((f) => (f ? {...f, accentColor: e.target.value} : f))
                        }
                        className="h-7 w-10 cursor-pointer rounded-md border border-neutral-300 bg-white p-0.5 dark:border-neutral-700 dark:bg-neutral-900"
                      />
                    </div>
                  </div>

                  <div>
                    <ImagePickerDropzone
                      label="Partner logo"
                      file={logoFile}
                      previewUrl={
                        logoPreview || (!profileDraft.removeLogo ? activeSponsor.logoUrl : null)
                      }
                      previewAlt="Partner logo preview"
                      emptyTitle="Upload partner logo"
                      emptyDescription="PNG, JPG, WEBP, or GIF."
                      filledDescription="Click or drop a new logo to replace."
                      onSelectFile={(f) => {
                        setLogoFile(f);
                        setProfileDraft((p) => (p ? {...p, removeLogo: false} : p));
                      }}
                      onRemove={() => {
                        setLogoFile(null);
                        if (activeSponsor.logoUrl) {
                          setProfileDraft((p) => (p ? {...p, removeLogo: true} : p));
                        }
                      }}
                      onError={(msg) => toast.error(msg)}
                    />
                  </div>
                  <div>
                    <ImagePickerDropzone
                      label="Banner image"
                      file={bannerFile}
                      previewUrl={
                        bannerPreview ||
                        (!profileDraft.removeBannerImage ? activeSponsor.bannerImageUrl : null)
                      }
                      previewAlt="Partner banner preview"
                      emptyTitle="Upload banner image"
                      emptyDescription="Shown at the top of your public partner page."
                      filledDescription="Click or drop a new banner to replace."
                      onSelectFile={(f) => {
                        setBannerFile(f);
                        setProfileDraft((p) => (p ? {...p, removeBannerImage: false} : p));
                      }}
                      onRemove={() => {
                        setBannerFile(null);
                        if (activeSponsor.bannerImageUrl) {
                          setProfileDraft((p) => (p ? {...p, removeBannerImage: true} : p));
                        }
                      }}
                      onError={(msg) => toast.error(msg)}
                    />
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Public URL: <span className="font-mono">/partners/{activeSponsor.slug}</span> · Tier
                    and visibility are managed by Centre administrators.
                  </p>
                  <Button type="submit" size="sm" disabled={savingProfile || !isOnline}>
                    <Save className="h-3.5 w-3.5" aria-hidden />
                    <span>{savingProfile ? 'Saving…' : 'Save profile'}</span>
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </main>

      <SiteFooter branding={branding} />

      {/* Create / Edit Campaign Dialog */}
      <Dialog
        open={campaignDialogOpen}
        onOpenChange={(open) => {
          if (!open && !savingCampaign) setCampaignDialogOpen(false);
        }}
        maxWidthClassName="max-w-2xl"
      >
        <DialogHeader
          onClose={() => {
            if (!savingCampaign) setCampaignDialogOpen(false);
          }}
        >
          <DialogTitle>{campaignDraft.id ? 'Edit ad campaign' : 'Create ad campaign'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => void handleSaveCampaign(e)} className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <AdminField label="Campaign name (internal)">
              <Input
                required
                value={campaignDraft.title}
                onChange={(e) => setCampaignDraft((d) => ({...d, title: e.target.value}))}
                placeholder="Lunch Special"
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="Placement">
              <Select
                value={campaignDraft.placement}
                onChange={(e) =>
                  setCampaignDraft((d) => ({...d, placement: e.target.value as AdPlacement}))
                }
                className={ADMIN_FIELD}
              >
                <option value="both">Banner &amp; inline chat card</option>
                <option value="banner">Channel banner only</option>
                <option value="inline">Inline chat card only</option>
              </Select>
            </AdminField>
            <AdminField label="Headline" className="sm:col-span-2">
              <Input
                required
                value={campaignDraft.headline}
                onChange={(e) => setCampaignDraft((d) => ({...d, headline: e.target.value}))}
                placeholder="Hot lunch ready in 10 minutes near the Centre"
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="Message" className="sm:col-span-2">
              <Textarea
                rows={3}
                value={campaignDraft.body}
                onChange={(e) => setCampaignDraft((d) => ({...d, body: e.target.value}))}
                placeholder="Short supporting message for citizens."
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="Button label">
              <Input
                value={campaignDraft.ctaLabel}
                onChange={(e) => setCampaignDraft((d) => ({...d, ctaLabel: e.target.value}))}
                placeholder="Learn more"
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="Target URL">
              <Input
                value={campaignDraft.targetUrl}
                onChange={(e) => setCampaignDraft((d) => ({...d, targetUrl: e.target.value}))}
                placeholder="https://example.co.ke or /partners/..."
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="Time window (EAT)">
              <Select
                value={campaignDraft.daypart}
                onChange={(e) =>
                  setCampaignDraft((d) => ({...d, daypart: e.target.value as AdDaypart}))
                }
                className={ADMIN_FIELD}
              >
                {DAYPART_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.hours})
                  </option>
                ))}
              </Select>
            </AdminField>
            <AdminField label="Badge note (optional)">
              <Input
                value={campaignDraft.contextNote}
                onChange={(e) => setCampaignDraft((d) => ({...d, contextNote: e.target.value}))}
                placeholder="e.g. Lunch hour"
                className={ADMIN_FIELD}
              />
            </AdminField>
            {campaignDraft.daypart === 'custom' && (
              <>
                <AdminField label="Start time (EAT)">
                  <Input
                    type="time"
                    value={campaignDraft.startTime}
                    onChange={(e) => setCampaignDraft((d) => ({...d, startTime: e.target.value}))}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
                <AdminField label="End time (EAT)">
                  <Input
                    type="time"
                    value={campaignDraft.endTime}
                    onChange={(e) => setCampaignDraft((d) => ({...d, endTime: e.target.value}))}
                    className={ADMIN_FIELD}
                  />
                </AdminField>
              </>
            )}
            <AdminField label="Start date (optional)">
              <Input
                type="date"
                value={campaignDraft.startDate}
                onChange={(e) => setCampaignDraft((d) => ({...d, startDate: e.target.value}))}
                className={ADMIN_FIELD}
              />
            </AdminField>
            <AdminField label="End date (optional)">
              <Input
                type="date"
                value={campaignDraft.endDate}
                onChange={(e) => setCampaignDraft((d) => ({...d, endDate: e.target.value}))}
                className={ADMIN_FIELD}
              />
            </AdminField>

            <div className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Active days
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d) => {
                  const active = campaignDraft.daysOfWeek.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => toggleDay(d.value)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black'
                          : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <ImagePickerDropzone
                label="Campaign image (optional)"
                file={campaignImageFile}
                previewUrl={
                  campaignImagePreview ||
                  (!campaignDraft.removeImage ? campaignDraft.existingImageUrl : null)
                }
                previewAlt="Campaign creative preview"
                emptyTitle="Upload campaign image"
                emptyDescription="PNG, JPG, WEBP, or GIF."
                filledDescription="Click or drop a new image to replace."
                onSelectFile={(f) => {
                  setCampaignImageFile(f);
                  setCampaignDraft((d) => ({...d, removeImage: false}));
                }}
                onRemove={() => {
                  setCampaignImageFile(null);
                  if (campaignDraft.existingImageUrl) {
                    setCampaignDraft((d) => ({...d, removeImage: true}));
                  }
                }}
                onError={(msg) => setCampaignError(msg)}
              />
            </div>

            <label className="sm:col-span-2 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
              <input
                type="checkbox"
                checked={campaignDraft.isActive}
                onChange={(e) => setCampaignDraft((d) => ({...d, isActive: e.target.checked}))}
                className="h-4 w-4 rounded border-neutral-300 accent-red-600"
              />
              <span>Campaign is active</span>
            </label>
          </div>

          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Priority, rotation weight, and daily impression caps are managed by Centre administrators.
          </p>

          {campaignError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
            >
              {campaignError}
            </div>
          )}
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingCampaign}
              onClick={() => setCampaignDialogOpen(false)}
            >
              <X className="h-3.5 w-3.5" aria-hidden />
              <span>Cancel</span>
            </Button>
            <Button type="submit" size="sm" disabled={savingCampaign || !isOnline}>
              <Save className="h-3.5 w-3.5" aria-hidden />
              <span>{savingCampaign ? 'Saving…' : campaignDraft.id ? 'Save changes' : 'Create campaign'}</span>
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
        maxWidthClassName="max-w-md"
      >
        <DialogHeader
          onClose={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <DialogTitle>Delete campaign?</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            Are you sure you want to permanently delete{' '}
            <strong className="text-black dark:text-white">{deleteTarget?.title}</strong>? This will
            remove its ad creative and stop it from appearing.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={deleting}
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={deleting}
            onClick={() => void handleConfirmDelete()}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            <span>{deleting ? 'Deleting…' : 'Delete campaign'}</span>
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
};
