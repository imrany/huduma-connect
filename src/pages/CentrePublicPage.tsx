import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, Navigate, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  Building2,
  Check,
  Clock,
  Copy,
  Hash,
  ImagePlus,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {animate, AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import civicBackdropImg from '../assets/images/huduma_civic_backdrop_1795855583704.jpg';
import {HudumaLogo} from '../components/HudumaLogo.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {Input} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {
  EASE_OUT_EXPO,
  FAST_TRANSITION,
  sectionReveal,
  SPRING_SNAPPY,
} from '../lib/motion.ts';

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

const ARRIVAL_STEPS = [
  {
    id: 'checkin',
    step: '01',
    title: 'Scan or Register Online',
    summary:
      'Scan the Huduma Centre QR display at reception or open Huduma Hub from your phone before you arrive.',
    detail:
      'Verify once with your Kenyan phone number and National ID, and set an optional quick passcode for faster repeat sign-ins.',
  },
  {
    id: 'lobby',
    step: '02',
    title: 'Confirm Requirements in #general',
    summary:
      'Ask reception officers in the shared #general lobby which counter handles your request and which documents to bring.',
    detail:
      'Avoid standing in the wrong physical queue by checking counter numbers, wings, and document checklists in advance.',
  },
  {
    id: 'desk',
    step: '03',
    title: 'Converse 1-to-1 with Your Desk',
    summary:
      'Open a private 1-to-1 chat room with the specific department counter handling your application.',
    detail:
      'Share PDFs, photos of supporting documents, or voice notes privately with that counter officer—completely isolated from other citizens.',
  },
] as const;

