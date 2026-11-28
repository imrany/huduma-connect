import {useQuery} from '@tanstack/react-query';
import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  Download,
  ExternalLink,
  Printer,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import {motion} from 'motion/react';
import React, {useEffect, useMemo, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {PosterPreviewCard} from '../components/PosterPreviewCard.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {SPRING_SNAPPY} from '../lib/motion.ts';
import {downloadPosterPng, type PosterRenderData} from '../lib/posterCanvas.ts';

type PosterTargetMode = 'centre' | 'department';

export const PosterStudioPage: React.FC = () => {
  const navigate = useNavigate();
  const searchParams = useSearch({strict: false}) as {
    type?: string;
    dept?: string;
  };
  const {user, isAuthLoading} = useHuduma();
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

  const [posterMode, setPosterMode] = useState<PosterTargetMode>('centre');
  const [selectedDeptSlug, setSelectedDeptSlug] = useState<string>('');
  const [customHeadline, setCustomHeadline] = useState('');
  const [customBriefInfo, setCustomBriefInfo] = useState('');
  const [customPlacementSubtitle, setCustomPlacementSubtitle] = useState('');
  const [showContactFooter, setShowContactFooter] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);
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

  // Reset editable defaults when switching target mode or department
  useEffect(() => {
    if (posterMode === 'centre') {
      const centerTitle = branding?.centerName || 'Huduma Centre';
      setCustomHeadline('Join Our Digital Service Hub');
      setCustomBriefInfo(
        `Connect directly with ${centerTitle} reception and agency counters on Huduma Hub. Ask questions in the public lobby, join specific department desks, and attach documents without waiting in line.`,
      );
      setCustomPlacementSubtitle(
        branding?.centerLocation
          ? `${branding.centerLocation} · Main Entrance`
          : 'Main Entrance Reception',
      );
    } else if (activeDept) {
      const counterStr = activeDept.counterNumber
        ? `Counter ${activeDept.counterNumber.replace(/^counter\s+/i, '')}`
        : 'Service Desk';
      setCustomHeadline(`Chat Directly with ${activeDept.name}`);
      setCustomBriefInfo(
        activeDept.servicesOffered
          ? `${activeDept.description} Services: ${activeDept.servicesOffered}`
          : activeDept.description ||
              `Scan to open a private 1-to-1 inquiry room with ${activeDept.name} officers.`,
      );
      setCustomPlacementSubtitle(
        [
          counterStr,
          activeDept.floorWing,
          activeDept.officeLocation || branding?.centerLocation,
        ]
          .filter(Boolean)
          .join(' · '),
      );
    }
  }, [posterMode, activeDept, branding?.centerName, branding?.centerLocation]);

  if (isAuthLoading || !user || user.role === 'citizen') return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const centreName = branding?.centerName || 'Huduma Centre';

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
          footerLeft: [
            activeDept.serviceHours ? `Hours: ${activeDept.serviceHours}` : '',
            activeDept.companyPhone || branding?.supportPhone || '',
          ]
            .filter(Boolean)
            .join(' · ') || centreName,
          footerRight: activeDept.companyEmail || branding?.supportEmail || 'Private 1-to-1 Inquiry',
          logoUrl: activeDept.logoUrl || branding?.logoUrl || null,
          fallbackCode: activeDept.shortCode || 'DEPT',
          accentColor: '#DC2626',
        }
      : {
          mode: 'centre',
          kicker: 'Huduma Centre Entrance · Digital Service Access',
          title: centreName,
          subtitle: customPlacementSubtitle,
          briefInfo:
            customBriefInfo.trim() ||
            `Welcome to ${centreName}. Scan to register or sign in to the digital citizen service hub.`,
          placementLabel: customHeadline.trim() || 'Join Our Digital Service Hub',
          scanTargetUrl: `${origin}/register?mode=citizen`,
          scanStepThree: `Join ${centreName}`,
          footerLeft: [
            branding?.centerLocation || '',
            branding?.supportPhone || '',
          ]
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

  return (
    <div className="min-h-screen bg-white text-black print:bg-white">
      <div className="print:hidden">
        <OfflineBanner />
      </div>

      <main className="mx-auto max-w-7xl px-6 py-8 sm:py-10 print:max-w-none print:p-0">
        {/* Back button at top, followed by title and export actions */}
        <div className="mb-8 space-y-4 border-b border-neutral-200 pb-6 print:hidden">
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                void navigate({
                  to: isCentreLeadership ? '/admin' : '/channels/$channelId',
                  params: isCentreLeadership ? undefined : {channelId: activeDept?.slug || 'general'},
                })
              }
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{isCentreLeadership ? 'Back to Monitor' : 'Back to Room'}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-black sm:text-3xl">
                Printable QR Poster Studio
              </h1>
              <p className="mt-1 text-sm text-neutral-600">
                Customize entrance and counter QR posters for print or PNG export.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleDownloadPng()}
                disabled={downloadingPng || (posterMode === 'department' && !activeDept)}
              >
                <Download className="h-3.5 w-3.5 text-red-600" />
                <span>{downloadingPng ? 'Rendering...' : 'Download PNG'}</span>
              </Button>
              <Button
                size="sm"
                onClick={handlePrint}
                disabled={posterMode === 'department' && !activeDept}
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print A4 Poster</span>
              </Button>
            </div>
          </div>
        </div>
        {errorMsg && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 print:hidden">
            {errorMsg}
          </div>
        )}

        <div className="grid gap-10 lg:grid-cols-12 print:block">
          {/* Left Configuration Column */}
          <aside className="space-y-6 lg:col-span-4 print:hidden">
            <Card className="p-6">
              <div className="flex items-center gap-2 border-b border-neutral-200 pb-3">
                <QrCode className="h-4 w-4 text-red-600" />
                <h2 className="font-display text-base font-bold text-black">
                  Poster Request & Details
                </h2>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-neutral-600">
                Generate a print-ready poster for Huduma Centre entrances or department counters.
                Clients scan the QR code to join directly.
              </p>

              {/* Target Type Switcher (Admin & Manager) */}
              {isCentreLeadership && (
                <div className="mt-5">
                  <label className="mb-1.5 block text-xs font-semibold text-neutral-800">
                    Poster Placement Type
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-1">
                    <button
                      type="button"
                      onClick={() => setPosterMode('centre')}
                      className={`relative inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition ${
                        posterMode === 'centre'
                          ? 'text-white'
                          : 'text-neutral-700 hover:text-black'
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
                          : 'text-neutral-700 hover:text-black'
                      }`}
                    >
                      {posterMode === 'department' && (
                        <motion.span
                          layoutId="poster-mode-pill"
                          transition={SPRING_SNAPPY}
                          className="absolute inset-0 rounded-md bg-red-600"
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
                  <label className="mb-1.5 block text-xs font-semibold text-neutral-800">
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
                    <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-medium text-black">
                      {activeDept ? `${activeDept.name} (${activeDept.shortCode})` : 'Loading...'}
                    </div>
                  )}
                </div>
              )}

              {/* Editable Poster Content */}
              <div className="mt-5 space-y-4 border-t border-neutral-200 pt-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-neutral-800">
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
                  <label className="mb-1.5 block text-xs font-semibold text-neutral-800">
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
                  <label className="mb-1.5 block text-xs font-semibold text-neutral-800">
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

                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-neutral-700">
                  <input
                    type="checkbox"
                    checked={showContactFooter}
                    onChange={(e) => setShowContactFooter(e.target.checked)}
                    className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                  />
                  <span>Show service hours & contact strip at bottom</span>
                </label>
              </div>

              {/* Scan Link Verification */}
              <div className="mt-5 border-t border-neutral-200 pt-5">
                <div className="text-xs font-semibold text-neutral-800">QR Code Destination</div>
                <p className="mt-1 text-[11px] text-neutral-600">
                  {posterMode === 'department'
                    ? 'Clients scanning this code join your department chat room directly.'
                    : `Clients scanning this code join ${centreName} on this platform.`}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <Input
                    type="text"
                    readOnly
                    value={posterData.scanTargetUrl}
                    className="min-w-0 flex-1 bg-neutral-50 px-2.5 py-1.5 font-mono text-[11px] text-neutral-700"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleCopyUrl()}
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-red-600" />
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
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Update {activeDept.shortCode} logo or counter info</span>
                  </button>
                )}
              </div>
            </Card>
          </aside>

          {/* Right Live Printable Poster Preview */}
          <section className="lg:col-span-8 print:w-full">
            {isLoading ? (
              <Card className="p-12 text-center text-sm text-neutral-500">
                Loading centre and department poster assets...
              </Card>
            ) : posterMode === 'department' && !activeDept ? (
              <Card className="p-12 text-center">
                <Building2 className="mx-auto h-8 w-8 text-neutral-400" />
                <h2 className="mt-3 font-display text-lg font-bold text-black">
                  No Department Selected
                </h2>
                <p className="mt-1 text-xs text-neutral-600">
                  Register at least one department desk to generate a counter QR poster, or switch
                  to the Centre Entrance poster.
                </p>
              </Card>
            ) : (
              <PosterPreviewCard
                data={posterData}
                showContactFooter={showContactFooter}
              />
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
