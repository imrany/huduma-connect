import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  EyeOff,
  Globe,
  Hash,
  HelpCircle,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Newspaper,
  Pencil,
  Phone,
  QrCode,
  RefreshCw,
  ScanFace,
  ScrollText,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import React, {useState} from 'react';
import {DepartmentChecklist} from '../components/DepartmentChecklist.tsx';
import {DepartmentCharterServices} from '../components/DepartmentCharterServices.tsx';
import {parseServicesList} from '../components/DepartmentServicesEditor.tsx';
import {resolveDepartmentServiceRequirements} from '../data/hudumaServiceCharter.ts';
import {canEditRoomRules, parseRoomRules} from '../components/RoomRulesView.tsx';
import {SaveItemButton} from '../components/SavedItemsStrip.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {hasAdminRight} from '../lib/permissions.ts';
import {getDeskOpenStatus} from '../lib/serviceHours.ts';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {Card} from '../components/ui/card.tsx';
import {Skeleton} from '../components/ui/skeleton.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {api} from '../lib/api.ts';
import {fireCelebrationConfetti} from '../lib/confetti.ts';
import {
  bannerReveal,
  FAST_TRANSITION,
  staggerContainer,
  staggerItem,
} from '../lib/motion.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {resolveSeoUrl, useDocumentSeo} from '../lib/seo.ts';

