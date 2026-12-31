import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, Navigate, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  CalendarCheck2,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Download,
  FileCheck2,
  Globe,
  Hash,
  ImagePlus,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Printer,
  QrCode,
  ScrollText,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {animate, AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import civicBackdropImg from '../assets/images/huduma_civic_backdrop_1795855583704.jpg';
import {DepartmentCharterServices} from '../components/DepartmentCharterServices.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {PartnerLogoCarousel} from '../components/PartnerLogoCarousel.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
import {RoomRulesDrawer, parseRoomRules} from '../components/RoomRulesView.tsx';
import {SavedItemsStrip} from '../components/SavedItemsStrip.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {Input} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {
  HUDUMA_CHARTER_DEPARTMENTS,
  matchCharterDepartment,
  type ResolvedServiceRequirement,
} from '../data/hudumaServiceCharter.ts';
import {api, type CentreEvent} from '../lib/api.ts';
import type {CachedChannel} from '../lib/offlineDb.ts';
import {hasAdminRight} from '../lib/permissions.ts';
import {
  downloadEventIcs,
  formatEventTimeWindow,
  getEventCalendarParts,
  getEventScheduleState,
  todayIsoDate,
} from '../lib/events.ts';
import {
  bentoCard,
  bentoContainer,
  EASE_OUT_EXPO,
  FAST_TRANSITION,
  heroContainer,
  heroItem,
  sectionReveal,
  SPRING_SNAPPY,
  VIEWPORT_ONCE,
} from '../lib/motion.ts';
import {resolveSeoUrl, useDocumentSeo} from '../lib/seo.ts';

