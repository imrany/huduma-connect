import {useQuery, useQueryClient} from '@tanstack/react-query';
import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Pencil,
  Printer,
  QrCode,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PosterPreviewCard} from '../components/PosterPreviewCard.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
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
import {api} from '../lib/api.ts';
import {SPRING_SNAPPY} from '../lib/motion.ts';
import {downloadPosterPng, type PosterRenderData} from '../lib/posterCanvas.ts';

type PosterTargetMode = 'centre' | 'department';

export const PosterStudioPage: React.FC = () => {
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

  const isCentreLeadership = user?.role === 'admin' || user?.role === 'manager';
  const isDeptOfficer = user?.role === 'department';

  const [activeView, setActiveView] = useState<'poster' | 'editor'>('poster');
  const [posterMode, setPosterMode] = useState<PosterTargetMode>('centre');
  const [selectedDeptSlug, setSelectedDeptSlug] = useState<string>('');
  const [customHeadline, setCustomHeadline] = useState('');
  const [customBriefInfo, setCustomBriefInfo] = useState('');
  const [customPlacementSubtitle, setCustomPlacementSubtitle] = useState('');
  const [showContactFooter, setShowContactFooter] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [resettingConfig, setResettingConfig] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role === 'citizen') {
      void navigate({to: '/channels/$channelId', params: {channelId: 'general'}});
    }
  }, [user, isAuthLoading, navigate]);

  // Determine initial mode & department from role and URL search params
  useEffect(() => {
    if (!user) return;
    if (isDeptOfficer) {
      setPosterMode('department');
      const own = departments.find((d) => d.id === user.departmentId) || departments[0];
      if (own) setSelectedDeptSlug(own.slug);
      return;
    }

    if (isCentreLeadership) {
      if (searchParams?.type === 'department' || searchParams?.dept) {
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

  const defaults = useMemo(() => {
    if (posterMode === 'centre') {
      const centerTitle = branding?.centerName || 'Huduma Centre';
      return {
        headline: 'Join Our Digital Service Hub',
        briefInfo: `Connect directly with ${centerTitle} reception and agency counters on Huduma Hub. Ask questions in the public lobby, join specific department desks, and attach documents without waiting in line.`,
        placementSubtitle: branding?.centerLocation
          ? `${branding.centerLocation} · Main Entrance`
          : 'Main Entrance Reception',
        showContactFooter: true,
      };
    }
    if (activeDept) {
      const counterStr = activeDept.counterNumber
        ? `Counter ${activeDept.counterNumber.replace(/^counter\s+/i, '')}`
        : 'Service Desk';
      return {
        headline: `Chat Directly with ${activeDept.name}`,
        briefInfo: activeDept.servicesOffered
          ? `${activeDept.description} Services: ${activeDept.servicesOffered}`
          : activeDept.description ||
            `Scan to open a private 1-to-1 inquiry room with ${activeDept.name} officers.`,
        placementSubtitle: [
          counterStr,
          activeDept.floorWing,
          activeDept.officeLocation || branding?.centerLocation,
        ]
          .filter(Boolean)
          .join(' · '),
        showContactFooter: true,
      };
    }
    return {
      headline: '',
      briefInfo: '',
      placementSubtitle: '',
      showContactFooter: true,
    };
  }, [posterMode, activeDept, branding?.centerName, branding?.centerLocation]);

  const savedConfig = savedPosterRes?.config ?? null;

  // Populate editor with saved poster configuration if present, otherwise generated defaults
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

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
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

  const posterData: PosterRenderData =
    posterMode === 'department' && activeDept
      ? {
          mode: 'department',
          kicker: `${activeDept.shortCode} Service Counter · ${centreName}`,
          title: activeDept.name,
          subtitle: customPlacementSubtitle,
          briefInfo:
            customBriefInfo.trim() ||
            activeDept.description ||
            `Open a private 1-to-1 chat with ${activeDept.name}.`,
          placementLabel: customHeadline.trim() || `Chat Directly with ${activeDept.name}`,
          scanTargetUrl: `${origin}/register?mode=citizen&join=${encodeURIComponent(activeDept.slug)}`,
          scanStepThree: `Join ${activeDept.shortCode} Chat Room`,
          footerLeft:
            [
              activeDept.serviceHours ? `Hours: ${activeDept.serviceHours}` : '',
              activeDept.companyPhone || branding?.supportPhone || '',
            ]
              .filter(Boolean)
              .join(' · ') || centreName,
          footerRight: activeDept.companyEmail || branding?.supportEmail || 'Private 1-to-1 Inquiry',
          logoUrl: activeDept.logoUrl || branding?.logoUrl || null,
          fallbackCode: activeDept.shortCode || 'DEPT',
          accentColor: activeAccent,
        }
      : {
          mode: 'centre',
          kicker: 'Huduma Centre Entrance · Digital Service Access',
          title: centreName,
          subtitle: customPlacementSubtitle,
          briefInfo:
            customBriefInfo.trim() ||
            `Welcome to ${centreName}. Scan to register or sign in to our Huduma Hub.`,
          placementLabel: customHeadline.trim() || 'Join Our Huduma Hub',
          scanTargetUrl: `${origin}/register?mode=citizen`,
          scanStepThree: `Join ${centreName}`,
          footerLeft:
            [branding?.centerLocation || '', branding?.supportPhone || '']
              .filter(Boolean)
              .join(' · ') || 'Public Service Hub',
          footerRight: branding?.supportEmail || 'Public Lobby & Department Desks',
          logoUrl: branding?.logoUrl || null,
          fallbackCode: 'HC',
          accentColor: '#DC2626',
        };

  const handleCopyUrl = async () => {
    await navigator.clipboard.writeText(posterData.scanTargetUrl);
    setCopiedUrl(true);
    toast.success('QR destination link copied to clipboard.');
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPng = async () => {
    setErrorMsg(null);
    setDownloadingPng(true);
    try {
      const fileSlug =
        posterMode === 'department' && activeDept
          ? `huduma-${activeDept.slug}-counter-poster.png`
          : 'huduma-centre-entrance-poster.png';
      await downloadPosterPng(posterData, fileSlug);
      toast.success(`Downloaded ${fileSlug}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to export poster image';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setDownloadingPng(false);
    }
  };

  const handleSavePosterConfig = async () => {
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
      toast.success('Poster text and layout settings saved.');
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
      toast.info('Poster restored to default details.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reset poster settings';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setResettingConfig(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black dark:bg-neutral-950 dark:text-neutral-100 print:bg-white print:text-black">
      <div className="print:hidden">
        <OfflineBanner />
      </div>

      <main className="mx-auto max-w-7xl px-6 py-8 sm:py-10 print:max-w-none print:p-0">
        {/* Back button at top, followed by title and export actions */}
        <div className="mb-8 space-y-4 border-b border-neutral-200 pb-6 dark:border-neutral-800 print:hidden">
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                void navigate({
                  to: isCentreLeadership ? '/admin' : '/channels/$channelId',
                  params: isCentreLeadership
                    ? undefined
                    : {channelId: activeDept?.slug || 'general'},
                })
              }
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{isCentreLeadership ? 'Back to Monitor' : 'Back to Room'}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl">
                Printable QR Poster Studio
              </h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Customize, save, and export entrance or counter QR posters for print or PNG download.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Toggle between Poster preview (default) and Poster Editor */}
              <div
                role="tablist"
                aria-label="Poster studio view"
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-100 p-1 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'poster'}
                  onClick={() => setActiveView('poster')}
                  className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    activeView === 'poster'
                      ? 'text-black dark:text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {activeView === 'poster' && (
                    <motion.span
                      layoutId="poster-studio-view-tab"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-800"
                    />
                  )}
                  <Eye className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">Poster</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeView === 'editor'}
                  onClick={() => setActiveView('editor')}
                  className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    activeView === 'editor'
                      ? 'text-black dark:text-white'
                      : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {activeView === 'editor' && (
                    <motion.span
                      layoutId="poster-studio-view-tab"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-800"
                    />
                  )}
                  <Pencil className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">Edit Poster</span>
                  {isDirty && (
                    <span
                      className="relative z-10 h-1.5 w-1.5 rounded-full"
                      style={{backgroundColor: activeAccent}}
                      aria-label="Unsaved changes"
                    />
                  )}
                </button>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleDownloadPng()}
                disabled={downloadingPng || (posterMode === 'department' && !activeDept)}
              >
                <Download className="h-3.5 w-3.5" style={{color: activeAccent}} />
                <span>{downloadingPng ? 'Rendering...' : 'Download PNG'}</span>
              </Button>
              <Button
                size="sm"
                onClick={handlePrint}
                disabled={posterMode === 'department' && !activeDept}
                style={{backgroundColor: activeAccent, borderColor: activeAccent}}
                className="text-white hover:opacity-90"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print A4 Poster</span>
              </Button>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 print:hidden">
            {errorMsg}
          </div>
        )}

        {/* Poster View (Shown First by Default) */}
        {activeView === 'poster' && (
          <section className="mx-auto max-w-4xl space-y-6 print:max-w-none">
            {isCentreLeadership && (
              <div className="mx-auto flex max-w-[680px] flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900/70 print:hidden">
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Poster Target
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white p-1 dark:border-neutral-700 dark:bg-neutral-950">
                    <button
                      type="button"
                      onClick={() => setPosterMode('centre')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        posterMode === 'centre'
                          ? 'bg-red-600 text-white'
                          : 'text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Entrance</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPosterMode('department')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        posterMode === 'department'
                          ? 'text-white'
                          : 'text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white'
                      }`}
                      style={
                        posterMode === 'department' ? {backgroundColor: activeAccent} : undefined
                      }
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span>Counter</span>
                    </button>
                  </div>

                  {posterMode === 'department' && departments.length > 0 && (
                    <Select
                      value={activeDept?.slug || ''}
                      onChange={(e) => setSelectedDeptSlug(e.target.value)}
                      aria-label="Select department counter poster"
                      className="h-8 w-auto min-w-[180px] py-1 text-xs"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.slug}>
                          {d.name} ({d.shortCode})
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              </div>
            )}

            {isLoading ? (
              <Card className="mx-auto max-w-[680px] p-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
                Loading centre and department poster assets...
              </Card>
            ) : posterMode === 'department' && !activeDept ? (
              <Card className="mx-auto max-w-[680px] p-12 text-center">
                <Building2 className="mx-auto h-8 w-8 text-neutral-400" />
                <h2 className="mt-3 font-display text-lg font-bold text-black dark:text-white">
                  No Department Selected
                </h2>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  Register at least one department desk to generate a counter QR poster, or switch
                  to the Centre Entrance poster.
                </p>
              </Card>
            ) : (
              <PosterPreviewCard data={posterData} showContactFooter={showContactFooter} />
            )}
          </section>
        )}

        {/* Editor View (Shown when toggled) */}
        {activeView === 'editor' && (
          <div className="mx-auto max-w-2xl print:hidden">
            <Card className="p-6">
              <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800">
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4" style={{color: activeAccent}} />
                  <h2 className="font-display text-base font-bold text-black dark:text-white">
                    Poster Request &amp; Details
                  </h2>
                </div>
                {savedConfig && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    Saved
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                Generate a print-ready poster for Huduma Centre entrances or department counters.
                Clients scan the QR code to join directly.
              </p>

              {/* Target Type Switcher (Admin & Manager) */}
              {isCentreLeadership && (
                <div className="mt-5">
                  <label className="mb-1.5 block text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    Poster Placement Type
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-1 dark:border-neutral-700 dark:bg-neutral-900">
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
                          layoutId="poster-mode-pill"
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
                          layoutId="poster-mode-pill"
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

              {/* Department selector */}
              {posterMode === 'department' && (
                <div className="mt-4">
                  <label className="mb-1.5 block text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    Department Service Desk
                  </label>
                  {isCentreLeadership ? (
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
                  ) : (
                    <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-medium text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-white">
                      {activeDept ? `${activeDept.name} (${activeDept.shortCode})` : 'Loading...'}
                    </div>
                  )}
                </div>
              )}

              {/* Editable Poster Content */}
              <div className="mt-5 space-y-4 border-t border-neutral-200 pt-5 dark:border-neutral-800">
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

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    className="flex-1 text-white hover:opacity-90"
                    style={{backgroundColor: activeAccent, borderColor: activeAccent}}
                    disabled={
                      savingConfig ||
                      !isOnline ||
                      (posterMode === 'department' && !activeDept) ||
                      (!isDirty && Boolean(savedConfig))
                    }
                    onClick={() => void handleSavePosterConfig()}
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingConfig ? 'Saving...' : 'Save Poster Settings'}</span>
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
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setActiveView('poster')}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>View Poster</span>
                    </Button>
                  </div>
                </div>

                {/* Scan Link Verification */}
                <div className="mt-5 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                  <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    QR Code Destination
                  </div>
                  <p className="mt-1 text-[11px] text-neutral-600 dark:text-neutral-400">
                    {posterMode === 'department'
                      ? 'Clients scanning this code join your department chat room directly.'
                      : `Clients scanning this code join ${centreName} on this platform.`}
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <Input
                      type="text"
                      readOnly
                      value={posterData.scanTargetUrl}
                      className="min-w-0 flex-1 bg-neutral-50 px-2.5 py-1.5 font-mono text-[11px] text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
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

                  {posterMode === 'department' && activeDept && user.role !== 'manager' && (
                    <button
                      type="button"
                      onClick={() =>
                        void navigate({
                          to: '/department-settings',
                          search: {dept: activeDept.slug},
                        })
                      }
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
                      style={{color: activeAccent}}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Update {activeDept.shortCode} logo, color, or counter info</span>
                    </button>
                  )}
                </div>
              </Card>
          </div>
        )}

        {/* Keep printable poster sheet mounted for A4 print when user is in Editor view */}
        {activeView === 'editor' && !(posterMode === 'department' && !activeDept) && !isLoading && (
          <div className="hidden print:block">
            <PosterPreviewCard data={posterData} showContactFooter={showContactFooter} />
          </div>
        )}
      </main>

      {/* Confirm Reset Poster Dialog */}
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