export const CentrePublicPage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();
  const toast = useToast();
  const prefersReducedMotion = useReducedMotion();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWing, setSelectedWing] = useState<string>('all');
  const [sortMode, setSortMode] = useState<DeskSortMode>('name');
  const [activeGuideStep, setActiveGuideStep] = useState<(typeof ARRIVAL_STEPS)[number]['id']>(
    'checkin',
  );
  const [copiedJoinUrl, setCopiedJoinUrl] = useState(false);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [failedDeptLogos, setFailedDeptLogos] = useState<Record<number, boolean>>({});

  const [heroDragActive, setHeroDragActive] = useState(false);
  const [heroUploading, setHeroUploading] = useState(false);
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);

  const {data: bootstrap, isLoading} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const centerName = branding?.centerName || 'Huduma Centre';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const deptSignupDisabled = bootstrap?.departmentSignupMode === 'disabled';
  const liveDepts = (bootstrap?.departments || []).filter((d) => !d.isGeneral);

  const wings = useMemo(() => {
    const unique = new Set<string>();
    for (const dept of liveDepts) {
      const wing = dept.floorWing?.trim();
      if (wing) unique.add(wing);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [liveDepts]);

  const filteredDepts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = liveDepts.filter((d) => {
      if (selectedWing !== 'all' && (d.floorWing?.trim() || '') !== selectedWing) {
        return false;
      }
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
  }, [liveDepts, searchQuery, selectedWing, sortMode]);

  const centreJoinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/register?mode=citizen`
      : 'https://huduma.hub/register?mode=citizen';

  const handleCopyJoinLink = async () => {
    try {
      await navigator.clipboard.writeText(centreJoinUrl);
      setCopiedJoinUrl(true);
      toast.success('Citizen check-in link copied to clipboard.');
      window.setTimeout(() => setCopiedJoinUrl(false), 2000);
    } catch {
      toast.error('Unable to copy link from this browser.');
    }
  };

  const canEditHero = user?.role === 'admin' || user?.role === 'manager';

  const handleHeroFile = useCallback(
    async (file: File | undefined) => {
      if (!file || !canEditHero || heroUploading) return;
      if (!file.type.startsWith('image/')) {
        toast.error('Please drop an image file (PNG, JPG, or WEBP).');
        return;
      }
      setHeroUploading(true);
      try {
        await api.uploadCentreHeroImage(file);
        await queryClient.invalidateQueries({queryKey: ['bootstrap-status']});
        toast.success('Centre hero image updated.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to update hero image';
        toast.error(msg);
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
      toast.info('Centre hero image removed.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove hero image';
      toast.error(msg);
    } finally {
      setHeroUploading(false);
    }
  };

  const currentGuide =
    ARRIVAL_STEPS.find((s) => s.id === activeGuideStep) || ARRIVAL_STEPS[0];

  if (isLoading && !bootstrap) {
    return null;
  }

  if (bootstrap && !bootstrap.hasAdmin) {
    return <Navigate to="/info" />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-black">
      {/* Full-bleed Hero Banner — starts at the very top of the page */}
      <section
        className="relative flex min-h-[340px] flex-col justify-end overflow-hidden bg-neutral-900 md:min-h-[420px]"
        onDragOver={(e) => {
          if (!canEditHero) return;
          e.preventDefault();
          setHeroDragActive(true);
        }}
        onDragLeave={(e) => {
          if (!canEditHero) return;
          e.preventDefault();
          setHeroDragActive(false);
        }}
        onDrop={(e) => {
          if (!canEditHero) return;
          e.preventDefault();
          setHeroDragActive(false);
          void handleHeroFile(e.dataTransfer.files?.[0]);
        }}
      >
        {branding?.heroImageUrl ? (
          <img
            src={branding.heroImageUrl}
            alt={`${centerName} hero`}
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : !backdropFailed ? (
          <img
            src={civicBackdropImg}
            alt={`${centerName} public service hall`}
            referrerPolicy="no-referrer"
            onError={() => setBackdropFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-neutral-900 via-neutral-800 to-neutral-900 p-6 text-center text-white">
            <Building2 className="h-12 w-12 text-red-500" />
            <div className="mt-2 font-display text-base font-semibold">{centerName}</div>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/20" />

        <input
          ref={heroFileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleHeroFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {canEditHero && (
          <>
            {/* Hover edit button (top-right) */}
            <div className="absolute top-4 right-4 z-20 group">
              <div className="flex items-center gap-2 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => heroFileInputRef.current?.click()}
                  disabled={heroUploading}
                  title="Change hero image"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold text-black shadow-lg transition hover:bg-white disabled:opacity-60"
                >
                  {heroUploading ? (
                    <>
                      <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/30 border-t-black" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit Image</span>
                    </>
                  )}
                </button>
                {branding?.heroImageUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveHero()}
                    disabled={heroUploading}
                    title="Remove custom hero image"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white shadow-lg transition hover:bg-red-700 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Drag overlay */}
            {heroDragActive && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-red-600/20 backdrop-blur-sm">
                <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-white bg-black/40 px-8 py-6 text-white">
                  <Upload className="h-8 w-8" />
                  <span className="font-display text-lg font-semibold">
                    Drop image to set as hero
                  </span>
                </div>
              </div>
            )}
          </>
        )}

        {/* Hero content overlay */}
        <div className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-8 pt-24 text-white">
          <div className="text-xs font-semibold tracking-wide text-emerald-400">
            Huduma Centre Public Directory · Hosted on Huduma Hub
          </div>
          <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center">
            <motion.div
              whileHover={prefersReducedMotion ? undefined : {scale: 1.03}}
              transition={FAST_TRANSITION}
              className="shrink-0"
            >
              <HudumaLogo
                logoUrl={branding?.logoUrl}
                alt={centerName}
                size="xl"
                framed
              />
            </motion.div>
            <div>
              <h1
                className="font-display text-3xl font-bold tracking-tight text-white sm:text-5xl"
                style={{textWrap: 'balance'}}
              >
                {centerName}
              </h1>
              {branding?.centerLocation && (
                <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-neutral-200">
                  <MapPin className="h-4 w-4 shrink-0 text-red-400" />
                  <span>{branding.centerLocation}</span>
                </p>
              )}
            </div>
          </div>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-neutral-200">
            {branding?.centerDescription ||
              `${centerName} connects citizens directly with counter officers across government agencies—combining a shared reception lobby with private 1-to-1 service desk rooms.`}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            {user ? (
              <Button
                size="lg"
                onClick={() =>
                  void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                }
              >
                <span>Enter #general Reception</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : isFirstRunSetup ? (
              <Link to="/login">
                <Button size="lg">
                  <span>Launch Centre Setup</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <Link to="/register" search={{mode: 'citizen'}}>
                <Button size="lg">
                  <span>Register &amp; Connect to Desks</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            )}

            {!user && !isFirstRunSetup && (
              <Link to="/login">
                <Button variant="outline" size="lg" className="bg-white/90">
                  <span>Sign In</span>
                </Button>
              </Link>
            )}

            {(user?.role === 'admin' || user?.role === 'manager') && (
              <Link to="/poster" search={{type: 'centre'}}>
                <Button variant="outline" size="lg" className="border-white/40 bg-white/10 text-white hover:bg-white/20">
                  <Printer className="h-4 w-4" />
                  <span>Centre QR Poster</span>
                </Button>
              </Link>
            )}
          </div>

          {canEditHero && !branding?.heroImageUrl && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-xs text-neutral-200">
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Drag &amp; drop an image here, or hover and click Edit Image to set a custom hero banner.</span>
            </div>
          )}

          {(branding?.serviceHours || branding?.supportEmail || branding?.supportPhone) && (
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/20 pt-5 text-xs text-neutral-200">
              {branding?.serviceHours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-neutral-300" />
                  <span>{branding.serviceHours}</span>
                </span>
              )}
              {branding?.supportEmail && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-neutral-300" />
                  <span>{branding.supportEmail}</span>
                </span>
              )}
              {branding?.supportPhone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-neutral-300" />
                  <span className="font-mono tabular-nums">{branding.supportPhone}</span>
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      <SiteHeader branding={branding} activeTab="centre" isFirstRunSetup={isFirstRunSetup} />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pt-8 pb-10 lg:pt-10 lg:pb-14">
        {/* Live Centre Activity Metrics Card */}
        <motion.section
          initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.22, ease: EASE_OUT_EXPO}}
          className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-neutral-700">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Live Centre Activity</span>
            </span>
            {branding?.centerLocation && (
              <span className="truncate text-neutral-500">{branding.centerLocation}</span>
            )}
          </div>

          {isLoading ? (
            <div className="mt-4 grid grid-cols-3 gap-4 border-t border-neutral-200 pt-4">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="space-y-2">
                  <div className="h-7 w-14 animate-pulse rounded bg-neutral-200" />
                  <div className="h-3 w-16 animate-pulse rounded bg-neutral-100" />
                </div>
              ))}
            </div>
          ) : bootstrap?.hasAdmin ? (
            <div className="mt-4 grid grid-cols-3 gap-4 border-t border-neutral-200 pt-4">
              <div>
                <div className="text-2xl font-bold text-black sm:text-3xl">
                  <AnimatedMetric value={bootstrap.stats.departmentCount} />
                </div>
                <div className="mt-0.5 text-xs text-neutral-600">Active Desks</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-black sm:text-3xl">
                  <AnimatedMetric value={bootstrap.stats.citizenCount} />
                </div>
                <div className="mt-0.5 text-xs text-neutral-600">Citizens</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-black sm:text-3xl">
                  <AnimatedMetric value={bootstrap.stats.messageCount} />
                </div>
                <div className="mt-0.5 text-xs text-neutral-600">Messages</div>
              </div>
            </div>
          ) : (
            <p className="mt-3 border-t border-neutral-200 pt-3 text-xs leading-relaxed text-neutral-600">
              Initial centre setup has not been completed yet.
            </p>
          )}
        </motion.section>

        {/* Interactive Citizen Service Flow Guide */}
        <motion.section {...sectionReveal} className="border-b border-neutral-200 py-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-black sm:text-2xl">
                How service works at {centerName}
              </h2>
              <p className="mt-1 text-sm text-neutral-600">
                Select a step to preview how citizens move from check-in to direct desk assistance.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="flex flex-col gap-2 lg:col-span-5">
              {ARRIVAL_STEPS.map((item) => {
                const active = item.id === activeGuideStep;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveGuideStep(item.id)}
                    className={`relative flex items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left transition ${
                      active
                        ? 'border-neutral-900 bg-neutral-950 text-white'
                        : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        active ? 'text-red-400' : 'text-red-600'
                      }`}
                    >
                      {item.step}
                    </span>
                    <span className="text-sm font-semibold">{item.title}</span>
                    <ArrowRight
                      className={`ml-auto h-4 w-4 shrink-0 transition-transform ${
                        active ? 'translate-x-0 text-white' : '-translate-x-1 text-neutral-400'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7">
              <div className="min-h-[176px] rounded-2xl border border-neutral-200 bg-neutral-50/70 p-6 sm:p-7">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentGuide.id}
                    initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                    animate={{opacity: 1, y: 0}}
                    exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                    transition={FAST_TRANSITION}
                    className="space-y-3"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-600">
                      <span className="font-mono tabular-nums">Step {currentGuide.step}</span>
                      <span className="text-neutral-300" aria-hidden="true">
                        /
                      </span>
                      <span className="text-neutral-700">{centerName}</span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-black">
                      {currentGuide.summary}
                    </h3>
                    <p className="text-sm leading-relaxed text-neutral-700">
                      {currentGuide.detail}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Public Reception Lobby + Interactive Walk-In QR Check-In */}
        <motion.section
          {...sectionReveal}
          className="grid gap-8 border-b border-neutral-200 py-10 lg:grid-cols-12 lg:items-center"
        >
          <div className="lg:col-span-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-red-600">
              <Hash className="h-4 w-4" />
              <span>01. Public Reception Room</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-black">
              #general Reception Lobby for {centerName}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-700">
              Every citizen, agency desk officer, and centre administrator meets in{' '}
              <span className="font-semibold text-black">#general</span> for immediate counter
              directions, queue updates, required document checklists, and official centre-wide
              announcements.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  user
                    ? void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                    : void navigate({to: '/login'})
                }
              >
                <span>{user ? 'Open #general Lobby' : 'Sign In to Join #general'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5 lg:flex lg:justify-end">
            <div className="flex w-full items-center gap-4 rounded-2xl border border-neutral-200 bg-white p-5 sm:max-w-md">
              <div className="shrink-0 rounded-xl border border-neutral-200 bg-white p-2">
                <QrCodeSvg value={centreJoinUrl} size={96} className="block" />
              </div>
              <div className="min-w-0 flex-1 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-black">
                  <QrCode className="h-3.5 w-3.5 text-red-600" />
                  <span>Walk-In Citizen Check-In</span>
                </div>
                <p className="leading-relaxed text-neutral-600">
                  Scan with a phone camera to open registration for {centerName}.
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyJoinLink()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black whitespace-nowrap shrink-0"
                >
                  {copiedJoinUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#15803D]" />
                      <span>Copied Link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-neutral-600" />
                      <span>Copy Check-In Link</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Registered Service Desks Directory with Search, Wing Filter Tabs & Sort */}
        <motion.section {...sectionReveal} className="py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-black">
                02. Service Desks &amp; Counters at {centerName}
              </h2>
              <p className="mt-1 text-sm text-neutral-600">
                Select any government service desk below to inspect requirements, operating hours,
                and open a private 1-to-1 chat.
              </p>
            </div>

            {!isFirstRunSetup && !user && !deptSignupDisabled && (
              <Link
                to="/register"
                search={{mode: 'department'}}
                className="text-sm font-semibold text-red-600 hover:underline whitespace-nowrap shrink-0"
              >
                Register a Department Desk &rarr;
              </Link>
            )}
          </div>

          {liveDepts.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                {wings.length > 0 && (
                  <div
                    role="tablist"
                    aria-label="Filter desks by floor or wing"
                    className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-neutral-100 p-1"
                  >
                    {['all', ...wings].map((wing) => {
                      const active = selectedWing === wing;
                      return (
                        <button
                          key={wing}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedWing(wing)}
                          className={`relative rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                            active ? 'text-black' : 'text-neutral-600 hover:text-black'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="centre-wing-filter"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-md bg-white shadow-2xs"
                            />
                          )}
                          <span className="relative z-10">
                            {wing === 'all' ? `All Desks (${liveDepts.length})` : wing}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div
                  role="group"
                  aria-label="Sort service desks"
                  className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 p-1"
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
                        onClick={() => setSortMode(opt.id)}
                        className={`relative rounded-md px-2.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                          active ? 'text-black' : 'text-neutral-600 hover:text-black'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="centre-sort-toggle"
                            transition={SPRING_SNAPPY}
                            className="absolute inset-0 rounded-md bg-white shadow-2xs"
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search desks, codes, or services..."
                  className="pr-8 pl-9 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear desk search"
                    onClick={() => setSearchQuery('')}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-neutral-400 transition hover:text-black"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-32 animate-pulse rounded-xl border border-neutral-200 bg-neutral-50 p-5"
                />
              ))}
            </div>
          ) : liveDepts.length === 0 ? (
            <Card className="mt-6 rounded-xl p-6 text-sm text-neutral-600">
              {isFirstRunSetup
                ? 'Complete the first-time administrator setup to initialize the centre and begin registering government department desks.'
                : deptSignupDisabled
                  ? `No specialized agency counters are listed at ${centerName} yet. Visit #general for general assistance.`
                  : `No specialized agency counters have been registered at ${centerName} yet. Agency officers can register their counter or citizens can visit #general for assistance.`}
            </Card>
          ) : filteredDepts.length === 0 ? (
            <Card className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl p-6 text-sm text-neutral-600">
              <span>
                No service desks match your current filter
                {searchQuery ? ` “${searchQuery}”` : ''}.
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedWing('all');
                }}
              >
                Reset Filters
              </Button>
            </Card>
          ) : (
            <motion.div layout className="mt-6 grid gap-4 md:grid-cols-2">
              <AnimatePresence mode="popLayout">
                {filteredDepts.map((dept) => {
                  const logoFailed = Boolean(failedDeptLogos[dept.id]);
                  return (
                    <motion.div
                      key={dept.id}
                      layout
                      initial={prefersReducedMotion ? false : {opacity: 0, scale: 0.98}}
                      animate={{opacity: 1, scale: 1}}
                      exit={prefersReducedMotion ? undefined : {opacity: 0, scale: 0.98}}
                      whileHover={prefersReducedMotion ? undefined : {y: -2}}
                      transition={FAST_TRANSITION}
                    >
                      <Link
                        to="/departments/$slug"
                        params={{slug: dept.slug}}
                        className="group relative flex h-full items-start gap-4 overflow-hidden rounded-xl border border-neutral-200 bg-white p-5 transition-colors hover:border-black"
                      >
                        <div
                          aria-hidden="true"
                          className="absolute top-0 right-0 left-0 h-0.5 opacity-80 transition-opacity group-hover:opacity-100"
                          style={{backgroundColor: dept.accentColor || '#DC2626'}}
                        />

                        {dept.logoUrl && !logoFailed ? (
                          <img
                            src={dept.logoUrl}
                            alt={dept.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedDeptLogos((prev) => ({...prev, [dept.id]: true}))
                            }
                            className="h-12 w-12 shrink-0 rounded-lg border border-neutral-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black">
                            <Building2 className="h-5 w-5" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="truncate font-display text-base font-semibold text-black group-hover:underline">
                              {dept.name}
                            </h3>
                            <span className="font-mono text-xs font-semibold text-red-600 shrink-0 tabular-nums">
                              {dept.shortCode}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-neutral-700">
                            {dept.description}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-neutral-600">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              {dept.counterNumber && (
                                <span className="inline-flex items-center gap-1 font-medium text-black">
                                  <MessageSquare className="h-3.5 w-3.5 text-red-600" />
                                  {dept.counterNumber}
                                </span>
                              )}
                              {(dept.floorWing || dept.officeLocation) && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3.5 w-3.5 text-neutral-500" />
                                  {[dept.floorWing, dept.officeLocation].filter(Boolean).join(' · ')}
                                </span>
                              )}
                              {dept.serviceHours && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5 text-neutral-500" />
                                  {dept.serviceHours}
                                </span>
                              )}
                            </div>
                            <span className="inline-flex items-center gap-1 font-semibold text-red-600 whitespace-nowrap">
                              <span>Open Desk</span>
                              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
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
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