const AnimatedMetric: React.FC<{value: number}> = ({value}) => {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(prefersReducedMotion ? value : 0);

  useEffect(() => {
    if (prefersReducedMotion) {
      setDisplay(value);
      return;
    }
    const controls = animate(0, value, {
      duration: 0.65,
      ease: EASE_OUT_EXPO,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [value, prefersReducedMotion]);

  return <span className="font-mono tabular-nums">{display.toLocaleString()}</span>;
};

type DeskSortMode = 'name' | 'counter';

const QUICK_SERVICE_QUERIES = [
  'National ID',
  'Passport',
  'KRA PIN',
  'Good Conduct',
  'Birth Certificate',
  'Driving Licence',
] as const;

const ARRIVAL_STEPS = [
  {
    id: 'requirements',
    step: '01',
    title: 'Find your service & checklist',
    summary:
      'Search any government service online — no sign-up required — to confirm exact documents, fees, and turnaround time.',
    detail:
      'Tick off each document on your phone before you leave home so you avoid repeat trips and missing photocopies.',
  },
  {
    id: 'visit',
    step: '02',
    title: 'Prepare fees & visit the counter',
    summary:
      'Verify the right counter number and wing, and pay statutory fees strictly through official cashless eCitizen channels.',
    detail:
      'Keep your eCitizen payment receipt or reference SMS ready when you arrive at the desk listed on the directory.',
  },
  {
    id: 'support',
    step: '03',
    title: 'Optional: ask a desk if stuck',
    summary:
      'Need clarification on a special case or document issue? Sign in only when you want to message an officer or follow centre alerts.',
    detail:
      'Every counter offers optional private 1-to-1 follow-up messaging and the #general reception room for announcements.',
  },
] as const;

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600';
const HERO_PRIMARY =
  'group inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [@media(pointer:coarse)]:min-h-[40px]';
const HERO_GLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/40 bg-white/10 px-4 text-xs font-semibold whitespace-nowrap text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [@media(pointer:coarse)]:min-h-[40px]';

export const CentrePublicPage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();
  const toast = useToast();
  const prefersReducedMotion = useReducedMotion();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [selectedAgencyId, setSelectedAgencyId] = useState<string>(
    HUDUMA_CHARTER_DEPARTMENTS[0]?.id ?? 'nrb',
  );
  const [selectedWing, setSelectedWing] = useState<string>('all');
  const [sortMode, setSortMode] = useState<DeskSortMode>('name');
  const [activeGuideStep, setActiveGuideStep] = useState<(typeof ARRIVAL_STEPS)[number]['id']>(
    'requirements',
  );
  const [copiedJoinUrl, setCopiedJoinUrl] = useState(false);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [failedDeptLogos, setFailedDeptLogos] = useState<Record<number, boolean>>({});
  const [failedEventCovers, setFailedEventCovers] = useState<Record<number, boolean>>({});
  const [rsvpBusyId, setRsvpBusyId] = useState<number | null>(null);
  const [showPastEvents, setShowPastEvents] = useState(false);
  const [inspectingRoom, setInspectingRoom] = useState<CachedChannel | null>(null);

  const [heroDragActive, setHeroDragActive] = useState(false);
  const [heroUploading, setHeroUploading] = useState(false);
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const directorySearchRef = useRef<HTMLInputElement | null>(null);
  const heroDragDepthRef = useRef(0);

  const {data: bootstrap, isLoading} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const {data: eventsData} = useQuery({
    queryKey: ['events', user?.id ?? 'anon'],
    queryFn: () => api.getEvents(),
    enabled: Boolean(bootstrap?.hasAdmin),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const centerName = branding?.centerName || 'Huduma Centre';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const deptSignupDisabled = bootstrap?.departmentSignupMode === 'disabled';

  const publicChatrooms = useMemo(
    () => bootstrap?.publicChatrooms || [],
    [bootstrap?.publicChatrooms],
  );

  const generalChannel = useMemo(
    () =>
      publicChatrooms.find((d) => d.isGeneral) ||
      (bootstrap?.departments || []).find((d) => d.isGeneral) ||
      null,
    [publicChatrooms, bootstrap?.departments],
  );

  const publicCustomRooms = useMemo(
    () => publicChatrooms.filter((d) => !d.isGeneral && d.roomType === 'custom'),
    [publicChatrooms],
  );

  const hasPublicGeneral = Boolean(generalChannel);

  const liveDepts = useMemo(
    () => (bootstrap?.departments || []).filter((d) => !d.isGeneral),
    [bootstrap?.departments],
  );

  const totalCharterServices = useMemo(
    () => HUDUMA_CHARTER_DEPARTMENTS.reduce((sum, d) => sum + d.services.length, 0),
    [],
  );

  const liveDeptByCharterId = useMemo(() => {
    const map = new Map<string, CachedChannel>();
    for (const d of liveDepts) {
      const matched = matchCharterDepartment({
        name: d.name,
        shortCode: d.shortCode,
        slug: d.slug,
        description: d.description,
      });
      if (matched && !map.has(matched.id)) {
        map.set(matched.id, d);
      }
    }
    return map;
  }, [liveDepts]);

  const directoryMatches = useMemo<ResolvedServiceRequirement[]>(() => {
    const q = directoryQuery.trim().toLowerCase();
    if (!q) return [];
    const results: ResolvedServiceRequirement[] = [];
    for (const dept of HUDUMA_CHARTER_DEPARTMENTS) {
      for (const s of dept.services) {
        const hay = [
          dept.name,
          dept.code,
          dept.agency,
          s.name,
          s.summary,
          ...s.keywords,
          ...s.requirements,
        ]
          .join(' ')
          .toLowerCase();
        if (hay.includes(q)) {
          results.push({
            serviceName: s.name,
            requirements: s.requirements,
            timeline: s.timeline,
            fee: s.fee,
            paymentChannel: s.paymentChannel,
            summary: s.summary,
            notes: s.notes,
            matchedFromCharter: true,
            agencyCode: dept.code,
            agencyName: dept.name,
          });
        }
      }
    }
    return results;
  }, [directoryQuery]);

  const selectedAgency = useMemo(
    () =>
      HUDUMA_CHARTER_DEPARTMENTS.find((d) => d.id === selectedAgencyId) ??
      HUDUMA_CHARTER_DEPARTMENTS[0],
    [selectedAgencyId],
  );

  const selectedAgencyEntries = useMemo<ResolvedServiceRequirement[]>(() => {
    if (!selectedAgency) return [];
    return selectedAgency.services.map((s) => ({
      serviceName: s.name,
      requirements: s.requirements,
      timeline: s.timeline,
      fee: s.fee,
      paymentChannel: s.paymentChannel,
      summary: s.summary,
      notes: s.notes,
      matchedFromCharter: true,
      agencyCode: selectedAgency.code,
      agencyName: selectedAgency.name,
    }));
  }, [selectedAgency]);

  const selectedAgencyLiveDept = selectedAgency
    ? liveDeptByCharterId.get(selectedAgency.id) ?? null
    : null;

  const centreSeoTitle = isFirstRunSetup
    ? 'Setup Huduma Centre — Huduma Hub'
    : `${centerName} — Huduma Service & Requirements Directory`;
  const centreSeoDesc =
    branding?.centerDescription?.trim() ||
    `Look up ${totalCharterServices} official Huduma Kenya services, required documents, turnaround timelines, statutory fees, and ${liveDepts.length || 'active'} counter desks at ${centerName}${branding?.centerLocation ? ` (${branding.centerLocation})` : ''}.`;
  const centreSeoImage = branding?.heroImageUrl || branding?.logoUrl || '/og-image.png';

  useDocumentSeo(
    {
      title: centreSeoTitle,
      description: centreSeoDesc,
      path: '/centre',
      image: centreSeoImage,
      imageAlt: `${centerName} — Huduma Hub Citizen Service Directory`,
      siteName: 'Huduma Hub',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'GovernmentOffice',
        name: centerName,
        description: centreSeoDesc,
        url: resolveSeoUrl('/centre', '/centre'),
        image: resolveSeoUrl(centreSeoImage, '/og-image.png'),
        ...(branding?.centerLocation ? {address: branding.centerLocation} : {}),
        ...(branding?.serviceHours ? {openingHours: branding.serviceHours} : {}),
        ...(branding?.supportPhone ? {telephone: branding.supportPhone} : {}),
        ...(branding?.supportEmail ? {email: branding.supportEmail} : {}),
      },
    },
    '/centre',
  );

  const wings = useMemo(() => {
    const unique = new Set<string>();
    for (const dept of liveDepts) {
      const wing = dept.floorWing?.trim();
      if (wing) unique.add(wing);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [liveDepts]);

  // If a wing disappears after a refetch, fall back to "all" instead of an empty list.
  const activeWing = selectedWing === 'all' || wings.includes(selectedWing) ? selectedWing : 'all';

  const filteredDepts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = liveDepts.filter((d) => {
      if (activeWing !== 'all' && (d.floorWing?.trim() || '') !== activeWing) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.shortCode.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        (d.servicesOffered && d.servicesOffered.toLowerCase().includes(q)) ||
        (d.counterNumber && d.counterNumber.toLowerCase().includes(q)) ||
        (d.officeLocation && d.officeLocation.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'counter') {
        const aNum = parseInt((a.counterNumber || '').replace(/\D+/g, ''), 10);
        const bNum = parseInt((b.counterNumber || '').replace(/\D+/g, ''), 10);
        const aValid = !Number.isNaN(aNum);
        const bValid = !Number.isNaN(bNum);
        if (aValid && bValid && aNum !== bNum) return aNum - bNum;
        if (aValid !== bValid) return aValid ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [liveDepts, searchQuery, activeWing, sortMode]);

  const centreJoinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/register?mode=citizen`
      : 'https://huduma.hub/register?mode=citizen';

  const handleCopyJoinLink = async () => {
    try {
      await navigator.clipboard.writeText(centreJoinUrl);
      setCopiedJoinUrl(true);
      window.setTimeout(() => setCopiedJoinUrl(false), 2000);
    } catch {
      toast.error('Could not copy the link. Copy it from the address bar instead.');
    }
  };

  const canEditHero = hasAdminRight(user, 'canManageSettings');

  const handleHeroFile = useCallback(
    async (file: File | undefined) => {
      if (!file || !canEditHero || heroUploading) return;
      if (!file.type.startsWith('image/')) {
        toast.error('Choose an image file (PNG, JPG, WEBP, or SVG).');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error('Hero image must be 5 MB or smaller.');
        return;
      }
      setHeroUploading(true);
      try {
        await api.uploadCentreHeroImage(file);
        await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not update the hero image.');
      } finally {
        setHeroUploading(false);
      }
    },
    [canEditHero, heroUploading, queryClient, toast],
  );

  const handleRemoveHero = async () => {
    if (!canEditHero || heroUploading) return;
    setHeroUploading(true);
    try {
      await api.removeCentreHeroImage();
      await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove the hero image.');
    } finally {
      setHeroUploading(false);
    }
  };

  const currentGuideIndex = Math.max(
    0,
    ARRIVAL_STEPS.findIndex((s) => s.id === activeGuideStep),
  );
  const currentGuide = ARRIVAL_STEPS[currentGuideIndex] || ARRIVAL_STEPS[0];

  const allEvents = eventsData?.events || [];
  const todayStr = todayIsoDate();
  const upcomingEvents = useMemo(
    () => allEvents.filter((ev) => !ev.isCancelled && ev.eventDate >= todayStr),
    [allEvents, todayStr],
  );
  const pastOrCancelledCount = allEvents.length - upcomingEvents.length;
  const displayedEvents = showPastEvents ? allEvents : upcomingEvents;

  const handleToggleEventRsvp = async (ev: CentreEvent) => {
    if (!user) {
      void navigate({to: '/login'});
      return;
    }
    if (rsvpBusyId === ev.id) return;
    setRsvpBusyId(ev.id);
    try {
      const res = await api.toggleEventRsvp(ev.id);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['events']}),
        queryClient.invalidateQueries({queryKey: ['admin-events']}),
      ]);
      if (res.isRsvped) {
        toast.success('RSVP confirmed. You’ll receive a push reminder 3 hours before it starts.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update your RSVP right now.');
    } finally {
      setRsvpBusyId(null);
    }
  };

  if (isLoading && !bootstrap) return null;
  if (bootstrap && !bootstrap.hasAdmin) return <Navigate to="/login" />;

  const hasFilters = searchQuery.trim() !== '' || activeWing !== 'all';

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip text-black dark:text-neutral-100">
      <a
        href="#desks"
        className="sr-only z-[60] rounded-lg bg-white px-3 py-2 text-sm font-semibold text-black focus:not-sr-only focus:fixed focus:left-4 focus:top-4 dark:bg-neutral-900 dark:text-white"
      >
        Skip to service desks
      </a>

      <SiteHeader
        branding={branding}
        activeTab="centre"
        isFirstRunSetup={isFirstRunSetup}
        overlay
        hideExplore
      />

      {/* Hero: runs under the navbar */}
      <section
        className={`group/hero relative flex min-h-[400px] flex-col justify-end overflow-hidden bg-neutral-900 md:min-h-[470px] ${
          canEditHero ? 'cursor-pointer' : ''
        }`}
        onDoubleClick={(e) => {
          if (!canEditHero || heroUploading) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('a, button, input, select, textarea, [role="button"]')) return;
          heroFileInputRef.current?.click();
        }}
        onDragEnter={(e) => {
          if (!canEditHero || heroUploading) return;
          if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
          e.preventDefault();
          heroDragDepthRef.current += 1;
          setHeroDragActive(true);
        }}
        onDragOver={(e) => {
          if (!canEditHero || heroUploading) return;
          if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
          e.preventDefault();
          if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'copy';
          }
          if (!heroDragActive) setHeroDragActive(true);
        }}
        onDragLeave={(e) => {
          if (!canEditHero) return;
          e.preventDefault();
          heroDragDepthRef.current = Math.max(0, heroDragDepthRef.current - 1);
          if (heroDragDepthRef.current === 0) {
            setHeroDragActive(false);
          }
        }}
        onDrop={(e) => {
          if (!canEditHero) return;
          e.preventDefault();
          heroDragDepthRef.current = 0;
          setHeroDragActive(false);
          const droppedFile = e.dataTransfer?.files?.[0];
          if (droppedFile) {
            void handleHeroFile(droppedFile);
          }
        }}
      >
        {/* Subtle ambient settle motion on hero backdrop */}
        <motion.div
          initial={prefersReducedMotion ? false : {scale: 1.045}}
          animate={{scale: 1}}
          transition={{duration: 1.1, ease: EASE_OUT_EXPO}}
          className="absolute inset-0 z-0 h-full w-full"
        >
          {branding?.heroImageUrl ? (
            <MediaImage
              src={branding.heroImageUrl}
              alt=""
              referrerPolicy="no-referrer"
              wrapperClassName="h-full w-full"
              placeholderClassName="bg-neutral-900 text-neutral-500"
              placeholderContent={<Building2 className="h-12 w-12 opacity-40" aria-hidden />}
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-900 via-neutral-800 to-neutral-900">
                  <Building2 className="h-12 w-12 text-red-500" aria-hidden />
                </div>
              }
              className="h-full w-full object-cover"
            />
          ) : !backdropFailed ? (
            <MediaImage
              src={civicBackdropImg}
              alt=""
              referrerPolicy="no-referrer"
              wrapperClassName="h-full w-full"
              placeholderClassName="bg-neutral-900 text-neutral-500"
              placeholderContent={<Building2 className="h-12 w-12 opacity-40" aria-hidden />}
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-900 via-neutral-800 to-neutral-900">
                  <Building2 className="h-12 w-12 text-red-500" aria-hidden />
                </div>
              }
              onError={() => setBackdropFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-900 via-neutral-800 to-neutral-900">
              <Building2 className="h-12 w-12 text-red-500" aria-hidden />
            </div>
          )}
        </motion.div>

        {/* Scrim: darker bottom-to-top gradient over the hero image plus top gradient for the transparent navbar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-black/95 via-black/70 to-black/35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-36 bg-gradient-to-b from-black/75 via-black/35 to-transparent"
        />

        <input
          ref={heroFileInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.svg,image/*"
          className="hidden"
          aria-label="Upload hero image"
          onChange={(e) => {
            void handleHeroFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {canEditHero && (
          <>
            {/* Sits below the navbar; always visible on touch, hover/focus-revealed on desktop */}
            <div className="absolute right-4 top-20 z-20">
              <div className="flex items-center gap-2 transition focus-within:opacity-100 md:opacity-0 md:group-hover/hero:opacity-100">
                <button
                  type="button"
                  onClick={() => heroFileInputRef.current?.click()}
                  disabled={heroUploading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold text-black shadow-lg transition hover:bg-white disabled:opacity-60"
                >
                  {heroUploading ? (
                    <>
                      <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/30 border-t-black" />
                      <span>Uploading…</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Change image</span>
                    </>
                  )}
                </button>
                {branding?.heroImageUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveHero()}
                    disabled={heroUploading}
                    aria-label="Remove custom hero image"
                    className="inline-flex items-center rounded-lg bg-red-600 px-3 py-2 text-white shadow-lg transition hover:bg-red-700 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {heroDragActive && (
              <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-red-600/20 backdrop-blur-sm">
                <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-white bg-black/50 px-8 py-6 text-white">
                  <Upload className="h-8 w-8" />
                  <span className="font-display text-lg font-semibold">Drop to set as hero image</span>
                </div>
              </div>
            )}

            {heroUploading && !heroDragActive && (
              <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/45 backdrop-blur-xs">
                <div className="flex items-center gap-3 rounded-xl border border-white/25 bg-black/70 px-5 py-3 text-sm font-semibold text-white">
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  <span>Updating hero image…</span>
                </div>
              </div>
            )}
          </>
        )}

        <motion.div
          variants={heroContainer}
          initial={prefersReducedMotion ? false : 'hidden'}
          animate="visible"
          className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-24 pt-28 text-white"
        >
          <motion.div variants={heroItem} className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {scale: 1.03}}
              transition={FAST_TRANSITION}
              className="shrink-0"
            >
              <CentreLogo
                logoUrl={branding?.logoUrl}
                centerName={centerName}
                alt={centerName}
                size="xl"
                framed
              />
            </motion.div>
            <div>
              <h1
                className="font-display text-3xl font-bold tracking-tight text-white sm:text-5xl sm:leading-[1.08]"
                style={{textWrap: 'balance'}}
              >
                {centerName}
              </h1>
              {branding?.centerLocation && (
                <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-neutral-200">
                  <MapPin className="h-4 w-4 shrink-0 text-red-400" aria-hidden />
                  <span>{branding.centerLocation}</span>
                </p>
              )}
            </div>
          </motion.div>

          <motion.p
            variants={heroItem}
            className="mt-5 max-w-2xl text-base leading-relaxed text-neutral-200"
          >
            {branding?.centerDescription ||
              `Find which counter handles your service, exact document checklists, statutory fees, and Huduma Kenya Service Charter timelines before you visit ${centerName} — no sign-up required.`}
          </motion.p>

          <motion.div variants={heroItem} className="mt-7 flex flex-wrap items-center gap-3">
            {isFirstRunSetup ? (
              <Link to="/login" className={HERO_PRIMARY}>
                <span>Start centre setup</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    directorySearchRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
                    window.setTimeout(() => directorySearchRef.current?.focus(), 300);
                  }}
                  className={HERO_PRIMARY}
                >
                  <Search className="h-4 w-4" aria-hidden />
                  <span>Find a service</span>
                </button>
                <Link to="/charter" className={HERO_GLASS}>
                  <FileCheck2 className="h-4 w-4" aria-hidden />
                  <span>Service Charter</span>
                </Link>
                {user && (
                  <Link
                    to="/channels/$channelId"
                    params={{channelId: 'general'}}
                    className={HERO_GLASS}
                  >
                    <span>Desk support</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                )}
              </>
            )}

            {(user?.role === 'admin' || user?.role === 'manager') && (
              <Link to="/poster" search={{type: 'centre'}} className={HERO_GLASS}>
                <Printer className="h-4 w-4" />
                <span>Centre QR poster</span>
              </Link>
            )}
          </motion.div>

          {canEditHero && !branding?.heroImageUrl && (
            <motion.div
              variants={heroItem}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-xs text-neutral-200"
            >
              <ImagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                Drag &amp; drop an image here, or double-click anywhere on the hero to choose one.
              </span>
            </motion.div>
          )}

          {(branding?.serviceHours || branding?.supportEmail || branding?.supportPhone) && (
            <motion.div
              variants={heroItem}
              className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/20 pt-5 text-xs text-neutral-200"
            >
              {branding?.serviceHours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-neutral-300" aria-hidden />
                  <span>{branding.serviceHours}</span>
                </span>
              )}
              {branding?.supportEmail && (
                <a
                  href={`mailto:${branding.supportEmail}`}
                  className="inline-flex items-center gap-1.5 transition hover:text-white"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-neutral-300" aria-hidden />
                  <span>{branding.supportEmail}</span>
                </a>
              )}
              {branding?.supportPhone && (
                <a
                  href={`tel:${branding.supportPhone.replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-1.5 transition hover:text-white"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-neutral-300" aria-hidden />
                  <span className="font-mono tabular-nums">{branding.supportPhone}</span>
                </a>
              )}
            </motion.div>
          )}
        </motion.div>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pb-10 lg:pb-14">
        {/* Instant Service & Requirements Search Card */}
        <motion.section
          aria-label="Service and requirements finder"
          initial={prefersReducedMotion ? false : {opacity: 0, y: 12}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.28, delay: 0.06, ease: EASE_OUT_EXPO}}
          className="relative z-10 -mt-14 rounded-2xl border border-neutral-200 bg-white/95 p-5 shadow-xl shadow-black/10 backdrop-blur-md sm:p-6 dark:border-neutral-800 dark:bg-neutral-900/95 dark:shadow-black/40"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="directory-search"
              className="text-xs font-semibold text-neutral-800 dark:text-neutral-200"
            >
              Search any service, agency, or document requirement
            </label>

            {bootstrap?.hasAdmin && (
              <nav
                aria-label="Directory sections"
                className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-neutral-600 dark:text-neutral-400"
              >
                <a
                  href="#desks"
                  className="transition hover:text-black hover:underline dark:hover:text-white"
                >
                  Service desks
                </a>
                <a
                  href="#services"
                  className="transition hover:text-black hover:underline dark:hover:text-white"
                >
                  Requirements guide
                </a>
                {allEvents.length > 0 && (
                  <a
                    href="#events"
                    className="transition hover:text-black hover:underline dark:hover:text-white"
                  >
                    Events
                  </a>
                )}
                <a
                  href="#desk-support"
                  className="transition hover:text-black hover:underline dark:hover:text-white"
                >
                  Desk support
                </a>
              </nav>
            )}
          </div>

          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden
            />
            <Input
              ref={directorySearchRef}
              id="directory-search"
              type="search"
              value={directoryQuery}
              onChange={(e) => setDirectoryQuery(e.target.value)}
              placeholder="e.g. National ID, Passport, KRA PIN, Good Conduct, Birth Certificate..."
              className="h-11 pl-10 pr-10 text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {directoryQuery && (
              <button
                type="button"
                aria-label="Clear service search"
                onClick={() => setDirectoryQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 transition hover:text-black dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
            <span className="text-neutral-500 dark:text-neutral-400">Popular:</span>
            {QUICK_SERVICE_QUERIES.map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => setDirectoryQuery(label)}
                className={`rounded-md px-2 py-1 font-medium transition ${FOCUS_RING} ${
                  directoryQuery.trim().toLowerCase() === label.toLowerCase()
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-black'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 hover:text-black dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {directoryQuery.trim() !== '' && (
            <div className="mt-5 border-t border-neutral-200 pt-5 dark:border-neutral-800">
              {directoryMatches.length > 0 ? (
                <DepartmentCharterServices
                  scopeKey={`centre-search-${directoryQuery.trim().toLowerCase()}`}
                  entries={directoryMatches}
                  heading={`${directoryMatches.length} matching ${directoryMatches.length === 1 ? 'service' : 'services'}`}
                  subheading="Expand any service to inspect required documents, Service Charter turnaround timeline, and official statutory fee."
                  defaultExpandAll={directoryMatches.length <= 3}
                  showSearch={false}
                  showCharterLink
                />
              ) : (
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  No charter services matched “{directoryQuery.trim()}”. Try another keyword or{' '}
                  <Link
                    to="/charter"
                    className="font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    browse the full Service Charter
                  </Link>
                  .
                </p>
              )}
            </div>
          )}

          {isLoading ? (
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-neutral-200 pt-4 sm:grid-cols-4 dark:border-neutral-800">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="space-y-2">
                  <div className="h-7 w-14 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                  <div className="h-3 w-16 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800/60" />
                </div>
              ))}
            </div>
          ) : bootstrap?.hasAdmin ? (
            <dl className="mt-5 grid grid-cols-2 gap-y-4 border-t border-neutral-200 pt-4 sm:grid-cols-4 sm:divide-x sm:divide-neutral-200 dark:border-neutral-800 dark:sm:divide-neutral-800">
              {[
                {
                  label: 'Local service desks',
                  value: bootstrap.stats?.departmentCount ?? liveDepts.length,
                },
                {
                  label: 'Chartered services',
                  value: totalCharterServices,
                },
                {
                  label: 'Government agencies',
                  value: HUDUMA_CHARTER_DEPARTMENTS.length,
                },
                {
                  label: 'Upcoming events',
                  value: upcomingEvents.length,
                },
              ].map((m, i) => (
                <div
                  key={m.label}
                  className={i === 0 ? 'pr-4' : i === 3 ? 'sm:pl-6' : 'pr-4 sm:px-6'}
                >
                  <dd className="order-1 text-2xl font-bold text-black dark:text-white sm:text-3xl">
                    <AnimatedMetric value={m.value} />
                  </dd>
                  <dt className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                    {m.label}
                  </dt>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 border-t border-neutral-200 pt-3 text-xs leading-relaxed text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
              Initial centre setup has not been completed yet.
            </p>
          )}
        </motion.section>

        <PartnerLogoCarousel
          centerName={centerName}
          canManage={hasAdminRight(user, 'canManageSettings')}
        />

        <SavedItemsStrip className="my-6" />

        {/* Desk directory (PRIMARY) */}
        <motion.section
          id="desks"
          {...sectionReveal}
          className="scroll-mt-24 border-b border-neutral-200 py-11 dark:border-neutral-800"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
                Counter Directory
              </div>
              <h2
                className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                Service desks &amp; counters
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Open any counter below to view its offered services, required documents, turnaround
                timelines, and statutory fees.
              </p>
            </div>

            {!isFirstRunSetup && !deptSignupDisabled && (!user || user.role === 'citizen') && (
              <Link
                to="/register"
                search={{mode: 'department'}}
                className="shrink-0 whitespace-nowrap text-sm font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                Register a department desk &rarr;
              </Link>
            )}
          </div>

          {liveDepts.length > 0 && (
            <div className="mt-6 flex flex-col gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800 lg:flex-row lg:items-center lg:justify-between">
              <div className="-mx-1 flex max-w-full items-center gap-2 overflow-x-auto px-1 pb-1 lg:pb-0">
                {wings.length > 0 && (
                  <div
                    role="group"
                    aria-label="Filter desks by floor or wing"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"
                  >
                    {['all', ...wings].map((wing) => {
                      const active = activeWing === wing;
                      return (
                        <button
                          key={wing}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedWing(wing)}
                          className={`relative whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${FOCUS_RING} ${
                            active
                              ? 'text-black dark:text-white'
                              : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="centre-wing-filter"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-800"
                            />
                          )}
                          <span className="relative z-10">
                            {wing === 'all' ? `All desks (${liveDepts.length})` : wing}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div
                  role="group"
                  aria-label="Sort service desks"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"
                >
                  {(
                    [
                      {id: 'name', label: 'A–Z'},
                      {id: 'counter', label: 'Counter #'},
                    ] as const
                  ).map((opt) => {
                    const active = sortMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSortMode(opt.id)}
                        className={`relative whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${FOCUS_RING} ${
                          active
                            ? 'text-black dark:text-white'
                            : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="centre-sort-toggle"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-800"
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="relative w-full lg:w-72">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                  aria-hidden
                />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter desks, codes or counters"
                  aria-label="Filter service desks"
                  className="pl-9 pr-8 text-xs [&::-webkit-search-cancel-button]:hidden"
                />
                <AnimatePresence>
                  {searchQuery && (
                    <motion.button
                      key="clear-search"
                      type="button"
                      initial={prefersReducedMotion ? false : {opacity: 0, scale: 0.75}}
                      animate={{opacity: 1, scale: 1}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, scale: 0.75}}
                      transition={FAST_TRANSITION}
                      aria-label="Clear desk search"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-neutral-400 transition hover:text-black dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}

          {liveDepts.length > 0 && hasFilters && filteredDepts.length > 0 && (
            <p role="status" className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
              Showing {filteredDepts.length} of {liveDepts.length} desks
            </p>
          )}

          {isLoading ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-32 animate-pulse rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900"
                />
              ))}
            </div>
          ) : liveDepts.length === 0 ? (
            <Card className="mt-6 rounded-xl p-6 text-sm text-neutral-600 dark:text-neutral-400">
              {isFirstRunSetup
                ? 'Finish the first-time administrator setup to start registering government department desks.'
                : deptSignupDisabled
                  ? `No local counter listings have been added at ${centerName} yet. You can still browse all ${HUDUMA_CHARTER_DEPARTMENTS.length} official Huduma Kenya agency requirements directly below.`
                  : `No local counter listings have been added at ${centerName} yet. Browse all ${HUDUMA_CHARTER_DEPARTMENTS.length} official Huduma Kenya agency requirements directly below, or register a department counter.`}
            </Card>
          ) : filteredDepts.length === 0 ? (
            <Card
              role="status"
              className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl p-6 text-sm text-neutral-600 dark:text-neutral-400"
            >
              <span>
                No desks match
                {searchQuery.trim() ? ` “${searchQuery.trim()}”` : ' these filters'}.
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedWing('all');
                }}
              >
                Reset filters
              </Button>
            </Card>
          ) : (
            <motion.div layout className="mt-6 grid gap-4 md:grid-cols-2">
              <AnimatePresence mode="popLayout">
                {filteredDepts.map((dept) => {
                  const logoFailed = Boolean(failedDeptLogos[dept.id]);
                  const accent = dept.accentColor || '#DC2626';
                  const charterMatch = matchCharterDepartment({
                    name: dept.name,
                    shortCode: dept.shortCode,
                    slug: dept.slug,
                    description: dept.description,
                  });
                  return (
                    <motion.div
                      key={dept.id}
                      layout
                      initial={prefersReducedMotion ? false : {opacity: 0, scale: 0.98}}
                      animate={{opacity: 1, scale: 1}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, scale: 0.98}}
                      whileHover={prefersReducedMotion ? undefined : {y: -3}}
                      transition={FAST_TRANSITION}
                    >
                      <Link
                        to="/departments/$slug"
                        params={{slug: dept.slug}}
                        className={`group relative flex h-full items-start gap-4 overflow-hidden rounded-xl border border-neutral-200 bg-white p-5 transition hover:border-black hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-600 dark:hover:shadow-black/30 ${FOCUS_RING}`}
                      >
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 top-0 h-0.5 opacity-80 transition-opacity group-hover:opacity-100"
                          style={{backgroundColor: accent}}
                        />

                        {dept.logoUrl && !logoFailed ? (
                          <MediaImage
                            src={dept.logoUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            wrapperClassName="h-12 w-12 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-800"
                            placeholderContent={<Building2 className="h-5 w-5 opacity-45" aria-hidden />}
                            fallback={
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black dark:border-neutral-800 dark:bg-neutral-800 dark:text-white">
                                <Building2 className="h-5 w-5" aria-hidden />
                              </div>
                            }
                            onError={() =>
                              setFailedDeptLogos((prev) => ({...prev, [dept.id]: true}))
                            }
                            className="h-full w-full bg-white object-contain p-1 dark:bg-neutral-950"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black dark:border-neutral-800 dark:bg-neutral-800 dark:text-white">
                            <Building2 className="h-5 w-5" aria-hidden />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="truncate font-display text-base font-semibold text-black group-hover:underline dark:text-white">
                              {dept.name}
                            </h3>
                            <span
                              className="shrink-0 font-mono text-xs font-semibold tabular-nums"
                              style={{color: accent}}
                            >
                              {dept.shortCode}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                            {dept.description}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              {dept.counterNumber && (
                                <span className="font-mono font-semibold text-black tabular-nums dark:text-white">
                                  Counter {dept.counterNumber}
                                </span>
                              )}
                              {(dept.floorWing || dept.officeLocation) && (
                                <span>
                                  {[dept.floorWing, dept.officeLocation].filter(Boolean).join(', ')}
                                </span>
                              )}
                              {dept.serviceHours && <span>{dept.serviceHours}</span>}
                              {charterMatch && (
                                <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                                  {charterMatch.services.length}{' '}
                                  {charterMatch.services.length === 1 ? 'service' : 'services'}
                                </span>
                              )}
                            </div>
                            <span
                              className="inline-flex items-center gap-1 whitespace-nowrap font-semibold"
                              style={{color: accent}}
                            >
                              <span>View requirements</span>
                              <ArrowRight
                                aria-hidden
                                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                              />
                            </span>
                          </div>
                        </div>
                      </Link>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          )}
        </motion.section>

        {/* Official Huduma Kenya Agency & Requirements Browser */}
        <motion.section
          id="services"
          {...sectionReveal}
          className="scroll-mt-24 border-b border-neutral-200 py-11 dark:border-neutral-800"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
                Service Charter Directory
              </div>
              <h2
                className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                Browse requirements by agency
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-neutral-600 dark:text-neutral-400">
                Select any Huduma Kenya government agency to inspect every listed service, required
                documents, turnaround time, and official fee.
              </p>
            </div>

            <Link
              to="/charter"
              className="shrink-0 whitespace-nowrap text-sm font-semibold text-red-600 hover:underline dark:text-red-400"
            >
              Open full Service Charter &rarr;
            </Link>
          </div>

          <div
            role="tablist"
            aria-label="Filter requirements by agency"
            className="mt-6 flex flex-wrap gap-1.5 border-b border-neutral-200 pb-4 dark:border-neutral-800"
          >
            {HUDUMA_CHARTER_DEPARTMENTS.map((dept) => {
              const active = dept.id === selectedAgency?.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedAgencyId(dept.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${FOCUS_RING} ${
                    active
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-black'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 hover:text-black dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white'
                  }`}
                >
                  {dept.code}
                </button>
              );
            })}
          </div>

          {selectedAgency && (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 max-w-3xl">
                  <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {selectedAgency.agency}
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums">
                      {selectedAgency.typicalHours}
                    </span>
                  </div>
                  <h3 className="mt-1 font-display text-xl font-bold text-black dark:text-white">
                    {selectedAgency.name}
                  </h3>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    {selectedAgency.summary}
                  </p>
                </div>

                {selectedAgencyLiveDept && (
                  <Link
                    to="/departments/$slug"
                    params={{slug: selectedAgencyLiveDept.slug}}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-black transition hover:border-black hover:bg-black hover:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:border-white dark:hover:bg-white dark:hover:text-black ${FOCUS_RING}`}
                  >
                    <span>
                      {selectedAgencyLiveDept.counterNumber
                        ? `Counter ${selectedAgencyLiveDept.counterNumber} page`
                        : 'Open local desk page'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                )}
              </div>

              <DepartmentCharterServices
                scopeKey={`centre-agency-${selectedAgency.id}`}
                entries={selectedAgencyEntries}
                heading={`${selectedAgency.services.length} official ${selectedAgency.code} services`}
                subheading="Tick documents to prepare before visiting the counter. Your checklist saves automatically on this device."
                showSearch={selectedAgency.services.length > 4}
                showCharterLink
              />
            </div>
          )}
        </motion.section>

        {/* Centre events */}
        {allEvents.length > 0 && (
          <motion.section
            id="events"
            {...sectionReveal}
            className="scroll-mt-24 border-b border-neutral-200 py-11 dark:border-neutral-800"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2
                  className="font-display text-2xl font-bold tracking-tight text-black dark:text-white"
                  style={{textWrap: 'balance'}}
                >
                  Upcoming centre events
                </h2>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                  Mobile outreaches, Huduma clinics, and public service drives at {centerName}.
                </p>
              </div>
              {pastOrCancelledCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPastEvents((prev) => !prev)}
                  className={`whitespace-nowrap text-xs font-semibold text-neutral-600 underline-offset-4 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white ${FOCUS_RING}`}
                >
                  {showPastEvents
                    ? 'Show upcoming only'
                    : `Show past & cancelled (${pastOrCancelledCount})`}
                </button>
              )}
            </div>

            {displayedEvents.length === 0 ? (
              <Card className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl p-6 text-sm text-neutral-600 dark:text-neutral-400">
                <span>No upcoming events are scheduled at the moment.</span>
                {pastOrCancelledCount > 0 && (
                  <Button variant="outline" size="sm" onClick={() => setShowPastEvents(true)}>
                    View past events ({pastOrCancelledCount})
                  </Button>
                )}
              </Card>
            ) : (
              <motion.div
                variants={bentoContainer}
                initial={prefersReducedMotion ? false : 'hidden'}
                whileInView="visible"
                viewport={VIEWPORT_ONCE}
                className="mt-6 grid gap-5 md:grid-cols-2"
              >
                {displayedEvents.map((ev) => {
                  const accent = ev.accentColor || '#DC2626';
                  const parts = getEventCalendarParts(ev.eventDate);
                  const schedule = getEventScheduleState(ev);
                  const coverBroken = Boolean(failedEventCovers[ev.id]);
                  const hasCapacity = Boolean(ev.capacity && ev.capacity > 0);
                  const isFull = Boolean(
                    hasCapacity && ev.rsvpCount >= (ev.capacity || 0) && !ev.isRsvped,
                  );
                  const rsvpDisabled =
                    ev.isCancelled || schedule === 'past' || isFull || rsvpBusyId === ev.id;

                  return (
                    <motion.article
                      key={ev.id}
                      variants={bentoCard}
                      whileHover={prefersReducedMotion ? undefined : {y: -3}}
                      transition={FAST_TRANSITION}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white transition hover:border-neutral-400 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-600 dark:hover:shadow-black/30 ${
                        ev.isCancelled || schedule === 'past' ? 'opacity-80' : ''
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="h-0.5 w-full"
                        style={{backgroundColor: accent}}
                      />

                      {ev.coverImageUrl && !coverBroken && (
                        <div className="aspect-[16/9] w-full overflow-hidden border-b border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-950">
                          <MediaImage
                            src={ev.coverImageUrl}
                            alt={ev.title}
                            referrerPolicy="no-referrer"
                            wrapperClassName="h-full w-full"
                            placeholderContent={<CalendarDays className="h-6 w-6 opacity-50" />}
                            onError={() =>
                              setFailedEventCovers((prev) => ({...prev, [ev.id]: true}))
                            }
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                          />
                        </div>
                      )}

                      <div className="flex flex-1 flex-col p-5">
                        <div className="flex items-start gap-4">
                          <div className="flex w-14 shrink-0 flex-col items-center rounded-lg border border-neutral-200 bg-neutral-50 py-2 text-center dark:border-neutral-800 dark:bg-neutral-950">
                            <span
                              className="font-mono text-[10px] font-bold tracking-wider"
                              style={{color: accent}}
                            >
                              {parts.monthShort}
                            </span>
                            <span className="font-display text-xl font-bold leading-tight text-black tabular-nums dark:text-white">
                              {parts.dayNum}
                            </span>
                            {parts.weekday && (
                              <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                                {parts.weekday}
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                              <span
                                className="font-semibold"
                                style={{
                                  color:
                                    schedule === 'cancelled'
                                      ? '#DC2626'
                                      : schedule === 'today'
                                        ? accent
                                        : undefined,
                                }}
                              >
                                {schedule === 'cancelled'
                                  ? 'Cancelled'
                                  : schedule === 'today'
                                    ? 'Happening today'
                                    : schedule === 'past'
                                      ? 'Completed'
                                      : 'Upcoming'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{ev.category.replace('-', ' ')}</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{formatEventTimeWindow(ev)}</span>
                            </div>

                            <h3
                              className={`mt-1 font-display text-lg font-bold leading-snug text-black dark:text-white ${
                                ev.isCancelled ? 'line-through opacity-75' : ''
                              }`}
                              style={{textWrap: 'balance'}}
                            >
                              {ev.title}
                            </h3>
                          </div>
                        </div>

                        {ev.summary && (
                          <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                            {ev.summary}
                          </p>
                        )}

                        <dl className="mt-4 space-y-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                          {ev.location && (
                            <div className="flex items-start gap-2">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                              <span>{ev.location}</span>
                            </div>
                          )}
                          {ev.requirements && (
                            <div className="flex items-start gap-2">
                              <CalendarDays
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400"
                                aria-hidden
                              />
                              <span>
                                <strong className="font-semibold text-neutral-800 dark:text-neutral-200">
                                  Bring:
                                </strong>{' '}
                                {ev.requirements}
                              </span>
                            </div>
                          )}
                        </dl>

                        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4 text-xs dark:border-neutral-800">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-neutral-600 dark:text-neutral-400">
                            <span className="font-mono font-semibold text-black tabular-nums dark:text-white">
                              {ev.rsvpCount}
                              {hasCapacity ? ` / ${ev.capacity}` : ''} going
                            </span>
                            {ev.linkedChannelSlug && ev.linkedChannelName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <Link
                                  to={user ? '/channels/$channelId' : '/departments/$slug'}
                                  params={
                                    user
                                      ? {channelId: ev.linkedChannelSlug}
                                      : {slug: ev.linkedChannelSlug}
                                  }
                                  className="font-semibold hover:underline"
                                  style={{color: accent}}
                                >
                                  Desk: {ev.linkedChannelName}
                                </Link>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => downloadEventIcs(ev, centerName)}
                              title="Download calendar invite (.ics)"
                              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white [@media(pointer:coarse)]:min-h-[40px] dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black ${FOCUS_RING}`}
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden />
                              <span>.ics</span>
                            </button>

                            <Button
                              size="sm"
                              variant={ev.isRsvped ? 'outline' : 'primary'}
                              disabled={rsvpDisabled}
                              style={
                                !ev.isRsvped && !rsvpDisabled
                                  ? {backgroundColor: accent, borderColor: accent}
                                  : undefined
                              }
                              onClick={() => void handleToggleEventRsvp(ev)}
                            >
                              {ev.isRsvped ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  <span>Going</span>
                                </>
                              ) : isFull ? (
                                <span>Full</span>
                              ) : (
                                <>
                                  <CalendarCheck2 className="h-3.5 w-3.5" />
                                  <span>{user ? 'RSVP Going' : 'Sign in to RSVP'}</span>
                                </>
                              )}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </motion.div>
            )}
          </motion.section>
        )}

        {/* How it works (TLC) */}
        <motion.section
          {...sectionReveal}
          className="border-b border-neutral-200 py-11 dark:border-neutral-800"
        >
          <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
            Before You Visit
          </div>
          <h2
            className="mt-1 font-display text-xl font-bold tracking-tight text-black dark:text-white sm:text-2xl"
            style={{textWrap: 'balance'}}
          >
            How service works at {centerName}
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Three quick steps designed to save you repeat queues and wasted trips.
          </p>

          <div className="mt-6 grid gap-6 lg:grid-cols-12 lg:items-center">
            <div role="tablist" aria-label="Service steps" className="flex flex-col gap-2 lg:col-span-5">
              {ARRIVAL_STEPS.map((item) => {
                const active = item.id === activeGuideStep;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`guide-tab-${item.id}`}
                    aria-selected={active}
                    aria-controls="guide-panel"
                    onClick={() => setActiveGuideStep(item.id)}
                    className={`relative flex items-center gap-3.5 overflow-hidden rounded-xl border px-4 py-3.5 text-left transition ${FOCUS_RING} ${
                      active
                        ? 'border-neutral-900 text-white dark:border-red-600/80 dark:text-white'
                        : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-200 dark:hover:border-neutral-600'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="centre-guide-active"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 bg-neutral-950 dark:bg-neutral-800"
                      />
                    )}
                    <span
                      className={`relative z-10 font-mono text-xs font-semibold tabular-nums ${
                        active ? 'text-red-400' : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {item.step}
                    </span>
                    <span className="relative z-10 text-sm font-semibold">{item.title}</span>
                    <ArrowRight
                      aria-hidden
                      className={`relative z-10 ml-auto h-4 w-4 shrink-0 transition-transform ${
                        active ? 'translate-x-0 text-white' : '-translate-x-1 text-neutral-400'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div
              id="guide-panel"
              role="tabpanel"
              aria-labelledby={`guide-tab-${currentGuide.id}`}
              className="lg:col-span-7"
            >
              <div className="min-h-[192px] overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50/75 dark:border-neutral-800 dark:bg-neutral-900/75">
                <div className="h-1 w-full bg-neutral-200 dark:bg-neutral-800">
                  <motion.div
                    initial={false}
                    animate={{scaleX: (currentGuideIndex + 1) / ARRIVAL_STEPS.length}}
                    transition={SPRING_SNAPPY}
                    className="h-full origin-left bg-red-600 dark:bg-red-500"
                  />
                </div>
                <div className="p-6 sm:p-7">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={currentGuide.id}
                      initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                      animate={{opacity: 1, y: 0}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                      transition={FAST_TRANSITION}
                      className="space-y-3"
                    >
                      <div className="text-xs font-semibold text-red-600 dark:text-red-400">
                        Step {Number(currentGuide.step)} of {ARRIVAL_STEPS.length}
                      </div>
                      <h3
                        className="font-display text-xl font-bold text-black dark:text-white"
                        style={{textWrap: 'balance'}}
                      >
                        {currentGuide.summary}
                      </h3>
                      <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                        {currentGuide.detail}
                      </p>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Optional Desk Support & Community Rooms (SECONDARY) */}
        <motion.section id="desk-support" {...sectionReveal} className="scroll-mt-24 py-12">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <div className="text-xs font-semibold tracking-wide text-neutral-500 dark:text-neutral-400">
                Optional Follow-Up Support
              </div>
              <h2
                className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white"
                style={{textWrap: 'balance'}}
              >
                Need help beyond the checklist?
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                You do not need an account to browse services or requirements. Sign in only if you
                want to ask a counter officer a private follow-up question, receive centre alerts,
                or join community updates in{' '}
                <span className="font-semibold text-black dark:text-white">#general</span>.
              </p>

              {hasPublicGeneral && generalChannel && (
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1 font-medium text-[#15803D] dark:text-emerald-400">
                    <Globe className="h-3.5 w-3.5" aria-hidden />
                    <span>Public reception room open</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {parseRoomRules(generalChannel.rules).length} rules posted
                  </span>
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="group"
                  onClick={() =>
                    user
                      ? void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                      : void navigate({to: '/login'})
                  }
                >
                  <span>
                    {user ? 'Open desk support' : 'Sign in for desk support'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </Button>
                {hasPublicGeneral && generalChannel && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setInspectingRoom(generalChannel)}
                  >
                    <ScrollText className="h-3.5 w-3.5" aria-hidden />
                    <span>Rules &amp; details</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 lg:flex lg:justify-end">
              <motion.div
                whileHover={prefersReducedMotion ? undefined : {y: -2}}
                transition={FAST_TRANSITION}
                className="flex w-full items-center gap-4 rounded-2xl border border-neutral-200 bg-white p-5 transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:shadow-black/30 sm:max-w-md"
              >
                <div className="shrink-0 rounded-xl border border-neutral-200 bg-white p-2">
                  <QrCodeSvg value={centreJoinUrl} size={96} className="block" />
                </div>
                <div className="min-w-0 flex-1 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-black dark:text-white">
                    <QrCode className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" aria-hidden />
                    <span>Optional account QR</span>
                  </div>
                  <p className="leading-relaxed text-neutral-600 dark:text-neutral-400">
                    Scan to register for direct desk messages and centre alerts at {centerName}.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyJoinLink()}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black ${FOCUS_RING}`}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {copiedJoinUrl ? (
                        <motion.span
                          key="copied"
                          initial={prefersReducedMotion ? false : {scale: 0.8, opacity: 0}}
                          animate={{scale: 1, opacity: 1}}
                          exit={prefersReducedMotion ? undefined : {scale: 0.8, opacity: 0}}
                          transition={FAST_TRANSITION}
                          className="inline-flex items-center gap-1.5"
                        >
                          <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" />
                          <span>Copied</span>
                        </motion.span>
                      ) : (
                        <motion.span
                          key="copy"
                          initial={prefersReducedMotion ? false : {scale: 0.8, opacity: 0}}
                          animate={{scale: 1, opacity: 1}}
                          exit={prefersReducedMotion ? undefined : {scale: 0.8, opacity: 0}}
                          transition={FAST_TRANSITION}
                          className="inline-flex items-center gap-1.5"
                        >
                          <Copy className="h-3.5 w-3.5 text-neutral-600 dark:text-neutral-400" />
                          <span>Copy link</span>
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </button>
                </div>
              </motion.div>
            </div>
          </div>

          {publicCustomRooms.length > 0 && (
            <div className="mt-8 border-t border-neutral-200 pt-7 dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-black dark:text-white">
                  Additional update &amp; support rooms
                </h3>
                {hasAdminRight(user, 'canManageChatrooms') && (
                  <Link
                    to="/admin/chatrooms"
                    className="shrink-0 whitespace-nowrap text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    Manage rooms &rarr;
                  </Link>
                )}
              </div>

              <div className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
                {publicCustomRooms.map((room) => (
                  <div
                    key={room.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Hash className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
                        <span className="truncate font-display text-sm font-semibold text-black dark:text-white">
                          #{room.name}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-neutral-600 dark:text-neutral-400">
                        {room.description?.trim() ||
                          `Optional update and support room at ${centerName}.`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectingRoom(room)}
                        className={`text-xs font-medium text-neutral-600 hover:text-black hover:underline dark:text-neutral-400 dark:hover:text-white ${FOCUS_RING}`}
                      >
                        Rules
                      </button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          user
                            ? void navigate({
                                to: '/channels/$channelId',
                                params: {channelId: room.slug},
                              })
                            : void navigate({to: '/login'})
                        }
                      >
                        <span>{user ? 'Open' : 'Sign in'}</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.section>
      </main>

      <RoomRulesDrawer
        channel={inspectingRoom}
        branding={branding}
        canEdit={Boolean(
          inspectingRoom &&
            hasAdminRight(
              user,
              inspectingRoom.isGeneral || inspectingRoom.roomType === 'custom'
                ? 'canManageChatrooms'
                : 'canManageDepartments',
            ),
        )}
        onClose={() => setInspectingRoom(null)}
      />

      <SiteFooter branding={branding} />
    </div>
  );
};