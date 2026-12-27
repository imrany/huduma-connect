import {useQuery} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {
  ArrowRight,
  BarChart3,
  BellOff,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Handshake,
  Hash,
  KeyRound,
  Lock,
  MessageCircle,
  Mic,
  Palette,
  Pin,
  QrCode,
  RefreshCw,
  ScanFace,
  ScrollText,
  Share2,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import React, {useEffect, useRef, useState} from 'react';
import {HudumaLogoMark} from '../components/HudumaLogo.tsx';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {
  bentoCard,
  bentoContainer,
  EASE_OUT_EXPO,
  FAST_TRANSITION,
  heroContainer,
  heroItem,
  sectionReveal,
  SPRING_SNAPPY,
  staggerContainer,
  staggerItem,
  VIEWPORT_ONCE,
} from '../lib/motion.ts';
import {resolveSeoUrl, useDocumentSeo} from '../lib/seo.ts';

type PreviewTab = 'lobby' | 'custom' | 'private' | 'dm';
type DaypartKey = 'morning' | 'lunch' | 'holiday';
type RoleTab = 'citizen' | 'department' | 'admin';
type OutboxStep = 'idle' | 'queued' | 'syncing' | 'synced';

const DAYPART_DEMOS: Record<
  DaypartKey,
  {label: string; context: string; sponsor: string; offer: string}
> = {
  morning: {
    label: '08:30 EAT',
    context: 'Morning queue · #general',
    sponsor: 'Early Bird Stationery',
    offer: '10% off certified ID & KRA document photocopies before 10:00 AM',
  },
  lunch: {
    label: '12:30 EAT',
    context: 'Midday break · #general',
    sponsor: 'Huduma Corner Café',
    offer: 'Express lunch plate ready in 5 mins across Courtyard West',
  },
  holiday: {
    label: 'Jamhuri Day',
    context: 'Public holiday schedule',
    sponsor: 'Safaricom Civic Connect',
    offer: 'Special holiday eCitizen bundle & branch reopening notice',
  },
};

const ROLE_DATA: Record<
  RoleTab,
  {
    label: string;
    headline: string;
    summary: string;
    steps: Array<{num: string; title: string; detail: string}>;
    highlights: string[];
  }
> = {
  citizen: {
    label: 'Citizens & Clients',
    headline: 'Direct counter guidance, private 1-to-1 chats, and full privacy control.',
    summary:
      'Register once with email, Kenyan phone, and National ID, join public #chatrooms and desks while keeping your general sidebar, RSVP to events, message privately, and control who accesses your verification data.',
    steps: [
      {
        num: '01',
        title: 'Identity, OCR & Security',
        detail:
          'Verify your National ID or Maisha Namba and Face ID on-server, set a quick passcode, and enable face or email 2FA. Manage sessions or remove enrolled face data anytime in Account Settings.',
      },
      {
        num: '02',
        title: 'Live Privacy & Self-Revoke',
        detail:
          'Your contact details and ID/face photos stay masked from desks until an audited request is active. View live grants and click Revoke access anytime under Settings → Privacy.',
      },
      {
        num: '03',
        title: 'Rooms, Events & Media UX',
        detail:
          'Browse #chatrooms, vote in polls, RSVP to events, and share files or voice notes. Expanded galleries auto-hide toolbars and support swipe, pinch-zoom, and double-tap zoom.',
      },
    ],
    highlights: [
      'Face photo grants allow 1 View-once inspection, auto-revoke in 30 mins (with a 4-hour cooldown), and end on case closure',
      'Offline message outbox, browser push alerts, per-chat mute, and quick app sharing',
      'One-time admin-approved personal data export and per-user private chat clear or delete',
    ],
  },
  department: {
    label: 'Department Desks',
    headline: 'Structured counter inbox with triage workflows and audited PII access.',
    summary:
      'Operate an official agency counter with service hours, numbered room rules, live official guides, full queue triage (Claim, Take over in Client Profile, Release, Transfer), and Public or Unlisted (QR/link) visibility.',
    steps: [
      {
        num: '01',
        title: 'Desk Setup & Co-Managers',
        detail:
          'Create an officer account or link an existing Huduma Hub account to register your agency desk for admin approval, then add co-managers for continuous shift coverage.',
      },
      {
        num: '02',
        title: 'Queue Triage & Dual Handle',
        detail:
          'Claim inquiries, take over threads from Client Profile, set priority, hand off notes, or transfer across desks. Reply under your official desk handle or toggle personal handle in #chatrooms.',
      },
      {
        num: '03',
        title: 'Purpose-Bound Verification Access',
        detail:
          'Submit audited data access requests when PII or ID checks are needed—strictly View once for face photos, watermarked on screen, auto-revoked in 30 mins (4-hr cooldown), and auto-ended on resolve or transfer.',
      },
    ],
    highlights: [
      'Public directory listing or Unlisted mode reachable strictly via direct link and A4 QR poster',
      'Live Official Guide section helps citizens prepare required documents before queuing',
      'Ad-free 1-to-1 citizen inquiry threads with masked PII by default and Reveal audit logging',
    ],
  },
  admin: {
    label: 'Centre Administrators',
    headline: 'Full oversight over rooms, verifications, events, delivery, and security.',
    summary:
      'Manage #chatrooms, #general, desks, events with partners, sponsor campaigns, user verification & device overrides, compliance logs, backups, and centre policies from the Admin Console.',
    steps: [
      {
        num: '01',
        title: 'Rooms, Events & Partners',
        detail:
          'Create #general and topic #chatrooms, run polls, publish events linked with local partners, and manage sponsor profiles and time-aware promotion schedules.',
      },
      {
        num: '02',
        title: 'Verifications & Access Control',
        detail:
          'Inspect, modify, or revoke user verifications, photos, devices, sessions, and active desk data-access grants inside Edit Account, backed by the Compliance Audit Log.',
      },
      {
        num: '03',
        title: 'Backups, Limits & Delegation',
        detail:
          'Set upload caps (1–100 MB), configure SMTP/VAPID alerts, assign granular 8-right manager permissions, customize QR posters, and manage daily database backups.',
      },
    ],
    highlights: [
      'Compliance audit trail recording PII reveals, photo views, role changes, and grant revocations',
      'Automated 24-hour SQLite & PostgreSQL backups plus encrypted storage management',
      'Granular 8-permission manager presets and role-isolated admin workflows',
    ],
  },
};

const SYSTEM_FAQS = [
  {
    q: 'How are my contact details, National ID, and face photos protected from desk misuse?',
    a: 'All citizen contact info, ID records, and face photos stay masked by default until an officer submits an audited request. Face photo grants allow strictly one View-once inspection before revoking immediately, all active grants auto-revoke after 30 minutes (or on inquiry resolve, release, reassignment, or transfer), and a 4-hour cooldown applies between requests.',
  },
  {
    q: 'Can I revoke a department’s data access early or see who viewed my details?',
    a: 'Yes. In Settings → Privacy you can inspect active and past desk access grants and click Revoke access anytime for immediate revocation. Verification previews carry viewer/timestamp watermarks, and every Reveal of masked PII is recorded in the compliance audit log.',
  },
  {
    q: 'Can administrators manage verifications, devices, and grants for an account?',
    a: 'Yes. Primary administrators and authorized managers can review, update, or revoke an account’s verifications, photos, linked devices, active sessions, and temporary data-access grants directly inside Edit Account in the Admin Console.',
  },
  {
    q: 'How do local partner promotions stay relevant?',
    a: 'Partner messages are matched automatically based on East Africa Time, Kenyan public holidays and seasonal moments, active centre events, room context, and general audience preferences — without sharing your personal details with sponsors.',
  },
  {
    q: 'How do event partners work?',
    a: 'Event creators can link approved Huduma partners when creating or editing a centre event. Partner logos appear alongside the event and link directly to each partner’s public page.',
  },
  {
    q: 'Where do Huduma partners and sponsored messages appear?',
    a: 'Active partners appear in the logo carousel on the public Huduma Centre page and on events they support. Sponsored messages appear only in eligible public chatrooms, while private 1-to-1 chats and department desk threads stay ad-free.',
  },
  {
    q: 'Can users manage or remove their Face Verification anytime?',
    a: 'Yes. Users can remove their enrolled face reference at any time from Account Settings after confirming their password, and status indicators update right away.',
  },
  {
    q: 'How does the Live Official Guide on department public pages work?',
    a: 'Department public pages fetch and display fresh official guidance and key service details so citizens can prepare before opening a conversation with a desk officer.',
  },
  {
    q: 'How do the expanded media viewer controls and gestures work?',
    a: 'Across chatrooms, DMs, and event galleries, the overlay toolbar starts hidden for distraction-free viewing. On desktop it appears when moving the cursor to the top edge; on touch devices it toggles by tapping the media or the corner button. Touch gestures include swipe to dismiss or navigate, pinch-zoom, double-tap zoom, and pan while zoomed.',
  },
  {
    q: 'How do Public, Private, and Unlisted room settings work?',
    a: 'Administrators set #general and custom #chatrooms to Public (open to centre users) or Private (invited members only). Department service desks can be listed publicly or kept Unlisted, accessible via direct link or printed QR poster.',
  },
  {
    q: 'How do private 1-to-1 chats differ from department desk threads?',
    a: 'Department desk threads connect an individual citizen privately with an agency’s official desk team with inquiry triage and privacy-gated access. Private chats are direct 1-to-1 conversations between two accounts with replies, reactions, voice notes, attachments, pin, mute, and per-user clear or delete.',
  },
  {
    q: 'What happens if my phone loses internet — and can I share files from other apps?',
    a: 'Recent rooms and messages stay cached on your device, and anything sent offline queues safely to send once you reconnect. When installed as an app, you can forward photos, documents, or links straight into a room or desk.',
  },
];

export const InfoPage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();
  const prefersReducedMotion = useReducedMotion();

  const [previewTab, setPreviewTab] = useState<PreviewTab>('lobby');
  const [daypart, setDaypart] = useState<DaypartKey>('lunch');
  const [roleTab, setRoleTab] = useState<RoleTab>('citizen');
  const [outboxStep, setOutboxStep] = useState<OutboxStep>('idle');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const outboxTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      outboxTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const branding = bootstrap?.branding;
  const centreDisplayName = branding?.centerName?.trim() || 'Huduma Centre';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);

  useDocumentSeo(
    {
      title: `About Huduma Hub — ${centreDisplayName} Citizen Service & Department Hub`,
      description:
        'See how Huduma Hub connects Kenyan citizens, reception #chatrooms, polls, centre events, local partners, live department guides, and private 1-to-1 chats.',
      path: '/info',
      image: branding?.heroImageUrl || '/og-image.png',
      imageAlt: 'Huduma Hub — Real-Time Citizen Service & Department Hub',
      siteName: 'Huduma Hub',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Huduma Hub',
        applicationCategory: 'GovernmentService',
        operatingSystem: 'All',
        description:
          'Real-time citizen service rooms, polls, centre events, local partners, live department guides, private 1-to-1 chats, and offline-friendly app support.',
        url: resolveSeoUrl('/info', '/info'),
      },
    },
    '/info',
  );

  const triggerOutboxSimulation = () => {
    if (outboxStep === 'syncing') return;
    outboxTimersRef.current.forEach((id) => window.clearTimeout(id));
    outboxTimersRef.current = [];
    setOutboxStep('queued');
    const t1 = window.setTimeout(() => {
      setOutboxStep('syncing');
      const t2 = window.setTimeout(() => {
        setOutboxStep('synced');
      }, 520);
      outboxTimersRef.current.push(t2);
    }, 460);
    outboxTimersRef.current.push(t1);
  };

  const activeRole = ROLE_DATA[roleTab];
  const activeDaypart = DAYPART_DEMOS[daypart];

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip text-black dark:text-neutral-100">
      <SiteHeader
        branding={branding}
        activeTab="info"
        isFirstRunSetup={isFirstRunSetup}
        floating
        hideExplore
      />

      {/* Subtle architectural hairline grid backdrop behind hero */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] opacity-[0.045] [background-image:linear-gradient(to_right,currentColor_1px,transparent_1px),linear-gradient(to_bottom,currentColor_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_75%_80%_at_50%_15%,black,transparent)] dark:opacity-[0.06]"
      />

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-6 pt-22 pb-12 lg:pt-28 lg:pb-16">
        {/* Hero Split with Interactive Channel Preview */}
        <section className="grid gap-10 border-b border-neutral-200 pb-14 dark:border-neutral-800 lg:grid-cols-12 lg:items-center">
          <motion.div
            variants={heroContainer}
            initial={prefersReducedMotion ? false : 'hidden'}
            animate="visible"
            className="lg:col-span-7"
          >
            <motion.div variants={heroItem} className="inline-flex items-center gap-2">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {!prefersReducedMotion && (
                  <motion.span
                    animate={{scale: [1, 1.8, 1], opacity: [0.65, 0, 0.65]}}
                    transition={{duration: 2.4, repeat: Infinity, ease: 'easeInOut'}}
                    className="absolute inline-flex h-full w-full rounded-full bg-emerald-500"
                  />
                )}
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#15803D] dark:bg-emerald-400" />
              </span>
              <span className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
                Huduma Hub · Citizen Service Workspace
              </span>
            </motion.div>

            <motion.h1
              variants={heroItem}
              className="mt-3 font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-5xl sm:leading-[1.08]"
              style={{textWrap: 'balance'}}
            >
              Every Huduma desk, one verified conversation away.
            </motion.h1>

            <motion.p
              variants={heroItem}
              className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-700 dark:text-neutral-300"
            >
              Huduma Hub streamlines reception queues with organized service spaces—combining{' '}
              <span className="font-mono font-semibold text-black dark:text-white">#chatrooms</span>,
              polls, centre events with supporting partners, private 1-to-1 department desks, live
              official guides, timely partner updates, direct private chats, and optional two-factor
              sign-in.
            </motion.p>

            <motion.div variants={heroItem} className="mt-7 flex flex-wrap items-center gap-3">
              {user ? (
                <Button
                  size="lg"
                  className="group"
                  onClick={() =>
                    void navigate({to: '/channels/$channelId', params: {channelId: 'general'}})
                  }
                >
                  <span>Return to Channels</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Button>
              ) : isFirstRunSetup ? (
                <Link to="/login">
                  <Button size="lg" className="group">
                    <span>Launch First-Time Setup</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                </Link>
              ) : null}
              {!isFirstRunSetup && bootstrap?.hasAdmin && (
                <Link to="/centre">
                  <Button
                    variant={user ? 'outline' : 'default'}
                    size="lg"
                    className="group"
                  >
                    <span>Visit {centreDisplayName}</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                </Link>
              )}
            </motion.div>

            <motion.div
              variants={heroItem}
              className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-neutral-200/80 pt-5 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200">
                <ShieldCheck className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden />
                <span>View-once face ID &amp; 30-min data grants</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200">
                <Wifi className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden />
                <span>Offline message outbox</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-800 dark:text-neutral-200">
                <ScanFace className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" aria-hidden />
                <span>Ad-free private &amp; desk threads</span>
              </span>
            </motion.div>
          </motion.div>

          {/* Interactive Workspace Channel Switcher Preview */}
          <motion.div
            initial={prefersReducedMotion ? false : {opacity: 0, y: 16}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.36, delay: 0.08, ease: EASE_OUT_EXPO}}
            className="lg:col-span-5"
          >
            <div className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-white/95 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.16)] backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900/95 dark:shadow-[0_20px_50px_-24px_rgba(0,0,0,0.7)]">
              <div
                aria-hidden="true"
                className="h-0.5 w-full bg-gradient-to-r from-red-600 via-neutral-900 to-[#15803D] dark:via-neutral-400"
              />

              <div className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-black dark:text-white">
                    <span className="h-2 w-2 rounded-full bg-[#15803D] dark:bg-emerald-400" aria-hidden />
                    <span>Live Room Preview</span>
                  </span>
                  <div
                    role="tablist"
                    aria-label="Preview room type"
                    className="inline-flex flex-wrap items-center gap-0.5 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800"
                  >
                    {(
                      [
                        {id: 'lobby', label: '#general'},
                        {id: 'custom', label: '#custom'},
                        {id: 'private', label: 'Desk'},
                        {id: 'dm', label: 'Private'},
                      ] as const
                    ).map((tab) => {
                      const active = previewTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setPreviewTab(tab.id)}
                          className={`relative shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                            active
                              ? 'text-black dark:text-white'
                              : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="info-preview-tab"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-700"
                            />
                          )}
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 min-h-[252px]">
                  <AnimatePresence mode="wait">
                    {previewTab === 'lobby' ? (
                      <motion.div
                        key="preview-lobby"
                        initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                        animate={{opacity: 1, y: 0}}
                        exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                        transition={FAST_TRANSITION}
                        className="space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                            <Hash className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                            <span>general</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-[#15803D] dark:text-emerald-400" />
                            <span>Context-aware partner ads</span>
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50/85 px-3 py-2 text-[11px] dark:bg-emerald-950/35">
                          <span className="truncate font-semibold text-emerald-900 dark:text-emerald-200">
                            Sponsored · Jamhuri Day · Lunch EAT
                          </span>
                          <span className="shrink-0 font-medium text-[#15803D] dark:text-emerald-400">
                            Partner page &rarr;
                          </span>
                        </div>

                        <div className="divide-y divide-neutral-100 rounded-xl bg-neutral-50/80 px-3.5 py-2.5 text-xs dark:divide-neutral-800 dark:bg-neutral-950/60">
                          <div className="pb-2.5">
                            <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                              <span className="font-semibold text-black dark:text-white">
                                Amina Wanjiku
                              </span>
                              <span className="font-mono tabular-nums">12:14</span>
                            </div>
                            <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                              Which counter handles NSSF member card updates today, and do I need a
                              photocopy of my National ID?
                            </p>
                          </div>
                          <motion.div
                            initial={prefersReducedMotion ? false : {opacity: 0, y: 4}}
                            animate={{opacity: 1, y: 0}}
                            transition={{delay: 0.12, ...FAST_TRANSITION}}
                            className="pt-2.5"
                          >
                            <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                              <span className="font-semibold text-[#15803D] dark:text-emerald-400">
                                Reception Officer
                              </span>
                              <span className="font-mono tabular-nums">12:15</span>
                            </div>
                            <p className="mt-0.5 leading-relaxed text-neutral-600 dark:text-neutral-400">
                              Counter 07 in West Wing — bring your original ID and NSSF number.
                            </p>
                          </motion.div>
                        </div>
                      </motion.div>
                    ) : previewTab === 'custom' ? (
                      <motion.div
                        key="preview-custom"
                        initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                        animate={{opacity: 1, y: 0}}
                        exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                        transition={FAST_TRANSITION}
                        className="space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                            <Hash className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
                            <span>huduma-outreach</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Lock className="h-3 w-3 text-neutral-500 dark:text-neutral-400" />
                            <span>Public or Invited Members</span>
                          </span>
                        </div>

                        <div className="rounded-xl bg-neutral-50/80 p-3.5 text-xs dark:bg-neutral-950/60">
                          <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                            <span className="font-semibold text-red-600 dark:text-red-400">
                              Centre Administrator
                            </span>
                            <span className="font-mono tabular-nums">08:45</span>
                          </div>
                          <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                            Saturday mobile registration clinic starts at 09:00 in Courtyard B. Check
                            Access &amp; Visibility and required documents inside Edit chatroom or
                            Rules.
                          </p>
                          <div className="mt-3 space-y-1.5 border-t border-neutral-200/80 pt-2.5 dark:border-neutral-800">
                            <div className="flex items-center justify-between text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
                              <span>Poll: Morning vs Afternoon slot</span>
                              <span className="font-mono tabular-nums text-neutral-500">142 votes</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                              <motion.div
                                initial={{scaleX: 0}}
                                animate={{scaleX: 0.68}}
                                transition={{duration: 0.5, ease: EASE_OUT_EXPO}}
                                className="h-full origin-left rounded-full bg-red-600 dark:bg-red-500"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between px-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5">
                            <ScrollText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                            <span>Edit name, description &amp; rules with Live Viewer Preview</span>
                          </span>
                        </div>
                      </motion.div>
                    ) : previewTab === 'private' ? (
                      <motion.div
                        key="preview-private"
                        initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                        animate={{opacity: 1, y: 0}}
                        exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                        transition={FAST_TRANSITION}
                        className="space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                            <Lock className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" />
                            <span>KRA Desk · Private Thread</span>
                          </span>
                          <span>1-to-1 · Masked PII &amp; Triage</span>
                        </div>

                        <div className="rounded-xl bg-neutral-50/80 p-3.5 text-xs dark:bg-neutral-950/60">
                          <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                            <span className="font-semibold text-black dark:text-white">
                              You (Citizen)
                            </span>
                            <span className="font-mono tabular-nums">09:18</span>
                          </div>
                          <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                            Attached my signed PIN amendment letter and ID scan for Counter 04
                            review.
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-neutral-200/80 pt-2.5 text-[11px] font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                            <span className="inline-flex items-center gap-1.5">
                              <FileText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                              <span>national-id-scan.pdf</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <Mic className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
                              <span className="font-mono tabular-nums">0:14 voice note</span>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between px-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5">
                            <ShieldCheck className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" />
                            <span>View-once face check · 30m auto-revoke · Self-revoke anytime</span>
                          </span>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="preview-dm"
                        initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                        animate={{opacity: 1, y: 0}}
                        exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                        transition={FAST_TRANSITION}
                        className="space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                            <HudumaLogoMark variant="monochrome" className="h-4.5 w-4.5 rounded" />
                            <span>Grace Otieno</span>
                            <ChevronDown className="h-3 w-3 text-neutral-400" aria-hidden />
                          </span>
                          <span>Ad-free · Private 1-on-1 chat</span>
                        </div>

                        <div className="rounded-xl bg-neutral-50/80 p-3.5 text-xs dark:bg-neutral-950/60">
                          <div className="mb-2.5 border-b border-neutral-200/80 pb-2 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                            <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                              Quoted from #general · Amina Wanjiku
                            </span>
                            <p className="truncate">
                              Which counter handles NSSF member card updates?
                            </p>
                          </div>
                          <div className="flex items-center justify-between text-neutral-500 dark:text-neutral-400">
                            <span className="font-semibold text-black dark:text-white">
                              Grace Otieno
                            </span>
                            <span className="font-mono tabular-nums">09:20</span>
                          </div>
                          <p className="mt-1 leading-relaxed text-neutral-700 dark:text-neutral-300">
                            Following up here—bring the slip from last week and we will verify your
                            record right away.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1">
                            <Pin className="h-3 w-3 text-neutral-500 dark:text-neutral-400" />
                            <span>Pin or mute</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <BellOff className="h-3 w-3 text-neutral-500 dark:text-neutral-400" />
                            <span>Clear or delete for your view</span>
                          </span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Bento Architecture Grid (01 - 08) */}
        <motion.section
          initial={prefersReducedMotion ? false : {opacity: 0, y: 12}}
          whileInView={{opacity: 1, y: 0}}
          viewport={VIEWPORT_ONCE}
          transition={{duration: 0.24, ease: EASE_OUT_EXPO}}
          className="py-14"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
                Platform Architecture
              </div>
              <h2
                className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl"
                style={{textWrap: 'balance'}}
              >
                How Huduma Hub spaces, partners, and security work
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                Every chatroom, event, service desk, partner sponsorship, and private conversation
                enforces clear rules—backed by offline syncing, real-time alerts, and self-managed
                security.
              </p>
            </div>
          </div>

          <motion.div
            variants={bentoContainer}
            initial={prefersReducedMotion ? false : 'hidden'}
            whileInView="visible"
            viewport={VIEWPORT_ONCE}
            className="mt-8 grid gap-5 lg:grid-cols-12"
          >
            {/* 01 Chatrooms, Polls & Events */}
            <motion.div
              variants={bentoCard}
              whileHover={prefersReducedMotion ? undefined : {y: -3}}
              transition={FAST_TRANSITION}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-white p-6 transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:shadow-black/30 lg:col-span-7"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-red-600/75 opacity-0 transition-opacity group-hover:opacity-100"
              />
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    01. Chatrooms, Polls &amp; Events
                  </span>
                  <div className="flex items-center gap-2 text-red-600 transition-transform group-hover:scale-105 dark:text-red-400">
                    <Hash className="h-4 w-4" />
                    <BarChart3 className="h-4 w-4" />
                    <CalendarDays className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Admin-Created <span className="text-[#15803D] dark:text-emerald-400">#general</span>, Polls &amp; Centre Rooms
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Administrators create <span className="font-mono">#general</span> and topic rooms
                  with Public or Private member lists, pinned messages, interactive polls, event
                  RSVPs with selected event partners/sponsors, galleries, and editable room rules
                  with a live viewer preview.
                </p>
              </div>
              <div className="mt-5 space-y-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
                <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>Live room engagement · Polls &amp; Event RSVPs</span>
                  <span className="font-mono font-semibold text-black tabular-nums dark:text-white">
                    74% morning turnout
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                  <motion.div
                    initial={prefersReducedMotion ? {scaleX: 0.74} : {scaleX: 0}}
                    whileInView={{scaleX: 0.74}}
                    viewport={VIEWPORT_ONCE}
                    transition={{duration: 0.7, ease: EASE_OUT_EXPO}}
                    className="h-full origin-left rounded-full bg-red-600 dark:bg-red-500"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  <span>#room Format</span>
                  <span aria-hidden="true">·</span>
                  <span>Polls &amp; Pins</span>
                  <span aria-hidden="true">·</span>
                  <span>Events &amp; Event Sponsors</span>
                </div>
              </div>
            </motion.div>

            {/* 02 Thread Isolation */}
            <motion.div
              variants={bentoCard}
              whileHover={prefersReducedMotion ? undefined : {y: -3}}
              transition={FAST_TRANSITION}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50/75 p-6 transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900/75 dark:hover:shadow-black/30 lg:col-span-5"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-[#15803D]/80 opacity-0 transition-opacity group-hover:opacity-100"
              />
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums dark:text-emerald-400">
                    02. Thread Isolation &amp; Triage
                  </span>
                  <Lock className="h-4 w-4 text-[#15803D] transition-transform group-hover:scale-105 dark:text-emerald-400" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Personal 1-to-1 Desks &amp; Queue Triage
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Desks appear in the Public directory or run Unlisted via QR poster. Citizen
                  threads stay isolated 1-to-1 with full triage (Claim, Take over in Client Profile,
                  Release, Priority &amp; Transfers) while preserving the citizen sidebar view.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>1-to-1 Isolation</span>
                <span aria-hidden="true">·</span>
                <span>Queue Triage &amp; Transfers</span>
              </div>
            </motion.div>

            {/* 03 Sponsors & Time-Aware Ads Engine (Interactive Daypart Selector) */}
            <motion.div
              variants={bentoCard}
              whileHover={prefersReducedMotion ? undefined : {y: -3}}
              transition={FAST_TRANSITION}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-emerald-200 bg-emerald-50/55 p-6 transition-shadow hover:shadow-md dark:border-emerald-900/60 dark:bg-emerald-950/20 dark:hover:shadow-black/30 lg:col-span-7"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-emerald-600/80 opacity-0 transition-opacity group-hover:opacity-100"
              />
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums dark:text-emerald-300">
                    03. Community Partners &amp; Timely Offers
                  </span>
                  <div className="flex items-center gap-2 text-emerald-700 transition-transform group-hover:scale-105 dark:text-emerald-400">
                    <Handshake className="h-4 w-4" />
                    <Clock className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Local Sponsors, Event Partners &amp; Relevant Updates
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Local partners support the centre through logo carousels, dedicated partner pages,
                  and linked event sponsorships. Promotions in public chatrooms adapt naturally to
                  the time of day, Kenyan public holidays, seasons, and active centre events—while
                  keeping private chats and desk threads ad-free.
                </p>
              </div>

              <div className="mt-5 space-y-2.5 border-t border-emerald-200/70 pt-4 dark:border-emerald-900/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Preview EAT schedule context"
                    className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-100/80 p-0.5 dark:bg-emerald-950/60"
                  >
                    {(['morning', 'lunch', 'holiday'] as const).map((key) => {
                      const active = daypart === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setDaypart(key)}
                          className={`relative whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? 'text-emerald-950 dark:text-white'
                              : 'text-emerald-800/80 hover:text-emerald-950 dark:text-emerald-300/80 dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="info-daypart-tab"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-emerald-800/80"
                            />
                          )}
                          <span className="relative z-10">{DAYPART_DEMOS[key].label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[11px] font-medium text-emerald-900 dark:text-emerald-300">
                    {activeDaypart.context}
                  </span>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={daypart}
                    initial={prefersReducedMotion ? false : {opacity: 0, y: 4}}
                    animate={{opacity: 1, y: 0}}
                    exit={prefersReducedMotion ? undefined : {opacity: 0, y: -4}}
                    transition={FAST_TRANSITION}
                    className="text-xs leading-relaxed text-emerald-950 dark:text-emerald-100"
                  >
                    <span className="font-semibold">{activeDaypart.sponsor}:</span>{' '}
                    <span className="text-emerald-900/90 dark:text-emerald-200/90">
                      {activeDaypart.offer}
                    </span>
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>

            {/* 04 Live Official Guides & Media Gestures */}
            <motion.div
              variants={bentoCard}
              whileHover={prefersReducedMotion ? undefined : {y: -3}}
              transition={FAST_TRANSITION}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-white p-6 transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:shadow-black/30 lg:col-span-5"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-red-600/75 opacity-0 transition-opacity group-hover:opacity-100"
              />
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    04. Live Guides &amp; Media UX
                  </span>
                  <BookOpen
                    className="h-4 w-4 text-red-600 transition-transform group-hover:scale-105 dark:text-red-400"
                    aria-hidden
                  />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Real-Time Desk Guides &amp; Touch Gestures
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Department public pages pull fresh official guidance to orient citizens. Expanded
                  media viewers start with hidden toolbars (desktop top-edge hover reveal, tap
                  toggle on touch) plus swipe-dismiss, swipe navigation, pinch-zoom, and double-tap
                  zoom.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>Live Official Guide</span>
                <span aria-hidden="true">·</span>
                <span>Swipe &amp; Pinch Zoom</span>
              </div>
            </motion.div>

            {/* 05 Private Direct Chats */}
            <motion.div
              variants={bentoCard}
              whileHover={prefersReducedMotion ? undefined : {y: -3}}
              transition={FAST_TRANSITION}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50/75 p-6 transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900/75 dark:hover:shadow-black/30 lg:col-span-5"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-neutral-900/80 opacity-0 transition-opacity group-hover:opacity-100 dark:bg-neutral-300/80"
              />
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-neutral-700 tabular-nums dark:text-neutral-300">
                    05. Private Direct Chats
                  </span>
                  <MessageCircle className="h-4 w-4 text-neutral-700 transition-transform group-hover:scale-105 dark:text-neutral-300" />
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  1-to-1 Messaging &amp; Chat Controls
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Direct chats between accounts stay ad-free and support quoted room messages,
                  reactions, voice notes, up to 10 attachments, pin, mute, mark unread, and
                  per-user clear or delete.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>Quote Room Messages</span>
                <span aria-hidden="true">·</span>
                <span>Pin &amp; Mute</span>
              </div>
            </motion.div>

            {/* 06 Offline Sync, Alerts & Sharing */}
            <motion.div
              variants={bentoCard}
              whileHover={prefersReducedMotion ? undefined : {y: -3}}
              transition={FAST_TRANSITION}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-white p-6 transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:shadow-black/30 lg:col-span-7"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-red-600/75 opacity-0 transition-opacity group-hover:opacity-100"
              />
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                    06. Offline Sync, Alerts &amp; Sharing
                  </span>
                  <div className="flex items-center gap-2 text-red-600 transition-transform group-hover:scale-105 dark:text-red-400">
                    <Wifi className="h-4 w-4" />
                    <Share2 className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Offline Outbox, Push Alerts &amp; Share to Hub
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Write messages even when your signal drops—they sync automatically once you
                  reconnect. Browser push alerts keep you updated, and installing the app lets you
                  share photos, files, or links straight from other apps into any room.
                </p>
              </div>

              <div className="mt-5 space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={triggerOutboxSimulation}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-black transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 text-red-600 dark:text-red-400 ${
                        outboxStep === 'syncing' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {outboxStep === 'idle'
                        ? 'Preview Outbox Sync'
                        : outboxStep === 'synced'
                          ? 'Replay Sync Flow'
                          : 'Syncing...'}
                    </span>
                  </button>

                  <div className="flex items-center gap-3 font-mono text-[11px] font-semibold">
                    {[
                      {id: 'queued', label: '1. Saved'},
                      {id: 'syncing', label: '2. Reconnecting'},
                      {id: 'synced', label: '3. Delivered'},
                    ].map((stage, i) => {
                      const rank =
                        outboxStep === 'idle'
                          ? -1
                          : outboxStep === 'queued'
                            ? 0
                            : outboxStep === 'syncing'
                              ? 1
                              : 2;
                      const reached = rank >= i;
                      return (
                        <span
                          key={stage.id}
                          className={`inline-flex items-center gap-1 transition-colors ${
                            reached
                              ? 'text-[#15803D] dark:text-emerald-400'
                              : 'text-neutral-400 dark:text-neutral-600'
                          }`}
                        >
                          {reached && (
                            <Check className="h-3 w-3 shrink-0" aria-hidden />
                          )}
                          <span>{stage.label}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                  <motion.div
                    className="h-full origin-left bg-[#15803D] dark:bg-emerald-500"
                    initial={false}
                    animate={{
                      scaleX:
                        outboxStep === 'idle'
                          ? 0
                          : outboxStep === 'queued'
                            ? 0.34
                            : outboxStep === 'syncing'
                              ? 0.68
                              : 1,
                    }}
                    transition={{duration: 0.28, ease: EASE_OUT_EXPO}}
                  />
                </div>
              </div>
            </motion.div>

            {/* 07 Verification & Self-Managed Face 2FA */}
            <motion.div
              variants={bentoCard}
              whileHover={prefersReducedMotion ? undefined : {y: -3}}
              transition={FAST_TRANSITION}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-white p-6 transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900 dark:hover:shadow-black/30 lg:col-span-7"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-neutral-900/80 opacity-0 transition-opacity group-hover:opacity-100 dark:bg-neutral-300/80"
              />
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-black tabular-nums dark:text-white">
                    07. Privacy, Biometrics &amp; Access Control
                  </span>
                  <div className="flex items-center gap-2 text-red-600 transition-transform group-hover:scale-105 dark:text-red-400">
                    <ScanFace className="h-4 w-4" />
                    <KeyRound className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Single-Use Face ID, Auto-Revoke &amp; Audit Logging
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Citizen PII, ID scans, and face photos stay masked until approved—enforcing single
                  View-once face checks, 30-min auto-revocation (4-hr cooldown), watermarked previews,
                  PII unmask logging, case-close revocation, and citizen Revoke access in Settings.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-4 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                <span>View-Once Face Photos</span>
                <span aria-hidden="true">·</span>
                <span>30m TTL · 4h Cooldown</span>
                <span aria-hidden="true">·</span>
                <span>Instant Citizen Revoke</span>
              </div>
            </motion.div>

            {/* 08 Media, Posters & Themes */}
            <motion.div
              variants={bentoCard}
              whileHover={prefersReducedMotion ? undefined : {y: -3}}
              transition={FAST_TRANSITION}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50/75 p-6 transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900/75 dark:hover:shadow-black/30 lg:col-span-5"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-[#15803D]/80 opacity-0 transition-opacity group-hover:opacity-100"
              />
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums dark:text-emerald-400">
                    08. Media, Posters &amp; Themes
                  </span>
                  <div className="flex items-center gap-2 text-[#15803D] transition-transform group-hover:scale-105 dark:text-emerald-400">
                    <QrCode className="h-4 w-4" />
                    <Palette className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-black dark:text-white">
                  Configurable Attachments, QR Posters &amp; Themes
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                  Send up to 10 encrypted files (1–100 MB admin-configurable limit) with voice notes
                  and link previews. Print A4 counter QR posters and switch between Paper, Civic
                  Sage, Cool Slate, and Warm Sand in light or dark mode.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-neutral-200 pt-4 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                <span>1–100 MB Media Caps</span>
                <span aria-hidden="true">·</span>
                <span>A4 QR Poster Studio</span>
                <span aria-hidden="true">·</span>
                <span>Adaptive Themes</span>
              </div>
            </motion.div>
          </motion.div>
        </motion.section>

        {/* Interactive Access Role Explorer */}
        <motion.section {...sectionReveal} className="border-t border-neutral-200 pt-12 dark:border-neutral-800">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
                Built for Every Participant
              </div>
              <h2
                className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl"
                style={{textWrap: 'balance'}}
              >
                Access Roles Across the Platform
              </h2>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Switch perspectives to inspect how each role uses Huduma Hub.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Platform user roles"
              className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900"
            >
              {(['citizen', 'department', 'admin'] as const).map((tabId) => {
                const active = roleTab === tabId;
                return (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRoleTab(tabId)}
                    className={`relative shrink-0 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'text-black dark:text-white'
                        : 'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="info-role-tab"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-md bg-white shadow-2xs dark:bg-neutral-800"
                      />
                    )}
                    <span className="relative z-10">{ROLE_DATA[tabId].label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-7 overflow-hidden rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900 sm:p-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={roleTab}
                initial={prefersReducedMotion ? false : {opacity: 0, y: 8}}
                animate={{opacity: 1, y: 0}}
                exit={prefersReducedMotion ? undefined : {opacity: 0, y: -8}}
                transition={FAST_TRANSITION}
                className="grid gap-8 lg:grid-cols-12"
              >
                <div className="space-y-4 lg:col-span-5">
                  <div className="text-xs font-semibold text-red-600 dark:text-red-400">
                    {activeRole.label}
                  </div>
                  <h3
                    className="font-display text-2xl font-bold text-black dark:text-white"
                    style={{textWrap: 'balance'}}
                  >
                    {activeRole.headline}
                  </h3>
                  <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                    {activeRole.summary}
                  </p>
                  <ul className="space-y-2.5 border-t border-neutral-200 pt-4 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
                    {activeRole.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D] dark:text-emerald-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <motion.div
                  variants={staggerContainer}
                  initial={prefersReducedMotion ? false : 'hidden'}
                  animate="visible"
                  className="grid gap-4 sm:grid-cols-3 lg:col-span-7"
                >
                  {activeRole.steps.map((step) => (
                    <motion.div
                      key={step.num}
                      variants={staggerItem}
                      whileHover={prefersReducedMotion ? undefined : {y: -2}}
                      transition={FAST_TRANSITION}
                      className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/75 p-4 transition-colors hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-950/60 dark:hover:border-neutral-700"
                    >
                      <div>
                        <span className="font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400">
                          {step.num}
                        </span>
                        <div className="mt-2 font-display text-sm font-bold text-black dark:text-white">
                          {step.title}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                          {step.detail}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.section>

        {/* System FAQs Accordion */}
        <motion.section {...sectionReveal} className="py-14">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <div className="text-xs font-semibold tracking-wide text-red-600 dark:text-red-400">
                Help &amp; Reference
              </div>
              <h2
                className="mt-1 font-display text-2xl font-bold tracking-tight text-black dark:text-white sm:text-3xl"
                style={{textWrap: 'balance'}}
              >
                Common Platform Questions
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                Quick answers about <span className="font-mono font-semibold">#chatrooms</span>,
                local partners, department guides, account protection, media viewing, and offline
                use.
              </p>
            </div>

            <div className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800 lg:col-span-8">
              {SYSTEM_FAQS.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={faq.q}
                    className={`transition-colors ${
                      isOpen ? 'bg-neutral-50/60 dark:bg-neutral-900/40' : ''
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-3 py-4 text-left text-sm font-semibold text-black transition hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[48px] dark:text-white dark:hover:text-red-400 sm:px-4"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-200 dark:text-neutral-400 ${
                          isOpen ? 'rotate-180 text-red-600 dark:text-red-400' : ''
                        }`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={prefersReducedMotion ? false : {opacity: 0, height: 0}}
                          animate={{opacity: 1, height: 'auto'}}
                          exit={prefersReducedMotion ? undefined : {opacity: 0, height: 0}}
                          transition={{duration: 0.22, ease: EASE_OUT_EXPO}}
                          className="overflow-hidden"
                        >
                          <div className="px-3 pb-4 pr-8 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300 sm:px-4">
                            {faq.a}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </motion.section>

        {/* Bottom CTA */}
        {bootstrap && (
          <motion.section {...sectionReveal}>
            {isFirstRunSetup ? (
              <div className="group flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-neutral-200 bg-neutral-50/75 p-6 transition-colors hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 sm:p-8">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-xs font-semibold text-red-600 dark:text-red-400">
                    <ShieldCheck className="h-4 w-4" />
                    <span>First-Time Hub Configuration</span>
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-black dark:text-white">
                    Ready to launch your Huduma Centre service hub?
                  </h2>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Set up your branch identity, emblem, and primary administrator account to
                    configure security settings and launch rooms, events, desks, and partners.
                  </p>
                </div>
                <Link to="/login">
                  <Button size="lg">
                    <span>Launch First-Time Setup</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="group flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-neutral-200 bg-neutral-50/75 p-6 transition-colors hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 sm:p-8">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#15803D] dark:text-emerald-400">
                    <Building2 className="h-4 w-4" />
                    <span>Active Huduma Centre Directory</span>
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-black dark:text-white">
                    Looking for public #chatrooms, events, partners, or service desks?
                  </h2>
                  <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                    Visit the Huduma Centre directory to browse public #chatrooms, upcoming events,
                    local partners, branch hours, and registered counters.
                  </p>
                </div>
                <Link to="/centre">
                  <Button variant="outline" size="lg">
                    <span>Visit {centreDisplayName}</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                </Link>
              </div>
            )}
          </motion.section>
        )}
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