function parseAccentRgb(hex?: string | null): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  if (clean.length === 6 && /^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (clean.length === 3 && /^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return [5, 150, 105];
}

function safeExternalHref(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function formatHostLabel(raw?: string | null): string | null {
  const safe = safeExternalHref(raw);
  if (!safe) return null;
  try {
    return new URL(safe).hostname.replace(/^www\./i, '');
  } catch {
    return null;
  }
}

export const DepartmentPublicPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {slug} = useParams({from: '/departments/$slug'});
  const {user, isOnline} = useHuduma();
  const toast = useToast();

  const [joining, setJoining] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [refreshingGuide, setRefreshingGuide] = useState(false);

  const {data, isLoading, error} = useQuery({
    queryKey: ['public-department', slug, user?.id],
    queryFn: () => api.getPublicDepartment(slug),
    retry: 1,
  });
  const liveGuideQuery = useQuery({
    queryKey: ['public-department-live-guide', slug],
    queryFn: () => api.getPublicDepartmentLiveGuide(slug),
    enabled: Boolean(data?.department && isOnline),
    staleTime: 10 * 60 * 1000,
    retry: 0,
  });

  const handleRefreshLiveGuide = async () => {
    if (!isOnline || refreshingGuide) return;
    setRefreshingGuide(true);
    try {
      const fresh = await api.getPublicDepartmentLiveGuide(slug, {refresh: true});
      queryClient.setQueryData(['public-department-live-guide', slug], fresh);
    } catch {
      toast.error('Could not refresh live department info right now.');
    } finally {
      setRefreshingGuide(false);
    }
  };
  const backNav = useGoBack('/centre', data?.branding?.centerName || 'Huduma Centre', {
    isAuthenticated: Boolean(user),
    centreName: data?.branding?.centerName,
  });

  const dept = data?.department;
  const branding = data?.branding;
  const otherDepartments = data?.otherDepartments || [];
  const isJoined = Boolean(data?.isJoined);
  const deptAccent = dept?.accentColor || '#DC2626';
  const [accentR, accentG, accentB] = parseAccentRgb(deptAccent);
  const headerGradient = `radial-gradient(ellipse 68% 120% at 100% 0%, rgba(${accentR}, ${accentG}, ${accentB}, 0.28) 0%, rgba(${accentR}, ${accentG}, ${accentB}, 0.12) 38%, rgba(${accentR}, ${accentG}, ${accentB}, 0.03) 68%, transparent 100%), linear-gradient(250deg, rgba(${accentR}, ${accentG}, ${accentB}, 0.18) 0%, rgba(${accentR}, ${accentG}, ${accentB}, 0.05) 45%, transparent 82%)`;
  const headerBorderColor = `rgba(${accentR}, ${accentG}, ${accentB}, 0.24)`;
  const headerDividerColor = `rgba(${accentR}, ${accentG}, ${accentB}, 0.18)`;
  const logoBorderColor = `rgba(${accentR}, ${accentG}, ${accentB}, 0.22)`;
  const heroSecondaryBtnClass =
    'w-full bg-white/85 backdrop-blur-xs hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:bg-neutral-900/80 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black';

  const deptCentreName = branding?.centerName || 'Huduma Centre';
  const deptTitle = dept
    ? `${dept.name}${dept.shortCode ? ` (${dept.shortCode})` : ''} — ${deptCentreName} | Huduma Hub`
    : `Department Desk — ${deptCentreName} | Huduma Hub`;
  const deptDesc = dept
    ? dept.description?.trim() ||
      dept.servicesOffered?.trim() ||
      `Private 1-to-1 citizen inquiries, counter details, and room rules for ${dept.name} at ${deptCentreName}.`
    : `Explore Huduma Centre department desk details and citizen service support.`;
  const deptImage = dept?.logoUrl || branding?.heroImageUrl || branding?.logoUrl || '/og-image.png';

  useDocumentSeo(
    {
      title: deptTitle,
      description: deptDesc,
      path: `/departments/${slug}`,
      ogType: 'profile',
      image: deptImage,
      imageAlt: dept ? `${dept.name} — ${deptCentreName}` : deptTitle,
      noindex: Boolean(dept && (!dept.isPublic || dept.isBlocked)),
      siteName: 'Huduma Hub',
      jsonLd: dept
        ? {
            '@context': 'https://schema.org',
            '@type': 'GovernmentService',
            name: dept.name,
            alternateName: dept.shortCode || undefined,
            description: deptDesc,
            url: resolveSeoUrl(`/departments/${dept.slug}`, `/departments/${dept.slug}`),
            serviceOperator: {
              '@type': 'GovernmentOrganization',
              name: deptCentreName,
            },
            areaServed: 'KE',
            ...(dept.serviceHours ? {hoursAvailable: dept.serviceHours} : {}),
          }
        : null,
    },
    `/departments/${slug}`,
  );

  const handleJoinUs = async () => {
    if (!dept) return;
    setActionErr(null);
    setActionMsg(null);

    if (!user) {
      void navigate({
        to: '/register',
        search: {mode: 'citizen', join: dept.slug},
      });
      return;
    }

    if (dept.isBlocked) {
      const msg = 'This department desk is currently blocked by centre administration.';
      setActionErr(msg);
      toast.warning(msg);
      return;
    }

    if (user.role !== 'citizen') {
      if (
        user.role === 'admin' ||
        user.role === 'manager' ||
        user.departmentId === dept.id
      ) {
        void navigate({to: '/channels/$channelId', params: {channelId: dept.slug}});
      } else {
        const msg = 'Only citizen accounts join department service rooms for personal inquiries.';
        setActionErr(msg);
      }
      return;
    }

    setJoining(true);
    try {
      await api.joinDepartment(dept.slug);
      fireCelebrationConfetti();
      await queryClient.invalidateQueries({queryKey: ['public-department', slug]});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      const msg = `${dept.name} has been added to your personal chats.`;
      setActionMsg(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to join department';
      setActionErr(msg);
      toast.error(msg);
    } finally {
      setJoining(false);
    }
  };

  const handleLeave = async () => {
    if (!dept || !user) return;
    setActionErr(null);
    setActionMsg(null);
    setJoining(true);
    try {
      await api.leaveDepartment(dept.slug);
      await queryClient.invalidateQueries({queryKey: ['public-department', slug]});
      await queryClient.invalidateQueries({queryKey: ['channels']});
      await queryClient.invalidateQueries({queryKey: ['messages']});
      setConfirmLeaveOpen(false);
      const msg = `${dept.name} and your personal chat messages were removed from your list.`;
      setActionMsg(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update membership';
      setActionErr(msg);
      toast.error(msg);
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      <SiteHeader branding={branding} activeTab="none" joinSlug={slug} floating hideExplore />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pt-20 pb-10 lg:pt-24 lg:pb-14">
        <div className="mb-6">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={backNav.goBack}
            aria-label={backNav.label}
            title={backNav.label}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <span>{backNav.label}</span>
          </Button>
        </div>

        {isLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading department profile"
            className="space-y-10"
          >
            <span className="sr-only">Loading department profile</span>
            <div className="grid gap-8 rounded-2xl border border-neutral-200 bg-white p-6 sm:p-8 lg:grid-cols-12 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="space-y-5 lg:col-span-8">
                <div className="flex items-start gap-5">
                  <Skeleton className="h-20 w-20 shrink-0 rounded-2xl" />
                  <div className="min-w-0 flex-1 space-y-2.5 pt-1">
                    <Skeleton className="h-7 w-64 max-w-[80%]" />
                    <Skeleton className="h-4 w-44 max-w-[60%]" />
                    <Skeleton className="h-3.5 w-full max-w-lg" />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Skeleton className="h-6 w-28 rounded-md" />
                  <Skeleton className="h-6 w-32 rounded-md" />
                  <Skeleton className="h-6 w-24 rounded-md" />
                </div>
              </div>
              <div className="flex flex-col gap-2.5 lg:col-span-4">
                <Skeleton className="h-9 w-full rounded-lg" />
                <Skeleton className="h-9 w-full rounded-lg" />
                <Skeleton className="h-9 w-full rounded-lg" />
              </div>
            </div>
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-8">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-36 w-full rounded-xl" />
              </div>
              <div className="space-y-4 lg:col-span-4">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-44 w-full rounded-xl" />
              </div>
            </div>
          </div>
        ) : error || !dept ? (
          <Card className="rounded-xl p-8">
            <h1 className="font-display text-2xl font-bold text-black dark:text-white">
              Department Desk Not Found
            </h1>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
              The requested service department could not be located at this Huduma Centre.
            </p>
            <Link to="/centre" className="mt-5 inline-block">
              <Button>Return to Centre Directory</Button>
            </Link>
          </Card>
        ) : (
          <motion.div
            initial={{opacity: 0, y: 8}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.18}}
            className="space-y-12"
          >
            {/* Accent Gradient Hero Profile Card */}
            <section
              className="relative grid gap-8 overflow-hidden rounded-2xl border bg-white p-6 shadow-xs dark:bg-neutral-900 sm:p-8 lg:grid-cols-12 lg:items-start"
              style={{
                backgroundImage: headerGradient,
                borderColor: headerBorderColor,
              }}
            >
              <div className="relative z-10 lg:col-span-8">
                <div className="flex items-start gap-5">
                  {dept.logoUrl ? (
                    <span
                      className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border bg-white shadow-2xs dark:bg-neutral-950"
                      style={{borderColor: logoBorderColor}}
                    >
                      <MediaImage
                        src={dept.logoUrl}
                        alt={dept.name}
                        referrerPolicy="no-referrer"
                        wrapperClassName="h-full w-full"
                        placeholderContent={<span className="text-sm font-bold">{dept.shortCode}</span>}
                        fallback={
                          <div
                            className="flex h-full w-full items-center justify-center text-lg font-bold text-white"
                            style={{backgroundColor: deptAccent}}
                          >
                            {dept.shortCode || <Building2 className="h-8 w-8" />}
                          </div>
                        }
                        className="h-full w-full bg-white object-contain p-1.5 dark:bg-neutral-950"
                      />
                    </span>
                  ) : (
                    <div
                      className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-2xs"
                      style={{backgroundColor: deptAccent}}
                    >
                      {dept.shortCode || <Building2 className="h-8 w-8" />}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <span className="font-mono" style={{color: deptAccent}}>
                        {dept.shortCode}
                      </span>
                      {dept.counterNumber && (
                        <>
                          <span className="text-neutral-300 dark:text-neutral-700" aria-hidden="true">
                            ·
                          </span>
                          <span style={{color: deptAccent}}>
                            Counter {dept.counterNumber.replace(/^counter\s+/i, '')}
                          </span>
                        </>
                      )}
                    </div>

                    <h1
                      className="mt-2 font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-4xl"
                      style={{textWrap: 'balance'}}
                    >
                      {dept.name}
                    </h1>
                    <p className="mt-3 max-w-2xl text-base leading-relaxed text-neutral-700 dark:text-neutral-300">
                      {dept.description}
                    </p>
                  </div>
                </div>

                <AnimatePresence>
                  {actionMsg && (
                    <motion.div
                      key="dept-action-msg"
                      {...bannerReveal}
                      className="mt-5 flex items-center gap-2 rounded-lg border border-neutral-300/80 bg-white/85 px-4 py-3 text-xs font-medium text-black backdrop-blur-xs dark:border-neutral-700/80 dark:bg-neutral-900/85 dark:text-neutral-100"
                    >
                      <Check className="h-4 w-4 shrink-0" style={{color: deptAccent}} />
                      <span>{actionMsg}</span>
                    </motion.div>
                  )}
                  {actionErr && (
                    <motion.div
                      key="dept-action-err"
                      {...bannerReveal}
                      className="mt-5 rounded-lg border border-red-200 bg-red-50/95 px-4 py-3 text-xs font-medium text-red-700 backdrop-blur-xs dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300"
                    >
                      {actionErr}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Action Column */}
              <div
                className="relative z-10 border-t pt-6 lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8"
                style={{borderColor: headerDividerColor}}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-black dark:text-white">
                      <Users className="h-4 w-4" style={{color: deptAccent}} />
                      <span>Citizens Connected</span>
                    </span>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-base font-bold text-black tabular-nums dark:text-white">
                        {data.joinedCount}
                      </span>
                      <SaveItemButton
                        kind="department"
                        id={dept.slug}
                        title={dept.name}
                        subtitle={
                          dept.counterNumber
                            ? `Counter ${dept.counterNumber}`
                            : dept.shortCode || 'Service desk'
                        }
                        href={`/departments/${dept.slug}`}
                        accentColor={deptAccent}
                      />
                    </div>
                  </div>

                  {(() => {
                    const status = getDeskOpenStatus(dept.serviceHours);
                    if (status.isOpen === null) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-x-1.5 border-t pt-3 text-xs" style={{borderColor: headerDividerColor}}>
                        <Clock
                          className={`h-3.5 w-3.5 shrink-0 ${
                            status.isOpen
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                          aria-hidden
                        />
                        <span
                          className={`font-semibold ${
                            status.isOpen
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          {status.label}
                        </span>
                        {status.detail && (
                          <>
                            <span className="text-neutral-400" aria-hidden="true">·</span>
                            <span className="text-neutral-600 tabular-nums dark:text-neutral-400">
                              {status.detail}
                            </span>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {dept.isBlocked && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                      This department room is currently blocked by the centre administrator and is
                      not accepting new citizen inquiries.
                    </div>
                  )}

                  {!user ? (
                    dept.isBlocked ? null : (
                      <div className="space-y-3">
                        <Button
                          size="lg"
                          className="w-full text-white hover:opacity-90"
                          style={{backgroundColor: deptAccent, borderColor: deptAccent}}
                          onClick={() => void handleJoinUs()}
                        >
                          <span>Join Us — Start Personal Chat</span>
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                        <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                          Create a citizen account or{' '}
                          <Link
                            to="/login"
                            search={{mode: 'login', join: dept.slug}}
                            className="font-semibold hover:underline"
                            style={{color: deptAccent}}
                          >
                            sign in
                          </Link>{' '}
                          to add {dept.name} to your personal service chats.
                        </p>
                      </div>
                    )
                  ) : user.role === 'citizen' ? (
                    isJoined ? (
                      <div className="space-y-2.5">
                        <Button
                          size="lg"
                          className="w-full text-white hover:opacity-90"
                          style={{backgroundColor: deptAccent, borderColor: deptAccent}}
                          onClick={() =>
                            void navigate({
                              to: '/channels/$channelId',
                              params: {channelId: dept.slug},
                            })
                          }
                        >
                          <MessageSquare className="h-4 w-4" />
                          <span>Open Personal Chat</span>
                        </Button>
                        <Button
                          variant="outline"
                          className={heroSecondaryBtnClass}
                          disabled={joining || !isOnline}
                          onClick={() => setConfirmLeaveOpen(true)}
                        >
                          Remove from My Chats
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="lg"
                        className="w-full text-white hover:opacity-90"
                        style={
                          dept.isBlocked
                            ? undefined
                            : {backgroundColor: deptAccent, borderColor: deptAccent}
                        }
                        disabled={joining || !isOnline || Boolean(dept.isBlocked)}
                        onClick={() => void handleJoinUs()}
                      >
                        <span>
                          {dept.isBlocked
                            ? 'Department Currently Blocked'
                            : joining
                              ? 'Adding to Your Chats...'
                              : 'Join Us'}
                        </span>
                        {!dept.isBlocked && <ArrowRight className="h-4 w-4" />}
                      </Button>
                    )
                  ) : (
                    <div className="space-y-2.5">
                      <Button
                        size="lg"
                        className="w-full text-white hover:opacity-90"
                        style={{backgroundColor: deptAccent, borderColor: deptAccent}}
                        onClick={() =>
                          void navigate({
                            to: '/channels/$channelId',
                            params: {
                              channelId:
                                user.role === 'admin' ||
                                user.role === 'manager' ||
                                user.departmentId === dept.id
                                  ? dept.slug
                                  : 'general',
                            },
                          })
                        }
                      >
                        <span>
                          {user.role === 'manager' && !hasAdminRight(user, 'canParticipateInChat')
                            ? 'Inspect Desk Chats'
                            : 'Go to Desk Workspace'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                      {(user.role === 'admin' ||
                        user.role === 'manager' ||
                        user.departmentId === dept.id) && (
                        <Link
                          to="/poster"
                          search={{type: 'department', dept: dept.slug}}
                          className="block"
                        >
                          <Button variant="outline" className={heroSecondaryBtnClass}>
                            <QrCode className="h-3.5 w-3.5" style={{color: deptAccent}} />
                            <span>Request Counter QR Poster</span>
                          </Button>
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* 01-03 Department Details */}
            <motion.section
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="grid gap-6 border-b border-neutral-200 pb-12 dark:border-neutral-800 md:grid-cols-3"
            >
              <motion.div
                variants={staggerItem}
                whileHover={{y: -2}}
                transition={FAST_TRANSITION}
                className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold" style={{color: deptAccent}}>
                    01
                  </span>
                  <MapPin className="h-4 w-4" style={{color: deptAccent}} />
                </div>
                <h2 className="mt-3 font-display text-lg font-bold text-black dark:text-white">
                  Counter &amp; Location
                </h2>
                <dl className="mt-4 space-y-2.5 text-sm">
                  <div>
                    <dt className="text-xs text-neutral-500 dark:text-neutral-400">Counter Number</dt>
                    <dd className="font-medium text-black dark:text-white">
                      {dept.counterNumber || 'Assigned at main reception'}
                    </dd>
                  </div>
                  {dept.floorWing && (
                    <div>
                      <dt className="text-xs text-neutral-500 dark:text-neutral-400">Floor / Wing</dt>
                      <dd className="font-medium text-black dark:text-white">{dept.floorWing}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-neutral-500 dark:text-neutral-400">
                      Huduma Centre Branch
                    </dt>
                    <dd className="font-medium text-black dark:text-white">
                      {dept.officeLocation || branding?.centerLocation || 'Main Centre'}
                    </dd>
                  </div>
                  {dept.serviceHours && (() => {
                    const deskStatus = getDeskOpenStatus(dept.serviceHours);
                    return (
                      <div>
                        <dt className="text-xs text-neutral-500 dark:text-neutral-400">Service Hours</dt>
                        <dd className="inline-flex items-center gap-1.5 font-medium text-black dark:text-white">
                          <Clock className="h-3.5 w-3.5" style={{color: deptAccent}} />
                          <span>{dept.serviceHours}</span>
                        </dd>
                        {deskStatus.isOpen !== null && (
                          <dd
                            className={`mt-1 text-xs ${
                              deskStatus.isOpen
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-neutral-600 dark:text-neutral-400'
                            }`}
                          >
                            <span className="font-semibold">{deskStatus.label}</span>
                            {deskStatus.detail && (
                              <>
                                <span className="mx-1.5 text-neutral-400" aria-hidden="true">·</span>
                                <span className="tabular-nums">{deskStatus.detail}</span>
                              </>
                            )}
                          </dd>
                        )}
                      </div>
                    );
                  })()}
                </dl>
              </motion.div>

              <motion.div
                variants={staggerItem}
                whileHover={{y: -2}}
                transition={FAST_TRANSITION}
                className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold" style={{color: deptAccent}}>
                    02
                  </span>
                  <Hash className="h-4 w-4" style={{color: deptAccent}} />
                </div>
                <h2 className="mt-3 font-display text-lg font-bold text-black dark:text-white">
                  Services Offered
                </h2>
                {(() => {
                  const serviceItems = parseServicesList(dept.servicesOffered);
                  if (serviceItems.length === 0) {
                    return (
                      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                        {dept.description}
                      </p>
                    );
                  }
                  return (
                    <ul className="mt-3 space-y-2 text-sm text-neutral-800 dark:text-neutral-200">
                      {serviceItems.map((service, idx) => (
                        <li key={`${idx}-${service.slice(0, 16)}`} className="flex items-start gap-2">
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0"
                            style={{color: deptAccent}}
                            aria-hidden
                          />
                          <span className="leading-snug">{service}</span>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </motion.div>

              <motion.div
                variants={staggerItem}
                whileHover={{y: -2}}
                transition={FAST_TRANSITION}
                className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold" style={{color: deptAccent}}>
                    03
                  </span>
                  <Phone className="h-4 w-4" style={{color: deptAccent}} />
                </div>
                <h2 className="mt-3 font-display text-lg font-bold text-black dark:text-white">
                  Official Desk Contacts
                </h2>
                <dl className="mt-4 space-y-3 text-sm">
                  {dept.companyEmail && (
                    <div>
                      <dt className="text-xs text-neutral-500 dark:text-neutral-400">Official Email</dt>
                      <dd className="inline-flex items-center gap-1.5 font-medium text-black break-all dark:text-white">
                        <Mail className="h-3.5 w-3.5 shrink-0" style={{color: deptAccent}} />
                        <span>{dept.companyEmail}</span>
                      </dd>
                    </div>
                  )}
                  {dept.companyPhone && (
                    <div>
                      <dt className="text-xs text-neutral-500 dark:text-neutral-400">Desk Phone Line</dt>
                      <dd className="inline-flex items-center gap-1.5 font-medium text-black dark:text-white">
                        <Phone className="h-3.5 w-3.5 shrink-0" style={{color: deptAccent}} />
                        <span>{dept.companyPhone}</span>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs text-neutral-500 dark:text-neutral-400">Privacy Model</dt>
                    <dd className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Conversations started via Join Us open a personal 1-to-1 inquiry room with{' '}
                      {dept.name} officers.
                    </dd>
                  </div>
                </dl>
              </motion.div>
            </motion.section>

            {/* Huduma Kenya Service Charter — All Services & Requirements */}
            {(() => {
              const serviceItems = parseServicesList(dept.servicesOffered);
              const {matchedDept, entries} = resolveDepartmentServiceRequirements(
                {
                  name: dept.name,
                  shortCode: dept.shortCode,
                  slug: dept.slug,
                  description: dept.description,
                },
                serviceItems,
              );
              if (entries.length === 0) return null;
              return (
                <section
                  id="service-charter-requirements"
                  className="scroll-mt-24 border-b border-neutral-200 pb-12 dark:border-neutral-800"
                >
                  <DepartmentCharterServices
                    scopeKey={`dept-${dept.slug}`}
                    entries={entries}
                    accentColor={deptAccent}
                    heading={
                      matchedDept
                        ? `${matchedDept.name} — Service Charter & Requirements`
                        : 'Services & Requirements'
                    }
                    subheading="Every service offered at this counter lists its required documents, target Service Charter timeline, and statutory fee. Tick items to prepare before visiting."
                  />
                </section>
              );
            })()}

            {/* Chatroom Rules & Access Visibility */}
            {(() => {
              const deptRules = parseRoomRules(dept.rules);
              const canEditDeptChatroom = canEditRoomRules(user, {
                id: dept.id,
                isGeneral: false,
                isBlocked: dept.isBlocked,
              });
              const isPublicListing = dept.isPublic !== false;

              return (
                <section className="grid gap-8 border-b border-neutral-200 pb-12 dark:border-neutral-800 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-xl font-bold text-black dark:text-white">
                        Access &amp; Visibility
                      </h2>
                    </div>
                    <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-5 text-xs dark:border-neutral-800 dark:bg-neutral-900/70">
                      <div className="flex items-start gap-2.5">
                        {isPublicListing ? (
                          <Globe
                            className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D] dark:text-emerald-400"
                            aria-hidden
                          />
                        ) : (
                          <EyeOff
                            className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600 dark:text-neutral-300"
                            aria-hidden
                          />
                        )}
                        <div>
                          <div className="font-semibold text-black dark:text-white">
                            {isPublicListing
                              ? 'Public directory — Open to all citizens'
                              : 'Unlisted — Direct link & QR only'}
                          </div>
                          <p className="mt-1 leading-relaxed text-neutral-600 dark:text-neutral-400">
                            {isPublicListing
                              ? 'Listed in the Huduma Centre directory and citizen onboarding so anyone can start an inquiry.'
                              : 'Hidden from public directory browsing. Citizens reach this desk strictly via direct link, counter QR poster, or existing chats.'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 border-t border-neutral-200/80 pt-3 dark:border-neutral-800">
                        <Lock
                          className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-400"
                          aria-hidden
                        />
                        <div>
                          <div className="font-semibold text-black dark:text-white">
                            Private 1-to-1 desk threads
                          </div>
                          <p className="mt-1 leading-relaxed text-neutral-600 dark:text-neutral-400">
                            Citizens only view their own conversation with {dept.name} officers; centre administrators and managers retain oversight access.
                          </p>
                        </div>
                      </div>

                      {dept.requiresFaceVerification && (
                        <div className="flex items-start gap-2.5 border-t border-neutral-200/80 pt-3 dark:border-neutral-800">
                          <ScanFace
                            className="mt-0.5 h-4 w-4 shrink-0"
                            style={{color: deptAccent}}
                            aria-hidden
                          />
                          <div>
                            <div className="font-semibold text-black dark:text-white">
                              Live face verification required
                            </div>
                            <p className="mt-1 leading-relaxed text-neutral-600 dark:text-neutral-400">
                              Citizens complete a quick live face check before messaging {dept.name}. Accounts that already set up face ID verify right away; new users can enroll and verify in one step.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ScrollText className="h-4 w-4" style={{color: deptAccent}} aria-hidden />
                        <h2 className="font-display text-xl font-bold text-black dark:text-white">
                          Chatroom Rules &amp; Guidelines
                        </h2>
                      </div>
                      <div className="flex items-center gap-3">
                        {deptRules.length > 0 && (
                          <span className="font-mono text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                            {deptRules.length} {deptRules.length === 1 ? 'rule' : 'rules'}
                          </span>
                        )}
                        {canEditDeptChatroom && (
                          <Link
                            to="/channels/$channelId/rules"
                            params={{channelId: dept.slug}}
                            className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                            style={{color: deptAccent}}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden />
                            <span>Edit chatroom</span>
                          </Link>
                        )}
                      </div>
                    </div>

                    {deptRules.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/40 px-5 py-6 text-center dark:border-neutral-700 dark:bg-neutral-900/40">
                        <ShieldCheck
                          className="mx-auto h-6 w-6 text-neutral-400 dark:text-neutral-500"
                          aria-hidden
                        />
                        <p className="mt-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                          No specific room rules have been posted yet.
                        </p>
                        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                          Keep inquiries concise, legible, and relevant to {dept.name} services.
                        </p>
                      </div>
                    ) : (
                      <ol className="space-y-2.5">
                        {deptRules.map((rule, idx) => (
                          <li
                            key={`${idx}-${rule.slice(0, 18)}`}
                            className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm leading-relaxed text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
                          >
                            <span
                              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold text-white tabular-nums"
                              style={{backgroundColor: deptAccent}}
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="min-w-0 flex-1 whitespace-pre-wrap">{rule}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </section>
              );
            })()}

            {/* Live Official Guide (real-time info fetched from official website / public directory) */}
            {(() => {
              const guide = liveGuideQuery.data;
              const existingDesc = (dept.description || '').trim().toLowerCase();
              const existingServices = new Set(
                parseServicesList(dept.servicesOffered).map((s) => s.toLowerCase()),
              );
              const existingEmails = new Set(
                dept.companyEmail ? [dept.companyEmail.trim().toLowerCase()] : [],
              );
              const existingPhones = new Set(
                dept.companyPhone ? [dept.companyPhone.replace(/\s+/g, '')] : [],
              );

              const extraSummary =
                guide?.summary && guide.summary.trim().toLowerCase() !== existingDesc
                  ? guide.summary.trim()
                  : null;
              const extraServices = (guide?.services || []).filter(
                (s) => !existingServices.has(s.trim().toLowerCase()),
              );
              const extraEmails = (guide?.contactEmails || []).filter(
                (e) => !existingEmails.has(e.trim().toLowerCase()),
              );
              const extraPhones = (guide?.contactPhones || []).filter(
                (p) => !existingPhones.has(p.replace(/\s+/g, '')),
              );
              const extraHours =
                guide?.serviceHours &&
                guide.serviceHours.trim().toLowerCase() !==
                  (dept.serviceHours || '').trim().toLowerCase()
                  ? guide.serviceHours.trim()
                  : null;
              const requirements = guide?.requirements || [];
              const updates = guide?.updates || [];
              const faqs = guide?.faqs || [];
              const helpfulLinks = (guide?.helpfulLinks || []).filter((l) =>
                Boolean(safeExternalHref(l.url)),
              );
              const sourceHref = safeExternalHref(guide?.websiteUrl);
              const sourceHost = formatHostLabel(guide?.websiteUrl);
              const hasAnyContent = Boolean(
                extraSummary ||
                  extraServices.length ||
                  extraEmails.length ||
                  extraPhones.length ||
                  extraHours ||
                  requirements.length ||
                  updates.length ||
                  faqs.length ||
                  helpfulLinks.length ||
                  sourceHref,
              );

              if (!liveGuideQuery.isLoading && !hasAnyContent && !isOnline) {
                return null;
              }

              return (
                <section className="space-y-6 border-b border-neutral-200 pb-12 dark:border-neutral-800">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4" style={{color: deptAccent}} aria-hidden />
                        <h2 className="font-display text-xl font-bold text-black dark:text-white">
                          Live Official Guide
                        </h2>
                      </div>
                      <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                        {guide?.found && sourceHref && sourceHost ? (
                          <>
                            Pulled from{' '}
                            <a
                              href={sourceHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold hover:underline"
                              style={{color: deptAccent}}
                            >
                              <span>{sourceHost}</span>
                              <ExternalLink className="h-3 w-3" aria-hidden />
                            </a>
                            {guide.fetchedAt && (
                              <>
                                {' '}
                                · Updated{' '}
                                {new Date(guide.fetchedAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </>
                            )}
                          </>
                        ) : liveGuideQuery.isLoading ? (
                          `Checking official public sources for ${dept.name}…`
                        ) : (
                          `Real-time citizen guidance from official public pages for ${dept.name}.`
                        )}
                      </p>
                    </div>

                    {isOnline && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={refreshingGuide || liveGuideQuery.isLoading}
                        onClick={() => void handleRefreshLiveGuide()}
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            refreshingGuide || liveGuideQuery.isLoading ? 'animate-spin' : ''
                          }`}
                          aria-hidden
                        />
                        <span>{refreshingGuide ? 'Refreshing…' : 'Refresh'}</span>
                      </Button>
                    )}
                  </div>

                  {liveGuideQuery.isLoading ? (
                    <div className="grid gap-4 md:grid-cols-2" role="status" aria-busy="true" aria-label="Loading live guide">
                      <Skeleton className="h-28 rounded-xl border border-neutral-200 dark:border-neutral-800" />
                      <Skeleton className="h-28 rounded-xl border border-neutral-200 dark:border-neutral-800" />
                    </div>
                  ) : !hasAnyContent ? (
                    <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/40 px-5 py-6 text-center dark:border-neutral-700 dark:bg-neutral-900/40">
                      <Globe
                        className="mx-auto h-5 w-5 text-neutral-400 dark:text-neutral-500"
                        aria-hidden
                      />
                      <p className="mt-2 text-sm font-medium text-neutral-700 dark:text-neutral-300">
                        No live official page could be reached right now.
                      </p>
                      <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                        Start a personal chat with {dept.name} officers above for accurate desk guidance.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {extraSummary && (
                        <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-5 text-sm leading-relaxed text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-300">
                          {extraSummary}
                        </div>
                      )}

                      <div className="grid gap-5 md:grid-cols-2">
                        {requirements.length > 0 && (
                          <DepartmentChecklist
                            deptSlug={dept.slug}
                            items={requirements}
                            accentColor={deptAccent}
                          />
                        )}

                        {extraServices.length > 0 && (
                          <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
                            <div className="flex items-center gap-2">
                              <Hash
                                className="h-4 w-4 shrink-0"
                                style={{color: deptAccent}}
                                aria-hidden
                              />
                              <h3 className="text-sm font-bold text-black dark:text-white">
                                Online Services Found
                              </h3>
                            </div>
                            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                              {extraServices.map((svc, idx) => (
                                <li
                                  key={`svc-${idx}-${svc.slice(0, 16)}`}
                                  className="flex items-start gap-2"
                                >
                                  <Check
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    style={{color: deptAccent}}
                                    aria-hidden
                                  />
                                  <span>{svc}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {updates.length > 0 && (
                          <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
                            <div className="flex items-center gap-2">
                              <Newspaper
                                className="h-4 w-4 shrink-0"
                                style={{color: deptAccent}}
                                aria-hidden
                              />
                              <h3 className="text-sm font-bold text-black dark:text-white">
                                Latest Notices &amp; Updates
                              </h3>
                            </div>
                            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed">
                              {updates.map((item, idx) => {
                                const href = safeExternalHref(item.url);
                                return (
                                  <li key={`upd-${idx}-${item.title.slice(0, 16)}`}>
                                    {href ? (
                                      <a
                                        href={href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="group inline-flex items-start gap-1.5 font-medium text-neutral-800 transition hover:underline dark:text-neutral-200"
                                      >
                                        <span>{item.title}</span>
                                        <ExternalLink
                                          className="mt-0.5 h-3 w-3 shrink-0 text-neutral-400 group-hover:text-neutral-600 dark:group-hover:text-neutral-300"
                                          aria-hidden
                                        />
                                      </a>
                                    ) : (
                                      <span className="font-medium text-neutral-800 dark:text-neutral-200">
                                        {item.title}
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        {(extraHours || extraPhones.length > 0 || extraEmails.length > 0) && (
                          <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
                            <div className="flex items-center gap-2">
                              <Phone
                                className="h-4 w-4 shrink-0"
                                style={{color: deptAccent}}
                                aria-hidden
                              />
                              <h3 className="text-sm font-bold text-black dark:text-white">
                                Additional Official Contacts &amp; Hours
                              </h3>
                            </div>
                            <dl className="mt-3 space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
                              {extraHours && (
                                <div className="flex items-start gap-2">
                                  <Clock
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    style={{color: deptAccent}}
                                    aria-hidden
                                  />
                                  <span>{extraHours}</span>
                                </div>
                              )}
                              {extraPhones.map((phone) => (
                                <div key={phone} className="flex items-center gap-2">
                                  <Phone
                                    className="h-3.5 w-3.5 shrink-0"
                                    style={{color: deptAccent}}
                                    aria-hidden
                                  />
                                  <span className="font-medium text-black dark:text-white">
                                    {phone}
                                  </span>
                                </div>
                              ))}
                              {extraEmails.map((email) => (
                                <div key={email} className="flex items-center gap-2">
                                  <Mail
                                    className="h-3.5 w-3.5 shrink-0"
                                    style={{color: deptAccent}}
                                    aria-hidden
                                  />
                                  <span className="break-all font-medium text-black dark:text-white">
                                    {email}
                                  </span>
                                </div>
                              ))}
                            </dl>
                          </div>
                        )}
                      </div>

                      {faqs.length > 0 && (
                        <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
                          <div className="flex items-center gap-2">
                            <HelpCircle
                              className="h-4 w-4 shrink-0"
                              style={{color: deptAccent}}
                              aria-hidden
                            />
                            <h3 className="text-sm font-bold text-black dark:text-white">
                              Quick FAQs
                            </h3>
                          </div>
                          <div className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800">
                            {faqs.map((faq, idx) => (
                              <details
                                key={`faq-${idx}-${faq.question.slice(0, 16)}`}
                                className="group py-2.5 first:pt-0 last:pb-0"
                              >
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-1 text-xs font-semibold text-black [@media(pointer:coarse)]:min-h-[40px] dark:text-white">
                                  <span>{faq.question}</span>
                                  <ChevronDown
                                    className="h-3.5 w-3.5 shrink-0 text-neutral-400 transition group-open:rotate-180"
                                    aria-hidden
                                  />
                                </summary>
                                <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                                  {faq.answer}
                                </p>
                              </details>
                            ))}
                          </div>
                        </div>
                      )}

                      {(helpfulLinks.length > 0 || sourceHref) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {sourceHref && (
                            <a
                              href={sourceHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:opacity-85"
                              style={{
                                borderColor: headerBorderColor,
                                color: deptAccent,
                              }}
                            >
                              <Globe className="h-3.5 w-3.5" aria-hidden />
                              <span>Official Website</span>
                              <ExternalLink className="h-3 w-3" aria-hidden />
                            </a>
                          )}
                          {helpfulLinks.map((link) => {
                            const href = safeExternalHref(link.url);
                            if (!href) return null;
                            return (
                              <a
                                key={`${link.kind}-${href}`}
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black"
                              >
                                <span>{link.label}</span>
                                <ExternalLink className="h-3 w-3 text-neutral-400" aria-hidden />
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })()}

            {/* Other Service Desks */}
            {otherDepartments.length > 0 && (
              <section>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold text-black dark:text-white">
                    Other Huduma Service Desks
                  </h2>
                  <Link
                    to="/centre"
                    className="text-xs font-semibold hover:underline"
                    style={{color: deptAccent}}
                  >
                    View full centre directory &rarr;
                  </Link>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {otherDepartments.map((other) => (
                    <Link
                      key={other.id}
                      to="/departments/$slug"
                      params={{slug: other.slug}}
                      className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 transition hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-600"
                    >
                      {other.logoUrl ? (
                        <MediaImage
                          src={other.logoUrl}
                          alt={other.name}
                          wrapperClassName="h-10 w-10 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-700"
                          placeholderContent={<Building2 className="h-4 w-4 opacity-50" />}
                          fallback={
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black dark:border-neutral-700 dark:bg-neutral-800 dark:text-white">
                              <Building2 className="h-4 w-4" />
                            </div>
                          }
                          className="h-full w-full bg-white object-contain p-1 dark:bg-neutral-950"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-black dark:border-neutral-700 dark:bg-neutral-800 dark:text-white">
                          <Building2 className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-black dark:text-white">
                            {other.name}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-red-600 dark:text-red-400">
                            {other.shortCode}
                          </span>
                        </div>
                        <div className="truncate text-xs text-neutral-600 dark:text-neutral-400">
                          {other.counterNumber
                            ? `Counter ${other.counterNumber.replace(/^counter\s+/i, '')}`
                            : other.officeLocation || 'Service Desk'}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </motion.div>
        )}
      </main>

      {/* Leave Department Confirmation Dialog */}
      <Dialog
        open={confirmLeaveOpen}
        onOpenChange={(open) => {
          if (!open && !joining) setConfirmLeaveOpen(false);
        }}
        maxWidthClassName="max-w-md"
      >
        {dept && (
          <>
            <DialogHeader onClose={() => !joining && setConfirmLeaveOpen(false)}>
              <DialogTitle>Leave {dept.name}?</DialogTitle>
              <DialogDescription>
                Removing this department also deletes your personal inquiry messages and shared files
                with {dept.name}.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                This action cannot be undone. You can rejoin {dept.name} later to start a fresh
                inquiry thread.
              </p>
            </DialogBody>
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                disabled={joining}
                onClick={() => setConfirmLeaveOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={joining || !isOnline}
                onClick={() => void handleLeave()}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{joining ? 'Removing...' : 'Remove & Delete Chats'}</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>

      <SiteFooter branding={branding} />
    </div>
  );
};
