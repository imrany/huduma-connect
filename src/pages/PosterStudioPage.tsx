import {useQuery} from '@tanstack/react-query';
import {useNavigate, useSearch} from '@tanstack/react-router';
import {
  ArrowLeft,
  Building2,
  Download,
  LayoutGrid,
  Pencil,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {PosterPreviewCard} from '../components/PosterPreviewCard.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {Select} from '../components/ui/input.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  HUDUMA_CONTACT_CHANNELS,
  matchCharterDepartment,
} from '../data/hudumaServiceCharter.ts';
import {api} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {downloadPosterPng} from '../lib/posterCanvas.ts';
import {
  buildPosterRenderData,
  getPosterDefaults,
  type PosterTargetMode,
} from '../lib/posterHelpers.ts';

type StudioMode = PosterTargetMode | 'pack';

export const PosterStudioPage: React.FC = () => {
  const navigate = useNavigate();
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

  const [studioMode, setStudioMode] = useState<StudioMode>('centre');
  const posterMode: PosterTargetMode = studioMode === 'department' ? 'department' : 'centre';
  const [selectedDeptSlug, setSelectedDeptSlug] = useState<string>('');
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fallbackBackSlug =
    isDeptOfficer && departments.length > 0
      ? (departments.find((d) => d.id === user?.departmentId) || departments[0])?.slug || 'general'
      : selectedDeptSlug || 'general';
  const backNav = useGoBack(
    isCentreLeadership
      ? '/admin'
      : fallbackBackSlug && fallbackBackSlug !== 'general'
        ? `/departments/${fallbackBackSlug}`
        : '/centre',
    isCentreLeadership ? 'Admin Console' : 'Desk Page',
    {
      isAuthenticated: Boolean(user),
      ignorePathnames: ['/poster/edit'],
    },
  );

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (user.role === 'citizen') {
      void navigate({to: '/centre'});
    }
  }, [user, isAuthLoading, navigate]);

  useEffect(() => {
    if (!user) return;
    if (isDeptOfficer) {
      setStudioMode('department');
      const own = departments.find((d) => d.id === user.departmentId) || departments[0];
      if (own) setSelectedDeptSlug(own.slug);
      return;
    }

    if (isCentreLeadership) {
      if (searchParams?.type === 'pack') {
        setStudioMode('pack');
        if (departments.length > 0 && !selectedDeptSlug) {
          setSelectedDeptSlug(departments[0].slug);
        }
      } else if (searchParams?.type === 'department' || searchParams?.dept) {
        setStudioMode('department');
        if (searchParams.dept && departments.some((d) => d.slug === searchParams.dept)) {
          setSelectedDeptSlug(searchParams.dept);
        } else if (departments.length > 0 && !selectedDeptSlug) {
          setSelectedDeptSlug(departments[0].slug);
        }
      } else {
        setStudioMode('centre');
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

  const {data: savedPosterRes} = useQuery({
    queryKey: ['poster-config', targetKey],
    enabled: Boolean(user && (posterMode === 'centre' || activeDept) && isOnline),
    queryFn: () => api.getPosterConfig(targetKey),
  });

  if (isAuthLoading || !user || user.role === 'citizen') return null;

  const activeAccent =
    posterMode === 'department' && activeDept
      ? activeDept.accentColor || '#DC2626'
      : '#DC2626';

  const savedConfig = savedPosterRes?.config ?? null;
  const defaults = getPosterDefaults(posterMode, activeDept, branding);
  const showContactFooter = savedConfig?.showContactFooter ?? defaults.showContactFooter;

  const posterData = buildPosterRenderData({
    posterMode,
    activeDept,
    branding,
    savedConfig,
  });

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
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to export poster image';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setDownloadingPng(false);
    }
  };

  const openEditorPage = () => {
    void navigate({
      to: '/poster/edit',
      search:
        posterMode === 'department' && activeDept
          ? {type: 'department', dept: activeDept.slug}
          : {type: 'centre'},
    });
  };

  return (
    <div className="min-h-screen text-black dark:text-neutral-100 print:bg-white print:text-black">
      <main className="mx-auto max-w-5xl px-6 py-8 sm:py-10 print:max-w-none print:p-0">
        <div className="mb-8 space-y-4 border-b border-neutral-200 pb-6 dark:border-neutral-800 print:hidden">
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={backNav.goBack}
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{backNav.label}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl">
                Printable QR Poster
              </h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Print A4 posters or download PNG sheets for Huduma Centre entrances and counters.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {studioMode !== 'pack' &&
                (posterMode === 'centre'
                  ? hasAdminRight(user, 'canManageSettings')
                  : isDeptOfficer ||
                    hasAdminRight(user, 'canManageSettings') ||
                    hasAdminRight(user, 'canManageDepartments')) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={openEditorPage}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Poster</span>
                  </Button>
                )}
              {studioMode !== 'pack' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownloadPng()}
                  disabled={downloadingPng || (studioMode === 'department' && !activeDept)}
                >
                  <Download className="h-3.5 w-3.5" style={{color: activeAccent}} />
                  <span>{downloadingPng ? 'Rendering...' : 'Download PNG'}</span>
                </Button>
              )}
              <Button
                size="sm"
                onClick={handlePrint}
                disabled={studioMode === 'department' && !activeDept}
                style={{backgroundColor: activeAccent, borderColor: activeAccent}}
                className="text-white hover:opacity-90"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{studioMode === 'pack' ? 'Print All Counters' : 'Print A4 Poster'}</span>
              </Button>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 print:hidden">
            {errorMsg}
          </div>
        )}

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
                    onClick={() => setStudioMode('centre')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      studioMode === 'centre'
                        ? 'bg-red-600 text-white'
                        : 'text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Entrance</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioMode('department')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      studioMode === 'department'
                        ? 'text-white'
                        : 'text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white'
                    }`}
                    style={
                      studioMode === 'department' ? {backgroundColor: activeAccent} : undefined
                    }
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    <span>Counter</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioMode('pack')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      studioMode === 'pack'
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-black'
                        : 'text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span>All Pack</span>
                  </button>
                </div>

                {studioMode === 'department' && departments.length > 0 && (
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
            <div
              role="status"
              aria-busy="true"
              aria-label="Loading poster assets"
              className="mx-auto flex aspect-[1/1.414] max-w-[680px] flex-col items-center justify-between rounded-2xl border border-neutral-200 bg-white p-10 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <span className="sr-only">Loading centre and department poster assets</span>
              <div className="flex w-full flex-col items-center space-y-3">
                <Skeleton className="h-14 w-14 rounded-2xl" />
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-8 w-3/4" />
                <Skeleton className="h-3.5 w-2/3" />
              </div>
              <Skeleton className="h-52 w-52 rounded-2xl" />
              <div className="flex w-full flex-col items-center space-y-2 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                <Skeleton className="h-3.5 w-56" />
                <Skeleton className="h-3 w-40" />
              </div>
            </div>
          ) : studioMode === 'pack' ? (
            <div className="space-y-4 print:space-y-3">
              <div className="print:mb-2">
                <h2 className="font-display text-lg font-bold text-black dark:text-white print:text-black">
                  {branding?.centerLocation || 'Huduma Centre'} — All-Counters QR Pack
                </h2>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 print:text-neutral-700">
                  Scan to view required documents, Service Charter turnaround timelines, and
                  cashless eCitizen fees. Helpline: {HUDUMA_CONTACT_CHANNELS.helpline}.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-3">
                {/* Main Entrance card */}
                <article className="flex items-center justify-between gap-4 rounded-xl border border-neutral-300 bg-white p-4 text-black break-inside-avoid print:border-neutral-400">
                  <div className="min-w-0 space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-red-600">
                      Main Entrance
                    </div>
                    <h3 className="font-display text-base font-bold leading-snug text-black">
                      Full Service Directory
                    </h3>
                    <p className="text-xs leading-relaxed text-neutral-600">
                      Search every counter, check required documents before queueing, and confirm
                      official fees.
                    </p>
                    <p className="pt-1 text-[11px] font-medium text-neutral-500">
                      Helpline {HUDUMA_CONTACT_CHANNELS.helpline} · Cashless via eCitizen
                    </p>
                  </div>
                  <div className="shrink-0 rounded-lg border border-neutral-200 bg-white p-1.5">
                    <QrCodeSvg
                      value={`${window.location.origin}/centre`}
                      size={112}
                      fgColor="#000000"
                      bgColor="#FFFFFF"
                      className="h-24 w-24"
                      ariaLabel="Main entrance Service Directory QR code"
                    />
                  </div>
                </article>

                {departments.map((dept) => {
                  const matched = matchCharterDepartment({
                    name: dept.name,
                    shortCode: dept.shortCode,
                    slug: dept.slug,
                    description: dept.description,
                  });
                  const serviceCount = matched?.services.length ?? 0;
                  const counterLabel = dept.counterNumber
                    ? `Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}`
                    : dept.shortCode;
                  return (
                    <article
                      key={dept.id}
                      className="flex items-center justify-between gap-4 rounded-xl border border-neutral-300 bg-white p-4 text-black break-inside-avoid print:border-neutral-400"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-neutral-600">
                          {counterLabel} · {dept.shortCode}
                        </div>
                        <h3 className="font-display text-base font-bold leading-snug text-black">
                          {dept.name}
                        </h3>
                        <p className="text-xs leading-relaxed text-neutral-600">
                          {serviceCount > 0
                            ? `${serviceCount} chartered ${serviceCount === 1 ? 'service' : 'services'} with checklists & official fees.`
                            : 'Scan for counter services, requirements, and guidance.'}
                        </p>
                        <p className="pt-1 text-[11px] font-medium text-neutral-500">
                          Helpline {HUDUMA_CONTACT_CHANNELS.helpline} · Cashless via eCitizen
                        </p>
                      </div>
                      <div className="shrink-0 rounded-lg border border-neutral-200 bg-white p-1.5">
                        <QrCodeSvg
                          value={`${window.location.origin}/departments/${dept.slug}`}
                          size={112}
                          fgColor="#000000"
                          bgColor="#FFFFFF"
                          className="h-24 w-24"
                          ariaLabel={`${dept.name} counter QR code`}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
              {departments.length === 0 && (
                <p className="text-xs text-neutral-500 dark:text-neutral-400 print:hidden">
                  Add approved department counters in Admin &rarr; Service desks to include them in
                  this printable pack.
                </p>
              )}
            </div>
          ) : studioMode === 'department' && !activeDept ? (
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
      </main>
    </div>
  );
};
