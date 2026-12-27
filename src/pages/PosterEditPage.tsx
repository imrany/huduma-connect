import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {Button} from '../components/ui/button.tsx';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {Skeleton, SkeletonFormSections} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {SPRING_SNAPPY} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {
  buildPosterRenderData,
  getPosterDefaults,
  type PosterTargetMode,
} from '../lib/posterHelpers.ts';

export const PosterEditPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const searchParams = useSearch({strict: false}) as {
    type?: string;
    dept?: string;
  };
  const {user, isAuthLoading, isOnline} = useHuduma();
  const toast = useToast();

  const {data: channelsData, isLoading} = useQuery({
    queryKey: ['channels', user?.id],
    enabled: Boolean(user),
    queryFn: () => api.getChannels(),
  });

  const departments = useMemo(
    () => (channelsData?.channels || []).filter((c) => !c.isGeneral),
    [channelsData?.channels],
  );
  const branding = channelsData?.branding;

  const canEditCentrePoster = hasAdminRight(user, 'canManageSettings');
  const canEditDeptPoster =
    user?.role === 'department' ||
    hasAdminRight(user, 'canManageDepartments') ||
    hasAdminRight(user, 'canManageSettings');
  const isCentreLeadership = canEditCentrePoster || canEditDeptPoster;
  const isDeptOfficer = user?.role === 'department';

  const [posterMode, setPosterMode] = useState<PosterTargetMode>('centre');
  const [selectedDeptSlug, setSelectedDeptSlug] = useState<string>('');
  const [customHeadline, setCustomHeadline] = useState('');
  const [customBriefInfo, setCustomBriefInfo] = useState('');
  const [customPlacementSubtitle, setCustomPlacementSubtitle] = useState('');
  const [showContactFooter, setShowContactFooter] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [resettingConfig, setResettingConfig] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fallbackPosterHref =
    posterMode === 'department' && (selectedDeptSlug || departments[0]?.slug)
      ? `/poster?type=department&dept=${encodeURIComponent(selectedDeptSlug || departments[0].slug)}`
      : '/poster?type=centre';
  const backNav = useGoBack(fallbackPosterHref, 'Poster', {
    isAuthenticated: Boolean(user),
  });

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role === 'citizen' || (!canEditCentrePoster && !canEditDeptPoster)) {
      void navigate({
        to: user.role === 'manager' ? '/poster' : '/channels/$channelId',
        ...(user.role === 'manager' ? {} : {params: {channelId: 'general'}}),
      });
    }
  }, [user, isAuthLoading, canEditCentrePoster, canEditDeptPoster, navigate]);

  useEffect(() => {
    if (!user) return;
    if (isDeptOfficer) {
      setPosterMode('department');
      const own = departments.find((d) => d.id === user.departmentId) || departments[0];
      if (own) setSelectedDeptSlug(own.slug);
      return;
    }

    if (isCentreLeadership) {
      if (!canEditCentrePoster || searchParams?.type === 'department' || searchParams?.dept) {
        setPosterMode('department');
        if (searchParams.dept && departments.some((d) => d.slug === searchParams.dept)) {
          setSelectedDeptSlug(searchParams.dept);
        } else if (departments.length > 0 && !selectedDeptSlug) {
          setSelectedDeptSlug(departments[0].slug);
        }
      } else {
        setPosterMode('centre');
        if (departments.length > 0 && !selectedDeptSlug) {
          setSelectedDeptSlug(departments[0].slug);
        }
      }
    }
  }, [
    user,
    isCentreLeadership,
    isDeptOfficer,
    departments,
    searchParams?.type,
    searchParams?.dept,
    selectedDeptSlug,
  ]);

  const activeDept = useMemo(() => {
    if (isDeptOfficer) {
      return departments.find((d) => d.id === user?.departmentId) || departments[0] || null;
    }
    return departments.find((d) => d.slug === selectedDeptSlug) || departments[0] || null;
  }, [departments, isDeptOfficer, selectedDeptSlug, user?.departmentId]);

  const targetKey =
    posterMode === 'department' && activeDept ? `dept:${activeDept.id}` : 'centre';

  const {data: savedPosterRes, isFetched: savedPosterFetched} = useQuery({
    queryKey: ['poster-config', targetKey],
    enabled: Boolean(user && (posterMode === 'centre' || activeDept) && isOnline),
    queryFn: () => api.getPosterConfig(targetKey),
  });

  const defaults = useMemo(
    () => getPosterDefaults(posterMode, activeDept, branding),
    [posterMode, activeDept, branding],
  );

  const savedConfig = savedPosterRes?.config ?? null;

  useEffect(() => {
    if (savedConfig) {
      setCustomHeadline(savedConfig.headline || defaults.headline);
      setCustomBriefInfo(savedConfig.briefInfo || defaults.briefInfo);
      setCustomPlacementSubtitle(savedConfig.placementSubtitle || defaults.placementSubtitle);
      setShowContactFooter(savedConfig.showContactFooter ?? true);
    } else if (savedPosterFetched || !isOnline) {
      setCustomHeadline(defaults.headline);
      setCustomBriefInfo(defaults.briefInfo);
      setCustomPlacementSubtitle(defaults.placementSubtitle);
      setShowContactFooter(defaults.showContactFooter);
    }
  }, [savedConfig, savedPosterFetched, isOnline, defaults]);

  if (isAuthLoading || !user || user.role === 'citizen') return null;

  const centreName = branding?.centerName || 'Huduma Centre';
  const activeAccent =
    posterMode === 'department' && activeDept
      ? activeDept.accentColor || '#DC2626'
      : '#DC2626';

  const isDirty = savedConfig
    ? customHeadline !== (savedConfig.headline || defaults.headline) ||
      customBriefInfo !== (savedConfig.briefInfo || defaults.briefInfo) ||
      customPlacementSubtitle !== (savedConfig.placementSubtitle || defaults.placementSubtitle) ||
      showContactFooter !== (savedConfig.showContactFooter ?? true)
    : customHeadline !== defaults.headline ||
      customBriefInfo !== defaults.briefInfo ||
      customPlacementSubtitle !== defaults.placementSubtitle ||
      showContactFooter !== defaults.showContactFooter;

  const posterData = buildPosterRenderData({
    posterMode,
    activeDept,
    branding,
    savedConfig,
    customHeadline,
    customBriefInfo,
    customPlacementSubtitle,
  });

  const backToPoster = () => {
    backNav.goBack();
  };

  const handleCopyUrl = async () => {
    await navigator.clipboard.writeText(posterData.scanTargetUrl);
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleSavePosterConfig = async (goBackAfterSave = false) => {
    setErrorMsg(null);
    setSavingConfig(true);
    try {
      await api.savePosterConfig({
        target: targetKey,
        headline: customHeadline,
        briefInfo: customBriefInfo,
        placementSubtitle: customPlacementSubtitle,
        showContactFooter,
      });
      await queryClient.invalidateQueries({queryKey: ['poster-config', targetKey]});
      if (goBackAfterSave) {
        backToPoster();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save poster settings';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetPosterConfig = async () => {
    setErrorMsg(null);
    setResettingConfig(true);
    try {
      if (savedConfig) {
        await api.resetPosterConfig(targetKey);
        await queryClient.invalidateQueries({queryKey: ['poster-config', targetKey]});
      }
      setCustomHeadline(defaults.headline);
      setCustomBriefInfo(defaults.briefInfo);
      setCustomPlacementSubtitle(defaults.placementSubtitle);
      setShowContactFooter(defaults.showContactFooter);
      setConfirmResetOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reset poster settings';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setResettingConfig(false);
    }
  };

  return (
    <div className="min-h-screen text-black dark:text-neutral-100">
      <main className="mx-auto max-w-3xl px-6 py-8 sm:py-10">
        {/* Top Navigation: Back to Poster */}
        <div className="mb-8 space-y-4 border-b border-neutral-200 pb-6 dark:border-neutral-800">
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={backToPoster}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{backNav.label}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1
                className="font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl"
                style={{textWrap: 'balance'}}
              >
                Edit Poster
              </h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Customize the poster wording, counter placement details, and footer strip.
              </p>
            </div>

            {savedConfig && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" aria-hidden />
                <span>Saved</span>
              </span>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {isLoading ? (
          <SkeletonFormSections
            sections={2}
            fieldsPerSection={3}
            label="Loading poster configuration"
          />
        ) : (
          <div className="space-y-8">
            {/* Target Type Switcher (Admin & Manager) */}
            {isCentreLeadership && !isDeptOfficer && (
              <section className="space-y-4">
                {canEditCentrePoster && canEditDeptPoster && (
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      Poster Placement Type
                    </label>
                    <div className="grid max-w-sm grid-cols-2 gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-700 dark:bg-neutral-900">
                      <button
                        type="button"
                        onClick={() => setPosterMode('centre')}
                        className={`relative inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition ${
                          posterMode === 'centre'
                            ? 'text-white'
                            : 'text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white'
                        }`}
                      >
                      {posterMode === 'centre' && (
                        <motion.span
                          layoutId="edit-poster-mode-pill"
                          transition={SPRING_SNAPPY}
                          className="absolute inset-0 rounded-md bg-red-600"
                        />
                      )}
                      <ShieldCheck className="relative z-10 h-3.5 w-3.5" />
                      <span className="relative z-10">Entrance</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPosterMode('department')}
                      className={`relative inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition ${
                        posterMode === 'department'
                          ? 'text-white'
                          : 'text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white'
                      }`}
                    >
                      {posterMode === 'department' && (
                        <motion.span
                          layoutId="edit-poster-mode-pill"
                          transition={SPRING_SNAPPY}
                          style={{backgroundColor: activeAccent}}
                          className="absolute inset-0 rounded-md"
                        />
                      )}
                      <Building2 className="relative z-10 h-3.5 w-3.5" />
                      <span className="relative z-10">Counter</span>
                    </button>
                  </div>
                </div>
                )}

                {posterMode === 'department' && (
                  <div className="max-w-md">
                    <label className="mb-1.5 block text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      Department Service Desk
                    </label>
                    <Select
                      value={activeDept?.slug || ''}
                      onChange={(e) => setSelectedDeptSlug(e.target.value)}
                      className="py-2"
                    >
                      {departments.length === 0 ? (
                        <option value="">No departments registered yet</option>
                      ) : (
                        departments.map((d) => (
                          <option key={d.id} value={d.slug}>
                            {d.name} ({d.shortCode})
                          </option>
                        ))
                      )}
                    </Select>
                  </div>
                )}
              </section>
            )}

            {isDeptOfficer && (
              <section>
                <div className="mb-1.5 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  Department Service Desk
                </div>
                <div className="max-w-md rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-medium text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-white">
                  {activeDept ? (
                    `${activeDept.name} (${activeDept.shortCode})`
                  ) : (
                    <Skeleton className="h-5 w-48" aria-label="Loading department" />
                  )}
                </div>
              </section>
            )}

            {/* Editable Poster Content (No Card container) */}
            <section className="space-y-5 border-t border-neutral-200 pt-6 dark:border-neutral-800">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  Poster Headline
                </label>
                <Input
                  type="text"
                  value={customHeadline}
                  onChange={(e) => setCustomHeadline(e.target.value)}
                  placeholder="Scan to join our service desk"
                  className="py-2"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  Placement / Counter Subtitle
                </label>
                <Input
                  type="text"
                  value={customPlacementSubtitle}
                  onChange={(e) => setCustomPlacementSubtitle(e.target.value)}
                  placeholder="e.g. Counter 14 · Ground Floor · Huduma GPO"
                  className="py-2"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  Brief Info for Clients
                </label>
                <Textarea
                  rows={4}
                  value={customBriefInfo}
                  onChange={(e) => setCustomBriefInfo(e.target.value)}
                  placeholder="Brief instructions and services available..."
                  className="py-2"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={showContactFooter}
                  onChange={(e) => setShowContactFooter(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300"
                  style={{accentColor: activeAccent}}
                />
                <span>Show service hours &amp; contact strip at bottom</span>
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  type="button"
                  size="sm"
                  className="text-white hover:opacity-90"
                  style={{backgroundColor: activeAccent, borderColor: activeAccent}}
                  disabled={
                    savingConfig ||
                    !isOnline ||
                    (posterMode === 'department' && !activeDept) ||
                    (!isDirty && Boolean(savedConfig))
                  }
                  onClick={() => void handleSavePosterConfig(true)}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingConfig ? 'Saving...' : 'Save & View Poster'}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    savingConfig ||
                    !isOnline ||
                    (posterMode === 'department' && !activeDept) ||
                    (!isDirty && Boolean(savedConfig))
                  }
                  onClick={() => void handleSavePosterConfig(false)}
                >
                  <span>Save Changes</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={resettingConfig || !isOnline || (!savedConfig && !isDirty)}
                  onClick={() => setConfirmResetOpen(true)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </Button>
              </div>
            </section>

            {/* Scan Link Verification */}
            <section className="space-y-3 border-t border-neutral-200 pt-6 dark:border-neutral-800">
              <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                QR Code Destination
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                {posterMode === 'department'
                  ? 'Clients scanning this code join your department chat room directly.'
                  : `Clients scanning this code join ${centreName} on this platform.`}
              </p>
              <div className="flex max-w-xl items-center gap-2">
                <Input
                  type="text"
                  readOnly
                  value={posterData.scanTargetUrl}
                  className="min-w-0 flex-1 bg-neutral-50 px-3 py-2 font-mono text-xs text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
                />
                <Button variant="outline" size="sm" onClick={() => void handleCopyUrl()}>
                  {copiedUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5" style={{color: activeAccent}} />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </Button>
              </div>

              {posterMode === 'department' &&
                activeDept &&
                (user.role === 'department' || hasAdminRight(user, 'canManageDepartments')) && (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      void navigate({
                        to: '/department-settings',
                        search: {dept: activeDept.slug},
                      })
                    }
                    className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
                    style={{color: activeAccent}}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Update {activeDept.shortCode} logo, color, or counter info</span>
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <Dialog
        open={confirmResetOpen}
        onOpenChange={(open) => {
          if (!open && !resettingConfig) setConfirmResetOpen(false);
        }}
        maxWidthClassName="max-w-md"
      >
        <DialogHeader onClose={() => !resettingConfig && setConfirmResetOpen(false)}>
          <DialogTitle>Reset poster to default text?</DialogTitle>
          <DialogDescription>
            This clears any saved poster edits for{' '}
            {posterMode === 'department' && activeDept ? activeDept.name : centreName} and restores
            the default wording.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            disabled={resettingConfig}
            onClick={() => setConfirmResetOpen(false)}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={resettingConfig}
            onClick={() => void handleResetPosterConfig()}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{resettingConfig ? 'Resetting...' : 'Reset Poster'}</span>
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
};
